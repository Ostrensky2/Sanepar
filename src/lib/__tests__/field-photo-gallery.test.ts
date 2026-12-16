import { describe, expect, it } from "vitest";
import { buildFieldPhotoGallery, gallerySia, isGalleryStoragePath, type GalleryDiaryRow } from "@/lib/field-photo-gallery";

const row = (over: Partial<GalleryDiaryRow>): GalleryDiaryRow => ({
  id: "e1", campaign_id: null, campaign_name: "4ª Campanha - Primavera 2026", entry_date: "2026-11-28", collection_time: "11:16:00",
  location_name: "Rio Claro", sia: "SIA-0093", municipality: "Vila Aurora", field_team_name: "Equipe A", field_team_members: ["Ana", "Bia"],
  created_by_name: "Ana", weather_conditions: "Nublado", water_visual_conditions: ["Turva"], status: "Enviado", photos: [], ...over,
});
const photo = (id: string, path: string, extra = {}) => ({ id, url: "x", bucket: "photos", path, ...extra });

describe("galeria única de fotos de campo", () => {
  it("junta as fotos do Diário, mais recentes primeiro, e conta registros", () => {
    const g = buildFieldPhotoGallery([
      row({ id: "e1", photos: [photo("a", "diario-de-campo/2026-11-28/p/a.jpg", { caption: "Margem" }), photo("b", "diario-de-campo/2026-11-28/p/b.jpg")] }),
      row({ id: "e2", sia: "72", entry_date: "2026-11-28", collection_time: "09:20", photos: [photo("c", "diario-de-campo/2026-11-28/q/c.jpg")] }),
      row({ id: "e3", sia: "82", entry_date: "2026-11-27", collection_time: "13:13", photos: [photo("d", "diario-de-campo/2026-11-27/r/d.jpg")] }),
    ], []);
    expect(g.photos.map((p) => `${p.sia} ${p.date} ${p.time}`)).toEqual(["93 2026-11-28 11:16", "93 2026-11-28 11:16", "72 2026-11-28 09:20", "82 2026-11-27 13:13"]);
    expect(g.records).toBe(3);
    expect(g.photos[0]).toMatchObject({ campaignNumber: 4, members: ["Ana", "Bia"], caption: "Margem", source: "diario", team: "Equipe A" });
    expect(g.photos[0].thumb).toBe("/api/field-photos/image?path=diario-de-campo%2F2026-11-28%2Fp%2Fa.jpg&size=thumb");
  });

  it("aceita o endereço antigo /api/documents/file e ignora fotos só do aparelho ou de outro bucket", () => {
    const g = buildFieldPhotoGallery([row({ photos: [
      { id: "a", url: "/api/documents/file?bucket=photos&path=diario-de-campo%2Fx%2Fa.jpg" },
      { id: "b", url: "device:123" },
      { id: "c", url: "x", bucket: "documents", path: "diario-de-campo/x/c.jpg" },
      { id: "d", url: "x", bucket: "photos", path: "../segredo.jpg" },
    ] })], []);
    expect(g.photos.map((p) => p.key)).toEqual(["diario:e1:a"]);
  });

  it("acrescenta o acervo revisado sem repetir foto que já está no Diário e legenda com o local do ponto", () => {
    const g = buildFieldPhotoGallery(
      [row({ campaign_name: "1ª Campanha - Verão 2026", sia: "11", location_name: "Rio Iraí", photos: [] }),
       row({ id: "e9", campaign_name: "2ª Campanha - Outono 2026", sia: "17", entry_date: "2026-06-02", photos: [photo("z", "diario-de-campo/2026-06-02/s/z.jpg")] })],
      [{ campaign: 1, sia: 11, date: "2026-02-12", storagePath: "migrated/campaigns/1/sia-0011-abc.png" },
       { campaign: 2, sia: 17, date: "2026-06-02", storagePath: "diario-de-campo/2026-06-02/s/z.jpg" }],
    );
    expect(g.photos).toHaveLength(2);
    expect(g.photos.find((p) => p.source === "acervo")).toMatchObject({ campaignNumber: 1, campaignName: "1ª Campanha - Verão 2026", sia: "11", locationName: "Rio Iraí", date: "2026-02-12" });
    expect(g.records).toBe(2);
  });

  it("valida caminhos e normaliza o SIA", () => {
    expect(isGalleryStoragePath("migrated/campaigns/1/a.png")).toBe(true);
    for (const bad of ["", "/abs.jpg", "outra-pasta/a.jpg", "diario-de-campo/../x.jpg", "diario-de-campo//a.jpg", "diario-de-campo/a%2F.jpg"]) expect(isGalleryStoragePath(bad)).toBe(false);
    expect([gallerySia("SIA-0093"), gallerySia("sia 7"), gallerySia("12"), gallerySia("Ponto de apoio"), gallerySia(null)]).toEqual(["93", "7", "12", "Ponto de apoio", null]);
  });
});
