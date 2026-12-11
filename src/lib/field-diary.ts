import { brazilIsoDate } from "@/lib/brazil-time";
import { canUseBrowserOnlyPersistence } from "@/lib/browser-persistence";
import { campaignIdentityKey } from "@/lib/campaign-identity";
import {
  normalizeGpsAccuracy,
  parseCoordinateSource,
  type CoordinateSource,
} from "@/lib/collection-capture";
import { coordinateToText } from "@/lib/coordinates";
import {
  canonicalOccurrenceType,
  canonicalPointAccessibility,
  canonicalVocabularyList,
  canonicalWeatherCondition,
  type PointAccessibility,
  type WeatherCondition,
} from "@/lib/field-diary-vocabulary";
import {
  inferPointExecutionStatus,
  parsePointExecutionStatus,
  type PointExecutionStatus,
} from "@/lib/point-execution-status";
import {
  cleanPointDistanceReason,
  normalizePointDistance,
  normalizeStoredPointRadius,
  parsePointChoice,
  type PointChoice,
} from "@/lib/point-confirmation";
import {
  parseRainLast24h,
  parseWaterTurbidity,
  type RainLast24h,
  type WaterTurbidity,
} from "@/lib/water-observation";

/** Situação gravada no registro ou, sem ela, a inferida pelos dados de campo. */
export function effectiveExecutionStatus(
  entry: Pick<
    FieldDiaryEntry,
    | "executionStatus"
    | "activities"
    | "occurrenceType"
    | "hasOccurrence"
    | "pointAccessibility"
    | "collectionTime"
    | "samplesReplicasEdna"
    | "zooplanktonId"
  >,
): PointExecutionStatus {
  return parsePointExecutionStatus(entry.executionStatus) ?? inferPointExecutionStatus(entry);
}

export {
  activityOptions,
  occurrenceTypeOptions,
  pointAccessibilityOptions,
  waterVisualConditionOptions,
  weatherConditionOptions,
  type PointAccessibility,
  type WeatherCondition,
} from "@/lib/field-diary-vocabulary";
export type { PointExecutionStatus } from "@/lib/point-execution-status";

export const FIELD_DIARY_STORAGE_KEY = "yvae:field-diary-entries";
export const FIELD_DIARY_UPDATED_EVENT = "yvae:field-diary-updated";

export const followUpOptions = ["Não", "Sim", "Avaliar posteriormente"] as const;
export const fieldDiaryStatusOptions = ["Rascunho", "Enviado", "Revisado"] as const;
export type FieldDiaryStatus = (typeof fieldDiaryStatusOptions)[number];
export type FieldDiaryFollowUp = (typeof followUpOptions)[number];

export type FieldDiaryEntry = {
  id: string;
  campaignId?: string | null;
  campaignName: string;
  campaignDay: number;
  entryDate: string;
  fieldTeamName?: string | null;
  fieldTeamMembers: string[];
  collectionTime: string;
  locationName: string;
  sia?: string | null;
  samplesReplicasEdna?: string | null;
  zooplanktonId?: string | null;
  // Texto no formulário; no banco é numeric(9,6) conferido (ver lib/coordinates).
  latitude?: string | null;
  longitude?: string | null;
  // De onde veio a coordenada: GPS do celular, coordenada planejada do ponto ou
  // digitada. Vazio nos registros antigos e nos importados de planilha.
  coordinateSource?: CoordinateSource | null;
  // Precisão informada pelo aparelho, em metros (só quando a origem é o GPS).
  gpsAccuracyM?: number | null;
  // Momento em que a pessoa tocou em "Iniciar coleta" (relógio do aparelho).
  collectionStartedAt?: string | null;
  // Situação do ponto (mesmos códigos do IAGen). "relocated" exige motivo.
  executionStatus?: PointExecutionStatus;
  relocationReason?: string | null;
  // Confirmação do ponto (ver lib/point-confirmation). Vazios nos registros de antes
  // da regra, nos importados de planilha e quando o ponto não tem coordenada planejada.
  // Distância, em metros, entre a coordenada registrada e a planejada do ponto.
  plannedDistanceM?: number | null;
  // Raio que valia para o ponto quando a distância foi calculada, em metros.
  pointRadiusM?: number | null;
  // Como o ponto foi definido: sugestão do GPS confirmada ou escolha na lista.
  pointChoice?: PointChoice | null;
  // Por que a coleta foi registrada fora do raio do ponto.
  pointDistanceReason?: string | null;
  municipality: string;
  activities: string[];
  waterVisualConditions: string[];
  // Turbidez visual da água no ponto, numa escala de quatro níveis (ver lib/water-observation).
  // Vazio = não anotada (registros de antes da regra e importados de planilha).
  waterTurbidity?: WaterTurbidity | "";
  // Choveu nas últimas 24 horas antes da coleta? Vazio = não anotado.
  rainLast24h?: RainLast24h | "";
  hasOccurrence: boolean;
  occurrenceType?: string | null;
  occurrenceDescription?: string | null;
  requiresFollowUp: FieldDiaryFollowUp;
  followUpNotes?: string | null;
  weatherConditions?: WeatherCondition | "";
  pointAccessibility?: PointAccessibility | "";
  dailySummary: string;
  status: FieldDiaryStatus;
  createdBy?: string | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  photos: FieldDiaryPhoto[];
  // Governança de importação (ver import-governance): decide se uma nova planilha
  // da campanha pode sobrescrever este registro.
  governanceStatus?: FieldDiaryGovernanceStatus;
  // Ordem de coleta = ordem das linhas da planilha dentro do dia (afeta o traçado).
  collectionOrder?: number | null;
  // Marca registros que existem no app mas não vieram na última planilha importada
  // (nunca apagamos automaticamente).
  missingInImport?: boolean;
  // Só na tela, nunca vai para a nuvem: o registro está guardado neste aparelho
  // esperando sinal ("pending") ou a nuvem recusou algo dele ("attention").
  deviceState?: "pending" | "attention";
  deviceProblem?: string;
};

export const fieldDiaryGovernanceStatuses = [
  "importado",
  "em_revisao",
  "consolidado",
  "corrigido",
] as const;

export type FieldDiaryGovernanceStatus = (typeof fieldDiaryGovernanceStatuses)[number];

export function normalizeGovernanceStatus(value: unknown): FieldDiaryGovernanceStatus {
  return fieldDiaryGovernanceStatuses.includes(value as FieldDiaryGovernanceStatus)
    ? (value as FieldDiaryGovernanceStatus)
    : "importado";
}

// Um registro está protegido contra sobrescrita automática por planilha quando já
// saiu do estado preliminar "importado".
export function isGovernanceProtected(status: unknown): boolean {
  return normalizeGovernanceStatus(status) !== "importado";
}

export type FieldDiaryPhoto = {
  id: string;
  url: string;
  caption?: string | null;
  bucket?: string | null;
  path?: string | null;
  fileName?: string | null;
  width?: number | null;
  height?: number | null;
  uploadedAt?: string | null;
};

export type FieldDiaryPayload = Omit<FieldDiaryEntry, "id" | "createdAt" | "updatedAt"> & {
  id?: string;
};

/** Hoje em Curitiba (AAAA-MM-DD). Em UTC, depois das 21h já seria o dia seguinte. */
export function todayIsoDate() {
  return brazilIsoDate();
}

export function createEmptyFieldDiaryPayload(): FieldDiaryPayload {
  return {
    campaignId: "campanha-1-verao-2026",
    campaignName: "1ª Campanha - Verão 2026",
    campaignDay: 1,
    entryDate: todayIsoDate(),
    fieldTeamName: "",
    fieldTeamMembers: [],
    collectionTime: "",
    locationName: "",
    sia: "",
    samplesReplicasEdna: "",
    zooplanktonId: "",
    latitude: "",
    longitude: "",
    coordinateSource: null,
    gpsAccuracyM: null,
    collectionStartedAt: null,
    executionStatus: undefined,
    relocationReason: "",
    plannedDistanceM: null,
    pointRadiusM: null,
    pointChoice: null,
    pointDistanceReason: "",
    municipality: "",
    activities: [],
    waterVisualConditions: [],
    waterTurbidity: "",
    rainLast24h: "",
    hasOccurrence: false,
    occurrenceType: "",
    occurrenceDescription: "",
    requiresFollowUp: "Não",
    followUpNotes: "",
    weatherConditions: "",
    pointAccessibility: "",
    dailySummary: "",
    status: "Rascunho",
    createdBy: "",
    createdByName: "",
    photos: [],
  };
}

export function readFieldDiaryEntriesFromStorage() {
  if (typeof window === "undefined" || !canUseBrowserOnlyPersistence()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(FIELD_DIARY_STORAGE_KEY);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);

    return Array.isArray(parsed)
        ? dedupeFieldDiaryEntries(
            parsed.map(normalizeFieldDiaryEntry).filter((entry): entry is FieldDiaryEntry => entry !== null),
          )
      : [];
  } catch {
    return [];
  }
}

export function cacheFieldDiaryEntries(entries: FieldDiaryEntry[]) {
  if (!canUseBrowserOnlyPersistence()) {
    return;
  }

  window.localStorage.setItem(FIELD_DIARY_STORAGE_KEY, JSON.stringify(entries));
  window.dispatchEvent(new Event(FIELD_DIARY_UPDATED_EVENT));
}

export async function readFieldDiaryEntries() {
  const localEntries = readFieldDiaryEntriesFromStorage();

  try {
    const response = await fetch("/api/field-diary", {
      cache: "no-store",
    });

    if (!response.ok) {
      return canUseBrowserOnlyPersistence() ? localEntries : [];
    }

    const payload = (await response.json()) as { entries?: unknown };
    const entries = Array.isArray(payload.entries)
      ? payload.entries.map(normalizeFieldDiaryEntry).filter((entry): entry is FieldDiaryEntry => entry !== null)
      : [];

    const dedupedEntries = dedupeFieldDiaryEntries(entries);
    cacheFieldDiaryEntries(dedupedEntries);
    return dedupedEntries;
  } catch {
    return canUseBrowserOnlyPersistence() ? localEntries : [];
  }
}

/** Registro pronto para gravar, a partir do que está no formulário. */
export function prepareFieldDiaryEntry(payload: FieldDiaryPayload, createdAt?: string): FieldDiaryEntry {
  const now = new Date().toISOString();

  return {
    ...payload,
    id: payload.id ?? crypto.randomUUID(),
    campaignId: payload.campaignId ?? null,
    fieldTeamName: payload.fieldTeamName ?? "",
    fieldTeamMembers: toStringArray(payload.fieldTeamMembers),
    sia: payload.sia ?? "",
    collectionTime: payload.collectionTime ?? "",
    samplesReplicasEdna: payload.samplesReplicasEdna ?? "",
    zooplanktonId: payload.zooplanktonId ?? "",
    occurrenceType: payload.hasOccurrence ? payload.occurrenceType : "",
    occurrenceDescription: payload.hasOccurrence ? payload.occurrenceDescription : "",
    followUpNotes: payload.followUpNotes ?? "",
    weatherConditions: payload.weatherConditions ?? "",
    pointAccessibility: payload.pointAccessibility ?? "",
    createdBy: payload.createdBy ?? "",
    createdByName: payload.createdByName ?? "",
    photos: normalizeFieldDiaryPhotos(payload.photos),
    createdAt: createdAt ?? now,
    updatedAt: now,
  };
}

const ENTRY_SEND_TIMEOUT_MS = 25000;

/**
 * Resultado de mandar um registro para a nuvem:
 * - saved: gravado (a nuvem pode ter devolvido outro id, quando já havia registro do ponto e da data);
 * - offline: sem sinal, sem resposta a tempo ou nuvem fora do ar por um momento (dá para tentar depois);
 * - session: a sessão expirou (dá para tentar depois de entrar de novo);
 * - refused: a nuvem recusou; a mensagem diz o que corrigir.
 */
export type FieldDiaryEntrySend =
  | { kind: "saved"; entry: FieldDiaryEntry }
  | { kind: "offline" }
  | { kind: "session"; error: string }
  | { kind: "refused"; status: number; error: string };

export async function sendFieldDiaryEntry(entry: FieldDiaryEntry, method: "POST" | "PUT"): Promise<FieldDiaryEntrySend> {
  let body: string;
  try {
    body = JSON.stringify({ entry: pickFieldDiaryEntryFields(entry) });
  } catch (error) {
    console.error("[field-diary] registro não pôde ser preparado para envio", error);
    return {
      kind: "refused",
      status: 0,
      error: `O app não conseguiu preparar o registro para envio (erro interno). Feche o formulário, abra de novo e tente outra vez. ${FIELD_DIARY_KEEP_DATA}`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ENTRY_SEND_TIMEOUT_MS);

  try {
    const response = await fetch("/api/field-diary", {
      method,
      headers: {
        "Content-Type": "application/json",
      },
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      const rejection = (await response.json().catch(() => ({}))) as { error?: unknown };
      const serverMessage = typeof rejection.error === "string" ? rejection.error.trim() : "";

      if (isTransientStatus(response.status)) {
        return { kind: "offline" };
      }

      // Recusa de validação (coordenada, motivo da realocação, duplicidade): a
      // mensagem volta ao formulário.
      if (response.status === 400 || response.status === 409 || response.status === 422) {
        return {
          kind: "refused",
          status: response.status,
          error: serverMessage || "O registro foi recusado. Confira os dados e tente de novo.",
        };
      }

      if (response.status === 401) {
        return { kind: "session", error: fieldDiarySaveFailureMessage(401, serverMessage) };
      }

      return { kind: "refused", status: response.status, error: fieldDiarySaveFailureMessage(response.status, serverMessage) };
    }

    const result = (await response.json().catch(() => ({}))) as { entry?: unknown };
    return { kind: "saved", entry: normalizeFieldDiaryEntry(result.entry) ?? entry };
  } catch {
    return { kind: "offline" };
  } finally {
    clearTimeout(timer);
  }
}

/** Sem sinal ou nuvem fora do ar por um momento: vale tentar de novo depois. */
export function isTransientStatus(status: number) {
  return status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
}

/**
 * Grava um registro de campo direto na nuvem (ou, rodando no computador local, no
 * navegador). Sem sinal, devolve "none": quem guarda no aparelho para enviar
 * depois é lib/field-record-sync.
 */
export async function saveFieldDiaryEntry(payload: FieldDiaryPayload) {
  const localEntries = readFieldDiaryEntriesFromStorage();
  const entry = prepareFieldDiaryEntry(payload, localEntries.find((item) => item.id === payload.id)?.createdAt);
  const sent = await sendFieldDiaryEntry(entry, entry.id === payload.id ? "PUT" : "POST");

  if (sent.kind === "saved") {
    const savedEntry = sent.entry;
    const refreshedEntries = [
      savedEntry,
      ...localEntries.filter((item) => item.id !== savedEntry.id),
    ].sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.updatedAt.localeCompare(a.updatedAt));

    cacheFieldDiaryEntries(refreshedEntries);
    return { entry: savedEntry, persistence: "cloud" as const };
  }

  if (sent.kind === "refused" && (sent.status === 0 || sent.status === 400 || sent.status === 409 || sent.status === 422)) {
    return { entry, persistence: "none" as const, error: sent.error };
  }

  if (canUseBrowserOnlyPersistence()) {
    const nextEntries = mergeLocalFieldDiaryEntry(localEntries, entry);
    cacheFieldDiaryEntries(nextEntries);
    return { entry, persistence: "browser" as const };
  }

  return {
    entry,
    persistence: "none" as const,
    error: sent.kind === "offline" ? FIELD_DIARY_OFFLINE_MESSAGE : sent.error,
  };
}

/** Só os campos do registro vão para a nuvem; qualquer outro valor que tenha
 * entrado no formulário por engano (como um evento de clique) fica de fora. */
export const FIELD_DIARY_ENTRY_FIELDS = [
  "id", "campaignId", "campaignName", "campaignDay", "entryDate", "fieldTeamName", "fieldTeamMembers",
  "collectionTime", "locationName", "sia", "samplesReplicasEdna", "zooplanktonId", "latitude", "longitude",
  "coordinateSource", "gpsAccuracyM", "collectionStartedAt", "executionStatus", "relocationReason", "municipality", "activities", "waterVisualConditions",
  "waterTurbidity", "rainLast24h", "plannedDistanceM", "pointRadiusM", "pointChoice", "pointDistanceReason", "hasOccurrence",
  "occurrenceType", "occurrenceDescription", "requiresFollowUp", "followUpNotes", "weatherConditions",
  "pointAccessibility", "dailySummary", "status", "createdBy", "createdByName", "createdAt", "updatedAt", "photos",
  "governanceStatus", "collectionOrder", "missingInImport",
] as const satisfies ReadonlyArray<keyof FieldDiaryEntry>;

/**
 * Campos do registro que o formulário não mostra nem edita: quem cuida deles é a
 * nuvem (datas, governança) ou a importação da planilha (ordem, ausência).
 */
export const FIELD_DIARY_FIELDS_OUTSIDE_FORM = [
  "createdAt", "updatedAt", "governanceStatus", "collectionOrder", "missingInImport",
] as const satisfies ReadonlyArray<keyof FieldDiaryEntry>;

/**
 * Registro gravado → formulário de edição. Leva todos os campos que o formulário
 * mostra ou edita. Campo que ficar de fora some da tela ao reabrir o registro e pode
 * ser apagado na gravação seguinte; por isso a lista é uma só, conferida por teste
 * contra FIELD_DIARY_ENTRY_FIELDS.
 */
export function fieldDiaryEntryToPayload(
  entry: FieldDiaryEntry,
  fallbackCampaignId: string,
  fallbackCampaignName: string,
): FieldDiaryPayload {
  return {
    id: entry.id,
    campaignId: entry.campaignId || fallbackCampaignId,
    campaignName: entry.campaignName || fallbackCampaignName,
    campaignDay: entry.campaignDay,
    entryDate: entry.entryDate,
    collectionTime: entry.collectionTime,
    fieldTeamName: entry.fieldTeamName,
    fieldTeamMembers: entry.fieldTeamMembers ?? [],
    locationName: entry.locationName,
    sia: entry.sia,
    samplesReplicasEdna: entry.samplesReplicasEdna,
    zooplanktonId: entry.zooplanktonId,
    latitude: entry.latitude,
    longitude: entry.longitude,
    coordinateSource: entry.coordinateSource ?? null,
    gpsAccuracyM: entry.gpsAccuracyM ?? null,
    collectionStartedAt: entry.collectionStartedAt ?? null,
    executionStatus: entry.executionStatus,
    relocationReason: entry.relocationReason ?? "",
    plannedDistanceM: entry.plannedDistanceM ?? null,
    pointRadiusM: entry.pointRadiusM ?? null,
    pointChoice: entry.pointChoice ?? null,
    pointDistanceReason: entry.pointDistanceReason ?? "",
    municipality: entry.municipality,
    activities: entry.activities,
    waterVisualConditions: entry.waterVisualConditions,
    waterTurbidity: entry.waterTurbidity ?? "",
    rainLast24h: entry.rainLast24h ?? "",
    hasOccurrence: entry.hasOccurrence,
    occurrenceType: entry.occurrenceType,
    occurrenceDescription: entry.occurrenceDescription,
    requiresFollowUp: entry.requiresFollowUp,
    followUpNotes: entry.followUpNotes,
    weatherConditions: entry.weatherConditions,
    pointAccessibility: entry.pointAccessibility,
    dailySummary: entry.dailySummary,
    status: entry.status,
    createdBy: entry.createdBy,
    createdByName: entry.createdByName,
    photos: entry.photos ?? [],
  };
}

export function pickFieldDiaryEntryFields(entry: FieldDiaryEntry) {
  const picked: Partial<Record<keyof FieldDiaryEntry, unknown>> = {};
  for (const field of FIELD_DIARY_ENTRY_FIELDS) {
    if (entry[field] !== undefined) picked[field] = entry[field];
  }
  return picked;
}

const FIELD_DIARY_KEEP_DATA = "Os dados preenchidos continuam no formulário.";
const FIELD_DIARY_OFFLINE_MESSAGE =
  `Sem conexão com o servidor: o registro não foi salvo. Confira a internet e toque em “Salvar registro” de novo. ${FIELD_DIARY_KEEP_DATA}`;

/**
 * Mensagem para quando a nuvem recusa a gravação por um motivo que não é de
 * preenchimento. Antes o app trocava o motivo real por uma frase genérica, e
 * quem estava em campo não sabia o que fazer.
 */
export function fieldDiarySaveFailureMessage(status: number, serverMessage = "") {
  if (status === 401) {
    return `Sua sessão expirou: o registro não foi salvo. Entre de novo no sistema (de preferência em outra aba, para não perder o formulário) e salve outra vez. ${FIELD_DIARY_KEEP_DATA}`;
  }

  if (status === 403) {
    return `${serverMessage || "Seu perfil não tem permissão para gravar registros de campo."} O registro não foi salvo. Peça ao administrador para conferir a permissão “Importar planilhas” da sua categoria. ${FIELD_DIARY_KEEP_DATA}`;
  }

  if (status === 413) {
    return `O registro ficou grande demais para o envio. Remova uma foto e tente de novo. ${FIELD_DIARY_KEEP_DATA}`;
  }

  const reason = serverMessage || "A nuvem não confirmou a gravação.";
  return `${reason} O registro não foi publicado para outros usuários (erro ${status}). Tente de novo em instantes. ${FIELD_DIARY_KEEP_DATA}`;
}

function mergeLocalFieldDiaryEntry(
  entries: FieldDiaryEntry[],
  entry: FieldDiaryEntry,
) {
  return [
    entry,
    ...entries.filter((item) => item.id !== entry.id),
  ].sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.updatedAt.localeCompare(a.updatedAt));
}

export function normalizeFieldDiaryEntry(value: unknown): FieldDiaryEntry | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<FieldDiaryEntry>;
  const campaignName = String(candidate.campaignName ?? "").trim();
  const locationName = String(candidate.locationName ?? "").trim();
  const municipality = String(candidate.municipality ?? "").trim();
  const dailySummary = String(candidate.dailySummary ?? "").trim();

  if (!candidate.id) {
    return null;
  }

  const entryDate = normalizeEntryDate(candidate.entryDate);
  const activities = canonicalVocabularyList("activities", candidate.activities, {
    zooplanktonId: candidate.zooplanktonId,
  });
  // Sem situação explícita fica indefinida: a situação é inferida só na gravação
  // e na exibição, para uma planilha sem a coluna não contradizer o app.
  const executionStatus = parsePointExecutionStatus(candidate.executionStatus) ?? undefined;
  const latitude = coordinateToText(candidate.latitude);
  const longitude = coordinateToText(candidate.longitude);
  // A origem só faz sentido com a coordenada preenchida; a precisão, só com GPS.
  const coordinateSource = latitude && longitude ? parseCoordinateSource(candidate.coordinateSource) : null;
  // A distância ao ponto planejado só existe com a coordenada preenchida.
  const plannedDistanceM = latitude && longitude ? normalizePointDistance(candidate.plannedDistanceM) : null;

  return {
    id: String(candidate.id),
    campaignId: candidate.campaignId ? String(candidate.campaignId) : null,
    campaignName,
    campaignDay: Number(candidate.campaignDay) || 1,
    entryDate,
    fieldTeamName: candidate.fieldTeamName ? String(candidate.fieldTeamName) : "",
    fieldTeamMembers: toStringArray(candidate.fieldTeamMembers),
    collectionTime: candidate.collectionTime ? String(candidate.collectionTime) : "",
    locationName,
    sia: candidate.sia ? String(candidate.sia) : "",
    samplesReplicasEdna: candidate.samplesReplicasEdna ? String(candidate.samplesReplicasEdna) : "",
    zooplanktonId: candidate.zooplanktonId ? String(candidate.zooplanktonId) : "",
    latitude,
    longitude,
    coordinateSource,
    gpsAccuracyM: coordinateSource === "gps" ? normalizeGpsAccuracy(candidate.gpsAccuracyM) : null,
    collectionStartedAt: normalizeTimestamp(candidate.collectionStartedAt),
    executionStatus,
    relocationReason: executionStatus === "relocated" && candidate.relocationReason
      ? String(candidate.relocationReason).trim()
      : "",
    plannedDistanceM,
    pointRadiusM: plannedDistanceM === null ? null : normalizeStoredPointRadius(candidate.pointRadiusM),
    pointChoice: parsePointChoice(candidate.pointChoice),
    pointDistanceReason: cleanPointDistanceReason(candidate.pointDistanceReason),
    municipality,
    activities,
    waterVisualConditions: canonicalVocabularyList("waterVisualConditions", candidate.waterVisualConditions),
    waterTurbidity: parseWaterTurbidity(candidate.waterTurbidity) ?? "",
    rainLast24h: parseRainLast24h(candidate.rainLast24h) ?? "",
    hasOccurrence: Boolean(candidate.hasOccurrence),
    occurrenceType: candidate.occurrenceType ? canonicalOccurrenceType(candidate.occurrenceType) : "",
    occurrenceDescription: candidate.occurrenceDescription ? String(candidate.occurrenceDescription) : "",
    requiresFollowUp: normalizeFollowUp(candidate.requiresFollowUp),
    followUpNotes: candidate.followUpNotes ? String(candidate.followUpNotes) : "",
    weatherConditions: normalizeWeatherCondition(candidate.weatherConditions),
    pointAccessibility: normalizePointAccessibility(candidate.pointAccessibility),
    dailySummary,
    status: normalizeStatus(candidate.status),
    createdBy: candidate.createdBy ? String(candidate.createdBy) : "",
    createdByName: candidate.createdByName ? String(candidate.createdByName) : "",
    createdAt: String(candidate.createdAt ?? new Date().toISOString()),
    updatedAt: String(candidate.updatedAt ?? candidate.createdAt ?? new Date().toISOString()),
    photos: normalizeFieldDiaryPhotos(candidate.photos),
    governanceStatus: normalizeGovernanceStatus(candidate.governanceStatus),
    collectionOrder:
      candidate.collectionOrder === null || candidate.collectionOrder === undefined
        ? null
        : Number(candidate.collectionOrder) || null,
    missingInImport: Boolean(candidate.missingInImport),
  };
}

function normalizeTimestamp(value: unknown) {
  if (!value) {
    return null;
  }

  const time = new Date(String(value)).getTime();

  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function toStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => String(item)).filter(Boolean)
    : [];
}

export function dedupeFieldDiaryEntries(entries: FieldDiaryEntry[]) {
  const byKey = new Map<string, FieldDiaryEntry>();

  for (const entry of entries) {
    const key = fieldDiaryEntryKey(entry);
    const existing = byKey.get(key);
    byKey.set(key, existing ? mergeFieldDiaryEntries(existing, entry) : entry);
  }

  return [...byKey.values()].sort(
    (a, b) => b.entryDate.localeCompare(a.entryDate) || b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function fieldDiaryEntryKey(
  entry: Pick<FieldDiaryEntry, "campaignName" | "entryDate" | "locationName" | "sia"> & {
    campaignId?: string | null;
  },
) {
  const pointKey = normalizePointKey(entry.sia) || normalizePointKey(entry.locationName);
  return [
    campaignIdentityKey(entry.campaignId, entry.campaignName),
    String(entry.entryDate ?? "").slice(0, 10),
    pointKey,
  ].join("|");
}

function mergeFieldDiaryEntries(base: FieldDiaryEntry, incoming: FieldDiaryEntry): FieldDiaryEntry {
  const preferred = scoreFieldDiaryEntry(incoming) >= scoreFieldDiaryEntry(base) ? incoming : base;
  const fallback = preferred === incoming ? base : incoming;
  // A origem e a precisão acompanham o registro de onde a coordenada veio. Com a
  // mesma coordenada nos dois, vale o que sabe dizer de onde ela veio.
  const sameCoordinates =
    (preferred.latitude ?? "") === (fallback.latitude ?? "") &&
    (preferred.longitude ?? "") === (fallback.longitude ?? "");
  const coordinateOwner = sameCoordinates
    ? preferred.coordinateSource ? preferred : fallback
    : preferred.latitude ? preferred : fallback;

  return {
    ...fallback,
    ...preferred,
    campaignId: preferred.campaignId || fallback.campaignId,
    campaignName: preferred.campaignName || fallback.campaignName,
    locationName: preferred.locationName || fallback.locationName,
    sia: preferred.sia || fallback.sia,
    collectionTime: preferred.collectionTime || fallback.collectionTime,
    samplesReplicasEdna: preferred.samplesReplicasEdna || fallback.samplesReplicasEdna,
    zooplanktonId: preferred.zooplanktonId || fallback.zooplanktonId,
    latitude: preferred.latitude || fallback.latitude,
    longitude: preferred.longitude || fallback.longitude,
    coordinateSource: coordinateOwner.coordinateSource ?? null,
    gpsAccuracyM: coordinateOwner.gpsAccuracyM ?? null,
    // A distância ao ponto planejado e o raio acompanham a coordenada de que foram medidos.
    plannedDistanceM: coordinateOwner.plannedDistanceM ?? null,
    pointRadiusM: coordinateOwner.pointRadiusM ?? null,
    pointChoice: preferred.pointChoice ?? fallback.pointChoice ?? null,
    pointDistanceReason: preferred.pointDistanceReason || fallback.pointDistanceReason || "",
    collectionStartedAt: preferred.collectionStartedAt || fallback.collectionStartedAt || null,
    municipality: preferred.municipality || fallback.municipality,
    activities: preferred.activities.length ? preferred.activities : fallback.activities,
    waterVisualConditions: preferred.waterVisualConditions.length
      ? preferred.waterVisualConditions
      : fallback.waterVisualConditions,
    waterTurbidity: preferred.waterTurbidity || fallback.waterTurbidity || "",
    rainLast24h: preferred.rainLast24h || fallback.rainLast24h || "",
    hasOccurrence: preferred.hasOccurrence || fallback.hasOccurrence,
    occurrenceType: preferred.occurrenceType || fallback.occurrenceType,
    occurrenceDescription: preferred.occurrenceDescription || fallback.occurrenceDescription,
    followUpNotes: preferred.followUpNotes || fallback.followUpNotes,
    weatherConditions: preferred.weatherConditions || fallback.weatherConditions,
    pointAccessibility: preferred.pointAccessibility || fallback.pointAccessibility,
    dailySummary: preferred.dailySummary || fallback.dailySummary,
    createdAt: base.createdAt < incoming.createdAt ? base.createdAt : incoming.createdAt,
    updatedAt: base.updatedAt > incoming.updatedAt ? base.updatedAt : incoming.updatedAt,
  };
}

function scoreFieldDiaryEntry(entry: FieldDiaryEntry) {
  return [
    entry.locationName,
    entry.sia,
    entry.collectionTime,
    entry.samplesReplicasEdna,
    entry.zooplanktonId,
    entry.latitude,
    entry.longitude,
    entry.municipality,
    entry.weatherConditions,
    entry.pointAccessibility,
    entry.occurrenceType,
    entry.occurrenceDescription,
    entry.followUpNotes,
    entry.dailySummary,
    entry.createdByName,
    entry.fieldTeamName,
  ].filter((value) => String(value ?? "").trim()).length +
    entry.activities.length +
    entry.waterVisualConditions.length +
    (entry.fieldTeamMembers ?? []).length +
    (entry.photos ?? []).length;
}

export function normalizeFieldDiaryPhotos(value: unknown): FieldDiaryPhoto[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item): FieldDiaryPhoto | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as Partial<FieldDiaryPhoto>;
      const url = String(candidate.url ?? "").trim();

      if (!url) {
        return null;
      }

      return {
        id: String(candidate.id || crypto.randomUUID()),
        url,
        caption: candidate.caption ? String(candidate.caption) : "",
        bucket: candidate.bucket ? String(candidate.bucket) : null,
        path: candidate.path ? String(candidate.path) : null,
        fileName: candidate.fileName ? String(candidate.fileName) : null,
        width: Number.isFinite(candidate.width) ? Number(candidate.width) : null,
        height: Number.isFinite(candidate.height) ? Number(candidate.height) : null,
        uploadedAt: candidate.uploadedAt ? String(candidate.uploadedAt) : null,
      };
    })
    .filter((photo): photo is FieldDiaryPhoto => photo !== null);
}

function normalizeKeyPart(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function normalizePointKey(value: unknown) {
  const normalized = normalizeKeyPart(value);
  const siaDigits = normalized.match(/^sia[\s-]*(\d+)$/)?.[1];

  if (siaDigits) {
    return `sia-${siaDigits.padStart(4, "0")}`;
  }

  return /^\d+$/.test(normalized) ? `sia-${normalized.padStart(4, "0")}` : normalized;
}

function normalizeFollowUp(value: unknown): FieldDiaryFollowUp {
  return followUpOptions.find((option) => option === value) ?? "Não";
}

function normalizeStatus(value: unknown): FieldDiaryStatus {
  return fieldDiaryStatusOptions.find((option) => option === value) ?? "Rascunho";
}

function normalizeWeatherCondition(value: unknown): WeatherCondition | "" {
  return canonicalWeatherCondition(value);
}

function normalizePointAccessibility(value: unknown): PointAccessibility | "" {
  return canonicalPointAccessibility(value);
}

function normalizeEntryDate(value: unknown) {
  const date = String(value ?? todayIsoDate()).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayIsoDate();
}
