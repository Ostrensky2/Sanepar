import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => vi.fn());
const select = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());
const attested = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-auth", () => ({ requireApiSession: auth }));
vi.mock("@/lib/supabase", () => ({ createOptionalSupabaseClient: () => ({
  from: () => ({ select: () => ({ limit: () => ({ returns: select }) }) }),
  storage: { from: (bucket: string) => ({ download: (key: string) => download(bucket, key) }) },
}) }));
vi.mock("@/lib/results/point-media", () => ({ attestedStorageMedia: attested }));
vi.mock("server-only", () => ({}));
import { GET } from "./route";
import { GET as IMAGE } from "./image/route";

afterEach(() => vi.clearAllMocks());
const entry = { id: "e1", campaign_id: null, campaign_name: "2ª Campanha - Outono 2026", entry_date: "2026-06-02", collection_time: "10:00", location_name: "Rio", sia: "SIA-0017", municipality: "Cidade", field_team_name: null, field_team_members: [], created_by_name: null, weather_conditions: null, water_visual_conditions: [], status: "Enviado", photos: [{ id: "f", url: "x", bucket: "photos", path: "diario-de-campo/a/f.jpg" }] };

describe("rotas da galeria de fotos de campo", () => {
  it.each([401, 403])("exige sessão com data.view e campaigns.view antes de ler qualquer coisa (%s)", async (status) => {
    auth.mockResolvedValue({ ok: false, response: new Response(null, { status }) });
    expect((await GET(new Request("http://l/api/field-photos"))).status).toBe(status);
    expect((await IMAGE(new Request("http://l/api/field-photos/image?path=diario-de-campo/a/f.jpg&size=thumb"))).status).toBe(status);
    expect(select).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("lista Diário + acervo de pontos que existem no Diário da campanha", async () => {
    auth.mockResolvedValue({ ok: true });
    select.mockResolvedValue({ data: [entry], error: null });
    attested.mockResolvedValue([
      { campaign: 2, sia: 17, date: "2026-06-01", storagePath: "migrated/campaigns/2/sia-0017-x.png" },
      { campaign: 2, sia: 99, date: "2026-06-01", storagePath: "migrated/campaigns/2/sia-0099-x.png" },
    ]);
    const body = await (await GET(new Request("http://l/api/field-photos"))).json();
    expect(body.photos.map((p: { key: string }) => p.key)).toEqual(["diario:e1:f", "acervo:migrated/campaigns/2/sia-0017-x.png"]);
    expect(body).toMatchObject({ records: 2, archive: "ok" });
    expect(auth.mock.calls.map((c) => c[1])).toEqual(["data.view", "campaigns.view"]);
  });

  it("sem acervo, mostra só o Diário", async () => {
    auth.mockResolvedValue({ ok: true });
    select.mockResolvedValue({ data: [entry], error: null });
    attested.mockRejectedValue(Error("x"));
    const body = await (await GET(new Request("http://l/api/field-photos"))).json();
    expect(body).toMatchObject({ records: 1, archive: "unavailable" });
  });

  it("imagem: recusa caminho fora das pastas de fotos e devolve JPEG reduzido", async () => {
    auth.mockResolvedValue({ ok: true });
    for (const q of ["path=../x.jpg&size=thumb", "path=documentos/x.pdf&size=thumb", "path=diario-de-campo/a/f.jpg&size=huge"]) {
      expect((await IMAGE(new Request("http://l/api/field-photos/image?" + q))).status).toBe(400);
    }
    expect(download).not.toHaveBeenCalled();
    const png = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "white" } }).png().toBuffer();
    download.mockResolvedValue({ data: new Blob([new Uint8Array(png)]), error: null });
    const res = await IMAGE(new Request("http://l/api/field-photos/image?path=diario-de-campo%2Fa%2Ff.jpg&size=thumb"));
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(download).toHaveBeenCalledWith("photos", "diario-de-campo/a/f.jpg");
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect([meta.width, meta.height]).toEqual([480, 240]);
  });
});
