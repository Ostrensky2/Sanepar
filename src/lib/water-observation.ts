/**
 * Condição da água no ponto, anotada uma vez por ponto (vale para todas as réplicas):
 * turbidez visual numa escala de quatro níveis e chuva nas últimas 24 horas.
 *
 * Servem para relacionar o que a equipe viu no campo com o volume filtrado em cada
 * réplica e com a inibição de PCR no laboratório. A turbidez medida em aparelho (NTU)
 * é um parâmetro medido ("Turbidez", em lib/field-standard), não fica aqui.
 *
 * Gravados como código (sem acento), para o banco conferir e os outros sistemas lerem.
 */

export const waterTurbidityLevels = ["clara", "pouco_turva", "turva", "muito_turva"] as const;
export type WaterTurbidity = (typeof waterTurbidityLevels)[number];

export const waterTurbidityLabels: Record<WaterTurbidity, string> = {
  clara: "Clara",
  pouco_turva: "Pouco turva",
  turva: "Turva",
  muito_turva: "Muito turva",
};

export const rainLast24hOptions = ["nao", "fraca", "forte", "nao_sei"] as const;
export type RainLast24h = (typeof rainLast24hOptions)[number];

export const rainLast24hLabels: Record<RainLast24h, string> = {
  nao: "Não choveu",
  fraca: "Chuva fraca",
  forte: "Chuva forte",
  nao_sei: "Não sei",
};

function comparable(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[\s-]+/g, "_");
}

/** Aceita o código ("pouco_turva") ou o rótulo ("Pouco turva"). null = vazio ou desconhecido. */
export function parseWaterTurbidity(value: unknown): WaterTurbidity | null {
  const key = comparable(value);

  if (!key) {
    return null;
  }

  return (
    waterTurbidityLevels.find((level) => level === key) ??
    waterTurbidityLevels.find((level) => comparable(waterTurbidityLabels[level]) === key) ??
    null
  );
}

/** Aceita o código ("nao_sei") ou o rótulo ("Não sei"). null = vazio ou desconhecido. */
export function parseRainLast24h(value: unknown): RainLast24h | null {
  const key = comparable(value);

  if (!key) {
    return null;
  }

  return (
    rainLast24hOptions.find((option) => option === key) ??
    rainLast24hOptions.find((option) => comparable(rainLast24hLabels[option]) === key) ??
    null
  );
}

/** "Turva", para telas e planilhas; vazio quando não foi anotada. */
export function waterTurbidityLabel(value: unknown) {
  const level = parseWaterTurbidity(value);

  return level ? waterTurbidityLabels[level] : "";
}

/** "Chuva fraca", para telas e planilhas; vazio quando não foi anotada. */
export function rainLast24hLabel(value: unknown) {
  const option = parseRainLast24h(value);

  return option ? rainLast24hLabels[option] : "";
}

/** Colunas do banco: o código, ou null quando não foi anotado. */
export function waterObservationColumns(entry: { waterTurbidity?: unknown; rainLast24h?: unknown }) {
  return {
    water_turbidity: parseWaterTurbidity(entry.waterTurbidity),
    rain_last_24h: parseRainLast24h(entry.rainLast24h),
  };
}

export const WATER_OBSERVATION_COLUMNS = ["water_turbidity", "rain_last_24h"] as const;
