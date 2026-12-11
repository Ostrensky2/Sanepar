import { beforeEach, describe, expect, it, vi } from "vitest";

// Captura automática (origem da coordenada, precisão do GPS, início da coleta) na
// gravação de um registro de campo.

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  previousRow: null as Record<string, unknown> | null,
  sameDayRows: [] as Array<Record<string, unknown>>,
  upserts: [] as Array<Record<string, unknown>>,
  upsertErrors: [] as Array<{ code: string; message: string } | null>,
}));

vi.mock("@/lib/api-auth", () => ({ requireApiSession: mocks.auth }));
vi.mock("@/lib/supabase", () => ({
  createOptionalSupabaseClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        returns: async () => ({ data: mocks.sameDayRows, error: null }),
        maybeSingle: async () => ({ data: mocks.previousRow, error: null }),
        upsert: (row: Record<string, unknown>) => {
          mocks.upserts.push(row);
          const error = mocks.upsertErrors.shift() ?? null;

          return {
            select: () => ({
              single: async () => (error ? { data: null, error } : { data: { ...row, photos: [] }, error: null }),
            }),
          };
        },
        insert: async () => ({ error: null }),
      };
      return query;
    },
  }),
}));

import { POST, PUT } from "@/app/api/field-diary/route";

const ID = "6f1f8d1e-2b7a-4a43-9a51-0d6c1f0f5a11";
const STARTED_AT = "2026-06-01T12:03:00.000Z";

function entry(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    campaignId: "campanha-2",
    campaignName: "2ª Campanha",
    campaignDay: 1,
    entryDate: "2026-06-01",
    collectionTime: "09:03",
    locationName: "Rio Pequeno",
    sia: "SIA-0771",
    latitude: "-25.428400",
    longitude: "-49.273300",
    municipality: "São José dos Pinhais",
    activities: ["Coleta de eDNA"],
    waterVisualConditions: [],
    dailySummary: "Coleta concluída.",
    status: "Enviado",
    createdAt: "2026-06-01T10:00:00.000Z",
    updatedAt: "2026-06-01T10:00:00.000Z",
    photos: [],
    ...overrides,
  };
}

function storedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    campaign_id: "campanha-2",
    campaign_name: "2ª Campanha",
    campaign_day: 1,
    entry_date: "2026-06-01",
    field_team_name: null,
    field_team_members: [],
    collection_time: "09:03",
    location_name: "Rio Pequeno",
    sia: "SIA-0771",
    samples_replicas_edna: null,
    zooplankton_id: null,
    latitude: -25.4284,
    longitude: -49.2733,
    coordinate_source: "gps",
    gps_accuracy_m: 8.4,
    collection_started_at: STARTED_AT,
    municipality: "São José dos Pinhais",
    activities: ["Coleta de eDNA"],
    water_visual_conditions: [],
    has_occurrence: false,
    requires_follow_up: "Não",
    daily_summary: "Coleta concluída.",
    status: "Enviado",
    created_at: "2026-06-01T10:00:00.000Z",
    updated_at: "2026-06-01T10:00:00.000Z",
    photos: [],
    governance_status: "corrigido",
    ...overrides,
  };
}

function request(body: unknown, method: "POST" | "PUT" = "PUT") {
  return new Request("https://sanepar.test/api/field-diary", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ entry: body }),
  });
}

describe("API do Diário de campo: captura automática", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previousRow = null;
    mocks.sameDayRows = [];
    mocks.upserts = [];
    mocks.upsertErrors = [];
    mocks.auth.mockResolvedValue({ ok: true, session: { name: "Teste" } });
  });

  it("grava a origem GPS, a precisão e o início da coleta", async () => {
    const response = await PUT(
      request(entry({ coordinateSource: "gps", gpsAccuracyM: 8.44, collectionStartedAt: STARTED_AT })),
    );

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({
      latitude: -25.4284,
      longitude: -49.2733,
      coordinate_source: "gps",
      gps_accuracy_m: 8.4,
      collection_started_at: STARTED_AT,
    });
    expect((await response.json()).entry).toMatchObject({
      coordinateSource: "gps",
      gpsAccuracyM: 8.4,
      collectionStartedAt: STARTED_AT,
    });
  });

  it("nunca grava precisão de GPS numa coordenada digitada ou planejada", async () => {
    await PUT(request(entry({ coordinateSource: "manual", gpsAccuracyM: 8 })));
    await PUT(request(entry({ coordinateSource: "planned", gpsAccuracyM: 8 })));

    expect(mocks.upserts[0]).toMatchObject({ coordinate_source: "manual", gps_accuracy_m: null });
    expect(mocks.upserts[1]).toMatchObject({ coordinate_source: "planned", gps_accuracy_m: null });
  });

  it("não grava origem sem coordenada, nem origem que não existe", async () => {
    await PUT(request(entry({ latitude: "", longitude: "", coordinateSource: "gps", gpsAccuracyM: 8 })));
    await PUT(request(entry({ coordinateSource: "satélite", gpsAccuracyM: 8 })));

    expect(mocks.upserts[0]).toMatchObject({ coordinate_source: null, gps_accuracy_m: null });
    expect(mocks.upserts[1]).toMatchObject({ coordinate_source: null, gps_accuracy_m: null });
  });

  it("navegador com a versão anterior, sem mexer na coordenada, não apaga a captura", async () => {
    mocks.previousRow = storedRow();

    // A versão anterior do app não conhece os campos de captura e não os envia.
    await PUT(request(entry({ dailySummary: "Resumo corrigido." })));

    expect(mocks.upserts[0].daily_summary).toBe("Resumo corrigido.");
    expect("coordinate_source" in mocks.upserts[0]).toBe(false);
    expect("gps_accuracy_m" in mocks.upserts[0]).toBe(false);
    expect("collection_started_at" in mocks.upserts[0]).toBe(false);
  });

  it("navegador com a versão anterior que troca a coordenada apaga a origem GPS", async () => {
    mocks.previousRow = storedRow();

    await PUT(request(entry({ latitude: "-25.5" })));

    expect(mocks.upserts[0]).toMatchObject({ latitude: -25.5, coordinate_source: null, gps_accuracy_m: null });
    // O início da coleta não depende da coordenada: fica como está no banco.
    expect("collection_started_at" in mocks.upserts[0]).toBe(false);
  });

  it("banco ainda sem as colunas: o registro é gravado mesmo assim, sem elas", async () => {
    mocks.upsertErrors = [
      { code: "PGRST204", message: "Could not find the 'coordinate_source' column of 'field_diary_entries'" },
    ];

    const response = await PUT(
      request(entry({ coordinateSource: "gps", gpsAccuracyM: 8, collectionStartedAt: STARTED_AT })),
    );

    expect(response.status).toBe(200);
    expect(mocks.upserts).toHaveLength(2);
    expect(mocks.upserts[1]).toMatchObject({ latitude: -25.4284, collection_time: "09:03" });
    expect("coordinate_source" in mocks.upserts[1]).toBe(false);
    expect("gps_accuracy_m" in mocks.upserts[1]).toBe(false);
    expect("collection_started_at" in mocks.upserts[1]).toBe(false);
  });

  it("erro do banco que não é das colunas novas não é repetido nem escondido", async () => {
    mocks.upsertErrors = [{ code: "23514", message: "violates check constraint" }];

    const response = await PUT(request(entry({ coordinateSource: "gps", gpsAccuracyM: 8 })));

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.upserts).toHaveLength(1);
  });

  it("registro novo para ponto e dia que já existem leva a origem da coordenada que chegou", async () => {
    mocks.sameDayRows = [
      storedRow({
        id: "11111111-2222-4333-8444-555555555555",
        latitude: null,
        longitude: null,
        coordinate_source: null,
        gps_accuracy_m: null,
        collection_started_at: null,
        governance_status: "importado",
      }),
    ];

    const response = await POST(
      request(entry({ coordinateSource: "gps", gpsAccuracyM: 6, collectionStartedAt: STARTED_AT }), "POST"),
    );

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({
      id: "11111111-2222-4333-8444-555555555555",
      latitude: -25.4284,
      coordinate_source: "gps",
      gps_accuracy_m: 6,
      collection_started_at: STARTED_AT,
    });
  });
});

describe("API do Diário de campo: turbidez visual e chuva nas últimas 24 horas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previousRow = null;
    mocks.sameDayRows = [];
    mocks.upserts = [];
    mocks.upsertErrors = [];
    mocks.auth.mockResolvedValue({ ok: true, session: { name: "Teste" } });
  });

  it("grava o que a equipe marcou e devolve igual", async () => {
    const response = await PUT(request(entry({ coordinateSource: "gps", waterTurbidity: "muito_turva", rainLast24h: "forte" })));

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({ water_turbidity: "muito_turva", rain_last_24h: "forte" });
    expect((await response.json()).entry).toMatchObject({ waterTurbidity: "muito_turva", rainLast24h: "forte" });
  });

  it("resposta desmarcada no app limpa a coluna; valor fora da lista não é gravado", async () => {
    await PUT(request(entry({ coordinateSource: "gps", waterTurbidity: "", rainLast24h: "" })));
    await PUT(request(entry({ coordinateSource: "gps", waterTurbidity: "barrenta", rainLast24h: "sim" })));

    expect(mocks.upserts[0]).toMatchObject({ water_turbidity: null, rain_last_24h: null });
    expect(mocks.upserts[1]).toMatchObject({ water_turbidity: null, rain_last_24h: null });
  });

  it("aparelho com a versão anterior, que não manda os campos, não apaga o que está gravado", async () => {
    mocks.previousRow = storedRow({ water_turbidity: "turva", rain_last_24h: "fraca" });

    await PUT(request(entry({ coordinateSource: "gps", dailySummary: "Resumo corrigido." })));

    expect(mocks.upserts[0].daily_summary).toBe("Resumo corrigido.");
    expect("water_turbidity" in mocks.upserts[0]).toBe(false);
    expect("rain_last_24h" in mocks.upserts[0]).toBe(false);
  });

  it("banco ainda sem as colunas: o registro é gravado mesmo assim, sem elas", async () => {
    mocks.upsertErrors = [
      { code: "PGRST204", message: "Could not find the 'rain_last_24h' column of 'field_diary_entries' in the schema cache" },
    ];

    const response = await PUT(request(entry({ coordinateSource: "gps", waterTurbidity: "turva", rainLast24h: "nao" })));

    expect(response.status).toBe(200);
    expect(mocks.upserts).toHaveLength(2);
    expect("water_turbidity" in mocks.upserts[1]).toBe(false);
    expect("rain_last_24h" in mocks.upserts[1]).toBe(false);
    // O que o banco já aceita continua indo.
    expect(mocks.upserts[1]).toMatchObject({ coordinate_source: "gps", collection_time: "09:03" });
  });

  it("banco sem as colunas de captura e sem as da água: tira um grupo de cada vez e grava", async () => {
    mocks.upsertErrors = [
      { code: "PGRST204", message: "Could not find the 'coordinate_source' column of 'field_diary_entries'" },
      { code: "PGRST204", message: "Could not find the 'water_turbidity' column of 'field_diary_entries'" },
    ];

    const response = await PUT(request(entry({ coordinateSource: "gps", waterTurbidity: "turva" })));

    expect(response.status).toBe(200);
    expect(mocks.upserts).toHaveLength(3);
    expect("coordinate_source" in mocks.upserts[2]).toBe(false);
    expect("water_turbidity" in mocks.upserts[2]).toBe(false);
    expect(mocks.upserts[2]).toMatchObject({ collection_time: "09:03" });
  });
});

describe("API do Diário de campo: confirmação do ponto (distância, raio e justificativa)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.previousRow = null;
    mocks.sameDayRows = [];
    mocks.upserts = [];
    mocks.upsertErrors = [];
    mocks.auth.mockResolvedValue({ ok: true, session: { name: "Teste" } });
  });

  const inside = { coordinateSource: "gps", gpsAccuracyM: 8, plannedDistanceM: 320, pointRadiusM: 2000, pointChoice: "sugestao_gps", pointDistanceReason: "" };
  const outside = { coordinateSource: "gps", gpsAccuracyM: 8, plannedDistanceM: 3400, pointRadiusM: 2000, pointChoice: "lista" };

  it("grava a distância, o raio e como o ponto foi definido, e devolve igual", async () => {
    const response = await PUT(request(entry(inside)));

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({
      planned_distance_m: 320,
      point_radius_m: 2000,
      point_choice: "sugestao_gps",
      point_distance_reason: null,
      // A posição real e a precisão do GPS continuam no registro.
      latitude: -25.4284,
      longitude: -49.2733,
      coordinate_source: "gps",
      gps_accuracy_m: 8,
    });
    expect((await response.json()).entry).toMatchObject({
      plannedDistanceM: 320,
      pointRadiusM: 2000,
      pointChoice: "sugestao_gps",
      pointDistanceReason: "",
    });
  });

  it("coleta fora do raio sem justificativa é recusada, com a mensagem em português", async () => {
    const response = await PUT(request(entry({ ...outside, pointDistanceReason: "" })));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("fora do raio de 2,0 km");
    expect(mocks.upserts).toHaveLength(0);
  });

  it("coleta fora do raio com justificativa é gravada com ela", async () => {
    const response = await PUT(request(entry({ ...outside, pointDistanceReason: "  Acesso ao ponto planejado fechado " })));

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({
      planned_distance_m: 3400,
      point_radius_m: 2000,
      point_choice: "lista",
      point_distance_reason: "Acesso ao ponto planejado fechado",
    });
  });

  it("em ponto realocado, o motivo da realocação vale como justificativa", async () => {
    const response = await PUT(
      request(entry({ ...outside, pointDistanceReason: "", executionStatus: "relocated", relocationReason: "Ponte interditada" })),
    );

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({ planned_distance_m: 3400, point_distance_reason: null, relocation_reason: "Ponte interditada" });
  });

  it("a incerteza do GPS conta a favor: dentro da margem, não pede justificativa", async () => {
    const response = await PUT(request(entry({ ...outside, plannedDistanceM: 2100, gpsAccuracyM: 150, pointDistanceReason: "" })));

    expect(response.status).toBe(200);
    expect(mocks.upserts[0]).toMatchObject({ planned_distance_m: 2100, point_distance_reason: null });
  });

  it("justificativa que sobrou num registro dentro do raio não é gravada; valores fora do formato também não", async () => {
    await PUT(request(entry({ ...inside, pointDistanceReason: "sobrou" })));
    await PUT(request(entry({ coordinateSource: "gps", plannedDistanceM: -5, pointRadiusM: 10, pointChoice: "automatico", pointDistanceReason: "" })));

    expect(mocks.upserts[0]).toMatchObject({ planned_distance_m: 320, point_distance_reason: null });
    expect(mocks.upserts[1]).toMatchObject({ planned_distance_m: null, point_radius_m: null, point_choice: null, point_distance_reason: null });
  });

  it("aparelho com a versão anterior, sem mexer no ponto nem na coordenada, não apaga o que está gravado", async () => {
    mocks.previousRow = storedRow({ planned_distance_m: 3400, point_radius_m: 2000, point_choice: "lista", point_distance_reason: "Acesso fechado" });

    const response = await PUT(request(entry({ coordinateSource: "gps", dailySummary: "Resumo corrigido." })));

    expect(response.status).toBe(200);
    expect(mocks.upserts[0].daily_summary).toBe("Resumo corrigido.");
    for (const column of ["planned_distance_m", "point_radius_m", "point_choice", "point_distance_reason"]) {
      expect(column in mocks.upserts[0], column).toBe(false);
    }
  });

  it("aparelho com a versão anterior que troca a coordenada ou o ponto apaga a distância, que era de outro lugar", async () => {
    mocks.previousRow = storedRow({ planned_distance_m: 320, point_radius_m: 2000, point_choice: "sugestao_gps" });

    await PUT(request(entry({ coordinateSource: "manual", latitude: "-25.500000" })));
    await PUT(request(entry({ coordinateSource: "gps", sia: "SIA-0999", locationName: "Rio Grande" })));

    for (const upsert of mocks.upserts) {
      expect(upsert).toMatchObject({ planned_distance_m: null, point_radius_m: null, point_choice: null, point_distance_reason: null });
    }
  });

  it("aparelho com a versão anterior nunca é barrado pela regra do raio", async () => {
    mocks.previousRow = storedRow({ planned_distance_m: 3400, point_radius_m: 2000, point_choice: "lista", point_distance_reason: "Acesso fechado" });

    const response = await PUT(request(entry({ coordinateSource: "gps", status: "Revisado" })));

    expect(response.status).toBe(200);
  });

  it("banco ainda sem as colunas: o registro é gravado mesmo assim, sem elas", async () => {
    mocks.upsertErrors = [
      { code: "PGRST204", message: "Could not find the 'planned_distance_m' column of 'field_diary_entries' in the schema cache" },
    ];

    const response = await PUT(request(entry({ ...inside, waterTurbidity: "turva" })));

    expect(response.status).toBe(200);
    expect(mocks.upserts).toHaveLength(2);
    for (const column of ["planned_distance_m", "point_radius_m", "point_choice", "point_distance_reason"]) {
      expect(column in mocks.upserts[1], column).toBe(false);
    }
    // O que o banco já aceita continua indo.
    expect(mocks.upserts[1]).toMatchObject({ coordinate_source: "gps", water_turbidity: "turva", collection_time: "09:03" });
  });

  it("registro novo para ponto e dia que já existem leva a distância da coordenada que chegou", async () => {
    mocks.sameDayRows = [storedRow({ latitude: null, longitude: null, coordinate_source: null, gps_accuracy_m: null, governance_status: "importado" })];

    const response = await POST(request(entry({ ...inside, id: "7a1f8d1e-2b7a-4a43-9a51-0d6c1f0f5a22" }), "POST"));

    expect(response.status).toBeLessThan(300);
    expect(mocks.upserts[0]).toMatchObject({ id: ID, planned_distance_m: 320, point_radius_m: 2000, point_choice: "sugestao_gps" });
  });
});
