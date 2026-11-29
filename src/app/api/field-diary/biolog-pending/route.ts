import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import type { BiologPendingItem } from "@/lib/biolog-pending";
import { needsBiologAttention, type BiologStatus } from "@/lib/field-samples";
import { SAMPLES_TABLE, biologStatusFromHandoff } from "@/lib/field-samples-server";
import { createOptionalSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };
const PAGE_SIZE = 1000;
const MAX_SAMPLES = 20000;
const RPC_BATCH_SIZE = 200;
const ID_BATCH_SIZE = 100;
const UNAVAILABLE = { available: false, items: [] };

type SupabaseClient = NonNullable<ReturnType<typeof createOptionalSupabaseClient>>;
type SampleRow = { id: string; entry_id: string; sample_code: string; manual_code?: string | null };
type EntryRow = {
  id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  entry_date: string | null;
  sia: string | null;
  location_name: string | null;
};
type HandoffRow = Parameters<typeof biologStatusFromHandoff>[0] & { sampleId: string };

/**
 * Pendências com o Biolog (conexão yvae-biolog/1).
 *
 * GET  lista as amostras que o Biolog segurou para conferência ("Aguardando
 *      conferência no Biolog") ou recusou, com o motivo, o registro de campo e o
 *      ponto, para quem cuida dos registros conferir e corrigir aqui.
 *      `available: false` quando o banco ainda não tem a conexão com o Biolog.
 *      Só leitura: nada é gravado.
 */
export async function GET(request: Request) {
  const auth = await requireApiSession(request);
  if (!auth.ok) return auth.response;

  const supabase = createOptionalSupabaseClient();
  if (!supabase) return NextResponse.json(UNAVAILABLE, { headers: NO_STORE });

  try {
    const samples = await readSamples(supabase);
    if (!samples) return NextResponse.json(UNAVAILABLE, { headers: NO_STORE });

    const pending = await readPendingStatuses(supabase, [...new Set(samples.map((sample) => sample.entry_id))]);
    if (!pending) return NextResponse.json(UNAVAILABLE, { headers: NO_STORE });

    const pendingSamples = samples.filter((sample) => pending.has(sample.id));
    const entries = await readEntries(supabase, [...new Set(pendingSamples.map((sample) => sample.entry_id))]);
    if (!entries) {
      return NextResponse.json({ error: "Não foi possível consultar as pendências com o Biolog." }, { status: 500 });
    }

    const items = pendingSamples.map((sample) => toItem(sample, pending.get(sample.id) as BiologStatus, entries.get(sample.entry_id)));
    return NextResponse.json({ available: true, items: sortItems(items) }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar as pendências com o Biolog." }, { status: 500 });
  }
}

/** Todas as amostras (só o que identifica cada uma); null = banco sem a tabela das amostras. */
async function readSamples(supabase: SupabaseClient): Promise<SampleRow[] | null> {
  const rows: SampleRow[] = [];
  for (let from = 0; from < MAX_SAMPLES; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(SAMPLES_TABLE)
      .select("id, entry_id, sample_code, manual_code")
      .order("id")
      .range(from, from + PAGE_SIZE - 1)
      .returns<SampleRow[]>();
    if (error) return null;
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return rows;
}

/** Situação no Biolog só das amostras que pedem atenção; null = banco sem a conexão com o Biolog. */
async function readPendingStatuses(supabase: SupabaseClient, entryIds: string[]): Promise<Map<string, BiologStatus> | null> {
  const pending = new Map<string, BiologStatus>();
  for (let index = 0; index < entryIds.length; index += RPC_BATCH_SIZE) {
    const { data, error } = await supabase.rpc("biolog_handoffs_for_entries", {
      p_consumer: "biolog",
      p_entry_ids: entryIds.slice(index, index + RPC_BATCH_SIZE),
    });
    if (error || !Array.isArray(data)) return null;
    for (const row of data as HandoffRow[]) {
      const status = biologStatusFromHandoff(row);
      if (needsBiologAttention(status)) pending.set(row.sampleId, status);
    }
  }
  return pending;
}

async function readEntries(supabase: SupabaseClient, entryIds: string[]): Promise<Map<string, EntryRow> | null> {
  const entries = new Map<string, EntryRow>();
  for (let index = 0; index < entryIds.length; index += ID_BATCH_SIZE) {
    const { data, error } = await supabase
      .from("field_diary_entries")
      .select("id, campaign_id, campaign_name, entry_date, sia, location_name")
      .in("id", entryIds.slice(index, index + ID_BATCH_SIZE))
      .returns<EntryRow[]>();
    if (error) return null;
    for (const entry of data ?? []) entries.set(entry.id, entry);
  }
  return entries;
}

function toItem(sample: SampleRow, status: BiologStatus, entry: EntryRow | undefined): BiologPendingItem {
  return {
    sampleId: sample.id,
    sampleCode: sample.sample_code,
    manualCode: sample.manual_code ?? "",
    entryId: sample.entry_id,
    campaignId: entry?.campaign_id ?? "",
    campaignName: entry?.campaign_name ?? "",
    date: (entry?.entry_date ?? "").slice(0, 10),
    sia: entry?.sia ?? "",
    locationName: entry?.location_name ?? "",
    state: status.state === "em_conferencia" ? "em_conferencia" : "recusada",
    reason: status.reason ?? "",
    at: status.at,
    changedSinceReceipt: status.changedSinceReceipt,
  };
}

/** Primeiro o que está em conferência; depois campanha, data e código. */
function sortItems(items: BiologPendingItem[]) {
  const rank = (item: BiologPendingItem) => (item.state === "em_conferencia" ? 0 : 1);
  return [...items].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.campaignName.localeCompare(b.campaignName, "pt-BR") ||
      a.date.localeCompare(b.date) ||
      a.sampleCode.localeCompare(b.sampleCode),
  );
}
