/**
 * Amostras do ponto (fase 2 do padrão de coleta, docs/padrao-coleta-de-campo.md).
 *
 * Regras puras: como as amostras nascem dos padrões da campanha, como o código da
 * etiqueta acompanha o ponto, a data e a hora do registro, o que é conferido antes de
 * gravar e como os dois campos de texto antigos são preenchidos sozinhos. Nada
 * aqui fala com banco ou tela.
 */

import {
  COLLECTION_TEXT_MAX_LENGTH,
  FieldStandardError,
  SAMPLE_CODE_MAX_SEQUENCE,
  buildProjectCollectionDefaults,
  buildSampleCode,
  isLegacySampleCode,
  conservationText,
  conservationTypes,
  convertQuantity,
  getSampleType,
  isSampleTypeId,
  normalizeProjectCode,
  sampleTypes,
  type CollectionDefaults,
  type ConservationType,
  type SampleTypeId,
} from "@/lib/field-standard";

export const MAX_SAMPLES_PER_ENTRY = 60;
export const SAMPLE_POSITION_MAX_LENGTH = 40;
/** Código manual: o que cabe escrito à mão num frasco ou num filtro. */
export const SAMPLE_MANUAL_CODE_MAX_LENGTH = 24;
export const MAX_SAMPLE_DEPTH_M = 11000;
export const MAX_SAMPLE_QUANTITY = 999999;
/** Observação da réplica (ex.: "filtro entupiu aos 180 mL"). */
export const SAMPLE_NOTES_MAX_LENGTH = 500;
const LEGACY_TEXT_MAX_LENGTH = 120;

/** Amostra como está gravada. */
export type FieldSample = {
  id: string;
  entryId: string;
  code: string;
  projectCode: string;
  sampleType: SampleTypeId;
  sequence: number;
  /** Profundidade em metros; 0 = superfície; null = não se aplica ou não informada. */
  depthM: number | null;
  quantity: number | null;
  quantityUnit: string;
  specification: string;
  /** Conservante (ex.: Longmire). */
  conservation: ConservationType;
  /**
   * Qual conservante, quando é "Outro" (texto livre). Nas amostras gravadas até a
   * versão 2.0.8 era o "preservante", à parte da conservação.
   */
  preservative: string;
  /** Armazenamento (ex.: Criobox). */
  packaging: string;
  boxPosition: string;
  /**
   * Código manual: o que a equipe escreveu à mão no frasco ou no filtro (ex.: "407-R1"),
   * para achar a amostra no campo. Não substitui o código da etiqueta: fica associado a ele.
   * Vazio = a equipe não usou.
   */
  manualCode?: string;
  /**
   * Volume conferido pela equipe: true = alguém conferiu (tocou em "Confirmar") ou digitou
   * o volume; false = ficou o valor que o app sugeriu; null ou ausente = amostra gravada
   * antes de existir a conferência (ver volumeCheckOf).
   */
  quantityConfirmed?: boolean | null;
  /** Hora local (HH:MM) em que a filtração desta réplica começou; vazio = não anotada. */
  filtrationStartTime?: string;
  /** Hora local (HH:MM) em que a filtração desta réplica terminou; vazio = não anotada. */
  filtrationEndTime?: string;
  /** Observação desta réplica (ex.: filtro entupiu, trocou de filtro). */
  notes?: string;
  /**
   * Quando a amostra saiu na planilha do Biolog. Daí em diante o código, o tipo e o
   * número dela não mudam mais. Vazio = ainda não exportada.
   */
  exportedAt?: string | null;
  /** Situação da amostra no Biolog (conexão yvae-biolog/1); ausente = ainda não chegou lá. */
  biolog?: BiologStatus | null;
};

/** O que o Biolog respondeu sobre a amostra. */
export type BiologStatus = {
  /**
   * "em_conferencia": o Biolog segurou a amostra para um coordenador ou a supervisora
   * conferir antes de importar (possível duplicidade, campanha sem correspondente...).
   */
  state: "registrada" | "divergente" | "recusada" | "recebida_no_laboratorio" | "em_conferencia";
  /** Quando chegou o último recibo (ISO). */
  at: string;
  /** Código da amostra no Biolog, quando ele informou. */
  consumerCode: string | null;
  /** Motivo, para recusada, em conferência ou divergente. */
  reason: string | null;
  /** Algo da amostra ou do ponto mudou depois do recibo: vai de novo para o Biolog como correção. */
  changedSinceReceipt: boolean;
};

/** Amostra que está no Biolog não pode ser retirada no Yva'e. */
export function isInBiolog(status: BiologStatus | null | undefined) {
  return Boolean(status && status.state !== "recusada" && status.state !== "em_conferencia");
}

/** O Biolog não importou (recusou ou segurou para conferência): pede atenção de quem cuida do registro. */
export function needsBiologAttention(status: BiologStatus | null | undefined) {
  return Boolean(status && (status.state === "recusada" || status.state === "em_conferencia"));
}

/** Frase curta para o selo da amostra. */
export function biologStatusLabel(status: BiologStatus | null | undefined) {
  if (!status) return "";
  const on = exportedDateLabel(status.at);
  const when = on ? ` em ${on}` : "";
  const since = on ? ` desde ${on}` : "";
  if (status.changedSinceReceipt && isInBiolog(status)) return `No Biolog${when}; correção pendente de envio`;
  switch (status.state) {
    case "registrada":
      return `Já importada pelo Biolog${when}`;
    case "recebida_no_laboratorio":
      return `Recebida no laboratório${when}`;
    case "divergente":
      return `No Biolog${when}, com divergência: ${status.reason ?? "o laboratório vai conferir"}`;
    case "recusada":
      return `Recusada pelo Biolog${when}: ${status.reason ?? "sem motivo informado"}`;
    case "em_conferencia":
      return `Aguardando conferência no Biolog${since}: ${status.reason ?? "sem motivo informado"}`;
  }
}

/** O que fazer com a amostra, conforme a situação no Biolog (complementa o selo). */
export function biologStatusGuidance(status: BiologStatus | null | undefined) {
  if (!status) return "";
  if (status.state === "em_conferencia") {
    return status.changedSinceReceipt
      ? "O registro foi corrigido aqui depois disso: na próxima importação o Biolog confere de novo."
      : "Um coordenador ou a supervisora confere no Biolog antes de importar. Se a data, o ponto, as coordenadas ou a campanha estiverem errados, corrija aqui e salve: na próxima importação o Biolog confere de novo.";
  }
  if (status.state === "recusada") {
    return status.changedSinceReceipt
      ? "O registro foi corrigido aqui depois disso: na próxima importação o Biolog tenta de novo."
      : "Se o problema estiver no registro, corrija aqui e salve: na próxima importação o Biolog tenta de novo.";
  }
  if (status.changedSinceReceipt) {
    return "Na próxima importação o Biolog mostra a correção a quem confere lá; a amostra no Biolog só muda com o aceite deles. O código não muda mais e a amostra não pode ser retirada aqui.";
  }
  return "Correções desta amostra são feitas no Biolog. O código não muda mais e a amostra não pode ser retirada aqui.";
}

/** Amostra como está no formulário: os números ainda são o texto digitado. */
export type SampleDraft = {
  id: string;
  sampleType: SampleTypeId;
  sequence: number;
  depthM: string;
  quantity: string;
  specification: string;
  conservation: ConservationType;
  preservative: string;
  packaging: string;
  boxPosition: string;
  /** Código manual escrito no frasco ou no filtro; vazio = não tem. */
  manualCode?: string;
  /** Volume conferido (ver FieldSample.quantityConfirmed). */
  quantityConfirmed?: boolean | null;
  /** Início da filtração, "HH:MM"; vazio = não anotado. */
  filtrationStartTime?: string;
  /** Fim da filtração, "HH:MM"; vazio = não anotado. */
  filtrationEndTime?: string;
  /** Observação desta réplica. */
  notes?: string;
  /** Código já gravado na nuvem; vazio enquanto a amostra é nova. */
  savedCode: string;
  /**
   * Quando a amostra saiu na planilha do Biolog; vazio = ainda não saiu. Depois de
   * exportada, o código dela é o gravado e não acompanha mais a data, a hora e o ponto.
   */
  exportedAt?: string;
  /** Situação no Biolog, só para mostrar (não é gravada pelo formulário). */
  biolog?: BiologStatus | null;
};

/** O que o código da etiqueta leva do registro de campo. */
export type SampleCodeContext = {
  projectCode: string;
  /** Data da coleta, AAAA-MM-DD. */
  date: string;
  /** Hora da coleta no ponto, "HH:MM" (a do registro). */
  time: string;
  /** Ponto de coleta (SIA). */
  point: string;
};

/** Amostra pronta para gravar (o que o aparelho envia para a nuvem). */
export type SampleInput = Omit<FieldSample, "entryId" | "projectCode" | "exportedAt" | "biolog">;

/** Um código que já pertence a outra amostra, com o próximo número livre. */
export type SampleCodeConflict = {
  sampleId: string;
  code: string;
  suggestedSequence: number;
  suggestedCode: string;
  /** true = a outra amostra é deste mesmo registro (gravada por outro aparelho). */
  sameEntry: boolean;
};

type DraftFactoryOptions = {
  defaults: CollectionDefaults;
  newId: () => string;
};

// ---------------------------------------------------------------------------
// Código da etiqueta
// ---------------------------------------------------------------------------

/**
 * Código da amostra para o ponto, a data e a hora do registro. Enquanto faltar o
 * ponto, a data ou a hora, devolve o motivo em vez do código. Amostra que já saiu
 * na planilha do Biolog, ou gravada no formato antigo (sem a hora), fica com o
 * código gravado.
 */
export function sampleCodeOf(
  sample: Pick<SampleDraft, "sampleType" | "sequence"> & Partial<Pick<SampleDraft, "savedCode" | "exportedAt">>,
  context: SampleCodeContext,
): { code: string; error: string } {
  // Já foi para o Biolog, ou foi gravada no formato anterior (sem hora): o código
  // pode estar numa etiqueta e fica como está.
  if (sample.savedCode && (sample.exportedAt || isLegacySampleCode(sample.savedCode))) {
    return { code: sample.savedCode, error: "" };
  }

  try {
    return {
      code: buildSampleCode({
        projectCode: context.projectCode,
        date: context.date,
        time: context.time,
        point: context.point,
        sampleType: sample.sampleType,
        sequence: sample.sequence,
      }),
      error: "",
    };
  } catch (error) {
    if (error instanceof FieldStandardError) {
      return { code: "", error: error.message };
    }
    throw error;
  }
}

/**
 * O que impede gerar código para as amostras do registro (falta o ponto ou a data),
 * ou vazio. As já exportadas não contam: o código delas não depende mais disso.
 */
export function sampleCodeProblem(drafts: SampleDraft[], context: SampleCodeContext) {
  const open = drafts.find((draft) => !draft.exportedAt && !isLegacySampleCode(draft.savedCode));

  return open ? sampleCodeOf(open, context).error : "";
}

/** "11/11/2026": o dia em que a amostra saiu na planilha do Biolog, no relógio do aparelho. */
export function exportedDateLabel(exportedAt: string | null | undefined) {
  const moment = exportedAt ? new Date(exportedAt) : null;

  if (!moment || Number.isNaN(moment.getTime())) {
    return "";
  }

  return [moment.getDate(), moment.getMonth() + 1, moment.getFullYear()]
    .map((part) => String(part).padStart(2, "0"))
    .join("/");
}

/** Próximo número livre do tipo dentro do registro (1, 2, 3…). */
export function nextDraftSequence(drafts: SampleDraft[], sampleType: SampleTypeId) {
  return drafts.reduce((highest, draft) => (draft.sampleType === sampleType ? Math.max(highest, draft.sequence) : highest), 0) + 1;
}

// ---------------------------------------------------------------------------
// Amostras propostas pelos padrões da campanha
// ---------------------------------------------------------------------------

/** As amostras que a campanha propõe para cada ponto (ex.: 5 de água, 1 branco e 1 de plâncton). */
export function buildDefaultSampleDrafts(options: DraftFactoryOptions): SampleDraft[] {
  const drafts: SampleDraft[] = [];

  for (const type of sampleTypes) {
    const replicas = options.defaults.sampleTypes[type.id]?.replicas ?? 0;

    for (let sequence = 1; sequence <= replicas && drafts.length < MAX_SAMPLES_PER_ENTRY; sequence += 1) {
      drafts.push(draftFromDefaults(type.id, sequence, options));
    }
  }

  return drafts;
}

/**
 * Mais uma amostra do tipo. Repete a última amostra desse tipo no registro (é o
 * caso comum: mais uma réplica igual); sem nenhuma, vale o padrão da campanha.
 */
export function addSampleDraft(
  drafts: SampleDraft[],
  sampleType: SampleTypeId,
  options: DraftFactoryOptions,
): SampleDraft[] {
  if (drafts.length >= MAX_SAMPLES_PER_ENTRY) {
    return drafts;
  }

  const sequence = nextDraftSequence(drafts, sampleType);
  const sibling = [...drafts].reverse().find((draft) => draft.sampleType === sampleType);
  const draft: SampleDraft = sibling
    ? {
        ...sibling,
        id: options.newId(),
        sequence,
        boxPosition: "",
        manualCode: "",
        // A réplica nova herda o volume da anterior só como sugestão: ainda falta conferir.
        ...emptyTraceFields(),
        savedCode: "",
        exportedAt: "",
        biolog: null,
      }
    : draftFromDefaults(sampleType, sequence, options);

  return [...drafts, draft];
}

/** Amostra nova com o padrão da campanha (que já traz conservante, armazenamento e volume). */
function draftFromDefaults(sampleType: SampleTypeId, sequence: number, options: DraftFactoryOptions): SampleDraft {
  const type = getSampleType(sampleType);
  const typeDefaults = options.defaults.sampleTypes[sampleType];

  return {
    id: options.newId(),
    sampleType,
    sequence,
    depthM: type.usesDepth ? numberToInput(typeDefaults?.depthM ?? null) : "",
    quantity: numberToInput(typeDefaults?.quantity ?? null),
    specification: typeDefaults?.specification ?? "",
    conservation: typeDefaults?.conservation ?? "LONGMIRE",
    preservative: typeDefaults?.conservation === "OUTRO" ? typeDefaults.preservative : "",
    packaging: typeDefaults?.packaging ?? "",
    boxPosition: "",
    manualCode: "",
    ...emptyTraceFields(),
    savedCode: "",
  };
}

/** Réplica nova: volume ainda não conferido, filtração e observação em branco. */
function emptyTraceFields(): Pick<SampleDraft, "quantityConfirmed" | "filtrationStartTime" | "filtrationEndTime" | "notes"> {
  return { quantityConfirmed: false, filtrationStartTime: "", filtrationEndTime: "", notes: "" };
}

/** "5 de Água, 1 de Branco e 1 de Plâncton", para dizer o que a campanha propõe. */
export function describeDefaultSamples(defaults: CollectionDefaults) {
  return describeCounts(
    sampleTypes.map((type) => ({ label: type.label, count: defaults.sampleTypes[type.id]?.replicas ?? 0 })),
  );
}

/** "3 de Água e 1 de Plâncton", para as amostras que estão no registro. */
export function describeSampleCounts(samples: Array<Pick<SampleDraft, "sampleType">>) {
  return describeCounts(
    sampleTypes.map((type) => ({
      label: type.label,
      count: samples.filter((sample) => sample.sampleType === type.id).length,
    })),
  );
}

function describeCounts(counts: Array<{ label: string; count: number }>) {
  const parts = counts.filter((item) => item.count > 0).map((item) => `${item.count} de ${item.label}`);

  if (parts.length <= 1) {
    return parts[0] ?? "";
  }

  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Conferência antes de gravar
// ---------------------------------------------------------------------------

/** Texto digitado (aceita vírgula) como número não negativo. Vazio vale null. */
export function parseSampleNumber(text: unknown, max: number): { value: number | null; valid: boolean } {
  const trimmed = typeof text === "number" ? String(text) : String(text ?? "").trim();

  if (!trimmed) {
    return { value: null, valid: true };
  }

  if (!/^\d+([.,]\d+)?$/.test(trimmed)) {
    return { value: null, valid: false };
  }

  const value = Number(trimmed.replace(",", "."));

  return Number.isFinite(value) && value <= max ? { value, valid: true } : { value: null, valid: false };
}

/** Problemas que impedem gravar as amostras. Lista vazia = pode gravar. */
export function validateSampleDrafts(drafts: SampleDraft[], context: SampleCodeContext): string[] {
  if (!drafts.length) {
    return [];
  }

  const errors: string[] = [];

  if (drafts.length > MAX_SAMPLES_PER_ENTRY) {
    errors.push(`Um registro de campo aceita até ${MAX_SAMPLES_PER_ENTRY} amostras.`);
  }

  const codeProblem = sampleCodeProblem(drafts, context);

  if (codeProblem) {
    errors.push(`${codeProblem} Sem isso as amostras não têm código de etiqueta.`);
  }

  const seen = new Set<string>();

  for (const draft of drafts) {
    const type = getSampleType(draft.sampleType);
    const name = `${type.label} ${draft.sequence}`;
    const key = `${draft.sampleType}:${draft.sequence}`;

    if (seen.has(key)) {
      errors.push(`Há duas amostras com o número ${type.code}${draft.sequence}. Remova uma delas.`);
    }
    seen.add(key);

    if (!Number.isInteger(draft.sequence) || draft.sequence < 1 || draft.sequence > SAMPLE_CODE_MAX_SEQUENCE) {
      errors.push(`${name}: o número da amostra deve ficar entre 1 e ${SAMPLE_CODE_MAX_SEQUENCE}.`);
    }

    if (type.usesDepth && !parseSampleNumber(draft.depthM, MAX_SAMPLE_DEPTH_M).valid) {
      errors.push(`${name}: a profundidade deve ser um número em metros (0 = superfície).`);
    }

    if (!parseSampleNumber(draft.quantity, MAX_SAMPLE_QUANTITY).valid) {
      errors.push(`${name}: ${type.quantityLabel.toLowerCase()} deve ser um número em ${type.quantityUnit}.`);
    }

    const filtrationProblem = filtrationTimeProblem(draft);

    if (filtrationProblem) {
      errors.push(`${name}: ${filtrationProblem}`);
    }
  }

  const repeated = repeatedManualCode(drafts.map((draft) => draft.manualCode));

  if (repeated) {
    errors.push(manualCodeRepeatedMessage(repeated));
  }

  return errors;
}

/** Código manual como é gravado: sem espaços nas pontas nem espaços dobrados. */
export function cleanManualCode(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, SAMPLE_MANUAL_CODE_MAX_LENGTH).trim() : "";
}

/**
 * O primeiro código manual que aparece em mais de uma amostra do registro ("r1" e "R1"
 * são o mesmo). null = não há repetido. Dois frascos do mesmo ponto com o mesmo código
 * manual não dariam para distinguir.
 */
export function repeatedManualCode(values: Array<string | null | undefined>): string | null {
  const seen = new Set<string>();

  for (const value of values) {
    const code = cleanManualCode(value);

    if (!code) continue;

    const key = code.toUpperCase();

    if (seen.has(key)) return code;
    seen.add(key);
  }

  return null;
}

export function manualCodeRepeatedMessage(code: string) {
  return `Há duas amostras com o código manual "${code}" neste registro. Cada frasco precisa de um código manual diferente.`;
}

/** Amostras do formulário no formato gravado. Chamar depois de validateSampleDrafts. */
export function sampleDraftsToInputs(drafts: SampleDraft[], context: SampleCodeContext): SampleInput[] {
  return drafts.map((draft) => {
    const type = getSampleType(draft.sampleType);

    return {
      id: draft.id,
      code: sampleCodeOf(draft, context).code,
      sampleType: draft.sampleType,
      sequence: draft.sequence,
      depthM: type.usesDepth ? parseSampleNumber(draft.depthM, MAX_SAMPLE_DEPTH_M).value : null,
      quantity: parseSampleNumber(draft.quantity, MAX_SAMPLE_QUANTITY).value,
      quantityUnit: type.quantityUnit,
      specification: cleanText(draft.specification, COLLECTION_TEXT_MAX_LENGTH),
      conservation: draft.conservation,
      preservative: cleanText(draft.preservative, COLLECTION_TEXT_MAX_LENGTH),
      packaging: cleanText(draft.packaging, COLLECTION_TEXT_MAX_LENGTH),
      boxPosition: cleanText(draft.boxPosition, SAMPLE_POSITION_MAX_LENGTH),
      manualCode: cleanManualCode(draft.manualCode),
      ...traceFieldsOf(draft),
    };
  });
}

export function samplesToDrafts(samples: FieldSample[]): SampleDraft[] {
  return sortSamples(samples).map((sample) => ({
    id: sample.id,
    sampleType: sample.sampleType,
    sequence: sample.sequence,
    depthM: numberToInput(sample.depthM),
    quantity: numberToInput(quantityInTypeUnit(sample)),
    specification: sample.specification,
    conservation: sample.conservation,
    preservative: sample.preservative ?? "",
    packaging: sample.packaging,
    boxPosition: sample.boxPosition,
    manualCode: sample.manualCode ?? "",
    ...traceFieldsOf(sample),
    savedCode: sample.code,
    exportedAt: sample.exportedAt ?? "",
    biolog: sample.biolog ?? null,
  }));
}

/** Plâncton gravado em mL (até a versão 2.0.8) aparece em L, como o tipo é hoje. */
function quantityInTypeUnit(sample: Pick<FieldSample, "sampleType" | "quantity" | "quantityUnit">) {
  const unit = getSampleType(sample.sampleType).quantityUnit;

  return convertQuantity(sample.quantity, sample.quantityUnit || unit, unit);
}

/** A amostra que o "−" das réplicas tira: a de maior número do tipo que ainda não foi exportada. */
export function lastRemovableSample(drafts: SampleDraft[], sampleType: SampleTypeId): SampleDraft | null {
  const candidates = drafts
    .filter((draft) => draft.sampleType === sampleType && !draft.exportedAt)
    .sort((a, b) => b.sequence - a.sequence);

  return candidates[0] ?? null;
}

/**
 * Amostras que ficaram guardadas no aparelho (sem sinal) de volta ao formulário.
 * Contam como novas para a nuvem: quem tira uma delas do registro é a fila do
 * aparelho (lib/field-outbox), que manda a remoção junto. O código no formato
 * antigo (sem a hora) continua com a amostra, porque ele já pode estar na etiqueta.
 */
export function sampleInputsToDrafts(inputs: SampleInput[]): SampleDraft[] {
  return samplesToDrafts(inputs.map((input) => ({ ...input, entryId: "", projectCode: "", exportedAt: null }))).map(
    (draft) => ({ ...draft, savedCode: isLegacySampleCode(draft.savedCode) ? draft.savedCode : "" }),
  );
}

/** Ordem de exibição: por tipo (na ordem do padrão) e depois pelo número. */
export function sortSamples<Sample extends Pick<SampleDraft, "sampleType" | "sequence">>(samples: Sample[]): Sample[] {
  const typeOrder = new Map(sampleTypes.map((type, index) => [type.id as SampleTypeId, index]));

  return [...samples].sort(
    (a, b) =>
      (typeOrder.get(a.sampleType) ?? 0) - (typeOrder.get(b.sampleType) ?? 0) || a.sequence - b.sequence,
  );
}

/** Leitura de uma amostra vinda de fora (corpo da requisição). null = inválida. */
export function normalizeSampleInput(value: unknown): SampleInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id.trim().toLowerCase() : "";
  const sequence = Number(raw.sequence);

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ||
    !isSampleTypeId(raw.sampleType) ||
    !Number.isInteger(sequence) ||
    sequence < 1 ||
    sequence > SAMPLE_CODE_MAX_SEQUENCE
  ) {
    return null;
  }

  const type = getSampleType(raw.sampleType);
  const depth = parseSampleNumber(raw.depthM, MAX_SAMPLE_DEPTH_M);
  const quantity = parseSampleNumber(raw.quantity, MAX_SAMPLE_QUANTITY);
  const conservation = conservationTypes.find((item) => item.value === raw.conservation)?.value;

  if (!depth.valid || !quantity.valid || !conservation) {
    return null;
  }

  return {
    id,
    code: typeof raw.code === "string" ? raw.code.trim().toUpperCase() : "",
    sampleType: type.id,
    sequence,
    depthM: type.usesDepth ? depth.value : null,
    quantity: quantity.value,
    quantityUnit: type.quantityUnit,
    specification: cleanText(raw.specification, COLLECTION_TEXT_MAX_LENGTH),
    conservation,
    preservative: cleanText(raw.preservative, COLLECTION_TEXT_MAX_LENGTH),
    packaging: cleanText(raw.packaging, COLLECTION_TEXT_MAX_LENGTH),
    boxPosition: cleanText(raw.boxPosition, SAMPLE_POSITION_MAX_LENGTH),
    manualCode: cleanManualCode(raw.manualCode),
    ...traceFieldsOf(raw),
  };
}

export function safeProjectCode(value: unknown): string | null {
  try {
    return normalizeProjectCode(value);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Volume conferido, tempo de filtração e observação de cada réplica
// ---------------------------------------------------------------------------

/** As chaves que o aparelho manda para estes dados (aparelho em versão anterior não manda nenhuma). */
export const SAMPLE_TRACE_KEYS = ["quantityConfirmed", "filtrationStartTime", "filtrationEndTime", "notes"] as const;

type SampleTraceFields = {
  quantityConfirmed: boolean | null;
  filtrationStartTime: string;
  filtrationEndTime: string;
  notes: string;
};

/** "HH:MM" válido, ou vazio. Aceita "9:05" e "09:05:30" e devolve "09:05". */
export function cleanTimeOfDay(value: unknown): string {
  const match = typeof value === "string" ? /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*$/.exec(value) : null;

  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    return "";
  }

  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

/** Observação da réplica como é gravada: sem espaços nas pontas e no tamanho máximo. */
export function cleanSampleNotes(value: unknown) {
  return cleanText(value, SAMPLE_NOTES_MAX_LENGTH).trim();
}

/** Lê os quatro dados de onde vierem (formulário, nuvem ou corpo da requisição), já limpos. */
export function traceFieldsOf(source: Partial<Record<(typeof SAMPLE_TRACE_KEYS)[number], unknown>>): SampleTraceFields {
  return {
    quantityConfirmed: typeof source.quantityConfirmed === "boolean" ? source.quantityConfirmed : null,
    filtrationStartTime: cleanTimeOfDay(source.filtrationStartTime),
    filtrationEndTime: cleanTimeOfDay(source.filtrationEndTime),
    notes: cleanSampleNotes(source.notes),
  };
}

/** O que impede gravar as horas da filtração, ou vazio. */
export function filtrationTimeProblem(sample: { filtrationStartTime?: string; filtrationEndTime?: string }) {
  const startText = String(sample.filtrationStartTime ?? "").trim();
  const endText = String(sample.filtrationEndTime ?? "").trim();
  const start = cleanTimeOfDay(startText);
  const end = cleanTimeOfDay(endText);

  if ((startText && !start) || (endText && !end)) {
    return "a hora da filtração deve estar no formato 09:05.";
  }

  if (end && !start) {
    return "falta a hora em que a filtração começou.";
  }

  if (start && end && end < start) {
    return "a filtração não pode terminar antes de começar.";
  }

  return "";
}

/** Minutos entre o início e o fim da filtração; null enquanto faltar um dos dois. */
export function filtrationMinutes(sample: { filtrationStartTime?: string; filtrationEndTime?: string }): number | null {
  const start = cleanTimeOfDay(sample.filtrationStartTime);
  const end = cleanTimeOfDay(sample.filtrationEndTime);

  if (!start || !end || end < start) {
    return null;
  }

  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

  return minutes(end) - minutes(start);
}

/** "09:12 a 09:31 (19 min)", "Começou 09:12", ou vazio. */
export function describeFiltration(sample: { filtrationStartTime?: string; filtrationEndTime?: string }) {
  const start = cleanTimeOfDay(sample.filtrationStartTime);
  const end = cleanTimeOfDay(sample.filtrationEndTime);
  const minutes = filtrationMinutes(sample);

  if (start && end) {
    return minutes === null ? `${start} a ${end}` : `${start} a ${end} (${minutes} min)`;
  }

  return start ? `Começou ${start}` : "";
}

/** Tipos de amostra que passam por filtro (onde se anota início e fim da filtração). */
export function usesFiltration(sampleType: SampleTypeId) {
  return sampleType === "water" || sampleType === "blank";
}

export type VolumeCheck = "conferido" | "nao_conferido" | "sem_volume";

/**
 * Situação do volume de uma amostra.
 *  - sem volume gravado: "sem_volume";
 *  - a equipe conferiu ou digitou: "conferido"; ficou o valor sugerido: "nao_conferido";
 *  - amostra gravada antes de existir a conferência: vale "conferido" quando o volume é
 *    diferente do sugerido pelo app (alguém digitou outro valor) e "nao_conferido" quando
 *    é igual (não dá para saber se foi medido ou se ficou como veio). O sugerido é o do
 *    padrão do projeto: 250 mL para água e branco, 1000 L para plâncton.
 */
export function volumeCheckOf(
  sample: Pick<FieldSample, "sampleType" | "quantity"> & { quantityUnit?: string; quantityConfirmed?: boolean | null },
): VolumeCheck {
  if (sample.quantity === null || sample.quantity === undefined) {
    return "sem_volume";
  }

  if (typeof sample.quantityConfirmed === "boolean") {
    return sample.quantityConfirmed ? "conferido" : "nao_conferido";
  }

  const type = getSampleType(sample.sampleType);
  const suggested = STANDARD_DEFAULT_QUANTITY[sample.sampleType] ?? null;
  const quantity = convertQuantity(sample.quantity, sample.quantityUnit || type.quantityUnit, type.quantityUnit);

  return suggested !== null && quantity === suggested ? "nao_conferido" : "conferido";
}

/** O mesmo para uma amostra do formulário (volume ainda em texto). */
export function volumeCheckOfDraft(draft: SampleDraft): VolumeCheck {
  return volumeCheckOf({
    sampleType: draft.sampleType,
    quantity: parseSampleNumber(draft.quantity, MAX_SAMPLE_QUANTITY).value,
    quantityConfirmed: draft.quantityConfirmed,
  });
}

export const VOLUME_NOT_CHECKED_LABEL = "não conferido";

/** Quantas amostras ainda estão com o volume sem conferir. */
export function countVolumesNotChecked(drafts: SampleDraft[]) {
  return drafts.filter((draft) => volumeCheckOfDraft(draft) === "nao_conferido").length;
}

const STANDARD_DEFAULT_QUANTITY: Record<SampleTypeId, number | null> = Object.fromEntries(
  Object.entries(buildProjectCollectionDefaults().sampleTypes).map(([id, defaults]) => [id, defaults.quantity]),
) as Record<SampleTypeId, number | null>;

// ---------------------------------------------------------------------------
// Código repetido
// ---------------------------------------------------------------------------

/** Troca o número das amostras em conflito pelo próximo livre que a nuvem propôs. */
export function applySuggestedSequences(drafts: SampleDraft[], conflicts: SampleCodeConflict[]): SampleDraft[] {
  const suggestions = new Map(conflicts.map((conflict) => [conflict.sampleId, conflict.suggestedSequence]));

  return drafts.map((draft) => {
    const suggested = suggestions.get(draft.id);

    // Amostra exportada não troca de número.
    return suggested && !draft.exportedAt ? { ...draft, sequence: suggested } : draft;
  });
}

// ---------------------------------------------------------------------------
// Campos de texto antigos do registro
// ---------------------------------------------------------------------------

export type LegacySampleFields = {
  samplesReplicasEdna: string;
  zooplanktonId: string;
};

/**
 * O que as amostras dizem nos dois campos de texto que já existiam no registro:
 * "Amostras e Réplicas (eDNA)" (quantas amostras de água) e "ID Zooplâncton" (os
 * códigos das amostras de plâncton).
 */
export function legacyFieldsFromCodes(
  samples: Array<Pick<SampleDraft, "sampleType" | "sequence"> & { code: string }>,
): LegacySampleFields {
  const water = samples.filter((sample) => sample.sampleType === "water").length;
  const planktonCodes: string[] = [];

  for (const sample of sortSamples(samples)) {
    if (
      sample.sampleType === "plankton" &&
      sample.code &&
      [...planktonCodes, sample.code].join(", ").length <= LEGACY_TEXT_MAX_LENGTH
    ) {
      planktonCodes.push(sample.code);
    }
  }

  return {
    samplesReplicasEdna: water === 0 ? "" : water === 1 ? "1 réplica" : `${water} réplicas`,
    zooplanktonId: planktonCodes.join(", "),
  };
}

/** O mesmo, para as amostras do formulário, com o código da data e do ponto de agora. */
export function legacyFieldsFromSamples(
  samples: Array<Pick<SampleDraft, "sampleType" | "sequence">>,
  context: SampleCodeContext,
): LegacySampleFields {
  return legacyFieldsFromCodes(
    samples.map((sample) => ({
      sampleType: sample.sampleType,
      sequence: sample.sequence,
      code: sampleCodeOf(sample, context).code,
    })),
  );
}

/**
 * O que mudar nos campos antigos quando as amostras mudam. Um campo só é trocado
 * se estiver vazio ou ainda com o texto que o próprio app tinha escrito: o que a
 * pessoa digitou à mão (ou veio da planilha) fica como está.
 */
export function legacyFieldsPatch(
  current: { samplesReplicasEdna?: string | null; zooplanktonId?: string | null },
  previousAuto: LegacySampleFields,
  nextAuto: LegacySampleFields,
): Partial<LegacySampleFields> {
  const patch: Partial<LegacySampleFields> = {};

  for (const field of ["samplesReplicasEdna", "zooplanktonId"] as const) {
    const value = String(current[field] ?? "").trim();
    const isOurs = !value || value === previousAuto[field];

    if (isOurs && value !== nextAuto[field]) {
      patch[field] = nextAuto[field];
    }
  }

  return patch;
}

// ---------------------------------------------------------------------------
// Resumo de uma amostra em uma linha
// ---------------------------------------------------------------------------

type SampleDetails = Pick<
  FieldSample,
  "sampleType" | "depthM" | "quantity" | "conservation" | "packaging" | "specification" | "boxPosition"
> & { preservative?: string; quantityUnit?: string; quantityConfirmed?: boolean | null };

/**
 * "Superfície · 250 mL · Longmire · Criobox · eDNA". O volume que ninguém conferiu sai
 * marcado: "250 mL (não conferido)".
 */
export function describeSampleDetails(sample: SampleDetails) {
  const type = getSampleType(sample.sampleType);
  const unit = sample.quantityUnit || type.quantityUnit;
  const unchecked = volumeCheckOf(sample) === "nao_conferido" ? ` (${VOLUME_NOT_CHECKED_LABEL})` : "";

  return [
    type.usesDepth && sample.depthM !== null
      ? sample.depthM === 0
        ? "Superfície"
        : `${numberToInput(sample.depthM)} m de profundidade`
      : "",
    sample.quantity !== null ? `${numberToInput(sample.quantity)} ${unit}${unchecked}` : "",
    conservationText(sample.conservation, sample.preservative),
    sample.packaging,
    sample.specification,
    sample.boxPosition ? `Posição ${sample.boxPosition}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** O mesmo resumo para uma amostra do formulário (números ainda em texto). */
export function describeSampleDraft(draft: SampleDraft) {
  return describeSampleDetails({
    sampleType: draft.sampleType,
    depthM: parseSampleNumber(draft.depthM, MAX_SAMPLE_DEPTH_M).value,
    quantity: parseSampleNumber(draft.quantity, MAX_SAMPLE_QUANTITY).value,
    quantityConfirmed: draft.quantityConfirmed,
    conservation: draft.conservation,
    preservative: draft.preservative.trim(),
    packaging: draft.packaging.trim(),
    specification: draft.specification.trim(),
    boxPosition: draft.boxPosition.trim(),
  });
}

/** Rótulo curto da amostra: "AG1", "PL2". */
export function sampleShortLabel(sample: Pick<SampleDraft, "sampleType" | "sequence">) {
  return `${getSampleType(sample.sampleType).code}${sample.sequence}`;
}

// ---------------------------------------------------------------------------

/** Número no campo do formulário, com vírgula decimal. */
export function numberToInput(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? String(value).replace(".", ",") : "";
}

function cleanText(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}
