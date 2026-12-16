import { resolveCanonicalCampaign } from "@/lib/campaign-identity";

/**
 * Galeria única de fotos de campo (Campanhas › Fotos de campo).
 *
 * Junta, numa lista só, as fotos já enviadas ao Diário de campo e as fotos do
 * acervo revisado (fotos antigas dos pontos, migradas para a nuvem com vínculo
 * campanha + ponto comprovado). Nada é copiado nem alterado: cada foto continua
 * onde estava e continua aparecendo nas outras telas do app.
 */

export const GALLERY_IMAGE_ENDPOINT = "/api/field-photos/image";
const ALLOWED_PREFIXES = ["diario-de-campo/", "migrated/", "acoes-pontuais/"];

export type GalleryDiaryRow = {
  id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  entry_date: string | null;
  collection_time: string | null;
  location_name: string | null;
  sia: string | null;
  municipality: string | null;
  field_team_name: string | null;
  field_team_members: unknown;
  created_by_name: string | null;
  weather_conditions: string | null;
  water_visual_conditions: unknown;
  status: string | null;
  photos: unknown;
};

/** Foto do acervo revisado, já conferida (sem conflito de ponto ou data). */
export type GalleryAttestedItem = { campaign: number; sia: number; date: string | null; storagePath: string };

export type GalleryPhoto = {
  key: string;
  thumb: string;
  full: string;
  source: "diario" | "acervo";
  campaignNumber: number | null;
  campaignName: string;
  sia: string | null;
  locationName: string | null;
  municipality: string | null;
  date: string | null;
  time: string | null;
  team: string | null;
  members: string[];
  recordedBy: string | null;
  caption: string | null;
  weather: string | null;
  waterConditions: string[];
  recordKey: string;
};

export type FieldPhotoGallery = { photos: GalleryPhoto[]; records: number };

/** Caminho no bucket de fotos aceito pela galeria (sem "..", barras soltas ou caracteres de controle). */
export function isGalleryStoragePath(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 1024) return false;
  if (/[\\:%?#]/.test(value) || [...value].some((char) => char.charCodeAt(0) < 32)) return false;
  if (!value.split("/").every((part) => part && part !== "." && part !== "..")) return false;
  return ALLOWED_PREFIXES.some((prefix) => value.startsWith(prefix));
}

export function galleryImageUrl(storagePath: string, size: "thumb" | "full") {
  return `${GALLERY_IMAGE_ENDPOINT}?${new URLSearchParams({ path: storagePath, size })}`;
}

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const list = (value: unknown) => (Array.isArray(value) ? value.map(text).filter((item): item is string => Boolean(item)) : []);

/** "SIA-0093", "sia 93" ou "93" → "93". Outros textos (ponto sem SIA) ficam como estão. */
export function gallerySia(value: unknown) {
  const raw = text(value);
  if (!raw) return null;
  const match = /^(?:SIA[-\s]*)?0*(\d{1,6})$/i.exec(raw);
  return match ? String(Number(match[1])) : raw;
}

function campaignOf(id: unknown, name: unknown) {
  const canonical = resolveCanonicalCampaign(id) ?? resolveCanonicalCampaign(name);
  const number = canonical ? Number(/^(\d+)/.exec(canonical.name)?.[1]) : NaN;
  return {
    number: Number.isFinite(number) ? number : null,
    name: canonical?.name ?? text(name) ?? text(id) ?? "Campanha não informada",
  };
}

function validDate(value: unknown) {
  const raw = text(value)?.slice(0, 10) ?? null;
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(raw)) ? raw : null;
}

function validTime(value: unknown) {
  const match = /^(\d{1,2}):(\d{2})/.exec(text(value) ?? "");
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : null;
}

/** Caminho do arquivo da foto: campos bucket/path, ou o endereço antigo /api/documents/file?bucket=photos&path=… */
function storagePathOf(photo: Record<string, unknown>) {
  if (photo.bucket === "photos" && isGalleryStoragePath(photo.path)) return photo.path;
  const url = text(photo.url);
  if (url?.startsWith("/api/documents/file?")) {
    const query = new URLSearchParams(url.split("?")[1]);
    const path = query.get("path");
    if (query.get("bucket") === "photos" && isGalleryStoragePath(path)) return path;
  }
  return null;
}

/** Mais recentes primeiro: dia, depois hora; fotos sem data vão para o fim. */
function compareNewestFirst(a: GalleryPhoto, b: GalleryPhoto) {
  return (
    (b.date ?? "").localeCompare(a.date ?? "") ||
    (b.time ?? "").localeCompare(a.time ?? "") ||
    (b.campaignNumber ?? 0) - (a.campaignNumber ?? 0) ||
    Number(a.sia ?? 0) - Number(b.sia ?? 0) ||
    a.key.localeCompare(b.key)
  );
}

export function buildFieldPhotoGallery(rows: GalleryDiaryRow[], attested: GalleryAttestedItem[]): FieldPhotoGallery {
  const photos: GalleryPhoto[] = [];
  const seenPaths = new Set<string>();
  // Local e município de cada ponto por campanha, para legendar as fotos do acervo.
  const places = new Map<string, { locationName: string | null; municipality: string | null }>();

  for (const row of rows) {
    const campaign = campaignOf(row.campaign_id, row.campaign_name);
    const sia = gallerySia(row.sia);
    if (campaign.number && sia && !places.has(`${campaign.number}|${sia}`)) {
      places.set(`${campaign.number}|${sia}`, { locationName: text(row.location_name), municipality: text(row.municipality) });
    }
    if (!Array.isArray(row.photos)) continue;
    row.photos.forEach((raw, index) => {
      if (!raw || typeof raw !== "object") return;
      const photo = raw as Record<string, unknown>;
      const path = storagePathOf(photo);
      if (!path || seenPaths.has(path)) return;
      seenPaths.add(path);
      photos.push({
        key: `diario:${row.id}:${text(photo.id) ?? index}`,
        thumb: galleryImageUrl(path, "thumb"),
        full: galleryImageUrl(path, "full"),
        source: "diario",
        campaignNumber: campaign.number,
        campaignName: campaign.name,
        sia,
        locationName: text(row.location_name),
        municipality: text(row.municipality),
        date: validDate(row.entry_date),
        time: validTime(row.collection_time),
        team: text(row.field_team_name),
        members: list(row.field_team_members),
        recordedBy: text(row.created_by_name),
        caption: text(photo.caption),
        weather: text(row.weather_conditions),
        waterConditions: list(row.water_visual_conditions),
        recordKey: `diario:${row.id}`,
      });
    });
  }

  for (const item of attested) {
    if (!isGalleryStoragePath(item.storagePath) || seenPaths.has(item.storagePath)) continue;
    if (!Number.isSafeInteger(item.campaign) || !Number.isSafeInteger(item.sia)) continue;
    seenPaths.add(item.storagePath);
    const campaign = campaignOf(String(item.campaign), null);
    const sia = String(item.sia);
    const place = places.get(`${item.campaign}|${sia}`);
    const date = validDate(item.date);
    photos.push({
      key: `acervo:${item.storagePath}`,
      thumb: galleryImageUrl(item.storagePath, "thumb"),
      full: galleryImageUrl(item.storagePath, "full"),
      source: "acervo",
      campaignNumber: campaign.number ?? item.campaign,
      campaignName: campaign.name,
      sia,
      locationName: place?.locationName ?? null,
      municipality: place?.municipality ?? null,
      date,
      time: null,
      team: null,
      members: [],
      recordedBy: null,
      caption: null,
      weather: null,
      waterConditions: [],
      recordKey: `acervo:${item.campaign}|${sia}|${date ?? "sem-data"}`,
    });
  }

  photos.sort(compareNewestFirst);
  return { photos, records: new Set(photos.map((photo) => photo.recordKey)).size };
}
