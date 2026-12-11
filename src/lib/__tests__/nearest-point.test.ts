import { describe, expect, it } from "vitest";
import {
  buildCampaignPlannedPoints,
  decideNearestPoint,
  findNearestPoint,
  plannedCoordinateFromList,
  readCampaignPlannedPoints,
  type CampaignPlannedPoint,
} from "@/lib/nearest-point";
import { POINT_RADIUS_DEFAULT_M } from "@/lib/point-confirmation";

// Uns 111 m por milésimo de grau de latitude.
const point = (sia: string, latitude: number, campaign = "4ª Campanha - Primavera 2026"): CampaignPlannedPoint => ({
  sia,
  locationName: `Local ${sia}`,
  municipality: "Curitiba",
  campaign,
  latitude,
  longitude: -49.27,
});

const points = [point("0136", -25.4), point("0137", -25.41), point("0138", -25.45)];
const gpsAt = (latitude: number, accuracyM: number | null = 8) => ({ latitude, longitude: -49.27, accuracyM });
const campaign4 = { campaignId: "campanha-4", campaignName: "4ª Campanha - Primavera 2026" };

describe("ponto mais próximo do celular", () => {
  it("acha o mais próximo da campanha do registro", () => {
    const nearest = findNearestPoint(points, gpsAt(-25.4095), campaign4);

    expect(nearest?.point.sia).toBe("0137");
    expect(nearest?.distanceM).toBeGreaterThan(40);
    expect(nearest?.distanceM).toBeLessThan(70);
  });

  it("prefere a campanha do registro; sem pontos dela, usa os das outras", () => {
    const mixed = [...points, point("0900", -25.4096, "1ª Campanha - Verão 2026")];

    expect(findNearestPoint(mixed, gpsAt(-25.4096), campaign4)?.point.sia).toBe("0137");
    expect(findNearestPoint(mixed, gpsAt(-25.4096), { campaignId: "campanha-9" })?.point.sia).toBe("0900");
    expect(findNearestPoint([], gpsAt(-25.4), campaign4)).toBeNull();
  });

  it("sem ponto escolhido, só sugere o mais próximo: quem confirma é a pessoa", () => {
    const decision = decideNearestPoint({ points, gps: gpsAt(-25.4003), entry: { ...campaign4 } });

    expect(decision.kind).toBe("confirm");
    expect(decision.kind === "confirm" && decision.nearest.point.sia).toBe("0136");
    expect(decision.kind === "confirm" && decision.radiusM).toBe(POINT_RADIUS_DEFAULT_M);
  });

  it("o app nunca põe nem troca o ponto sozinho, perto ou longe", () => {
    const kinds = [-25.4, -25.4003, -25.405, -25.417, -25.3].flatMap((latitude) => [
      decideNearestPoint({ points, gps: gpsAt(latitude), entry: { ...campaign4 } }).kind,
      decideNearestPoint({ points, gps: gpsAt(latitude), entry: { ...campaign4, sia: "0138" } }).kind,
    ]);

    // Só existem decisões que informam ou sugerem; a escolha automática de antes ("select") acabou.
    for (const kind of kinds) {
      expect(["none", "same", "confirm", "outside", "suggest"]).toContain(kind);
    }
    expect(kinds).toContain("confirm");
    expect(kinds).toContain("outside");
    expect(kinds).toContain("suggest");
  });

  it(`sugere até ${POINT_RADIUS_DEFAULT_M / 1000} km do ponto; mais longe, avisa que nenhum ponto está no raio`, () => {
    // 0,017 grau de latitude: uns 1,9 km ao norte do ponto 0136.
    const inside = decideNearestPoint({ points, gps: gpsAt(-25.383), entry: { ...campaign4 } });
    // 0,02 grau: uns 2,2 km.
    const outside = decideNearestPoint({ points, gps: gpsAt(-25.38), entry: { ...campaign4 } });

    expect(inside.kind).toBe("confirm");
    expect(outside.kind).toBe("outside");
    expect(outside.kind === "outside" && outside.nearest.point.sia).toBe("0136");
    expect(outside.kind === "outside" && outside.radiusM).toBe(POINT_RADIUS_DEFAULT_M);
  });

  it("a incerteza do GPS conta a favor do raio", () => {
    expect(decideNearestPoint({ points, gps: gpsAt(-25.38, 8), entry: { ...campaign4 } }).kind).toBe("outside");
    expect(decideNearestPoint({ points, gps: gpsAt(-25.38, 400), entry: { ...campaign4 } }).kind).toBe("confirm");
  });

  it("o raio pode ser diferente em cada ponto", () => {
    const radiusFor = (candidate: CampaignPlannedPoint) => (candidate.sia === "0136" ? 300 : 5000);
    // A uns 560 m do 0136 (raio de 300 m) e a uns 560 m do 0137 (raio de 5 km): só o 0137 serve.
    const near0136 = decideNearestPoint({ points, gps: gpsAt(-25.40495), entry: { ...campaign4 }, radiusFor });
    // A uns 220 m do 0136: dentro do raio dele.
    const inside0136 = decideNearestPoint({ points, gps: gpsAt(-25.402), entry: { ...campaign4 }, radiusFor });
    // Ao norte de todos, a uns 2,2 km do 0136 (fora dos 300 m) e 3,3 km do 0137 (dentro dos 5 km).
    const north = decideNearestPoint({ points, gps: gpsAt(-25.38), entry: { ...campaign4 }, radiusFor });

    expect(near0136.kind === "confirm" && near0136.nearest.point.sia).toBe("0137");
    expect(inside0136.kind === "confirm" && [inside0136.nearest.point.sia, inside0136.radiusM]).toEqual(["0136", 300]);
    expect(north.kind === "confirm" && [north.nearest.point.sia, north.radiusM]).toEqual(["0137", 5000]);
  });

  it("com o ponto certo escolhido, não faz nada", () => {
    const decision = decideNearestPoint({
      points,
      gps: gpsAt(-25.4003),
      entry: { ...campaign4, sia: "136", locationName: "Local 0136" },
    });

    expect(decision.kind).toBe("same");
  });

  it("com outro ponto escolhido, sugere trocar quando o celular está longe dele", () => {
    const decision = decideNearestPoint({
      points,
      gps: gpsAt(-25.4098),
      entry: { ...campaign4, sia: "0136", locationName: "Local 0136" },
    });

    expect(decision.kind).toBe("suggest");
    expect(decision.kind === "suggest" && decision.nearest.point.sia).toBe("0137");
  });

  it("com outro ponto escolhido, não sugere um ponto que está fora do próprio raio", () => {
    const decision = decideNearestPoint({
      points,
      gps: gpsAt(-25.4098),
      entry: { ...campaign4, sia: "0136", locationName: "Local 0136" },
      radiusFor: (candidate) => (candidate.sia === "0137" ? 10 : 5000),
    });

    expect(decision.kind).toBe("none");
  });

  it("não troca o ponto escolhido quando o celular está perto dele, mesmo havendo outro mais perto", () => {
    const close = [point("0136", -25.4), point("0139", -25.4012)];
    const decision = decideNearestPoint({
      points: close,
      gps: gpsAt(-25.4009),
      entry: { ...campaign4, sia: "0136" },
    });

    expect(decision.kind).toBe("none");
  });

  it("acha a coordenada planejada do ponto na lista guardada no aparelho", () => {
    expect(plannedCoordinateFromList(points, { ...campaign4, sia: "SIA-0137" })).toEqual({
      latitude: -25.41,
      longitude: -49.27,
      fromOtherCampaign: false,
    });
    expect(plannedCoordinateFromList(points, { sia: "0999" })).toBeNull();
  });

  it("monta a lista sem repetir ponto e lê a resposta descartando o que não é ponto", () => {
    const built = buildCampaignPlannedPoints([
      { code: "0136", waterBody: "Rio", municipality: "Curitiba", campaign: "4ª", original: { lat: -25.4, lon: -49.2 } },
      { code: "136", waterBody: "Rio", municipality: "Curitiba", campaign: "4ª", effective: { lat: -25.4, lon: -49.2 } },
      { code: "0140", waterBody: "Represa", municipality: "Pinhais", campaign: "4ª", original: { lat: 0, lon: 0 } },
    ]);

    expect(built).toHaveLength(1);
    expect(readCampaignPlannedPoints({ points: [...built, { sia: "x", latitude: "a" }, null] })).toEqual(built);
    expect(readCampaignPlannedPoints({ error: "Sem sinal" })).toEqual([]);
  });
});
