import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  FIELD_DIARY_ENTRIES_SHEET_NAME,
  FIELD_DIARY_GUIDE_SHEET_NAME,
  FIELD_DIARY_SUMMARY_SHEET_NAME,
  addFieldDiaryEntriesSheet,
  addFieldDiaryGuideSheet,
  addFieldDiarySummarySheet,
  addPointCollectionSheet,
} from "@/lib/campaign-workbook-export";
import type { FieldDiaryEntry } from "@/lib/field-diary";
import type { FieldReading } from "@/lib/field-parameters";
import type { FieldSample } from "@/lib/field-samples";
import type { CampaignPlannedPoint } from "@/lib/nearest-point";
import {
  POINT_SHEET_COLUMNS,
  POINT_SHEET_NAME,
  buildPointSheetRows,
} from "@/lib/point-collection-sheet";
import { fieldDiaryExportMessage } from "@/lib/point-collection-sheet-client";

const CAMPAIGN = "4ª Campanha - Primavera 2026";

function entry(overrides: Partial<FieldDiaryEntry> = {}): FieldDiaryEntry {
  return {
    id: "entry-136",
    campaignId: "campanha-4",
    campaignName: CAMPAIGN,
    campaignDay: 5,
    entryDate: "2026-11-07",
    fieldTeamMembers: ["Rafaela", "Vilmar"],
    collectionTime: "09:05:00",
    locationName: "Rio Iraí",
    sia: "136",
    municipality: "Pinhais",
    latitude: "-25.4400",
    longitude: "-49.1500",
    coordinateSource: "gps",
    gpsAccuracyM: 6,
    activities: ["Coleta realizada"],
    waterVisualConditions: ["Água turva"],
    waterTurbidity: "turva",
    rainLast24h: "forte",
    weatherConditions: "Nublado",
    hasOccurrence: false,
    requiresFollowUp: "Não",
    dailySummary: "Coleta sem intercorrências",
    status: "Finalizado",
    createdAt: "2026-11-07T12:05:00.000Z",
    updatedAt: "2026-11-07T12:40:00.000Z",
    photos: [],
    ...overrides,
  } as FieldDiaryEntry;
}

function sample(
  sampleType: FieldSample["sampleType"],
  sequence: number,
  overrides: Partial<FieldSample> = {},
): FieldSample {
  const letters = { water: "AG", blank: "BR", plankton: "PL" } as Record<string, string>;

  return {
    id: `${sampleType}-${sequence}`,
    entryId: "entry-136",
    code: `YVA-0136-071126-0905-${letters[sampleType] ?? "AG"}${sequence}`,
    projectCode: "YVA",
    sampleType,
    sequence,
    depthM: sampleType === "water" ? 0 : null,
    quantity: sampleType === "plankton" ? 1000 : 250,
    quantityUnit: sampleType === "plankton" ? "L" : "mL",
    specification: "",
    conservation: "LONGMIRE",
    preservative: "",
    packaging: "Criobox",
    boxPosition: "",
    quantityConfirmed: true,
    filtrationStartTime: "",
    filtrationEndTime: "",
    notes: "",
    ...overrides,
  } as FieldSample;
}

function reading(overrides: Partial<FieldReading> = {}): FieldReading {
  return {
    id: "reading-1",
    entryId: "entry-136",
    parameterId: "turbidity",
    value: 38.5,
    unit: "NTU",
    depthM: 0,
    measuredTime: "09:10",
    equipment: "",
    ...overrides,
  };
}

// Cerca de 111 m ao norte da coordenada registrada (0,001 grau de latitude).
const planned: CampaignPlannedPoint = {
  sia: "136",
  locationName: "Rio Iraí",
  municipality: "Pinhais",
  campaign: CAMPAIGN,
  latitude: -25.439,
  longitude: -49.15,
};

const fiveReplicasAndBlank = [
  sample("water", 1, { filtrationStartTime: "09:12", filtrationEndTime: "09:31" }),
  sample("water", 2, { quantity: 180, filtrationStartTime: "09:33", filtrationEndTime: "10:05", notes: "Filtro entupiu" }),
  sample("water", 3, { quantityConfirmed: false }),
  sample("water", 4),
  sample("water", 5, { quantity: 0.2, quantityUnit: "L" }),
  sample("blank", 1, { quantityConfirmed: false, filtrationStartTime: "10:10", filtrationEndTime: "10:14" }),
];

describe("aba Por ponto (SIA): linhas", () => {
  it("traz uma linha por registro, com o volume de cada réplica e do branco em mL", () => {
    const [row, ...rest] = buildPointSheetRows({
      entries: [entry()],
      samples: fiveReplicasAndBlank,
      readings: [],
      plannedPoints: [],
    });

    expect(rest).toHaveLength(0);
    expect(row.cells).toMatchObject({
      campaign: CAMPAIGN,
      campaignDay: 5,
      entryDate: "07/11/2026",
      collectionTime: "09:05",
      sia: "136",
      locationName: "Rio Iraí",
      municipality: "Pinhais",
      team: "Rafaela; Vilmar",
      waterReplicas: 5,
      volumeR1: 250,
      volumeR2: 180,
      volumeR3: 250,
      volumeR4: 250,
      volumeR5: 200,
      volumeBlank: 250,
      otherSamples: "",
      entryId: "entry-136",
    });
  });

  it("marca o volume que a equipe não conferiu, na célula e por escrito", () => {
    const [row] = buildPointSheetRows({ entries: [entry()], samples: fiveReplicasAndBlank, readings: [], plannedPoints: [] });

    expect(row.uncheckedKeys).toEqual(["volumeR3", "volumeBlank"]);
    expect(row.cells.volumeUnchecked).toBe("R3, Branco");
  });

  it("amostra gravada antes da conferência: volume igual ao padrão sai como não conferido, diferente sai conferido", () => {
    const [row] = buildPointSheetRows({
      entries: [entry()],
      samples: [
        sample("water", 1, { quantityConfirmed: null }),
        sample("water", 2, { quantityConfirmed: null, quantity: 180 }),
        sample("water", 3, { quantityConfirmed: undefined }),
      ],
      readings: [],
      plannedPoints: [],
    });

    expect(row.uncheckedKeys).toEqual(["volumeR1", "volumeR3"]);
    expect(row.cells.volumeUnchecked).toBe("R1, R3");
  });

  it("calcula os minutos de filtração de cada réplica e deixa em branco quem não marcou as duas horas", () => {
    const [row] = buildPointSheetRows({
      entries: [entry()],
      samples: [...fiveReplicasAndBlank.slice(0, 2), sample("water", 3, { filtrationStartTime: "10:20" }), fiveReplicasAndBlank[5]],
      readings: [],
      plannedPoints: [],
    });

    expect(row.cells).toMatchObject({
      filtrationR1: 19,
      filtrationR2: 32,
      filtrationR3: null,
      filtrationR4: null,
      filtrationBlank: 4,
    });
  });

  it("põe em Outras amostras o que não tem coluna: sexta réplica, segundo branco e plâncton", () => {
    const [row] = buildPointSheetRows({
      entries: [entry()],
      samples: [
        ...fiveReplicasAndBlank,
        sample("water", 6, { quantityConfirmed: false, filtrationStartTime: "10:20", filtrationEndTime: "10:32" }),
        sample("blank", 2),
        sample("plankton", 1),
      ],
      readings: [],
      plannedPoints: [],
    });

    expect(row.cells.waterReplicas).toBe(6);
    expect(row.cells.otherSamples).toBe("R6: 250 mL (não conferido), 12 min de filtração; BR2: 250 mL; PL1: 1000 L");
    // O que está em "Outras amostras" não entra na lista das colunas de volume.
    expect(row.cells.volumeUnchecked).toBe("R3, Branco");
  });

  it("leva a condição da água do ponto, a turbidez medida e as observações das réplicas", () => {
    const [row] = buildPointSheetRows({
      entries: [entry({ hasOccurrence: true, occurrenceType: "Acesso", occurrenceDescription: "Ponte interditada" })],
      samples: fiveReplicasAndBlank,
      readings: [reading({ id: "fundo", depthM: 2, value: 51 }), reading(), reading({ id: "ph", parameterId: "ph", value: 7.1 })],
      plannedPoints: [],
    });

    expect(row.cells).toMatchObject({
      waterTurbidity: "Turva",
      turbidityNtu: 38.5,
      rainLast24h: "Chuva forte",
      waterVisualConditions: "Água turva",
      weatherConditions: "Nublado",
      replicaNotes: "R2: Filtro entupiu",
      occurrence: "Acesso - Ponte interditada",
      dailySummary: "Coleta sem intercorrências",
    });
  });

  it("calcula a distância entre a coordenada registrada e a planejada do ponto", () => {
    const [row] = buildPointSheetRows({ entries: [entry()], samples: [], readings: [], plannedPoints: [planned] });

    expect(row.cells).toMatchObject({
      latitude: -25.44,
      longitude: -49.15,
      coordinateSource: "GPS do celular",
      gpsAccuracyM: 6,
      plannedLatitude: -25.439,
      plannedLongitude: -49.15,
    });
    expect(row.cells.plannedDistanceM).toBeGreaterThan(105);
    expect(row.cells.plannedDistanceM).toBeLessThan(117);
  });

  it("deixa a distância em branco quando falta a coordenada registrada ou a planejada", () => {
    const [semPlanejada, semRegistrada] = buildPointSheetRows({
      entries: [entry(), entry({ id: "entry-200", sia: "200", locationName: "Rio Passaúna", latitude: "", longitude: "", coordinateSource: null })],
      samples: [],
      readings: [],
      plannedPoints: [{ ...planned, sia: "200", locationName: "Rio Passaúna" }],
    });

    expect(semPlanejada.cells.plannedDistanceM).toBeNull();
    expect(semPlanejada.cells.plannedLatitude).toBeNull();
    expect(semRegistrada.cells.latitude).toBeNull();
    expect(semRegistrada.cells.coordinateSource).toBe("");
    expect(semRegistrada.cells.plannedLatitude).toBe(-25.439);
    expect(semRegistrada.cells.plannedDistanceM).toBeNull();
  });

  it("usa a distância que o registro guardou, com o raio, o modo e a justificativa", () => {
    const [stored, relocated, inside] = buildPointSheetRows({
      entries: [
        entry({ plannedDistanceM: 3400, pointRadiusM: 2000, pointChoice: "lista", pointDistanceReason: "Acesso ao ponto planejado fechado" }),
        entry({
          id: "entry-relocated",
          plannedDistanceM: 3400,
          pointRadiusM: 2000,
          pointChoice: "lista",
          executionStatus: "relocated",
          relocationReason: "Ponte interditada",
        }),
        entry({ id: "entry-inside", plannedDistanceM: 320, pointRadiusM: 2000, pointChoice: "sugestao_gps", pointDistanceReason: "sobrou" }),
      ],
      samples: [],
      readings: [],
      // A coordenada planejada de hoje daria uns 111 m: vale a distância gravada na hora da coleta.
      plannedPoints: [planned],
    });

    expect(stored.cells).toMatchObject({
      plannedDistanceM: 3400,
      pointRadiusM: 2000,
      outsideRadius: "Sim",
      pointDistanceReason: "Acesso ao ponto planejado fechado",
      pointChoice: "Escolhido na lista pela equipe",
    });
    expect(relocated.cells).toMatchObject({ outsideRadius: "Sim", pointDistanceReason: "Ponte interditada" });
    expect(inside.cells).toMatchObject({
      plannedDistanceM: 320,
      pointRadiusM: 2000,
      outsideRadius: "Não",
      pointDistanceReason: "",
      pointChoice: "Sugestão do GPS confirmada pela equipe",
    });
  });

  it("registro de antes da regra sai com a distância calculada e sem raio nem modo", () => {
    const [row] = buildPointSheetRows({ entries: [entry()], samples: [], readings: [], plannedPoints: [planned] });

    expect(row.cells.plannedDistanceM).toBeGreaterThan(105);
    expect(row.cells).toMatchObject({ pointRadiusM: null, outsideRadius: "", pointDistanceReason: "", pointChoice: "" });
  });

  it("coordenada que é a planejada do próprio ponto não vira distância zero", () => {
    const [row] = buildPointSheetRows({
      entries: [entry({ latitude: "-25.439000", longitude: "-49.150000", coordinateSource: "planned", gpsAccuracyM: null })],
      samples: [],
      readings: [],
      plannedPoints: [planned],
    });

    expect(row.cells.coordinateSource).toBe("Coordenada planejada do ponto");
    expect(row.cells.plannedDistanceM).toBeNull();
  });

  it("registro sem amostras sai com as colunas de volume em branco, sem marca de não conferido", () => {
    const [row] = buildPointSheetRows({ entries: [entry()], samples: [], readings: [], plannedPoints: [] });

    expect(row.cells).toMatchObject({ waterReplicas: 0, volumeR1: null, volumeBlank: null, volumeUnchecked: "", otherSamples: "" });
    expect(row.uncheckedKeys).toEqual([]);
  });

  it("não mistura as amostras de um ponto com as de outro", () => {
    const [first, second] = buildPointSheetRows({
      entries: [entry(), entry({ id: "entry-200", sia: "200" })],
      samples: [sample("water", 1), sample("water", 1, { id: "outra", entryId: "entry-200", quantity: 120 })],
      readings: [],
      plannedPoints: [],
    });

    expect(first.cells.volumeR1).toBe(250);
    expect(second.cells.volumeR1).toBe(120);
  });

  it("toda linha tem exatamente as colunas da aba", () => {
    const [row] = buildPointSheetRows({ entries: [entry()], samples: fiveReplicasAndBlank, readings: [], plannedPoints: [planned] });

    expect(Object.keys(row.cells).sort()).toEqual(POINT_SHEET_COLUMNS.map((column) => column.key).sort());
    expect(new Set(POINT_SHEET_COLUMNS.map((column) => column.header)).size).toBe(POINT_SHEET_COLUMNS.length);
  });
});

describe("planilha do Diário de campo", () => {
  function workbookWith(input: Parameters<typeof addPointCollectionSheet>[1]) {
    const workbook = new ExcelJS.Workbook();
    const pointSheet = addPointCollectionSheet(workbook, input);
    addFieldDiarySummarySheet(workbook, input.entries, CAMPAIGN);
    addFieldDiaryEntriesSheet(workbook, input.entries);
    addFieldDiaryGuideSheet(workbook, { withPointSheet: true });

    return { workbook, pointSheet };
  }

  it("sai com as abas Por ponto (SIA), Resumo por dia de campanha, Diário de campo completo e Leia-me", () => {
    const { workbook } = workbookWith({ entries: [entry()], samples: fiveReplicasAndBlank, readings: [], plannedPoints: [] });

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Por ponto (SIA)",
      "Resumo por dia de campanha",
      "Diário de campo completo",
      "Leia-me",
    ]);
    expect(POINT_SHEET_NAME).toBe("Por ponto (SIA)");
    expect(FIELD_DIARY_SUMMARY_SHEET_NAME).toBe("Resumo por dia de campanha");
    expect(FIELD_DIARY_ENTRIES_SHEET_NAME).toBe("Diário de campo completo");
    expect(FIELD_DIARY_GUIDE_SHEET_NAME).toBe("Leia-me");
  });

  it("escreve os volumes nas colunas certas e pinta de âmbar só os não conferidos", () => {
    const { workbook, pointSheet } = workbookWith({
      entries: [entry()],
      samples: fiveReplicasAndBlank,
      readings: [reading()],
      plannedPoints: [planned],
    });
    const sheet = workbook.getWorksheet("Por ponto (SIA)")!;
    const headers = (sheet.getRow(1).values as unknown[]).slice(1);
    const row = sheet.getRow(2);
    const cell = (header: string) => row.getCell(headers.indexOf(header) + 1);

    expect(pointSheet).toEqual({ rows: 1, uncheckedVolumes: 2 });
    expect(sheet.rowCount).toBe(2);
    expect(headers).toEqual(POINT_SHEET_COLUMNS.map((column) => column.header));
    expect(cell("SIA").value).toBe("136");
    expect(cell("Volume filtrado R1 (mL)").value).toBe(250);
    expect(cell("Volume filtrado R2 (mL)").value).toBe(180);
    expect(cell("Volume filtrado R5 (mL)").value).toBe(200);
    expect(cell("Volume filtrado do branco (mL)").value).toBe(250);
    expect(cell("Volume não conferido em").value).toBe("R3, Branco");
    expect(cell("Filtração R1 (min)").value).toBe(19);
    expect(cell("Turbidez visual").value).toBe("Turva");
    for (const header of ["Raio do ponto (m)", "Fora do raio", "Justificativa da distância", "Ponto definido por"]) {
      expect(headers, header).toContain(header);
    }
    expect(cell("Turbidez (NTU)").value).toBe(38.5);
    expect(cell("Chuva nas últimas 24 h").value).toBe("Chuva forte");

    const painted = (header: string) => (cell(header).fill as { pattern?: string } | undefined)?.pattern === "solid";

    expect(painted("Volume filtrado R3 (mL)")).toBe(true);
    expect(painted("Volume filtrado do branco (mL)")).toBe(true);
    expect(painted("Volume filtrado R1 (mL)")).toBe(false);
    expect(painted("Volume filtrado R2 (mL)")).toBe(false);
  });

  it("o filtro da aba por ponto cobre todas as colunas", () => {
    const { workbook } = workbookWith({ entries: [entry()], samples: [], readings: [], plannedPoints: [] });
    const sheet = workbook.getWorksheet("Por ponto (SIA)")!;

    expect(sheet.autoFilter).toBe(`A1:${sheet.getColumn(POINT_SHEET_COLUMNS.length).letter}1`);
  });

  it("o Diário de campo completo ganha a turbidez visual e a chuva no fim, sem mexer nas colunas antigas", () => {
    const { workbook } = workbookWith({ entries: [entry()], samples: [], readings: [], plannedPoints: [] });
    const sheet = workbook.getWorksheet("Diário de campo completo")!;

    expect(sheet.getRow(1).getCell("A").value).toBe("Campanha");
    expect(sheet.getRow(1).getCell("Z").value).toBe("Atualizado em");
    expect(sheet.getRow(1).getCell("AA").value).toBe("Turbidez visual");
    expect(sheet.getRow(1).getCell("AB").value).toBe("Chuva nas últimas 24 h");
    expect(sheet.getRow(2).getCell("AA").value).toBe("Turva");
    expect(sheet.getRow(2).getCell("AB").value).toBe("Chuva forte");
  });

  it("o Leia-me explica cada aba e o novo nome do resumo; sem a aba por ponto, não fala dela", () => {
    const { workbook } = workbookWith({ entries: [entry()], samples: [], readings: [], plannedPoints: [] });
    const guide = workbook.getWorksheet("Leia-me")!;
    const names = guide.getColumn(1).values.filter((value) => typeof value === "string");
    const text = guide.getColumn(2).values.filter((value) => typeof value === "string").join(" ");

    expect(names).toEqual(expect.arrayContaining(["Por ponto (SIA)", "Resumo por dia de campanha", "Diário de campo completo"]));
    expect(text).toContain("Resumo agregado");
    expect(text).toContain("fundo âmbar");

    const withoutPoint = new ExcelJS.Workbook();
    addFieldDiaryGuideSheet(withoutPoint, { withPointSheet: false });
    const shortNames = withoutPoint.getWorksheet("Leia-me")!.getColumn(1).values.filter((value) => typeof value === "string");

    expect(shortNames).toEqual(["Aba ou coluna", "Resumo por dia de campanha", "Diário de campo completo"]);
  });

  it("a planilha abre de novo depois de gravada, com as quatro abas", async () => {
    const { workbook } = workbookWith({ entries: [entry()], samples: fiveReplicasAndBlank, readings: [reading()], plannedPoints: [planned] });
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await workbook.xlsx.writeBuffer());

    expect(reopened.worksheets.map((sheet) => sheet.name)).toEqual([
      "Por ponto (SIA)",
      "Resumo por dia de campanha",
      "Diário de campo completo",
      "Leia-me",
    ]);
    expect(reopened.getWorksheet("Por ponto (SIA)")!.rowCount).toBe(2);
  });
});

describe("aviso depois de exportar a planilha do Diário de campo", () => {
  it("diz quantos registros saíram", () => {
    expect(fieldDiaryExportMessage({ records: 75, pointSheet: { uncheckedVolumes: 0 } })).toBe("Planilha exportada com 75 registros.");
    expect(fieldDiaryExportMessage({ records: 1, pointSheet: { uncheckedVolumes: 0 } })).toBe("Planilha exportada com 1 registro.");
  });

  it("avisa quantos volumes ainda não foram conferidos", () => {
    expect(fieldDiaryExportMessage({ records: 75, pointSheet: { uncheckedVolumes: 12 } })).toBe(
      'Planilha exportada com 75 registros. 12 volumes ainda não foram conferidos pela equipe e aparecem em âmbar na aba "Por ponto (SIA)".',
    );
    expect(fieldDiaryExportMessage({ records: 2, pointSheet: { uncheckedVolumes: 1 } })).toBe(
      'Planilha exportada com 2 registros. 1 volume ainda não foi conferido pela equipe e aparece em âmbar na aba "Por ponto (SIA)".',
    );
  });

  it("sem a leitura das amostras, a planilha sai sem a aba por ponto e o aviso diz por quê", () => {
    expect(
      fieldDiaryExportMessage({
        records: 75,
        pointSheet: null,
        error: "Sem conexão com o servidor para ler as amostras da campanha.",
      }),
    ).toBe(
      'Planilha exportada com 75 registros, mas sem a aba "Por ponto (SIA)". Motivo: Sem conexão com o servidor para ler as amostras da campanha.',
    );
  });
});
