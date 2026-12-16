import { requireApiSession } from "@/lib/api-auth";
import { buildFieldPhotoGallery, type GalleryDiaryRow } from "@/lib/field-photo-gallery";
import { attestedStorageMedia } from "@/lib/results/point-media";
import { diaryContainsPoint } from "@/lib/results/point-media-scope";
import { createOptionalSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const columns = "id,campaign_id,campaign_name,entry_date,collection_time,location_name,sia,municipality,field_team_name,field_team_members,created_by_name,weather_conditions,water_visual_conditions,status,photos";

/** Galeria única de fotos de campo: Diário de campo + acervo revisado, só leitura. */
export async function GET(req: Request) {
  for (const permission of ["data.view", "campaigns.view"] as const) {
    const auth = await requireApiSession(req, permission);
    if (!auth.ok) return auth.response;
  }
  const client = createOptionalSupabaseClient();
  if (!client) return Response.json({ error: "Nuvem não configurada." }, { status: 503, headers });
  const { data, error } = await client.from("field_diary_entries").select(columns).limit(10001).returns<GalleryDiaryRow[]>();
  if (error || !data || data.length > 10000) return Response.json({ error: "Não foi possível ler o Diário de campo." }, { status: 503, headers });
  // O acervo revisado é opcional: se não estiver instalado ou falhar, a galeria mostra só o Diário.
  let attested: Awaited<ReturnType<typeof attestedStorageMedia>> = [];
  let archive: "ok" | "unavailable" = "ok";
  try {
    // Mesma regra da ficha do ponto: só pontos que existem no Diário daquela campanha.
    attested = (await attestedStorageMedia()).filter((item) => diaryContainsPoint(data as Parameters<typeof diaryContainsPoint>[0], item.campaign, item.sia));
  } catch {
    archive = "unavailable";
  }
  return Response.json({ ...buildFieldPhotoGallery(data, attested), archive }, { headers });
}
