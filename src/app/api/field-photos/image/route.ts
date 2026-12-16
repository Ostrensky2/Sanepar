import sharp from "sharp";
import { requireApiSession } from "@/lib/api-auth";
import { isGalleryStoragePath } from "@/lib/field-photo-gallery";
import { createOptionalSupabaseClient } from "@/lib/supabase";

export const runtime = "nodejs";
const base = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const sizes = { thumb: { edge: 480, quality: 72 }, full: { edge: 1600, quality: 85 } } as const;
const LIMIT = 32 * 1024 * 1024;

/**
 * Imagem da galeria de fotos de campo. Miniatura (480 px) para a grade e versão
 * ampliada (1600 px) para o visualizador. O original fica intocado no Storage
 * privado; os dados de localização embutidos no arquivo (EXIF) não são enviados.
 */
export async function GET(req: Request) {
  for (const permission of ["data.view", "campaigns.view"] as const) {
    const auth = await requireApiSession(req, permission);
    if (!auth.ok) return auth.response;
  }
  const query = new URL(req.url).searchParams;
  const path = query.get("path"), size = query.get("size");
  if (!isGalleryStoragePath(path) || (size !== "thumb" && size !== "full")) return new Response(null, { status: 400, headers: base });
  const client = createOptionalSupabaseClient();
  if (!client) return new Response(null, { status: 503, headers: base });
  const { data, error } = await client.storage.from("photos").download(path);
  if (error || !data) return new Response(null, { status: /not.?found|400|404/i.test(String(error?.message ?? "")) ? 404 : 503, headers: base });
  if (!data.size || data.size > LIMIT) return new Response(null, { status: 415, headers: base });
  try {
    const { edge, quality } = sizes[size];
    const jpg = await sharp(Buffer.from(await data.arrayBuffer()), { limitInputPixels: 50_000_000 })
      .rotate().resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true }).jpeg({ quality }).toBuffer();
    // A foto de um caminho não muda (cada envio ganha um nome novo), então o navegador pode guardar por um dia.
    return new Response(new Uint8Array(jpg), { headers: { ...base, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  } catch {
    return new Response(null, { status: 415, headers: base });
  }
}
