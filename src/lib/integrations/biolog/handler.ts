import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkRateLimit } from "@/lib/api-auth";
import { createAuthAdminClient } from "@/lib/supabase-auth";
import { sha256 } from "../tape/canonical";
import {
  CONSUMER, CONTRACT, buildItem, parseReceipt, storedReceipt, unchangedSinceReceipt,
  type QueueItem, type ReceiptInput, type SourceRow,
} from "./protocol";

/**
 * API da conexão Yva'e → Biolog (servidor a servidor).
 *
 *   GET  /api/integrations/biolog/samples/queue?cursor=&limit=
 *        amostras que ainda não têm recibo do Biolog, ou que mudaram depois dele.
 *   POST /api/integrations/biolog/samples/receipts
 *        um recibo por amostra: registrada, divergente, recusada, recebida_no_laboratorio ou
 *        em_conferencia (o Biolog segurou a amostra para conferência humana; fica gravada
 *        como recusada com o motivo marcado, para continuar voltando na fila).
 *
 * O Biolog se identifica como cliente registrado (Authorization: Basic clientId:segredo;
 * o Yva'e guarda só o hash do segredo). A API fica desligada enquanto
 * BIOLOG_INTEGRATION_ENABLED não for "true". Nenhuma rota apaga ou muda dado de campo:
 * o recibo só registra a situação e, quando a amostra entrou no Biolog, marca a
 * amostra como exportada (o que congela o código da etiqueta).
 */

const PREFIX = "/api/integrations/biolog";
const MAX_PAGE = 500;
const DEFAULT_PAGE = 200;
const MAX_RECEIPTS = 500;
const MAX_BODY = 512 * 1024;
const HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

class ApiError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}
const fail = (code: string, status: number): never => {
  throw new ApiError(code, status);
};

type Config = { origin: string; secret: string; db: SupabaseClient };

function configuration(): Config {
  const origin = process.env.APP_ORIGIN?.trim();
  const secret = process.env.BIOLOG_INTEGRATION_SECRET?.trim();
  if (process.env.BIOLOG_INTEGRATION_ENABLED !== "true" || !origin || !secret || secret.length < 32) {
    return fail("integration_disabled", 403);
  }
  const db = createAuthAdminClient();
  if (!db) return fail("store_unavailable", 503);
  return { origin: new URL(origin).origin, secret, db };
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: HEADERS });
const equal = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const sign = (secret: string, ...parts: string[]) => createHmac("sha256", secret).update(parts.join("\0")).digest("hex");

async function rpc<T>(db: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) return fail("store_unavailable", 503);
  return data as T;
}
const audit = (db: SupabaseClient, event: string, clientId: string | null, detail: Record<string, unknown> = {}) =>
  rpc<void>(db, "biolog_audit_add", { p_event: event, p_client_id: clientId, p_detail: detail }).catch(() => undefined);

async function requireClient(db: SupabaseClient, req: Request) {
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) fail("client_required", 401);
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator < 1) fail("client_required", 401);
  const clientId = decoded.slice(0, separator), secret = decoded.slice(separator + 1);
  const client = await rpc<{ clientId: string; secretSha256: string; active: boolean } | null>(db, "biolog_client_read", { p_client_id: clientId });
  if (!client || !equal(sha256(secret), client.secretSha256)) {
    await audit(db, "access_denied", null, { reason: "client" });
    fail("client_required", 401);
  }
  if (!client!.active) fail("client_not_registered", 403);
  return clientId;
}

async function limited(req: Request, scope: string, clientId: string, max: number) {
  const limit = await checkRateLimit(scope, req, clientId, max, 60);
  if (limit.unavailable) fail("store_unavailable", 503);
  if (!limit.allowed) fail("rate_limited", 429);
}

/** Cursor = posição (created_at, id) da última amostra lida, assinado. */
export function encodeCursor(secret: string, clientId: string, createdAt: string, id: string) {
  const position = Buffer.from(JSON.stringify([createdAt, id])).toString("base64url");
  return `${position}.${sign(secret, "cursor", clientId, position)}`;
}

export function decodeCursor(secret: string, clientId: string, cursor: string): { createdAt: string; id: string } {
  const [position, signature] = cursor.split(".");
  if (!position || !signature || !equal(signature, sign(secret, "cursor", clientId, position))) fail("invalid_cursor", 400);
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(position, "base64url").toString("utf8")) as [string, string];
    if (typeof createdAt !== "string" || typeof id !== "string") throw new Error();
    return { createdAt, id };
  } catch {
    return fail("invalid_cursor", 400);
  }
}

async function readQueue(config: Config, clientId: string, url: URL) {
  const { db, secret, origin } = config;
  const requested = Number(url.searchParams.get("limit") ?? DEFAULT_PAGE);
  const limit = Number.isInteger(requested) && requested >= 1 ? Math.min(MAX_PAGE, requested) : DEFAULT_PAGE;
  const cursorText = url.searchParams.get("cursor");
  const after = cursorText ? decodeCursor(secret, clientId, cursorText) : null;

  const rows = await rpc<SourceRow[]>(db, "biolog_sample_queue", {
    p_consumer: CONSUMER, p_after_created: after?.createdAt ?? null, p_after_id: after?.id ?? null, p_limit: limit,
  });

  const items: QueueItem[] = [];
  const unchanged: string[] = [];
  for (const row of rows) {
    const item = buildItem(row);
    // Mudou o carimbo de hora, mas não o conteúdo: sai da fila sem incomodar o Biolog.
    if (unchangedSinceReceipt(item)) unchanged.push(item.sourceId);
    else items.push(item);
  }
  if (unchanged.length) await rpc<void>(db, "biolog_handoff_checked", { p_consumer: CONSUMER, p_ids: unchanged });

  const last = rows.at(-1);
  const complete = rows.length < limit;
  await audit(db, "queue_read", clientId, { returned: items.length, unchanged: unchanged.length });
  return {
    contract: CONTRACT, issuer: origin, asOf: new Date().toISOString(), items, complete,
    nextCursor: complete || !last ? null : encodeCursor(secret, clientId, String(last.sample.created_at), String(last.sample.id)),
  };
}

type ReceiptOutcome = { sourceId: string; outcome: "accepted" | "stale" | "unknown" };

async function writeReceipts(config: Config, clientId: string, req: Request) {
  const { db } = config;
  const raw = await req.text();
  if (raw.length > MAX_BODY) fail("invalid_request", 400);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("invalid_request", 400);
  }
  const list = (body as { receipts?: unknown })?.receipts;
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_RECEIPTS) fail("invalid_request", 400);
  const receipts: ReceiptInput[] = [];
  for (const entry of list as unknown[]) {
    const receipt = parseReceipt(entry);
    if (!receipt) return fail("invalid_receipt", 400);
    receipts.push(receipt);
  }
  if (new Set(receipts.map((receipt) => receipt.sourceId)).size !== receipts.length) fail("duplicate_receipt", 400);

  // O recibo vale para o conteúdo que o Biolog leu: se a amostra mudou desde então,
  // ele volta como "stale" e a amostra continua na fila.
  const rows = await rpc<SourceRow[]>(db, "biolog_sample_rows", { p_consumer: CONSUMER, p_ids: receipts.map((r) => r.sourceId) });
  const current = new Map(rows.map((row) => [String(row.sample.id), buildItem(row).contentHash]));
  const results: ReceiptOutcome[] = [];
  const accepted: ReceiptInput[] = [];
  for (const receipt of receipts) {
    const hash = current.get(receipt.sourceId);
    if (!hash) results.push({ sourceId: receipt.sourceId, outcome: "unknown" });
    else if (hash !== receipt.contentHash) results.push({ sourceId: receipt.sourceId, outcome: "stale" });
    else {
      accepted.push(receipt);
      results.push({ sourceId: receipt.sourceId, outcome: "accepted" });
    }
  }
  if (accepted.length) {
    await rpc<number>(db, "biolog_sample_receipt", {
      p_client_id: clientId, p_consumer: CONSUMER,
      p_items: accepted.map(storedReceipt).map((r) => ({
        sampleId: r.sourceId, contentHash: r.contentHash, state: r.state,
        consumerSampleId: r.consumerSampleId, consumerCode: r.consumerCode, reason: r.reason,
      })),
    });
  }
  return { contract: CONTRACT, results };
}

async function handle(req: Request): Promise<Response> {
  const config = configuration();
  const url = new URL(req.url);
  const route = url.pathname.slice(PREFIX.length);
  const clientId = await requireClient(config.db, req);

  if (route === "/samples/queue" && req.method === "GET") {
    await limited(req, "biolog-queue", clientId, 120);
    return json(await readQueue(config, clientId, url));
  }
  if (route === "/samples/receipts" && req.method === "POST") {
    await limited(req, "biolog-receipts", clientId, 120);
    return json(await writeReceipts(config, clientId, req));
  }
  return json({ contract: CONTRACT, code: "not_found", retryable: false }, 404);
}

export async function biologHandler(req: Request): Promise<Response> {
  try {
    return await handle(req);
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ contract: CONTRACT, code: error.code, retryable: error.status === 503 || error.status === 429 }, error.status);
    }
    console.error("[biolog-integration]", error instanceof Error ? error.message : "erro desconhecido");
    return json({ contract: CONTRACT, code: "internal_error", retryable: false }, 500);
  }
}
