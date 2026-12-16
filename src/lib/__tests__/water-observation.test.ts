import { describe, expect, it } from "vitest";
import { dedupeFieldDiaryEntries, normalizeFieldDiaryEntry, type FieldDiaryEntry } from "@/lib/field-diary";
import {
  parseRainLast24h,
  parseWaterTurbidity,
  rainLast24hLabel,
  rainLast24hLabels,
  rainLast24hOptions,
  waterObservationColumns,
  waterTurbidityLabel,
  waterTurbidityLabels,
  waterTurbidityLevels,
} from "@/lib/water-observation";

// Condição da água no ponto: turbidez a olho (4 níveis) e chuva nas últimas 24 horas.

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: "6f1f8d1e-2b7a-4a43-9a51-0d6c1f0f5a11",
    campaignId: "c4",
    campaignName: "4ª Campanha",
    campaignDay: 1,
    entryDate: "2026-11-07",
    collectionTime: "09:05",
    locationName: "Rio A",
    sia: "0136",
    municipality: "Curitiba",
    activities: ["Coleta de eDNA"],
    waterVisualConditions: [],
    dailySummary: "Coleta concluída.",
    status: "Enviado",
    createdAt: "2026-11-07T12:00:00.000Z",
    updatedAt: "2026-11-07T12:00:00.000Z",
    photos: [],
    ...overrides,
  };
}

describe("turbidez visual e chuva nas últimas 24 horas", () => {
  it("são quatro níveis de turbidez e quatro respostas de chuva, com nome em português", () => {
    expect(waterTurbidityLevels.map((level) => waterTurbidityLabels[level])).toEqual(["Clara", "Pouco turva", "Turva", "Muito turva"]);
    expect(rainLast24hOptions.map((option) => rainLast24hLabels[option])).toEqual(["Não choveu", "Chuva fraca", "Chuva forte", "Não sei"]);
  });

  it("lê o código ou o nome, sem diferenciar acento e maiúscula, e recusa o resto", () => {
    expect(parseWaterTurbidity("muito_turva")).toBe("muito_turva");
    expect(parseWaterTurbidity("Muito Turva")).toBe("muito_turva");
    expect(parseWaterTurbidity(" clara ")).toBe("clara");
    expect(parseWaterTurbidity("barrenta")).toBeNull();
    expect(parseWaterTurbidity("")).toBeNull();
    expect(parseWaterTurbidity(null)).toBeNull();

    expect(parseRainLast24h("nao")).toBe("nao");
    expect(parseRainLast24h("Não choveu")).toBe("nao");
    expect(parseRainLast24h("NAO SEI")).toBe("nao_sei");
    expect(parseRainLast24h("sim")).toBeNull();

    expect(waterTurbidityLabel("pouco_turva")).toBe("Pouco turva");
    expect(waterTurbidityLabel("")).toBe("");
    expect(rainLast24hLabel("forte")).toBe("Chuva forte");
    expect(rainLast24hLabel(undefined)).toBe("");
  });

  it("vai para o banco como código, ou nulo quando não foi anotado", () => {
    expect(waterObservationColumns({ waterTurbidity: "turva", rainLast24h: "fraca" })).toEqual({ water_turbidity: "turva", rain_last_24h: "fraca" });
    expect(waterObservationColumns({ waterTurbidity: "", rainLast24h: "" })).toEqual({ water_turbidity: null, rain_last_24h: null });
    expect(waterObservationColumns({})).toEqual({ water_turbidity: null, rain_last_24h: null });
  });

  it("o registro de campo guarda os dois, e o que não é da lista vira vazio", () => {
    expect(normalizeFieldDiaryEntry(entry({ waterTurbidity: "turva", rainLast24h: "nao_sei" }))).toMatchObject({ waterTurbidity: "turva", rainLast24h: "nao_sei" });
    expect(normalizeFieldDiaryEntry(entry({ waterTurbidity: "barrenta", rainLast24h: 3 }))).toMatchObject({ waterTurbidity: "", rainLast24h: "" });
    // Registro guardado no aparelho antes desta versão: não tem os campos.
    expect(normalizeFieldDiaryEntry(entry())).toMatchObject({ waterTurbidity: "", rainLast24h: "" });
  });

  it("ao juntar dois registros do mesmo ponto e dia, a resposta de um não é apagada pelo vazio do outro", () => {
    const filled = normalizeFieldDiaryEntry(entry({ waterTurbidity: "turva", rainLast24h: "forte" })) as FieldDiaryEntry;
    const empty = normalizeFieldDiaryEntry(entry({ updatedAt: "2026-11-07T13:00:00.000Z" })) as FieldDiaryEntry;

    for (const pair of [[empty, filled], [filled, empty]]) {
      const merged = dedupeFieldDiaryEntries(pair);

      expect(merged).toHaveLength(1);
      expect(merged[0]).toMatchObject({ waterTurbidity: "turva", rainLast24h: "forte" });
    }
  });
});
