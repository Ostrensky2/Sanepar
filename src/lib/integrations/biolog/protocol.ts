import { digest } from "../tape/canonical";
import { isOutsidePointRadius, pointDistanceJustification } from "@/lib/point-confirmation";

/**
 * Contrato "yvae-biolog/1": como cada amostra de campo do Yva'e chega ao Biolog.
 *
 * Um item = uma amostra, com tudo o que antes era digitado no Biolog na entrada da
 * amostra: código da etiqueta, tipo, conservação, profundidade, volume, e o contexto
 * da coleta (campanha, ponto, data, hora, coordenadas, equipe, condições) com os
 * parâmetros ambientais medidos no ponto (pH, oxigênio dissolvido, temperatura...).
 * Funções puras: nada aqui consulta rede ou banco.
 *
 * Rastreabilidade por réplica (dezembro de 2026): o item ganhou campos OPCIONAIS, que só
 * aparecem quando a equipe preencheu (volume conferido, tempo de filtração e observação
 * da réplica; turbidez visual e chuva das últimas 24 h do ponto). Amostra sem esses dados
 * sai exatamente como saía: o código de conferência (hash) dela não muda.
 */

export const CONTRACT = "yvae-biolog/1";
export const CONSUMER = "biolog";
export const HASH_VERSION = "yvae-canonical-json/1";

export const RECEIPT_STATES = ["registrada", "divergente", "recusada", "recebida_no_laboratorio", "em_conferencia"] as const;
export type ReceiptState = (typeof RECEIPT_STATES)[number];
/** O que fica gravado: "em_conferencia" vira "recusada" com o motivo marcado (ver storedReceipt). */
export type StoredReceiptState = Exclude<ReceiptState, "em_conferencia">;

/**
 * "em_conferencia": o Biolog segurou a amostra para um coordenador ou a supervisora
 * conferir (possível duplicidade, campanha sem correspondente, data fora das fases...).
 * Fica gravada como "recusada" com o motivo começando por este prefixo: assim a amostra
 * continua voltando na fila, pode ser corrigida e retirada no Yva'e, e o banco não muda.
 * É também o que o Biolog manda para um Yva'e que ainda não conhece o estado novo.
 */
export const REVIEW_REASON_PREFIX = "Em conferência no Biolog: ";
const REVIEW_REASON = /^\s*em\s+confer[eê]ncia\s+no\s+biolog\s*:\s*/i;
const REASON_MAX = 500;

/** Motivo de uma recusa que na verdade é "aguardando conferência"; null quando é recusa de fato. */
export function reviewReason(state: string, reason: string | null | undefined): string | null {
  if (state !== "recusada" || !reason || !REVIEW_REASON.test(reason)) return null;
  return reason.replace(REVIEW_REASON, "").trim() || "sem motivo informado";
}

type Row = Record<string, unknown>;

/** Linha bruta devolvida pelas funções biolog_sample_queue / biolog_sample_rows. */
export type SourceRow = {
  sample: Row;
  entry: Row | null;
  readings: Row[] | null;
  sourceUpdatedAt: string | null;
  handoff: {
    state: StoredReceiptState;
    contentHash: string;
    consumerSampleId: string | null;
    consumerCode: string | null;
    reason: string | null;
    firstReceiptAt: string;
    lastReceiptAt: string;
    checkedAt: string | null;
  } | null;
};

export type SamplePayload = {
  sample: {
    code: string;
    projectCode: string;
    /** water, blank, plankton, soil, air, tissue (como no Yva'e). */
    type: string;
    /** BRANCO para o branco de campo; AMOSTRA para as demais. */
    category: "AMOSTRA" | "BRANCO";
    sequence: number;
    /** Metros; 0 = superfície; null = não informada. */
    depthM: number | null;
    quantity: number | null;
    quantityUnit: string;
    specification: string | null;
    conservation: string;
    /** Texto do conservante quando a conservação é "OUTRO". */
    preservative: string | null;
    packaging: string | null;
    boxPosition: string | null;
    /**
     * Código manual: o que a equipe escreveu à mão no frasco ou no filtro, associado ao
     * código da etiqueta. É um código alternativo da mesma amostra, nunca o definitivo.
     */
    manualCode: string | null;
    /**
     * Volume conferido pela equipe: true = conferiu no frasco ou digitou o volume; false =
     * ficou o valor que o app sugere (250 mL). Ausente = amostra gravada antes desta regra.
     */
    quantityConfirmed?: boolean;
    /** Filtração desta réplica, hora local HH:MM. Ausente = a equipe não anotou. */
    filtration?: { startTime: string | null; endTime: string | null };
    /** Observação da réplica (ex.: filtro entupiu). Ausente = sem observação. */
    notes?: string;
  };
  collection: {
    fieldRecordId: string;
    campaignId: string | null;
    campaignName: string | null;
    campaignDay: number | null;
    /** AAAA-MM-DD */
    date: string | null;
    /** HH:MM, hora da coleta no ponto. */
    time: string | null;
    /** Quando a equipe tocou "Iniciar coleta" (ISO), se tocou. */
    startedAt: string | null;
    point: { sia: string | null; name: string | null; municipality: string | null };
    latitude: number | null;
    longitude: number | null;
    /** De onde veio a coordenada (gps, planejada...). */
    coordinateSource: string | null;
    gpsAccuracyM: number | null;
    executionStatus: string | null;
    relocationReason: string | null;
    team: { name: string | null; members: string[] };
    waterConditions: string[];
    weather: string | null;
    accessibility: string | null;
    occurrence: { has: boolean | null; type: string | null; description: string | null };
    /** Turbidez visual da água no ponto: clara, pouco_turva, turva ou muito_turva. Ausente = não anotada. */
    turbidityVisual?: string;
    /** Chuva nas últimas 24 horas no ponto: nao, fraca, forte ou nao_sei. Ausente = não anotada. */
    rainLast24h?: string;
    /**
     * Confirmação do ponto. Ausente = o registro não tem a distância (anterior à regra,
     * importado de planilha ou ponto sem coordenada planejada).
     */
    pointCheck?: {
      /** Distância, em metros, entre a coordenada registrada e a planejada do ponto. */
      plannedDistanceM: number;
      /** Raio do ponto, em metros, que valia quando a distância foi medida. */
      radiusM: number | null;
      /** true = a coleta foi registrada fora do raio (já descontada a precisão do GPS). */
      outsideRadius: boolean;
      /** Como o ponto foi definido: sugestao_gps ou lista. */
      choice: string | null;
      /** Justificativa de quem coletou fora do raio. */
      justification: string | null;
    };
  };
  /** Parâmetros ambientais medidos no ponto (todas as profundidades). */
  parameters: Array<{
    parameterId: string;
    label: string | null;
    value: number | null;
    unit: string | null;
    depthM: number | null;
    measuredTime: string | null;
    equipment: string | null;
    /** Coluna correspondente na planilha antiga do Biolog, quando existe (ex.: pH). */
    biologColumn: string | null;
  }>;
  /** Fotos do ponto: só a referência; o arquivo não vai nesta versão. */
  photos: Array<{ bucket: string | null; path: string | null; caption: string | null; fileName: string | null; uploadedAt: string | null }>;
};

export type QueueItem = {
  sourceId: string;
  sampleCode: string;
  hashVersion: typeof HASH_VERSION;
  contentHash: string;
  sourceUpdatedAt: string | null;
  /** Último recibo deste destino, quando a amostra volta por ter mudado depois dele. */
  previousReceipt: { state: StoredReceiptState; contentHash: string; consumerCode: string | null; at: string } | null;
  payload: SamplePayload;
};

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const number = (value: unknown): number | null => {
  const parsed = typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? (Object.is(parsed, -0) ? 0 : parsed) : null;
};
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];

export function buildPayload(row: SourceRow): SamplePayload {
  const s = row.sample;
  const e = row.entry ?? {};
  const filtrationStart = text(s.filtration_start_time);
  const filtrationEnd = text(s.filtration_end_time);
  const notes = text(s.notes);
  const turbidityVisual = text(e.water_turbidity);
  const rainLast24h = text(e.rain_last_24h);
  const plannedDistanceM = number(e.planned_distance_m);
  const pointCheckEntry = {
    plannedDistanceM,
    pointRadiusM: number(e.point_radius_m),
    gpsAccuracyM: number(e.gps_accuracy_m),
    pointDistanceReason: text(e.point_distance_reason),
    executionStatus: text(e.execution_status),
    relocationReason: text(e.relocation_reason),
  };
  return {
    sample: {
      code: String(s.sample_code),
      projectCode: String(s.project_code),
      type: String(s.sample_type),
      category: s.sample_type === "blank" ? "BRANCO" : "AMOSTRA",
      sequence: number(s.sequence) ?? 0,
      depthM: number(s.depth_m),
      quantity: number(s.quantity),
      quantityUnit: String(s.quantity_unit ?? ""),
      specification: text(s.specification),
      conservation: String(s.conservation),
      preservative: text(s.preservative),
      packaging: text(s.packaging),
      boxPosition: text(s.box_position),
      manualCode: text(s.manual_code),
      // Os três seguintes só entram quando preenchidos (ver o comentário do contrato, no topo).
      ...(typeof s.quantity_confirmed === "boolean" ? { quantityConfirmed: s.quantity_confirmed } : {}),
      ...(filtrationStart || filtrationEnd ? { filtration: { startTime: filtrationStart, endTime: filtrationEnd } } : {}),
      ...(notes ? { notes } : {}),
    },
    collection: {
      fieldRecordId: String(s.entry_id),
      campaignId: text(e.campaign_id),
      campaignName: text(e.campaign_name),
      campaignDay: number(e.campaign_day),
      date: text(e.entry_date)?.slice(0, 10) ?? null,
      time: text(e.collection_time)?.slice(0, 5) ?? null,
      startedAt: text(e.collection_started_at),
      point: { sia: text(e.sia), name: text(e.location_name), municipality: text(e.municipality) },
      latitude: number(e.latitude),
      longitude: number(e.longitude),
      coordinateSource: text(e.coordinate_source),
      gpsAccuracyM: number(e.gps_accuracy_m),
      executionStatus: text(e.execution_status),
      relocationReason: text(e.relocation_reason),
      // O campo "Equipe" do registro de campo grava em created_by_name; a equipe estruturada quase nunca vem.
      team: { name: text(e.field_team_name) ?? text(e.created_by_name), members: strings(e.field_team_members) },
      waterConditions: strings(e.water_visual_conditions),
      weather: text(e.weather_conditions),
      accessibility: text(e.point_accessibility),
      occurrence: {
        has: typeof e.has_occurrence === "boolean" ? e.has_occurrence : null,
        type: text(e.occurrence_type),
        description: text(e.occurrence_description),
      },
      ...(turbidityVisual ? { turbidityVisual } : {}),
      ...(rainLast24h ? { rainLast24h } : {}),
      ...(plannedDistanceM !== null
        ? {
            pointCheck: {
              plannedDistanceM,
              radiusM: pointCheckEntry.pointRadiusM,
              outsideRadius: isOutsidePointRadius(pointCheckEntry),
              choice: text(e.point_choice),
              justification: pointDistanceJustification(pointCheckEntry) || null,
            },
          }
        : {}),
    },
    parameters: rows(row.readings).map((reading) => ({
      parameterId: String(reading.parameter_id),
      label: text(reading.label),
      value: number(reading.value),
      unit: text(reading.unit) ?? text(reading.catalog_unit),
      depthM: number(reading.depth_m),
      measuredTime: text(reading.measured_time),
      equipment: text(reading.equipment),
      biologColumn: text(reading.biolog_column),
    })),
    photos: rows(e.photos).map((photo) => ({
      bucket: text(photo.bucket),
      path: text(photo.path),
      caption: text(photo.caption),
      fileName: text(photo.fileName),
      uploadedAt: text(photo.uploadedAt),
    })),
  };
}

export function buildItem(row: SourceRow): QueueItem {
  const payload = buildPayload(row);
  const handoff = row.handoff;
  return {
    sourceId: String(row.sample.id),
    sampleCode: payload.sample.code,
    hashVersion: HASH_VERSION,
    contentHash: digest(payload),
    sourceUpdatedAt: row.sourceUpdatedAt,
    previousReceipt: handoff
      ? { state: handoff.state, contentHash: handoff.contentHash, consumerCode: handoff.consumerCode, at: handoff.lastReceiptAt }
      : null,
    payload,
  };
}

/** Já tem recibo (que não seja recusa) deste conteúdo exato: não precisa voltar para a fila. */
export const unchangedSinceReceipt = (item: QueueItem) =>
  Boolean(item.previousReceipt && item.previousReceipt.state !== "recusada" && item.previousReceipt.contentHash === item.contentHash);

export type ReceiptInput = {
  sourceId: string;
  contentHash: string;
  state: ReceiptState;
  consumerSampleId: string | null;
  consumerCode: string | null;
  reason: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const optional = (value: unknown, max: number): string | null | undefined => {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.length <= max ? value : undefined;
};

/** Como o recibo fica gravado no Yva'e (ver REVIEW_REASON_PREFIX). */
export function storedReceipt(receipt: ReceiptInput): Omit<ReceiptInput, "state"> & { state: StoredReceiptState } {
  if (receipt.state !== "em_conferencia") return { ...receipt, state: receipt.state };
  const reason = REVIEW_REASON.test(receipt.reason ?? "") ? receipt.reason ?? "" : `${REVIEW_REASON_PREFIX}${receipt.reason ?? ""}`;
  return { ...receipt, state: "recusada", reason: reason.slice(0, REASON_MAX) };
}

/** Valida um recibo enviado pelo Biolog; null = inválido. */
export function parseReceipt(raw: unknown): ReceiptInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Row;
  const allowed = ["sourceId", "contentHash", "state", "consumerSampleId", "consumerCode", "reason"];
  if (Object.keys(r).some((key) => !allowed.includes(key))) return null;
  const consumerSampleId = optional(r.consumerSampleId, 120);
  const consumerCode = optional(r.consumerCode, 120);
  const reason = optional(r.reason, REASON_MAX);
  if (typeof r.sourceId !== "string" || !UUID.test(r.sourceId)) return null;
  if (typeof r.contentHash !== "string" || !/^[a-f0-9]{64}$/.test(r.contentHash)) return null;
  if (!RECEIPT_STATES.includes(r.state as ReceiptState)) return null;
  if (consumerSampleId === undefined || consumerCode === undefined || reason === undefined) return null;
  if ((r.state === "recusada" || r.state === "divergente" || r.state === "em_conferencia") && !reason) return null;
  return { sourceId: r.sourceId, contentHash: r.contentHash, state: r.state as ReceiptState, consumerSampleId, consumerCode, reason };
}
