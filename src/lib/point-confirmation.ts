/**
 * Confirmação do ponto de coleta (dezembro de 2026).
 *
 * O GPS só sugere o ponto planejado mais próximo; quem define o ponto é a pessoa,
 * confirmando a sugestão ou escolhendo outro na lista. Cada ponto tem um raio (2 km
 * por padrão, com exceção por ponto nos padrões de coleta da campanha): dentro dele o
 * app sugere o ponto; coleta registrada fora dele só é salva com justificativa.
 *
 * O registro guarda a distância entre a coordenada registrada e a planejada, o raio
 * que valia na hora, como o ponto foi definido e a justificativa. A posição real e a
 * precisão do GPS já ficam em latitude, longitude e gpsAccuracyM.
 *
 * Nada aqui fala com rede ou tela: são só as regras.
 */

import { distanceMeters, formatDistance, normalizeGpsAccuracy, parseCoordinateSource, type GeoPoint } from "@/lib/collection-capture";
import { parseCoordinate } from "@/lib/coordinates";
import { siaMatchKey } from "@/lib/planned-coordinate";
import { parsePointExecutionStatus } from "@/lib/point-execution-status";

/** Raio padrão de cada ponto, em metros. */
export const POINT_RADIUS_DEFAULT_M = 2000;
export const POINT_RADIUS_MIN_M = 50;
export const POINT_RADIUS_MAX_M = 50000;
/** Quantos pontos podem ter raio próprio numa campanha. */
export const MAX_POINT_RADIUS_EXCEPTIONS = 300;
export const POINT_DISTANCE_REASON_MAX_LENGTH = 500;
/** Maior distância que o registro guarda (meia volta na Terra, com folga). */
const POINT_DISTANCE_MAX_M = 21000000;

export type PointRadiusException = { sia: string; radiusM: number };

/** A parte dos padrões de coleta da campanha que trata do raio dos pontos. */
export type PointRadiusSettings = {
  /** Raio que vale para todo ponto sem exceção, em metros. */
  pointRadiusM: number;
  /** Pontos com raio próprio. */
  pointRadiusExceptions: PointRadiusException[];
};

/** Raio em metros inteiros, dentro dos limites; fora deles ou vazio, o valor de reserva. */
export function normalizePointRadius(value: unknown, fallback = POINT_RADIUS_DEFAULT_M) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const radius = Math.round(Number(value));

  return Number.isFinite(radius) && radius >= POINT_RADIUS_MIN_M && radius <= POINT_RADIUS_MAX_M ? radius : fallback;
}

/** Lista de exceções sem lixo e sem ponto repetido (vale a primeira de cada SIA). */
export function normalizePointRadiusExceptions(value: unknown): PointRadiusException[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const exceptions: PointRadiusException[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const raw = item as Record<string, unknown>;
    const sia = String(raw.sia ?? "").trim().slice(0, 40);
    const key = siaMatchKey(sia);
    const radiusM = normalizePointRadius(raw.radiusM, 0);

    if (!key || !radiusM || seen.has(key)) {
      continue;
    }

    seen.add(key);
    exceptions.push({ sia, radiusM });
  }

  return exceptions.slice(0, MAX_POINT_RADIUS_EXCEPTIONS);
}

/** O raio que vale para o ponto: o da exceção dele ou o da campanha. */
export function radiusForPoint(settings: Partial<PointRadiusSettings> | null | undefined, sia: unknown) {
  const key = siaMatchKey(typeof sia === "string" ? sia : String(sia ?? ""));
  const exception = key
    ? (settings?.pointRadiusExceptions ?? []).find((item) => siaMatchKey(item.sia) === key)
    : undefined;

  return exception ? normalizePointRadius(exception.radiusM) : normalizePointRadius(settings?.pointRadiusM);
}

/** Como o ponto do registro foi definido. */
export const pointChoices = ["sugestao_gps", "lista"] as const;
export type PointChoice = (typeof pointChoices)[number];

export const pointChoiceLabels: Record<PointChoice, string> = {
  sugestao_gps: "Sugestão do GPS confirmada pela equipe",
  lista: "Escolhido na lista pela equipe",
};

export function parsePointChoice(value: unknown): PointChoice | null {
  return pointChoices.includes(value as PointChoice) ? (value as PointChoice) : null;
}

export function pointChoiceLabel(value: unknown) {
  const choice = parsePointChoice(value);

  return choice ? pointChoiceLabels[choice] : "";
}

/** Distância em metros inteiros; null quando ausente ou absurda. */
export function normalizePointDistance(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const distance = Math.round(Number(value));

  return Number.isFinite(distance) && distance >= 0 && distance <= POINT_DISTANCE_MAX_M ? distance : null;
}

/** Raio gravado no registro: metros inteiros dentro dos limites, ou null. */
export function normalizeStoredPointRadius(value: unknown): number | null {
  return normalizePointRadius(value, 0) || null;
}

export function cleanPointDistanceReason(value: unknown) {
  return String(value ?? "").trim().slice(0, POINT_DISTANCE_REASON_MAX_LENGTH);
}

export type PointCheckFields = {
  /** Distância, em metros, entre a coordenada registrada e a planejada do ponto. */
  plannedDistanceM: number | null;
  /** Raio que valia para o ponto quando a distância foi calculada, em metros. */
  pointRadiusM: number | null;
};

/**
 * Distância e raio a gravar no registro. Só há distância quando a coordenada do
 * registro diz onde a pessoa estava (GPS ou digitada) e o ponto tem coordenada
 * planejada. Coordenada "planejada" é a do próprio ponto: não mede nada.
 */
export function measurePointDistance(input: {
  latitude?: unknown;
  longitude?: unknown;
  coordinateSource?: unknown;
  planned: GeoPoint | null;
  radiusM: number;
}): PointCheckFields {
  const latitude = parseCoordinate(input.latitude, "latitude");
  const longitude = parseCoordinate(input.longitude, "longitude");

  if (
    !input.planned ||
    latitude.status !== "valid" ||
    longitude.status !== "valid" ||
    parseCoordinateSource(input.coordinateSource) === "planned"
  ) {
    return { plannedDistanceM: null, pointRadiusM: null };
  }

  return {
    plannedDistanceM: normalizePointDistance(
      distanceMeters({ latitude: latitude.value, longitude: longitude.value }, input.planned),
    ),
    pointRadiusM: normalizePointRadius(input.radiusM),
  };
}

type PointCheckInput = {
  plannedDistanceM?: unknown;
  pointRadiusM?: unknown;
  gpsAccuracyM?: unknown;
};

/**
 * A coleta foi registrada fora do raio do ponto? A incerteza do GPS conta a favor:
 * só está fora quem está longe mesmo no melhor caso. Sem distância ou sem raio
 * (registro antigo, ponto sem coordenada planejada), não há o que cobrar.
 */
export function isOutsidePointRadius(entry: PointCheckInput) {
  const distanceM = normalizePointDistance(entry.plannedDistanceM);
  const radiusM = normalizeStoredPointRadius(entry.pointRadiusM);

  if (distanceM === null || radiusM === null) {
    return false;
  }

  return distanceM - (normalizeGpsAccuracy(entry.gpsAccuracyM) ?? 0) > radiusM;
}

type PointJustificationInput = PointCheckInput & {
  pointDistanceReason?: unknown;
  executionStatus?: unknown;
  relocationReason?: unknown;
};

/** O motivo da realocação, quando o ponto está marcado como realocado: já explica a distância. */
function relocationReasonOf(entry: PointJustificationInput) {
  return parsePointExecutionStatus(entry.executionStatus) === "relocated" ? String(entry.relocationReason ?? "").trim() : "";
}

/** A justificativa que vale para a distância: a própria ou, em ponto realocado, o motivo da realocação. */
export function pointDistanceJustification(entry: PointJustificationInput) {
  return isOutsidePointRadius(entry) ? cleanPointDistanceReason(entry.pointDistanceReason) || relocationReasonOf(entry) : "";
}

/** Erro em português quando a coleta está fora do raio e ninguém explicou; null quando está tudo certo. */
export function pointDistanceReasonError(entry: PointJustificationInput): string | null {
  if (String(entry.pointDistanceReason ?? "").trim().length > POINT_DISTANCE_REASON_MAX_LENGTH) {
    return `A justificativa da distância deve ter até ${POINT_DISTANCE_REASON_MAX_LENGTH} caracteres.`;
  }

  if (!isOutsidePointRadius(entry) || pointDistanceJustification(entry)) {
    return null;
  }

  return (
    `A coleta está a ${formatDistance(Number(entry.plannedDistanceM))} do ponto planejado, fora do raio de ` +
    `${formatDistance(Number(entry.pointRadiusM))} deste ponto. Escreva a justificativa da distância ou escolha outro ponto.`
  );
}

/** "A 320 m do ponto planejado (raio de 2,0 km)"; vazio quando o registro não tem a distância. */
export function describePointDistance(entry: PointCheckInput) {
  const distanceM = normalizePointDistance(entry.plannedDistanceM);
  const radiusM = normalizeStoredPointRadius(entry.pointRadiusM);

  if (distanceM === null) {
    return "";
  }

  if (radiusM === null) {
    return `A ${formatDistance(distanceM)} do ponto planejado`;
  }

  return isOutsidePointRadius(entry)
    ? `A ${formatDistance(distanceM)} do ponto planejado, fora do raio de ${formatDistance(radiusM)}`
    : `A ${formatDistance(distanceM)} do ponto planejado (raio de ${formatDistance(radiusM)})`;
}

/** Colunas do banco, sempre coerentes: a justificativa só é gravada com a coleta fora do raio. */
export function pointCheckColumns(entry: PointJustificationInput & { pointChoice?: unknown }) {
  const distanceM = normalizePointDistance(entry.plannedDistanceM);
  const radiusM = distanceM === null ? null : normalizeStoredPointRadius(entry.pointRadiusM);

  return {
    planned_distance_m: distanceM,
    point_radius_m: radiusM,
    point_choice: parsePointChoice(entry.pointChoice),
    point_distance_reason:
      (isOutsidePointRadius({ ...entry, plannedDistanceM: distanceM, pointRadiusM: radiusM })
        ? cleanPointDistanceReason(entry.pointDistanceReason)
        : "") || null,
  };
}

export const POINT_CHECK_COLUMNS = [
  "planned_distance_m",
  "point_radius_m",
  "point_choice",
  "point_distance_reason",
] as const;

/** Nomes dos campos no registro (o que o aparelho manda). */
export const POINT_CHECK_KEYS = ["plannedDistanceM", "pointRadiusM", "pointChoice", "pointDistanceReason"] as const;
