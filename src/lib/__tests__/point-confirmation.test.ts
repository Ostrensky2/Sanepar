import { describe, expect, it } from "vitest";
import { validateEntry } from "@/components/field-diary/helpers";
import { createEmptyFieldDiaryPayload, normalizeFieldDiaryEntry } from "@/lib/field-diary";
import { buildProjectCollectionDefaults, normalizeCollectionDefaults } from "@/lib/field-standard";
import {
  POINT_RADIUS_DEFAULT_M,
  POINT_RADIUS_MAX_M,
  POINT_RADIUS_MIN_M,
  describePointDistance,
  isOutsidePointRadius,
  measurePointDistance,
  normalizePointRadius,
  normalizePointRadiusExceptions,
  pointCheckColumns,
  pointChoiceLabel,
  pointDistanceJustification,
  pointDistanceReasonError,
  radiusForPoint,
} from "@/lib/point-confirmation";

// Uns 111 m por milésimo de grau de latitude.
const planned = { latitude: -25.4, longitude: -49.27 };

describe("raio de cada ponto", () => {
  it("o padrão é 2 km", () => {
    expect(POINT_RADIUS_DEFAULT_M).toBe(2000);
    expect(radiusForPoint(null, "136")).toBe(2000);
    expect(radiusForPoint({}, "136")).toBe(2000);
    expect(buildProjectCollectionDefaults()).toMatchObject({ pointRadiusM: 2000, pointRadiusExceptions: [] });
  });

  it("a campanha pode mudar o raio de todos e dar um raio próprio a um ponto", () => {
    const settings = { pointRadiusM: 1500, pointRadiusExceptions: [{ sia: "0136", radiusM: 5000 }] };

    expect(radiusForPoint(settings, "0137")).toBe(1500);
    // O SIA casa com ou sem zeros e com o prefixo.
    expect(radiusForPoint(settings, "136")).toBe(5000);
    expect(radiusForPoint(settings, "SIA-0136")).toBe(5000);
    expect(radiusForPoint(settings, "")).toBe(1500);
  });

  it("raio fora dos limites ou ilegível volta ao padrão", () => {
    expect(normalizePointRadius(POINT_RADIUS_MIN_M)).toBe(POINT_RADIUS_MIN_M);
    expect(normalizePointRadius(POINT_RADIUS_MAX_M)).toBe(POINT_RADIUS_MAX_M);
    expect(normalizePointRadius(POINT_RADIUS_MIN_M - 1)).toBe(2000);
    expect(normalizePointRadius(POINT_RADIUS_MAX_M + 1)).toBe(2000);
    expect(normalizePointRadius("abc")).toBe(2000);
    expect(normalizePointRadius("")).toBe(2000);
    expect(normalizePointRadius("750.4")).toBe(750);
  });

  it("a lista de exceções sai sem lixo e sem ponto repetido", () => {
    expect(
      normalizePointRadiusExceptions([
        { sia: " 0136 ", radiusM: "5000" },
        { sia: "136", radiusM: 800 },
        { sia: "", radiusM: 800 },
        { sia: "0140", radiusM: 10 },
        { sia: "0141", radiusM: 300 },
        null,
        "x",
      ]),
    ).toEqual([
      { sia: "0136", radiusM: 5000 },
      { sia: "0141", radiusM: 300 },
    ]);
    expect(normalizePointRadiusExceptions("x")).toEqual([]);
  });

  it("padrões de coleta gravados antes da regra ficam com 2 km e sem exceções; os novos guardam o raio", () => {
    const old = normalizeCollectionDefaults({ standardVersion: 2, projectCode: "YVA", sampleTypes: {} });
    const saved = normalizeCollectionDefaults({
      ...buildProjectCollectionDefaults(),
      pointRadiusM: 1000,
      pointRadiusExceptions: [{ sia: "0136", radiusM: 4000 }, { sia: "0136", radiusM: 1 }],
    });

    expect(old).toMatchObject({ pointRadiusM: 2000, pointRadiusExceptions: [] });
    expect(saved).toMatchObject({ pointRadiusM: 1000, pointRadiusExceptions: [{ sia: "0136", radiusM: 4000 }] });
  });
});

describe("distância entre a coordenada registrada e a planejada", () => {
  it("mede em metros inteiros e guarda o raio que valia", () => {
    const measured = measurePointDistance({
      latitude: "-25.403000",
      longitude: "-49.270000",
      coordinateSource: "gps",
      planned,
      radiusM: 2000,
    });

    expect(measured.pointRadiusM).toBe(2000);
    expect(measured.plannedDistanceM).toBeGreaterThan(325);
    expect(measured.plannedDistanceM).toBeLessThan(342);
    expect(Number.isInteger(measured.plannedDistanceM)).toBe(true);
  });

  it("coordenada digitada também mede; a planejada do próprio ponto, não", () => {
    const typed = measurePointDistance({ latitude: "-25.5", longitude: "-49.27", coordinateSource: "manual", planned, radiusM: 2000 });
    const fromPlan = measurePointDistance({ latitude: "-25.4", longitude: "-49.27", coordinateSource: "planned", planned, radiusM: 2000 });

    expect(typed.plannedDistanceM).toBeGreaterThan(11000);
    expect(fromPlan).toEqual({ plannedDistanceM: null, pointRadiusM: null });
  });

  it("sem coordenada válida ou sem coordenada planejada, não há distância", () => {
    const empty = { plannedDistanceM: null, pointRadiusM: null };

    expect(measurePointDistance({ latitude: "", longitude: "", coordinateSource: null, planned, radiusM: 2000 })).toEqual(empty);
    expect(measurePointDistance({ latitude: "-25.4", longitude: "abc", coordinateSource: "manual", planned, radiusM: 2000 })).toEqual(empty);
    expect(measurePointDistance({ latitude: "-25.4", longitude: "-49.27", coordinateSource: "gps", planned: null, radiusM: 2000 })).toEqual(empty);
  });
});

describe("coleta fora do raio do ponto", () => {
  it("dentro do raio, no limite e fora dele", () => {
    expect(isOutsidePointRadius({ plannedDistanceM: 1999, pointRadiusM: 2000 })).toBe(false);
    expect(isOutsidePointRadius({ plannedDistanceM: 2000, pointRadiusM: 2000 })).toBe(false);
    expect(isOutsidePointRadius({ plannedDistanceM: 2001, pointRadiusM: 2000 })).toBe(true);
    expect(isOutsidePointRadius({ plannedDistanceM: 400, pointRadiusM: 300 })).toBe(true);
  });

  it("a incerteza do GPS conta a favor", () => {
    expect(isOutsidePointRadius({ plannedDistanceM: 2100, pointRadiusM: 2000, gpsAccuracyM: 150 })).toBe(false);
    expect(isOutsidePointRadius({ plannedDistanceM: 2100, pointRadiusM: 2000, gpsAccuracyM: 50 })).toBe(true);
  });

  it("registro sem distância ou sem raio (antigo, sem coordenada planejada) não é cobrado", () => {
    expect(isOutsidePointRadius({})).toBe(false);
    expect(isOutsidePointRadius({ plannedDistanceM: null, pointRadiusM: 2000 })).toBe(false);
    expect(isOutsidePointRadius({ plannedDistanceM: 9000, pointRadiusM: null })).toBe(false);
    expect(pointDistanceReasonError({ plannedDistanceM: null, pointRadiusM: null })).toBeNull();
  });

  it("fora do raio exige justificativa; dentro, não", () => {
    const outside = { plannedDistanceM: 3400, pointRadiusM: 2000 };

    expect(pointDistanceReasonError({ plannedDistanceM: 320, pointRadiusM: 2000 })).toBeNull();
    expect(pointDistanceReasonError(outside)).toBe(
      "A coleta está a 3,4 km do ponto planejado, fora do raio de 2,0 km deste ponto. Escreva a justificativa da distância ou escolha outro ponto.",
    );
    expect(pointDistanceReasonError({ ...outside, pointDistanceReason: "   " })).not.toBeNull();
    expect(pointDistanceReasonError({ ...outside, pointDistanceReason: "Acesso fechado" })).toBeNull();
  });

  it("em ponto marcado como realocado, o motivo da realocação já vale como justificativa", () => {
    const outside = { plannedDistanceM: 3400, pointRadiusM: 2000 };

    expect(pointDistanceReasonError({ ...outside, executionStatus: "relocated", relocationReason: "Ponte interditada" })).toBeNull();
    expect(pointDistanceJustification({ ...outside, executionStatus: "relocated", relocationReason: "Ponte interditada" })).toBe("Ponte interditada");
    // Motivo de realocação guardado num ponto que não está realocado não vale.
    expect(pointDistanceReasonError({ ...outside, executionStatus: "done", relocationReason: "Ponte interditada" })).not.toBeNull();
    // A justificativa própria vem antes do motivo da realocação.
    expect(
      pointDistanceJustification({ ...outside, pointDistanceReason: "Margem oposta", executionStatus: "relocated", relocationReason: "Ponte" }),
    ).toBe("Margem oposta");
    // Dentro do raio não há justificativa a mostrar.
    expect(pointDistanceJustification({ plannedDistanceM: 320, pointRadiusM: 2000, pointDistanceReason: "sobrou" })).toBe("");
  });

  it("justificativa longa demais é recusada", () => {
    expect(pointDistanceReasonError({ plannedDistanceM: 3400, pointRadiusM: 2000, pointDistanceReason: "x".repeat(501) })).toBe(
      "A justificativa da distância deve ter até 500 caracteres.",
    );
  });

  it("o registro de campo não é salvo fora do raio sem justificativa", () => {
    const entry = {
      ...createEmptyFieldDiaryPayload(),
      sia: "0136",
      locationName: "Rio Iraí",
      latitude: "-25.430000",
      longitude: "-49.270000",
      coordinateSource: "gps" as const,
      gpsAccuracyM: 8,
      plannedDistanceM: 3336,
      pointRadiusM: 2000,
    };

    expect(validateEntry(entry)).toContain("fora do raio de 2,0 km");
    expect(validateEntry({ ...entry, pointDistanceReason: "Acesso ao ponto planejado fechado" })).toBe("");
    expect(validateEntry({ ...entry, plannedDistanceM: 320 })).toBe("");
    // Registro sem a distância (antigo): salva como sempre.
    expect(validateEntry({ ...entry, plannedDistanceM: null, pointRadiusM: null })).toBe("");
  });
});

describe("textos e colunas", () => {
  it("descreve a distância para a tela", () => {
    expect(describePointDistance({ plannedDistanceM: 320, pointRadiusM: 2000 })).toBe("A 320 m do ponto planejado (raio de 2,0 km)");
    expect(describePointDistance({ plannedDistanceM: 3400, pointRadiusM: 2000 })).toBe(
      "A 3,4 km do ponto planejado, fora do raio de 2,0 km",
    );
    expect(describePointDistance({ plannedDistanceM: 320 })).toBe("A 320 m do ponto planejado");
    expect(describePointDistance({})).toBe("");
  });

  it("diz como o ponto foi definido", () => {
    expect(pointChoiceLabel("sugestao_gps")).toBe("Sugestão do GPS confirmada pela equipe");
    expect(pointChoiceLabel("lista")).toBe("Escolhido na lista pela equipe");
    expect(pointChoiceLabel("automatico")).toBe("");
    expect(pointChoiceLabel(null)).toBe("");
  });

  it("as colunas do banco saem coerentes: raio só com distância, justificativa só fora do raio", () => {
    expect(pointCheckColumns({ plannedDistanceM: 3400.4, pointRadiusM: 2000, pointChoice: "lista", pointDistanceReason: " Acesso fechado " })).toEqual({
      planned_distance_m: 3400,
      point_radius_m: 2000,
      point_choice: "lista",
      point_distance_reason: "Acesso fechado",
    });
    expect(pointCheckColumns({ plannedDistanceM: 320, pointRadiusM: 2000, pointChoice: "sugestao_gps", pointDistanceReason: "sobrou" })).toEqual({
      planned_distance_m: 320,
      point_radius_m: 2000,
      point_choice: "sugestao_gps",
      point_distance_reason: null,
    });
    expect(pointCheckColumns({ plannedDistanceM: null, pointRadiusM: 2000, pointChoice: "x", pointDistanceReason: "" })).toEqual({
      planned_distance_m: null,
      point_radius_m: null,
      point_choice: null,
      point_distance_reason: null,
    });
  });

  it("o registro normalizado guarda os quatro campos e descarta distância sem coordenada", () => {
    const base = {
      id: "entry-1",
      campaignName: "4ª Campanha",
      entryDate: "2026-11-07",
      locationName: "Rio Iraí",
      sia: "0136",
      municipality: "Pinhais",
      dailySummary: "ok",
      latitude: "-25.43",
      longitude: "-49.27",
      coordinateSource: "gps",
      plannedDistanceM: "3336.2",
      pointRadiusM: 2000,
      pointChoice: "lista",
      pointDistanceReason: "  Acesso fechado  ",
    };

    expect(normalizeFieldDiaryEntry(base)).toMatchObject({
      plannedDistanceM: 3336,
      pointRadiusM: 2000,
      pointChoice: "lista",
      pointDistanceReason: "Acesso fechado",
    });
    expect(normalizeFieldDiaryEntry({ ...base, latitude: "", longitude: "" })).toMatchObject({
      plannedDistanceM: null,
      pointRadiusM: null,
    });
    expect(normalizeFieldDiaryEntry({ ...base, plannedDistanceM: undefined, pointChoice: "gps" })).toMatchObject({
      plannedDistanceM: null,
      pointRadiusM: null,
      pointChoice: null,
    });
  });
});
