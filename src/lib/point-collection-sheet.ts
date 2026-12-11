/**
 * Aba "Por ponto (SIA)" da planilha do Diário de campo: uma linha por ponto coletado
 * (um registro de campo = um ponto num dia), com o que o laboratório precisa para
 * relacionar a coleta com o resultado: data, hora, coordenadas, distância ao ponto
 * planejado, volume de cada réplica e do branco, tempo de filtração, condição da água
 * e observações.
 *
 * Regras puras: recebe os registros, as amostras, as medições e os pontos planejados e
 * devolve as linhas. Nada aqui fala com rede, tela ou Excel.
 */

import { coordinateSourceLabels, distanceMeters, parseCoordinateSource } from "@/lib/collection-capture";
import { parseCoordinate } from "@/lib/coordinates";
import { effectiveExecutionStatus, type FieldDiaryEntry } from "@/lib/field-diary";
import type { FieldReading } from "@/lib/field-parameters";
import {
  VOLUME_NOT_CHECKED_LABEL,
  filtrationMinutes,
  numberToInput,
  sampleShortLabel,
  sortSamples,
  volumeCheckOf,
  type FieldSample,
} from "@/lib/field-samples";
import { convertQuantity, getSampleType } from "@/lib/field-standard";
import { plannedCoordinateFromList, type CampaignPlannedPoint } from "@/lib/nearest-point";
import {
  isOutsidePointRadius,
  normalizePointDistance,
  normalizeStoredPointRadius,
  pointChoiceLabel,
  pointDistanceJustification,
} from "@/lib/point-confirmation";
import { pointExecutionStatusLabels } from "@/lib/point-execution-status";
import { rainLast24hLabel, waterTurbidityLabel } from "@/lib/water-observation";

export const POINT_SHEET_NAME = "Por ponto (SIA)";

/** Quantas réplicas de água têm coluna própria; as seguintes vão em "Outras amostras". */
export const POINT_SHEET_REPLICA_COLUMNS = 5;

/** Parâmetro do catálogo que guarda a turbidez medida com aparelho (NTU). */
const TURBIDITY_PARAMETER_ID = "turbidity";

const replicaNumbers = Array.from({ length: POINT_SHEET_REPLICA_COLUMNS }, (_, index) => index + 1);

export type PointSheetColumn = { header: string; key: string; width: number };

export const POINT_SHEET_COLUMNS: PointSheetColumn[] = [
  { header: "Campanha", key: "campaign", width: 30 },
  { header: "Dia da campanha", key: "campaignDay", width: 10 },
  { header: "Data", key: "entryDate", width: 12 },
  { header: "Hora da coleta", key: "collectionTime", width: 10 },
  { header: "SIA", key: "sia", width: 12 },
  { header: "Local/ponto", key: "locationName", width: 30 },
  { header: "Município", key: "municipality", width: 20 },
  { header: "Equipe", key: "team", width: 24 },
  { header: "Situação do ponto", key: "executionStatus", width: 16 },
  { header: "Latitude", key: "latitude", width: 13 },
  { header: "Longitude", key: "longitude", width: 13 },
  { header: "Origem da coordenada", key: "coordinateSource", width: 24 },
  { header: "Precisão do GPS (m)", key: "gpsAccuracyM", width: 12 },
  { header: "Latitude planejada", key: "plannedLatitude", width: 13 },
  { header: "Longitude planejada", key: "plannedLongitude", width: 13 },
  { header: "Distância ao ponto planejado (m)", key: "plannedDistanceM", width: 16 },
  { header: "Raio do ponto (m)", key: "pointRadiusM", width: 12 },
  { header: "Fora do raio", key: "outsideRadius", width: 10 },
  { header: "Justificativa da distância", key: "pointDistanceReason", width: 36 },
  { header: "Ponto definido por", key: "pointChoice", width: 30 },
  { header: "Réplicas de água", key: "waterReplicas", width: 10 },
  ...replicaNumbers.map((n) => ({ header: `Volume filtrado R${n} (mL)`, key: `volumeR${n}`, width: 14 })),
  { header: "Volume filtrado do branco (mL)", key: "volumeBlank", width: 16 },
  { header: "Volume não conferido em", key: "volumeUnchecked", width: 24 },
  { header: "Outras amostras", key: "otherSamples", width: 32 },
  ...replicaNumbers.map((n) => ({ header: `Filtração R${n} (min)`, key: `filtrationR${n}`, width: 12 })),
  { header: "Filtração do branco (min)", key: "filtrationBlank", width: 14 },
  { header: "Turbidez visual", key: "waterTurbidity", width: 14 },
  { header: "Turbidez (NTU)", key: "turbidityNtu", width: 12 },
  { header: "Chuva nas últimas 24 h", key: "rainLast24h", width: 16 },
  { header: "Condições visuais da água", key: "waterVisualConditions", width: 36 },
  { header: "Clima", key: "weatherConditions", width: 18 },
  { header: "Observações das réplicas", key: "replicaNotes", width: 44 },
  { header: "Ocorrência", key: "occurrence", width: 36 },
  { header: "Resumo da equipe", key: "dailySummary", width: 44 },
  { header: "Fotos", key: "photos", width: 8 },
  { header: "Registro (ID)", key: "entryId", width: 38 },
];

export type PointSheetCell = string | number | null;

export type PointSheetRow = {
  cells: Record<string, PointSheetCell>;
  /** Colunas de volume desta linha em que a equipe não conferiu o volume (para destacar a célula). */
  uncheckedKeys: string[];
};

export type PointSheetInput = {
  entries: FieldDiaryEntry[];
  samples: FieldSample[];
  readings: FieldReading[];
  plannedPoints: CampaignPlannedPoint[];
};

/** Uma linha por registro de campo, na ordem em que os registros vieram. */
export function buildPointSheetRows(input: PointSheetInput): PointSheetRow[] {
  const samplesByEntry = groupByEntry(input.samples);
  const readingsByEntry = groupByEntry(input.readings);

  return input.entries.map((entry) =>
    buildRow(entry, sortSamples(samplesByEntry.get(entry.id) ?? []), readingsByEntry.get(entry.id) ?? [], input.plannedPoints),
  );
}

function buildRow(
  entry: FieldDiaryEntry,
  samples: FieldSample[],
  readings: FieldReading[],
  plannedPoints: CampaignPlannedPoint[],
): PointSheetRow {
  const latitude = parseCoordinate(entry.latitude, "latitude");
  const longitude = parseCoordinate(entry.longitude, "longitude");
  const position =
    latitude.status === "valid" && longitude.status === "valid"
      ? { latitude: latitude.value, longitude: longitude.value }
      : null;
  const planned = plannedCoordinateFromList(plannedPoints, entry);
  const source = position ? parseCoordinateSource(entry.coordinateSource) : null;
  // A distância que o registro guardou (medida quando a equipe definiu o ponto) vale mais
  // que a calculada agora: a coordenada planejada pode ter mudado depois. Registro de
  // antes da regra não tem a guardada; aí vai a calculada, sem raio.
  const storedDistanceM = normalizePointDistance(entry.plannedDistanceM);
  const storedRadiusM = storedDistanceM === null ? null : normalizeStoredPointRadius(entry.pointRadiusM);
  const occurrence = entry.hasOccurrence
    ? [entry.occurrenceType, entry.occurrenceDescription].map((text) => (text ?? "").trim()).filter(Boolean).join(" - ") || "Sim"
    : "";

  const cells: Record<string, PointSheetCell> = {
    campaign: entry.campaignName,
    campaignDay: entry.campaignDay,
    entryDate: formatDate(entry.entryDate),
    collectionTime: (entry.collectionTime ?? "").slice(0, 5),
    sia: entry.sia ?? "",
    locationName: entry.locationName,
    municipality: entry.municipality,
    team: teamOf(entry),
    executionStatus: pointExecutionStatusLabels[effectiveExecutionStatus(entry)],
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    coordinateSource: source ? coordinateSourceLabels[source] : "",
    gpsAccuracyM: source === "gps" && typeof entry.gpsAccuracyM === "number" ? entry.gpsAccuracyM : null,
    plannedLatitude: planned?.latitude ?? null,
    plannedLongitude: planned?.longitude ?? null,
    // Coordenada "planejada" é a do próprio ponto (o GPS falhou): não mede distância nenhuma.
    plannedDistanceM:
      storedDistanceM ?? (position && planned && source !== "planned" ? Math.round(distanceMeters(position, planned)) : null),
    pointRadiusM: storedRadiusM,
    outsideRadius: storedRadiusM === null ? "" : isOutsidePointRadius(entry) ? "Sim" : "Não",
    pointDistanceReason: pointDistanceJustification(entry),
    pointChoice: pointChoiceLabel(entry.pointChoice),
    waterReplicas: samples.filter((sample) => sample.sampleType === "water").length,
    volumeUnchecked: "",
    otherSamples: "",
    waterTurbidity: waterTurbidityLabel(entry.waterTurbidity),
    turbidityNtu: turbidityOf(readings),
    rainLast24h: rainLast24hLabel(entry.rainLast24h),
    waterVisualConditions: entry.waterVisualConditions.join("; "),
    weatherConditions: entry.weatherConditions ?? "",
    replicaNotes: samples
      .filter((sample) => sample.notes)
      .map((sample) => `${replicaLabel(sample)}: ${sample.notes}`)
      .join("; "),
    occurrence,
    dailySummary: entry.dailySummary,
    photos: entry.photos.length,
    entryId: entry.id,
  };

  for (const n of replicaNumbers) {
    cells[`volumeR${n}`] = null;
    cells[`filtrationR${n}`] = null;
  }
  cells.volumeBlank = null;
  cells.filtrationBlank = null;

  const uncheckedKeys: string[] = [];
  const uncheckedLabels: string[] = [];
  const others: string[] = [];

  for (const sample of samples) {
    const slot = slotOf(sample);
    const unchecked = volumeCheckOf(sample) === "nao_conferido";

    // Só a primeira amostra de cada número ocupa a coluna; repetida (não deveria existir) vai para "Outras".
    if (slot && cells[slot.volume] === null && cells[slot.filtration] === null) {
      cells[slot.volume] = millilitresOf(sample);
      cells[slot.filtration] = filtrationMinutes(sample);

      if (unchecked) {
        uncheckedKeys.push(slot.volume);
        uncheckedLabels.push(replicaLabel(sample));
      }
      continue;
    }

    others.push(describeOther(sample, unchecked));
  }

  cells.volumeUnchecked = uncheckedLabels.join(", ");
  cells.otherSamples = others.join("; ");

  return { cells, uncheckedKeys };
}

/** Coluna da amostra: R1 a R5 para a água, a do branco para o primeiro branco; o resto não tem coluna. */
function slotOf(sample: FieldSample): { volume: string; filtration: string } | null {
  if (sample.sampleType === "water" && sample.sequence >= 1 && sample.sequence <= POINT_SHEET_REPLICA_COLUMNS) {
    return { volume: `volumeR${sample.sequence}`, filtration: `filtrationR${sample.sequence}` };
  }

  if (sample.sampleType === "blank" && sample.sequence === 1) {
    return { volume: "volumeBlank", filtration: "filtrationBlank" };
  }

  return null;
}

/** "R2" para a água, "Branco" para o primeiro branco, e a sigla do código para as outras ("PL1", "BR2"). */
function replicaLabel(sample: Pick<FieldSample, "sampleType" | "sequence">) {
  if (sample.sampleType === "water") {
    return `R${sample.sequence}`;
  }

  return sample.sampleType === "blank" && sample.sequence === 1 ? "Branco" : sampleShortLabel(sample);
}

/** "R6: 250 mL (não conferido), 12 min de filtração" ou "PL1: 1000 L". */
function describeOther(sample: FieldSample, unchecked: boolean) {
  const unit = sample.quantityUnit || getSampleType(sample.sampleType).quantityUnit;
  const minutes = filtrationMinutes(sample);
  const quantity =
    sample.quantity === null
      ? "sem volume informado"
      : `${numberToInput(sample.quantity)} ${unit}${unchecked ? ` (${VOLUME_NOT_CHECKED_LABEL})` : ""}`;

  return `${replicaLabel(sample)}: ${quantity}${minutes === null ? "" : `, ${minutes} min de filtração`}`;
}

function millilitresOf(sample: FieldSample) {
  return convertQuantity(sample.quantity, sample.quantityUnit || "mL", "mL");
}

/** Turbidez medida com aparelho: a medição mais rasa do ponto (a da superfície). */
function turbidityOf(readings: FieldReading[]) {
  const measured = readings
    .filter((reading) => reading.parameterId === TURBIDITY_PARAMETER_ID && Number.isFinite(reading.value))
    .sort((a, b) => (a.depthM ?? 0) - (b.depthM ?? 0));

  return measured[0]?.value ?? null;
}

function teamOf(entry: FieldDiaryEntry) {
  const members = (entry.fieldTeamMembers ?? []).map((name) => name.trim()).filter(Boolean);

  return members.length ? members.join("; ") : (entry.fieldTeamName || entry.createdByName || "").trim();
}

function groupByEntry<Item extends { entryId: string }>(items: Item[]) {
  const byEntry = new Map<string, Item[]>();

  for (const item of items) {
    byEntry.set(item.entryId, [...(byEntry.get(item.entryId) ?? []), item]);
  }

  return byEntry;
}

/** AAAA-MM-DD vira DD/MM/AAAA. */
function formatDate(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));

  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value ?? "");
}
