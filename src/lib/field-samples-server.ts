import "server-only";

import { sortSamples, traceFieldsOf, type BiologStatus, type FieldSample } from "@/lib/field-samples";
import { conservationTypes, isSampleTypeId, parseSampleCode } from "@/lib/field-standard";
import { reviewReason } from "@/lib/integrations/biolog/protocol";

/**
 * Amostras do ponto no banco (tabela field_diary_samples), usadas pela rota das
 * amostras e pela exportação para o Biolog.
 */

export const SAMPLES_TABLE = "field_diary_samples";

type DatabaseError = { code?: string; message?: string };

export type SampleRow = {
  id: string;
  entry_id: string;
  sample_code: string;
  project_code: string;
  sample_type: string;
  sequence: number;
  depth_m: number | string | null;
  quantity: number | string | null;
  quantity_unit: string;
  specification: string | null;
  conservation: string;
  /** Só existe depois da migration 20261112120000 (preservante). */
  preservative?: string | null;
  packaging: string | null;
  box_position: string | null;
  /** Só existe depois da migration 20261129150000 (código manual do frasco). */
  manual_code?: string | null;
  /** As quatro seguintes só existem depois da migration 20261211120000 (rastreabilidade por réplica). */
  quantity_confirmed?: boolean | null;
  filtration_start_time?: string | null;
  filtration_end_time?: string | null;
  notes?: string | null;
  /** Só existe depois da migration 20261111150000 (marca de exportação). */
  exported_at?: string | null;
};

export function samplesFromRows(rows: SampleRow[]): FieldSample[] {
  const samples: FieldSample[] = [];

  for (const row of rows) {
    const conservation = conservationTypes.find((item) => item.value === row.conservation)?.value;

    // Linha fora do padrão (não deveria existir: o banco confere): fica de fora
    // em vez de derrubar a tela.
    if (!isSampleTypeId(row.sample_type) || !conservation || !parseSampleCode(row.sample_code)) {
      continue;
    }

    samples.push({
      id: row.id,
      entryId: row.entry_id,
      code: row.sample_code,
      projectCode: row.project_code,
      sampleType: row.sample_type,
      sequence: Number(row.sequence),
      depthM: toNumber(row.depth_m),
      quantity: toNumber(row.quantity),
      quantityUnit: row.quantity_unit,
      specification: row.specification ?? "",
      conservation,
      preservative: row.preservative ?? "",
      packaging: row.packaging ?? "",
      boxPosition: row.box_position ?? "",
      manualCode: row.manual_code ?? "",
      ...sampleTraceFromRow(row),
      exportedAt: row.exported_at || null,
    });
  }

  return sortSamples(samples);
}

/** Volume conferido, filtração e observação como estão gravados na linha. */
export function sampleTraceFromRow(row: Pick<SampleRow, (typeof SAMPLE_TRACE_COLUMNS)[number]>) {
  return traceFieldsOf({
    quantityConfirmed: row.quantity_confirmed,
    filtrationStartTime: row.filtration_start_time,
    filtrationEndTime: row.filtration_end_time,
    notes: row.notes,
  });
}

export const SAMPLE_TRACE_COLUMNS = ["quantity_confirmed", "filtration_start_time", "filtration_end_time", "notes"] as const;

/** PGRST205: tabela fora do cache de esquema do PostgREST; 42P01: tabela inexistente. */
export function isMissingSamplesTable(error: DatabaseError) {
  return error.code === "PGRST205" || error.code === "42P01";
}

/**
 * PGRST204: coluna fora do cache de esquema do PostgREST; 42703: coluna inexistente.
 * É o que o banco responde enquanto a marca de exportação não foi criada.
 */
export function isMissingExportedColumn(error: DatabaseError) {
  return (error.code === "PGRST204" || error.code === "42703") && /exported_at/.test(error.message ?? "");
}

/** O mesmo, enquanto a coluna do código manual do frasco não foi criada (migration 20261129150000). */
export function isMissingManualCodeColumn(error: DatabaseError) {
  return (error.code === "PGRST204" || error.code === "42703") && /manual_code/.test(error.message ?? "");
}

/** O mesmo, enquanto as colunas da rastreabilidade por réplica não foram criadas (migration 20261211120000). */
export function isMissingSampleTraceColumn(error: DatabaseError) {
  return (
    (error.code === "PGRST204" || error.code === "42703") &&
    SAMPLE_TRACE_COLUMNS.some((column) => (error.message ?? "").includes(column))
  );
}

function toNumber(value: number | string | null) {
  if (value === null || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type HandoffRow = {
  sampleId: string;
  state: Exclude<BiologStatus["state"], "em_conferencia">;
  consumerCode: string | null;
  reason: string | null;
  lastReceiptAt: string;
  changedSinceReceipt: boolean;
};

type RpcClient = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: DatabaseError | null }>;
};

/**
 * Situação no Biolog das amostras destes registros (conexão yvae-biolog/1).
 * null = não deu para consultar (banco sem a migration 20261129120000, por exemplo).
 */
export async function readBiologStatus(supabase: RpcClient, entryIds: string[]): Promise<Map<string, BiologStatus> | null> {
  if (!entryIds.length) return new Map();
  let data: unknown;
  try {
    const result = await supabase.rpc("biolog_handoffs_for_entries", { p_consumer: "biolog", p_entry_ids: entryIds });
    if (result.error) return null;
    data = result.data;
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const statuses = new Map<string, BiologStatus>();
  for (const row of data as HandoffRow[]) statuses.set(row.sampleId, biologStatusFromHandoff(row));
  return statuses;
}

/** Recibo gravado → situação na tela. A recusa marcada "Em conferência no Biolog" vira "em_conferencia". */
export function biologStatusFromHandoff(row: Omit<HandoffRow, "sampleId">): BiologStatus {
  const review = reviewReason(row.state, row.reason);
  return {
    state: review ? "em_conferencia" : row.state,
    at: row.lastReceiptAt,
    consumerCode: row.consumerCode ?? null,
    reason: review ?? row.reason ?? null,
    changedSinceReceipt: Boolean(row.changedSinceReceipt),
  };
}

export function withBiologStatus(samples: FieldSample[], statuses: Map<string, BiologStatus> | null): FieldSample[] {
  if (!statuses?.size) return samples;
  return samples.map((sample) => ({ ...sample, biolog: statuses.get(sample.id) ?? null }));
}
