/**
 * Leituras que a aba "Por ponto (SIA)" precisa fazer na nuvem antes de a planilha do
 * Diário de campo ser montada no aparelho: as amostras e as medições dos registros
 * e a coordenada planejada dos pontos. As regras da aba ficam em lib/point-collection-sheet.
 */

import { fetchBiologExportData } from "@/lib/biolog-export-client";
import type { FieldDiaryEntry } from "@/lib/field-diary";
import { readCampaignPlannedPoints, type CampaignPlannedPoint } from "@/lib/nearest-point";
import { POINT_SHEET_NAME, type PointSheetInput } from "@/lib/point-collection-sheet";

const PLANNED_POINTS_TIMEOUT_MS = 20000;

export type PointSheetData = { ok: true; input: PointSheetInput } | { ok: false; error: string };

/**
 * Amostras, medições e pontos planejados dos registros que vão para a planilha.
 * Sem as amostras a aba não sai (volume em branco enganaria quem lê); sem os pontos
 * planejados ela sai com a distância em branco.
 */
export async function fetchPointSheetData(entries: FieldDiaryEntry[]): Promise<PointSheetData> {
  const [data, plannedPoints] = await Promise.all([
    fetchBiologExportData(entries.map((entry) => entry.campaignName)),
    fetchPlannedPoints(),
  ]);

  if (!data.ok) {
    return { ok: false, error: data.error };
  }

  if (!data.available) {
    return { ok: false, error: "A nuvem ainda não tem as amostras por ponto." };
  }

  return { ok: true, input: { entries, samples: data.samples, readings: data.readings, plannedPoints } };
}

/** Coordenadas planejadas; lista vazia quando a pessoa não tem permissão ou a leitura falha. */
async function fetchPlannedPoints(): Promise<CampaignPlannedPoint[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PLANNED_POINTS_TIMEOUT_MS);

  try {
    const response = await fetch("/api/field-diary/planned-points", { cache: "no-store", signal: controller.signal });

    return response.ok ? readCampaignPlannedPoints(await response.json()) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Aviso que aparece na tela depois de a planilha do Diário de campo ser exportada. */
export function fieldDiaryExportMessage(input: {
  records: number;
  /** null = a aba por ponto ficou de fora; `error` diz por quê. */
  pointSheet: { uncheckedVolumes: number } | null;
  error?: string;
}) {
  const records = `${input.records} ${input.records === 1 ? "registro" : "registros"}`;

  if (!input.pointSheet) {
    const reason = (input.error ?? "").trim();

    return `Planilha exportada com ${records}, mas sem a aba "${POINT_SHEET_NAME}".${reason ? ` Motivo: ${reason}` : ""}`;
  }

  const unchecked = input.pointSheet.uncheckedVolumes;

  if (!unchecked) {
    return `Planilha exportada com ${records}.`;
  }

  return `Planilha exportada com ${records}. ${
    unchecked === 1
      ? `1 volume ainda não foi conferido pela equipe e aparece`
      : `${unchecked} volumes ainda não foram conferidos pela equipe e aparecem`
  } em âmbar na aba "${POINT_SHEET_NAME}".`;
}
