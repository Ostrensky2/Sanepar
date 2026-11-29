import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { describePendingCount, pendingForCampaign, readPendingItems, type BiologPendingItem } from "@/lib/biolog-pending";

// Pendências com o Biolog: amostras que o Biolog segurou para conferência humana ou
// recusou, com o motivo e o registro de campo, para o aviso do Diário de campo.

const auth = vi.hoisted(() => vi.fn());
/** Recibos do Biolog (função biolog_handoffs_for_entries); null = função ausente no banco. */
const handoffs = vi.hoisted(() => ({ rows: null as Array<Record<string, unknown>> | null, calls: [] as unknown[] }));

vi.mock("@/lib/api-auth", () => ({ requireApiSession: auth }));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase: fake } = await import("@/test/fake-supabase");
  return {
    createOptionalSupabaseClient: () => ({
      ...fake.client(),
      rpc: async (name: string, args: { p_entry_ids: string[] }) => {
        handoffs.calls.push(args);
        if (name !== "biolog_handoffs_for_entries" || !handoffs.rows) {
          return { data: null, error: { code: "PGRST202", message: "function not found" } };
        }
        return { data: handoffs.rows.filter((row) => args.p_entry_ids.includes(String(row.entryId))), error: null };
      },
    }),
  };
});

import { GET } from "@/app/api/field-diary/biolog-pending/route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const receipt = (sample: number, entryId: string, state: string, reason: string | null, changed = false) => ({
  sampleId: id(sample), entryId, state, reason, consumerCode: null,
  firstReceiptAt: "2026-11-29T13:00:00Z", lastReceiptAt: "2026-11-29T13:00:00Z", changedSinceReceipt: changed,
});

const get = () => GET(new Request("https://example.test/api/field-diary/biolog-pending"));

beforeEach(() => {
  fakeSupabase.reset();
  auth.mockReset();
  auth.mockResolvedValue({ ok: true, session: { name: "Equipe A", email: "a@example.test" } });
  handoffs.calls.length = 0;
  fakeSupabase.seed("field_diary_entries", [
    { id: "r1", campaign_id: "c4", campaign_name: "4ª Campanha - Primavera 2026", entry_date: "2026-11-08", sia: "0412", location_name: "Rio Iguaçu" },
    { id: "r2", campaign_id: "c3", campaign_name: "3ª Campanha - Inverno 2026", entry_date: "2026-11-28", sia: "0174", location_name: "Represa do Iraí" },
  ]);
  fakeSupabase.seed("field_diary_samples", [
    { id: id(1), entry_id: "r1", sample_code: "YVA-0412-081126-0930-AG1", manual_code: "412-R1" },
    { id: id(2), entry_id: "r1", sample_code: "YVA-0412-081126-0930-AG2", manual_code: null },
    { id: id(3), entry_id: "r2", sample_code: "YVA-0174-281126-1335-AG1", manual_code: null },
    { id: id(4), entry_id: "r2", sample_code: "YVA-0174-281126-1335-AG2", manual_code: null },
  ]);
  handoffs.rows = [
    receipt(1, "r1", "registrada", null),
    receipt(2, "r1", "recusada", "Projeto sem correspondente no Biolog"),
    receipt(3, "r2", "recusada", "Em conferência no Biolog: Campanha do Yva'e sem correspondente no Biolog", true),
    receipt(4, "r2", "divergente", "Data mudou"),
  ];
});

describe("pendências com o Biolog", () => {
  it("lista só as amostras em conferência ou recusadas, com motivo, campanha, data e ponto", async () => {
    const res = await get();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.available).toBe(true);
    expect(body.items).toEqual([
      {
        sampleId: id(3), sampleCode: "YVA-0174-281126-1335-AG1", manualCode: "", entryId: "r2",
        campaignId: "c3", campaignName: "3ª Campanha - Inverno 2026", date: "2026-11-28", sia: "0174", locationName: "Represa do Iraí",
        state: "em_conferencia", reason: "Campanha do Yva'e sem correspondente no Biolog", at: "2026-11-29T13:00:00Z", changedSinceReceipt: true,
      },
      {
        sampleId: id(2), sampleCode: "YVA-0412-081126-0930-AG2", manualCode: "", entryId: "r1",
        campaignId: "c4", campaignName: "4ª Campanha - Primavera 2026", date: "2026-11-08", sia: "0412", locationName: "Rio Iguaçu",
        state: "recusada", reason: "Projeto sem correspondente no Biolog", at: "2026-11-29T13:00:00Z", changedSinceReceipt: false,
      },
    ]);
    // Nada é gravado: só leitura.
    expect(fakeSupabase.operations().every((operation) => operation.endsWith(":select"))).toBe(true);
  });

  it("não mostra nada enquanto o banco não tem a conexão com o Biolog", async () => {
    handoffs.rows = null;
    const body = await (await get()).json();
    expect(body).toEqual({ available: false, items: [] });
  });

  it("exige sessão", async () => {
    auth.mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect((await get()).status).toBe(401);
  });

  it("a tela filtra pela campanha mostrada e resume a contagem", async () => {
    const items = readPendingItems((await (await get()).json()).items) as BiologPendingItem[];
    expect(pendingForCampaign(items, { id: "c3", name: "3ª Campanha - Inverno 2026" }).map((item) => item.sampleId)).toEqual([id(3)]);
    expect(pendingForCampaign(items, { id: "", name: "" })).toHaveLength(2);
    expect(describePendingCount(items)).toBe("1 amostra aguardando conferência no Biolog e 1 recusada");
    expect(describePendingCount(items.slice(1))).toBe("1 amostra recusada pelo Biolog");
    expect(readPendingItems([{ sampleId: "x", entryId: "r", sampleCode: "c", state: "registrada" }, null])).toEqual([]);
  });
});
