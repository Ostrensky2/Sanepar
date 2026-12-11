import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../tape/canonical";
import {
  REVIEW_REASON_PREFIX, buildItem, parseReceipt, reviewReason, storedReceipt, unchangedSinceReceipt, type SourceRow,
} from "./protocol";

// Conexão Yva'e → Biolog: fila de amostras com contexto de campo e parâmetros
// ambientais, recibo conferido pelo hash, cursor assinado e cliente obrigatório.

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-auth", () => ({ createAuthAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/api-auth", () => ({ checkRateLimit: async () => ({ allowed: true, unavailable: false }) }));

import { biologHandler, decodeCursor, encodeCursor } from "./handler";

const SECRET = "x".repeat(40);
const CLIENT = { clientId: "biolog-gia", secretSha256: sha256("segredo-do-biolog"), active: true };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const basic = (user = "biolog-gia", pass = "segredo-do-biolog") => `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

function row(n: number, overrides: Partial<SourceRow> = {}): SourceRow {
  return {
    sample: {
      id: id(n), entry_id: "e1", sample_code: `YVA-0174-281126-1335-AG${n}`, project_code: "YVA",
      sample_type: n === 9 ? "blank" : "water", sequence: n, depth_m: 0, quantity: 200, quantity_unit: "mL",
      specification: null, conservation: "LONGMIRE", preservative: null, packaging: "Criobox", box_position: "A1",
      created_at: `2026-11-28T16:3${n}:00+00:00`,
    },
    entry: {
      id: "e1", campaign_id: "c4", campaign_name: "4ª Campanha - Primavera 2026", campaign_day: 3,
      entry_date: "2026-11-28", collection_time: "13:35", collection_started_at: "2026-11-28T16:30:00+00:00",
      location_name: "Represa do Iraí", sia: "0174", municipality: "Pinhais", latitude: -25.41, longitude: -49.11,
      coordinate_source: "gps", gps_accuracy_m: 4.2, execution_status: "executado", relocation_reason: null,
      field_team_name: "Equipe A", field_team_members: ["Rafaela", "Vilmar"], water_visual_conditions: ["turva"],
      weather_conditions: "nublado", point_accessibility: "fácil", has_occurrence: false, occurrence_type: null,
      occurrence_description: null, photos: [{ id: "f1", bucket: "photos", path: "c4/0174.jpg", caption: "Margem", fileName: "a.jpg", uploadedAt: "2026-11-28T16:40:00Z" }],
    },
    readings: [
      { id: "r1", parameter_id: "ph", label: "pH", catalog_unit: "", biolog_column: "pH", value: 7.1, unit: "", depth_m: 0, measured_time: "13:40", equipment: "Sonda" },
      { id: "r2", parameter_id: "dissolved_oxygen", label: "Oxigênio dissolvido", catalog_unit: "mg/L", biolog_column: "Oxigênio Dissolvido", value: 6.8, unit: "mg/L", depth_m: 0, measured_time: "13:40", equipment: "Sonda" },
      { id: "r3", parameter_id: "water_temperature", label: "Temperatura da água", catalog_unit: "°C", biolog_column: null, value: 21.4, unit: "°C", depth_m: 0, measured_time: "13:40", equipment: null },
    ],
    sourceUpdatedAt: "2026-11-28T16:45:00+00:00",
    handoff: null,
    ...overrides,
  };
}

function route(handlers: Record<string, (args: Record<string, unknown>) => unknown>) {
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === "biolog_client_read") return { data: args.p_client_id === CLIENT.clientId ? CLIENT : null, error: null };
    if (name === "biolog_audit_add") return { data: null, error: null };
    const handler = handlers[name];
    if (!handler) return { data: null, error: { message: `inesperado: ${name}` } };
    return { data: handler(args), error: null };
  });
}

const call = (path: string, init: RequestInit = {}) =>
  biologHandler(new Request(`https://yvae.test/api/integrations/biolog${path}`, {
    ...init, headers: { authorization: basic(), ...(init.headers as Record<string, string> | undefined) },
  }));

beforeEach(() => {
  vi.stubEnv("BIOLOG_INTEGRATION_ENABLED", "true");
  vi.stubEnv("BIOLOG_INTEGRATION_SECRET", SECRET);
  vi.stubEnv("APP_ORIGIN", "https://yvae.test");
  rpc.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("item do contrato yvae-biolog/1", () => {
  it("leva a amostra, as coordenadas, o horário e os parâmetros ambientais do ponto", () => {
    const item = buildItem(row(1));
    expect(item.sampleCode).toBe("YVA-0174-281126-1335-AG1");
    expect(item.payload.sample).toMatchObject({ category: "AMOSTRA", depthM: 0, quantity: 200, conservation: "LONGMIRE" });
    expect(item.payload.collection).toMatchObject({
      date: "2026-11-28", time: "13:35", latitude: -25.41, longitude: -49.11, coordinateSource: "gps", gpsAccuracyM: 4.2,
      point: { sia: "0174", name: "Represa do Iraí", municipality: "Pinhais" },
      team: { name: "Equipe A", members: ["Rafaela", "Vilmar"] },
    });
    expect(item.payload.parameters.map((p) => [p.label, p.value, p.unit])).toEqual([
      ["pH", 7.1, null], ["Oxigênio dissolvido", 6.8, "mg/L"], ["Temperatura da água", 21.4, "°C"],
    ]);
    expect(item.payload.photos).toEqual([{ bucket: "photos", path: "c4/0174.jpg", caption: "Margem", fileName: "a.jpg", uploadedAt: "2026-11-28T16:40:00Z" }]);
    expect(item.contentHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("usa o campo Equipe do registro quando não há equipe estruturada", () => {
    const plain = row(2);
    plain.entry = { ...plain.entry, field_team_name: null, field_team_members: null, created_by_name: "João e Rafaela" };
    expect(buildItem(plain).payload.collection.team).toEqual({ name: "João e Rafaela", members: [] });
  });

  it("leva o código manual do frasco, associado ao código da etiqueta", () => {
    const labelled = row(2);
    labelled.sample = { ...labelled.sample, manual_code: "174-R2" };

    expect(buildItem(labelled).payload.sample).toMatchObject({ code: "YVA-0174-281126-1335-AG2", manualCode: "174-R2" });
    expect(buildItem(labelled).sampleCode).toBe("YVA-0174-281126-1335-AG2");
    // Sem código manual (ou banco ainda sem a coluna) o campo vem nulo.
    expect(buildItem(row(2)).payload.sample.manualCode).toBeNull();
    expect(buildItem(labelled).contentHash).not.toBe(buildItem(row(2)).contentHash);
  });

  it("amostra sem os dados novos de rastreabilidade sai igual a antes: o hash das já entregues não muda", () => {
    // Hash calculado na versão 2.1.9, antes de o item ganhar os campos opcionais.
    const before = "4bf89cbfcf1a6801068aa6ca2a6c79a94a7c739b8bc3edfa4f48bce0552f2d17";
    expect(buildItem(row(1)).contentHash).toBe(before);

    // Banco já com as colunas novas, mas vazias nesta amostra: continua igual.
    const migrated = row(1);
    migrated.sample = { ...migrated.sample, manual_code: null, quantity_confirmed: null, filtration_start_time: null, filtration_end_time: null, notes: null };
    migrated.entry = {
      ...migrated.entry, water_turbidity: null, rain_last_24h: null,
      planned_distance_m: null, point_radius_m: null, point_choice: null, point_distance_reason: null,
    };
    const item = buildItem(migrated);

    expect(item.contentHash).toBe(before);
    for (const key of ["quantityConfirmed", "filtration", "notes"]) expect(item.payload.sample).not.toHaveProperty(key);
    for (const key of ["turbidityVisual", "rainLast24h", "pointCheck"]) expect(item.payload.collection).not.toHaveProperty(key);
  });

  it("leva a confirmação do ponto (distância, raio, modo e justificativa) só quando o registro tem a distância", () => {
    const inside = row(2);
    inside.entry = { ...inside.entry, planned_distance_m: 320, point_radius_m: 2000, point_choice: "sugestao_gps", point_distance_reason: null };
    expect(buildItem(inside).payload.collection.pointCheck).toEqual({
      plannedDistanceM: 320, radiusM: 2000, outsideRadius: false, choice: "sugestao_gps", justification: null,
    });
    expect(buildItem(inside).contentHash).not.toBe(buildItem(row(2)).contentHash);

    const outside = row(2);
    outside.entry = {
      ...outside.entry, planned_distance_m: 3400, point_radius_m: 2000, point_choice: "lista",
      point_distance_reason: "Acesso ao ponto planejado fechado",
    };
    expect(buildItem(outside).payload.collection.pointCheck).toEqual({
      plannedDistanceM: 3400, radiusM: 2000, outsideRadius: true, choice: "lista", justification: "Acesso ao ponto planejado fechado",
    });

    // Ponto realocado sem justificativa própria: vale o motivo da realocação.
    const relocated = row(2);
    relocated.entry = {
      ...relocated.entry, planned_distance_m: 3400, point_radius_m: 2000, point_choice: "lista",
      execution_status: "relocated", relocation_reason: "Ponte interditada",
    };
    expect(buildItem(relocated).payload.collection.pointCheck).toMatchObject({ outsideRadius: true, justification: "Ponte interditada" });

    // O modo de definir o ponto sozinho, sem a distância, não cria o bloco.
    const onlyChoice = row(2);
    onlyChoice.entry = { ...onlyChoice.entry, planned_distance_m: null, point_choice: "lista" };
    expect(buildItem(onlyChoice).payload.collection).not.toHaveProperty("pointCheck");
    expect(buildItem(onlyChoice).contentHash).toBe(buildItem(row(2)).contentHash);
  });

  it("leva o volume conferido, a filtração e a observação da réplica, e a turbidez e a chuva do ponto, quando preenchidos", () => {
    const filled = row(2);
    filled.sample = {
      ...filled.sample, quantity: 180, quantity_confirmed: true, filtration_start_time: "13:36", filtration_end_time: "13:55",
      notes: "Filtro entupiu aos 180 mL",
    };
    filled.entry = { ...filled.entry, water_turbidity: "muito_turva", rain_last_24h: "forte" };
    const item = buildItem(filled);

    expect(item.payload.sample).toMatchObject({
      quantity: 180, quantityConfirmed: true, filtration: { startTime: "13:36", endTime: "13:55" }, notes: "Filtro entupiu aos 180 mL",
    });
    expect(item.payload.collection).toMatchObject({ turbidityVisual: "muito_turva", rainLast24h: "forte" });
    expect(item.contentHash).not.toBe(buildItem(row(2)).contentHash);

    // Volume que ficou no valor sugerido vai marcado como não conferido; filtração só com o começo vai com o fim nulo.
    const unchecked = row(3);
    unchecked.sample = { ...unchecked.sample, quantity_confirmed: false, filtration_start_time: "13:40" };
    expect(buildItem(unchecked).payload.sample).toMatchObject({ quantityConfirmed: false, filtration: { startTime: "13:40", endTime: null } });
    expect(buildItem(unchecked).payload.sample).not.toHaveProperty("notes");
  });

  it("marca o branco como BRANCO e distingue profundidade 0 de não informada", () => {
    expect(buildItem(row(9)).payload.sample.category).toBe("BRANCO");
    const empty = row(2);
    empty.sample.depth_m = null;
    expect(buildItem(empty).payload.sample.depthM).toBeNull();
    expect(buildItem(row(2)).payload.sample.depthM).toBe(0);
  });

  it("muda o hash quando muda um parâmetro ambiental ou a hora, e não por campos que não vão no item", () => {
    const base = buildItem(row(1)).contentHash;
    const reading = row(1);
    reading.readings![0].value = 7.3;
    const time = row(1);
    time.entry!.collection_time = "13:50";
    const stamp = row(1, { sourceUpdatedAt: "2027-01-01T00:00:00Z" });
    expect(buildItem(reading).contentHash).not.toBe(base);
    expect(buildItem(time).contentHash).not.toBe(base);
    expect(buildItem(stamp).contentHash).toBe(base);
  });

  it("recusa recibo malformado e exige motivo para recusa e divergência", () => {
    const ok = { sourceId: id(1), contentHash: "a".repeat(64), state: "registrada", consumerCode: "YVA-0174-281126-1335-AG1" };
    expect(parseReceipt(ok)).toMatchObject({ state: "registrada", reason: null });
    expect(parseReceipt({ ...ok, state: "apagada" })).toBeNull();
    expect(parseReceipt({ ...ok, sourceId: "x" })).toBeNull();
    expect(parseReceipt({ ...ok, extra: 1 })).toBeNull();
    expect(parseReceipt({ ...ok, state: "recusada" })).toBeNull();
    expect(parseReceipt({ ...ok, state: "recusada", reason: "Campanha sem correspondente" })).not.toBeNull();
    expect(parseReceipt({ ...ok, state: "em_conferencia" })).toBeNull();
    expect(parseReceipt({ ...ok, state: "em_conferencia", reason: "Mesmo ponto e data da 0412" })).toMatchObject({ state: "em_conferencia" });
  });

  it("guarda 'em conferência' como recusa marcada, para a amostra continuar voltando na fila", () => {
    const base = { sourceId: id(1), contentHash: "a".repeat(64), consumerSampleId: null, consumerCode: null };
    const held = storedReceipt({ ...base, state: "em_conferencia", reason: "Mesmo SIA e data da amostra 0412 (id 98)" });
    expect(held).toMatchObject({ state: "recusada", reason: `${REVIEW_REASON_PREFIX}Mesmo SIA e data da amostra 0412 (id 98)` });
    // O Biolog que ainda manda "recusada" com o prefixo, ou já prefixa o motivo: nada muda.
    const prefixed = { ...base, state: "em_conferencia" as const, reason: "Em conferência no Biolog: data fora das fases" };
    expect(storedReceipt(prefixed).reason).toBe("Em conferência no Biolog: data fora das fases");
    expect(storedReceipt({ ...base, state: "registrada", reason: null })).toMatchObject({ state: "registrada", reason: null });
    // Cabe na coluna do motivo (até 500 caracteres) mesmo com o prefixo.
    expect(storedReceipt({ ...base, state: "em_conferencia", reason: "x".repeat(500) }).reason).toHaveLength(500);
  });

  it("reconhece a recusa marcada como conferência, e só ela", () => {
    expect(reviewReason("recusada", "Em conferência no Biolog: Campanha do Yva'e sem correspondente no Biolog")).toBe(
      "Campanha do Yva'e sem correspondente no Biolog",
    );
    expect(reviewReason("recusada", "em conferencia no biolog:   data fora das fases")).toBe("data fora das fases");
    expect(reviewReason("recusada", "Campanha sem correspondente")).toBeNull();
    expect(reviewReason("divergente", "Em conferência no Biolog: x")).toBeNull();
    expect(reviewReason("recusada", null)).toBeNull();
  });
});

describe("API", () => {
  it("fica desligada sem a variável de ambiente", async () => {
    vi.stubEnv("BIOLOG_INTEGRATION_ENABLED", "");
    const res = await call("/samples/queue");
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("integration_disabled");
  });

  it("exige o cliente registrado com o segredo certo", async () => {
    route({});
    const res = await biologHandler(new Request("https://yvae.test/api/integrations/biolog/samples/queue", {
      headers: { authorization: basic("biolog-gia", "errado") },
    }));
    expect(res.status).toBe(401);
  });

  it("entrega a fila e tira da fila o que já tem recibo do mesmo conteúdo", async () => {
    const same = row(2);
    same.handoff = {
      state: "registrada", contentHash: buildItem(row(2)).contentHash, consumerSampleId: "b-2", consumerCode: null,
      reason: null, firstReceiptAt: "2026-11-28T17:00:00Z", lastReceiptAt: "2026-11-28T17:00:00Z", checkedAt: null,
    };
    const checked = vi.fn();
    route({
      biolog_sample_queue: () => [row(1), same],
      biolog_handoff_checked: (args) => { checked(args.p_ids); return null; },
    });
    const res = await call("/samples/queue?limit=2");
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.contract).toBe("yvae-biolog/1");
    expect(body.items.map((item: { sourceId: string }) => item.sourceId)).toEqual([id(1)]);
    expect(checked).toHaveBeenCalledWith([id(2)]);
    expect(body.complete).toBe(false);
    expect(decodeCursor(SECRET, "biolog-gia", body.nextCursor)).toEqual({ createdAt: row(2).sample.created_at, id: id(2) });
  });

  it("devolve de novo a amostra recusada, mesmo sem mudança", async () => {
    const refused = row(3);
    refused.handoff = {
      state: "recusada", contentHash: buildItem(row(3)).contentHash, consumerSampleId: null, consumerCode: null,
      reason: "Campanha sem correspondente", firstReceiptAt: "2026-11-28T17:00:00Z", lastReceiptAt: "2026-11-28T17:00:00Z", checkedAt: null,
    };
    expect(unchangedSinceReceipt(buildItem(refused))).toBe(false);
  });

  it("recusa cursor adulterado ou de outro cliente", async () => {
    route({ biolog_sample_queue: () => [] });
    const forged = encodeCursor(SECRET, "outro-cliente", "2026-11-28T00:00:00Z", id(1));
    const res = await call(`/samples/queue?cursor=${forged}`);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("invalid_cursor");
  });

  it("aceita recibo do conteúdo atual e devolve stale quando a amostra mudou depois da leitura", async () => {
    const saved = vi.fn();
    route({
      biolog_sample_rows: () => [row(1), row(2)],
      biolog_sample_receipt: (args) => { saved(args.p_items); return 1; },
    });
    const res = await call("/samples/receipts", {
      method: "POST",
      body: JSON.stringify({
        receipts: [
          { sourceId: id(1), contentHash: buildItem(row(1)).contentHash, state: "registrada", consumerSampleId: "b-1", consumerCode: "YVA-0174-281126-1335-AG1" },
          { sourceId: id(2), contentHash: "f".repeat(64), state: "registrada" },
          { sourceId: id(7), contentHash: "e".repeat(64), state: "registrada" },
        ],
      }),
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.results).toEqual([
      { sourceId: id(1), outcome: "accepted" },
      { sourceId: id(2), outcome: "stale" },
      { sourceId: id(7), outcome: "unknown" },
    ]);
    expect(saved).toHaveBeenCalledWith([
      { sampleId: id(1), contentHash: buildItem(row(1)).contentHash, state: "registrada", consumerSampleId: "b-1", consumerCode: "YVA-0174-281126-1335-AG1", reason: null },
    ]);
  });

  it("aceita 'em_conferencia' e grava como recusa marcada, sem tirar a amostra da fila", async () => {
    const saved = vi.fn();
    route({
      biolog_sample_rows: () => [row(1)],
      biolog_sample_receipt: (args) => { saved(args.p_items); return 1; },
    });
    const res = await call("/samples/receipts", {
      method: "POST",
      body: JSON.stringify({
        receipts: [{
          sourceId: id(1), contentHash: buildItem(row(1)).contentHash, state: "em_conferencia",
          reason: "Já existe amostra do SIA 0174 em 28/11 (YVA-0174-281126-AG1, id 4410)",
        }],
      }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).results).toEqual([{ sourceId: id(1), outcome: "accepted" }]);
    expect(saved).toHaveBeenCalledWith([{
      sampleId: id(1), contentHash: buildItem(row(1)).contentHash, state: "recusada", consumerSampleId: null, consumerCode: null,
      reason: "Em conferência no Biolog: Já existe amostra do SIA 0174 em 28/11 (YVA-0174-281126-AG1, id 4410)",
    }]);
  });

  it("recusa lote com recibo inválido ou repetido sem gravar nada", async () => {
    const saved = vi.fn();
    route({ biolog_sample_rows: () => [row(1)], biolog_sample_receipt: () => { saved(); return 0; } });
    const receipt = { sourceId: id(1), contentHash: buildItem(row(1)).contentHash, state: "registrada" };
    const twice = await call("/samples/receipts", { method: "POST", body: JSON.stringify({ receipts: [receipt, receipt] }) });
    expect(twice.status).toBe(400);
    const bad = await call("/samples/receipts", { method: "POST", body: JSON.stringify({ receipts: [{ ...receipt, state: "x" }] }) });
    expect(bad.status).toBe(400);
    expect(saved).not.toHaveBeenCalled();
  });
});
