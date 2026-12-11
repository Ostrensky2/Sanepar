/**
 * Geração das planilhas Excel exportadas pela tela de Campanhas
 * (Diário de campo e resultados). Extraído de campaigns-page-content.tsx.
 */
import type { Workbook, Worksheet } from "exceljs";
import type { CampaignView } from "@/lib/campaign-management";
import type { FieldDiaryEntry } from "@/lib/field-diary";
import type { ResultsPublication } from "@/lib/imports/results-contract";
import type { LaboratoryRiskPoint } from "@/lib/laboratory-risk";
import { diaryEntryMatchesSelectedCampaign, findDiaryEntryForMapPoint } from "@/lib/campaign-point-matching";
import {
  POINT_SHEET_COLUMNS,
  POINT_SHEET_NAME,
  buildPointSheetRows,
  type PointSheetInput,
} from "@/lib/point-collection-sheet";
import { rainLast24hLabel, waterTurbidityLabel } from "@/lib/water-observation";

/** Nome da aba que soma os registros por dia de campo (até 2.1.9 chamava "Resumo agregado"). */
export const FIELD_DIARY_SUMMARY_SHEET_NAME = "Resumo por dia de campanha";
export const FIELD_DIARY_ENTRIES_SHEET_NAME = "Diário de campo completo";
export const FIELD_DIARY_GUIDE_SHEET_NAME = "Leia-me";

/** Fundo das células de volume que a equipe não conferiu (âmbar claro). */
const UNCHECKED_VOLUME_FILL = "FFFFE7A3";

export function getExportDiaryEntries(
  entries: FieldDiaryEntry[],
  campaigns: CampaignView[],
  selectedCampaignIds: string[],
) {
  if (selectedCampaignIds.includes("all")) {
    return entries;
  }

  const selectedCampaigns = campaigns.filter((campaign) => selectedCampaignIds.includes(campaign.id));

  return entries.filter((entry) =>
    selectedCampaigns.some((campaign) =>
      diaryEntryMatchesSelectedCampaign(entry, campaign.id, campaign.title),
    ),
  );
}

export function formatExportCampaignSelection(campaigns: CampaignView[], selectedCampaignIds: string[]) {
  if (selectedCampaignIds.includes("all")) {
    return "Todas as campanhas";
  }

  const labels = campaigns
    .map((campaign, index) => ({
      id: campaign.id,
      label: `Campanha ${index + 1}`,
    }))
    .filter((campaign) => selectedCampaignIds.includes(campaign.id))
    .map((campaign) => campaign.label);

  return labels.length ? labels.join(" + ") : "Campanhas selecionadas";
}

export function addFieldDiarySummarySheet(
  workbook: Workbook,
  entries: FieldDiaryEntry[],
  campaignTitle: string,
  sheetName = FIELD_DIARY_SUMMARY_SHEET_NAME,
) {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    { header: "Campanha", key: "campaign", width: 34 },
    { header: "Dia da campanha", key: "campaignDay", width: 16 },
    { header: "Data", key: "entryDate", width: 14 },
    { header: "Registros", key: "entries", width: 12 },
    { header: "Pontos/SIA distintos", key: "points", width: 18 },
    { header: "Municípios distintos", key: "municipalities", width: 20 },
    { header: "Com coordenadas", key: "coordinates", width: 16 },
    { header: "Com ocorrência", key: "occurrences", width: 16 },
    { header: "Com follow-up", key: "followUps", width: 16 },
    { header: "Atividades", key: "activities", width: 36 },
    { header: "Condições visuais da água", key: "waterConditions", width: 40 },
  ];

  const grouped = new Map<string, FieldDiaryEntry[]>();

  for (const entry of entries) {
    const key = [entry.campaignName || campaignTitle, entry.campaignDay, entry.entryDate].join("|");
    grouped.set(key, [...(grouped.get(key) ?? []), entry]);
  }

  for (const groupEntries of [...grouped.values()].sort(compareFieldDiaryGroups)) {
    sheet.addRow({
      campaign: groupEntries[0]?.campaignName || campaignTitle,
      campaignDay: groupEntries[0]?.campaignDay ?? "",
      entryDate: formatExportDate(groupEntries[0]?.entryDate),
      entries: groupEntries.length,
      points: uniqueExportValues(groupEntries.map((entry) => entry.sia || entry.locationName)).length,
      municipalities: uniqueExportValues(groupEntries.map((entry) => entry.municipality)).length,
      coordinates: groupEntries.filter((entry) => entry.latitude && entry.longitude).length,
      occurrences: groupEntries.filter((entry) => entry.hasOccurrence).length,
      followUps: groupEntries.filter((entry) => entry.requiresFollowUp !== "Não").length,
      activities: uniqueExportValues(groupEntries.flatMap((entry) => entry.activities)).join("; "),
      waterConditions: uniqueExportValues(groupEntries.flatMap((entry) => entry.waterVisualConditions)).join("; "),
    });
  }

  styleWorksheet(sheet, "K");
}

export function addCampaignResultsSheet(
  workbook: Workbook,
  points: LaboratoryRiskPoint[],
  diaryEntries: FieldDiaryEntry[],
) {
  const sheet = workbook.addWorksheet("Resultados por ponto", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    { header: "Campanha", key: "campaign", width: 34 },
    { header: "SIA", key: "sia", width: 16 },
    { header: "Amostra", key: "sampleId", width: 18 },
    { header: "Ponto/local", key: "point", width: 34 },
    { header: "Corpo hídrico", key: "waterBody", width: 34 },
    { header: "Município", key: "municipality", width: 22 },
    { header: "Data", key: "date", width: 14 },
    { header: "Latitude efetiva", key: "latitude", width: 18 },
    { header: "Longitude efetiva", key: "longitude", width: 18 },
    { header: "Ranking", key: "ranking", width: 12 },
    { header: "Score integrado", key: "score", width: 16 },
    { header: "Classificação integrada", key: "classification", width: 24 },
    { header: "Risco ambiental", key: "environmentalRisk", width: 24 },
    { header: "Risco operacional", key: "operationalRisk", width: 24 },
    { header: "Risco sanitário", key: "sanitaryRisk", width: 24 },
    { header: "Marcadores eDNA", key: "markers", width: 42 },
    { header: "Sinal eDNA", key: "ednaSignal", width: 28 },
    { header: "Confiança", key: "confidence", width: 18 },
    { header: "Síntese técnica", key: "summary", width: 54 },
    { header: "Recomendações", key: "recommendations", width: 54 },
    { header: "Status laboratorial", key: "laboratoryStatus", width: 20 },
    { header: "Acessibilidade registrada", key: "accessibility", width: 24 },
    { header: "Atividades registradas", key: "activities", width: 36 },
    { header: "Condições da água registradas", key: "waterConditions", width: 42 },
    { header: "Ocorrência registrada?", key: "hasOccurrence", width: 22 },
    { header: "Tipo de ocorrência", key: "occurrenceType", width: 28 },
    { header: "Problema/descrição", key: "occurrenceDescription", width: 48 },
    { header: "Follow-up", key: "followUp", width: 20 },
    { header: "Notas de follow-up", key: "followUpNotes", width: 48 },
  ];

  for (const point of points) {
    const diaryEntry = findDiaryEntryForMapPoint(point, diaryEntries);
    sheet.addRow({
      campaign: point.campaign,
      sia: point.code,
      sampleId: point.sampleId,
      point: point.point ?? point.waterBody,
      waterBody: point.waterBody,
      municipality: point.municipality,
      date: formatExportDate(point.date),
      latitude: point.effective?.lat ?? "",
      longitude: point.effective?.lon ?? "",
      ranking: point.rankingPosition ?? "",
      score: point.score ?? "",
      classification: point.riskClassification,
      environmentalRisk: point.environmentalRisk,
      operationalRisk: point.operationalRisk,
      sanitaryRisk: point.sanitaryRisk,
      markers: point.detectedMarkers.join("; "),
      ednaSignal: point.ednaSignal,
      confidence: point.confidence,
      summary: point.resultSummary,
      recommendations: point.recommendations,
      laboratoryStatus: point.laboratoryStatus,
      accessibility: diaryEntry?.pointAccessibility ?? "",
      activities: diaryEntry?.activities.join("; ") ?? "",
      waterConditions: diaryEntry?.waterVisualConditions.join("; ") ?? "",
      hasOccurrence: diaryEntry ? (diaryEntry.hasOccurrence ? "Sim" : "Não") : "",
      occurrenceType: diaryEntry?.occurrenceType ?? "",
      occurrenceDescription: diaryEntry?.occurrenceDescription ?? "",
      followUp: diaryEntry?.requiresFollowUp ?? "",
      followUpNotes: diaryEntry?.followUpNotes ?? "",
    });
  }

  styleWorksheet(sheet, "AC");
}

export function addFieldDiaryEntriesSheet(
  workbook: Workbook,
  entries: FieldDiaryEntry[],
) {
  const sheet = workbook.addWorksheet(FIELD_DIARY_ENTRIES_SHEET_NAME, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    { header: "Campanha", key: "campaignName", width: 34 },
    { header: "ID da campanha", key: "campaignId", width: 26 },
    { header: "Dia da campanha", key: "campaignDay", width: 16 },
    { header: "Data", key: "entryDate", width: 14 },
    { header: "Horário", key: "collectionTime", width: 12 },
    { header: "Local/ponto", key: "locationName", width: 32 },
    { header: "SIA", key: "sia", width: 16 },
    { header: "Amostras/réplicas eDNA", key: "samplesReplicasEdna", width: 22 },
    { header: "ID Zooplâncton", key: "zooplanktonId", width: 18 },
    { header: "Latitude", key: "latitude", width: 14 },
    { header: "Longitude", key: "longitude", width: 14 },
    { header: "Município", key: "municipality", width: 22 },
    { header: "Atividades", key: "activities", width: 36 },
    { header: "Condições visuais da água", key: "waterVisualConditions", width: 40 },
    { header: "Ocorrência?", key: "hasOccurrence", width: 14 },
    { header: "Tipo de ocorrência", key: "occurrenceType", width: 26 },
    { header: "Descrição da ocorrência", key: "occurrenceDescription", width: 44 },
    { header: "Requer follow-up", key: "requiresFollowUp", width: 18 },
    { header: "Notas de follow-up", key: "followUpNotes", width: 44 },
    { header: "Clima", key: "weatherConditions", width: 20 },
    { header: "Acessibilidade", key: "pointAccessibility", width: 18 },
    { header: "Resumo diário", key: "dailySummary", width: 48 },
    { header: "Status", key: "status", width: 14 },
    { header: "Equipe", key: "createdByName", width: 24 },
    { header: "Criado em", key: "createdAt", width: 22 },
    { header: "Atualizado em", key: "updatedAt", width: 22 },
    // No fim, para não mudar a posição das colunas que já existiam.
    { header: "Turbidez visual", key: "waterTurbidity", width: 16 },
    { header: "Chuva nas últimas 24 h", key: "rainLast24h", width: 18 },
  ];

  for (const entry of entries) {
    sheet.addRow({
      campaignName: entry.campaignName,
      campaignId: entry.campaignId ?? "",
      campaignDay: entry.campaignDay,
      entryDate: formatExportDate(entry.entryDate),
      collectionTime: entry.collectionTime,
      locationName: entry.locationName,
      sia: entry.sia ?? "",
      samplesReplicasEdna: entry.samplesReplicasEdna ?? "",
      zooplanktonId: entry.zooplanktonId ?? "",
      latitude: entry.latitude ?? "",
      longitude: entry.longitude ?? "",
      municipality: entry.municipality,
      activities: entry.activities.join("; "),
      waterVisualConditions: entry.waterVisualConditions.join("; "),
      hasOccurrence: entry.hasOccurrence ? "Sim" : "Não",
      occurrenceType: entry.occurrenceType ?? "",
      occurrenceDescription: entry.occurrenceDescription ?? "",
      requiresFollowUp: entry.requiresFollowUp,
      followUpNotes: entry.followUpNotes ?? "",
      weatherConditions: entry.weatherConditions ?? "",
      pointAccessibility: entry.pointAccessibility ?? "",
      dailySummary: entry.dailySummary,
      status: entry.status,
      createdByName: entry.createdByName ?? "",
      createdAt: formatExportDateTime(entry.createdAt),
      updatedAt: formatExportDateTime(entry.updatedAt),
      waterTurbidity: waterTurbidityLabel(entry.waterTurbidity),
      rainLast24h: rainLast24hLabel(entry.rainLast24h),
    });
  }

  styleWorksheet(sheet, "AB");
}

/**
 * Aba "Por ponto (SIA)": uma linha por ponto coletado, com o volume de cada réplica
 * e do branco. As regras das linhas ficam em lib/point-collection-sheet; aqui é só o Excel.
 * A célula do volume que a equipe não conferiu sai com fundo âmbar.
 */
export function addPointCollectionSheet(workbook: Workbook, input: PointSheetInput) {
  const sheet = workbook.addWorksheet(POINT_SHEET_NAME, {
    views: [{ state: "frozen", xSplit: 5, ySplit: 1 }],
  });
  sheet.columns = POINT_SHEET_COLUMNS.map((column) => ({ ...column }));

  const rows = buildPointSheetRows(input);
  let uncheckedVolumes = 0;

  for (const row of rows) {
    const added = sheet.addRow(row.cells);

    for (const key of row.uncheckedKeys) {
      added.getCell(key).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: UNCHECKED_VOLUME_FILL },
      };
      uncheckedVolumes += 1;
    }
  }

  sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
  sheet.getRow(1).height = 44;
  styleWorksheet(sheet, sheet.getColumn(POINT_SHEET_COLUMNS.length).letter);

  return { rows: rows.length, uncheckedVolumes };
}

/**
 * Aba "Leia-me": diz, em linguagem simples, o que cada aba da planilha traz.
 * `withPointSheet: false` quando a aba por ponto ficou de fora (sem leitura das amostras).
 */
export function addFieldDiaryGuideSheet(workbook: Workbook, options: { withPointSheet: boolean }) {
  const sheet = workbook.addWorksheet(FIELD_DIARY_GUIDE_SHEET_NAME);
  sheet.columns = [
    { header: "Aba ou coluna", key: "name", width: 34 },
    { header: "O que traz", key: "text", width: 110 },
  ];

  const lines: Array<[string, string]> = [
    ...(options.withPointSheet
      ? ([
          [
            POINT_SHEET_NAME,
            "Uma linha por ponto coletado (um registro de campo). Traz data, hora, coordenadas, distância ao ponto planejado, o volume filtrado de cada réplica (R1 a R5) e do branco, o tempo de filtração, a condição da água e as observações.",
          ],
          [
            "Volume filtrado R1 a R5 e do branco",
            "O volume que efetivamente passou pelo filtro em cada réplica, como a equipe registrou no aplicativo. Sempre em mL. Célula com fundo âmbar = a equipe não confirmou o volume no aplicativo (ficou o valor padrão). A coluna \"Volume não conferido em\" lista essas réplicas por escrito. Em coleta anterior a esta regra, o aplicativo não sabe se alguém mediu: volume igual ao padrão (250 mL) aparece como não conferido, e volume diferente do padrão aparece como conferido, porque alguém digitou.",
          ],
          [
            "Outras amostras",
            "O que não tem coluna própria: réplicas de água além da quinta, brancos além do primeiro e o plâncton, cada um com seu volume.",
          ],
          [
            "Filtração (min)",
            "Minutos entre o toque em \"Começou\" e em \"Terminou\" de cada réplica. Em branco quando a equipe não marcou as duas horas.",
          ],
          [
            "Distância ao ponto planejado (m)",
            "Distância entre a coordenada registrada no campo e a coordenada planejada do ponto. É a que o aplicativo gravou quando a equipe definiu o ponto; nos registros anteriores a essa regra, é calculada na hora de exportar e pode ficar em branco (falta uma das coordenadas, a coordenada do registro é a própria planejada, ou quem exportou não tem permissão para ver as planejadas).",
          ],
          [
            "Raio do ponto e Fora do raio",
            "Cada ponto tem um raio (2 km por padrão; a campanha pode definir outro para um ponto). Coleta registrada fora do raio só é salva com a justificativa, que vai na coluna \"Justificativa da distância\". Em branco nos registros anteriores à regra.",
          ],
          [
            "Ponto definido por",
            "Como a equipe definiu o ponto do registro: confirmando a sugestão do GPS ou escolhendo na lista. O aplicativo nunca troca o ponto sozinho.",
          ],
          [
            "Turbidez (NTU)",
            "Só aparece quando a equipe mediu com turbidímetro (medição mais rasa do ponto). A \"Turbidez visual\" é a escala a olho: clara, pouco turva, turva ou muito turva.",
          ],
        ] as Array<[string, string]>)
      : []),
    [
      FIELD_DIARY_SUMMARY_SHEET_NAME,
      "Uma linha por dia de campo de cada campanha: quantos registros e pontos foram feitos no dia, quantos têm coordenada e ocorrência. É a soma do dia, não o detalhe de cada ponto. Até a versão 2.1.9 esta aba se chamava \"Resumo agregado\".",
    ],
    [
      FIELD_DIARY_ENTRIES_SHEET_NAME,
      "Uma linha por registro de campo, com todos os campos do registro (atividades, ocorrência, acompanhamento, clima, resumo da equipe).",
    ],
  ];

  for (const [name, text] of lines) {
    sheet.addRow({ name, text });
  }

  sheet.getColumn("text").alignment = { vertical: "top", wrapText: true };
  sheet.getColumn("name").alignment = { vertical: "top", wrapText: true };
  sheet.getColumn("name").font = { bold: true };
  styleWorksheet(sheet, "B", { filter: false });
}

export function addPublishedResultsSheets(workbook: Workbook, publication: ResultsPublication) {
  const ranking = workbook.addWorksheet("Resultados por ponto", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ranking.columns = [
    { header: "Campanha", key: "campaign", width: 34 },
    { header: "Amostra", key: "sampleId", width: 18 },
    { header: "Ponto/local", key: "pointName", width: 34 },
    { header: "Corpo hídrico", key: "waterBody", width: 34 },
    { header: "Município", key: "municipality", width: 22 },
    { header: "Data", key: "campaignDate", width: 18 },
    { header: "Ranking", key: "position", width: 12 },
    { header: "Score integrado", key: "score", width: 18 },
    { header: "Classificação integrada", key: "classification", width: 24 },
    { header: "Confiança", key: "confidence", width: 18 },
    { header: "Justificativa técnica", key: "technicalJustification", width: 54 },
    { header: "Recomendações", key: "recommendations", width: 54 },
  ];
  publication.rankingRows.forEach((row) => ranking.addRow({
    campaign: publication.campaignTitle,
    ...row,
    position: row.position ?? "Não calculado",
    score: row.score ?? "Não calculado",
    classification: row.classification ?? "Não calculado",
  }));
  styleWorksheet(ranking, "L");

  const molecular = workbook.addWorksheet("Banco molecular", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const keys = Object.keys(publication.molecularRows[0] ?? {});
  molecular.columns = keys.map((key) => ({ header: key, key, width: 22 }));
  publication.molecularRows.forEach((row) => molecular.addRow(row));
  if (keys.length) styleWorksheet(molecular, molecular.getColumn(keys.length).letter);
}

export function styleWorksheet(sheet: Worksheet, lastColumn: string, options: { filter?: boolean } = {}) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF004262" },
  };

  if (options.filter !== false) {
    sheet.autoFilter = `A1:${lastColumn}1`;
  }
}

export function compareFieldDiaryGroups(left: FieldDiaryEntry[], right: FieldDiaryEntry[]) {
  const leftEntry = left[0];
  const rightEntry = right[0];

  if (!leftEntry || !rightEntry) {
    return left.length - right.length;
  }

  return (
    leftEntry.entryDate.localeCompare(rightEntry.entryDate) ||
    leftEntry.campaignDay - rightEntry.campaignDay ||
    leftEntry.campaignName.localeCompare(rightEntry.campaignName, "pt-BR")
  );
}

export function uniqueExportValues(values: Array<string | number | null | undefined>) {
  return [...new Set(values.map((value) => String(value ?? "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR", { numeric: true }),
  );
}

export function formatExportDate(value: string | undefined | null) {
  if (!value) {
    return "";
  }

  const datePart = value.slice(0, 10);
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function formatExportDateTime(value: string | undefined | null) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function slugifyFileName(value: string) {
  return String(value || "campanha")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

export function buildCampaignResultsFileName(campaignTitle: string, date = new Date()) {
  const dateStamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

  return `${slugifyFileName(campaignTitle)}-resultados-${dateStamp}.xlsx`;
}

export async function downloadWorkbook(workbook: Workbook, fileName: string) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, fileName);
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
