import { describe, expect, it } from "vitest";
import {
  MAX_SAMPLES_PER_ENTRY,
  addSampleDraft,
  applySuggestedSequences,
  buildDefaultSampleDrafts,
  cleanManualCode,
  cleanTimeOfDay,
  countVolumesNotChecked,
  describeDefaultSamples,
  describeFiltration,
  describeSampleCounts,
  describeSampleDetails,
  describeSampleDraft,
  exportedDateLabel,
  filtrationMinutes,
  filtrationTimeProblem,
  lastRemovableSample,
  legacyFieldsFromCodes,
  legacyFieldsFromSamples,
  legacyFieldsPatch,
  nextDraftSequence,
  normalizeSampleInput,
  parseSampleNumber,
  repeatedManualCode,
  sampleCodeOf,
  sampleCodeProblem,
  sampleDraftsToInputs,
  sampleInputsToDrafts,
  samplesToDrafts,
  usesFiltration,
  validateSampleDrafts,
  volumeCheckOf,
  volumeCheckOfDraft,
  type FieldSample,
  type SampleDraft,
} from "@/lib/field-samples";
import { buildProjectCollectionDefaults } from "@/lib/field-standard";

// Amostras do ponto: como nascem dos padrões da campanha, como o código acompanha
// o registro e o que é conferido antes de gravar.

const context = { projectCode: "YVA", date: "2026-11-07", time: "09:05", point: "SIA-0136" };

function idFactory() {
  let next = 0;
  return () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;
}

function options(overrides: Partial<Parameters<typeof buildDefaultSampleDrafts>[0]> = {}) {
  return { defaults: buildProjectCollectionDefaults(), newId: idFactory(), ...overrides };
}

function draft(overrides: Partial<SampleDraft> = {}): SampleDraft {
  return {
    id: "00000000-0000-4000-8000-0000000000aa",
    sampleType: "water",
    sequence: 1,
    depthM: "0",
    quantity: "1000",
    specification: "eDNA",
    conservation: "FILTRO_CONGELADO",
    preservative: "",
    packaging: "Isopor com gelo",
    boxPosition: "",
    savedCode: "",
    ...overrides,
  };
}

describe("amostras propostas pelo padrão da campanha", () => {
  it("propõe 5 de água, 1 branco e 1 de plâncton, já com 250 mL, Longmire e Criobox", () => {
    const drafts = buildDefaultSampleDrafts(options());

    expect(drafts.map((item) => `${item.sampleType}${item.sequence}`)).toEqual([
      "water1",
      "water2",
      "water3",
      "water4",
      "water5",
      "blank1",
      "plankton1",
    ]);
    expect(drafts[0]).toMatchObject({
      depthM: "0",
      quantity: "250",
      conservation: "LONGMIRE",
      packaging: "Criobox",
      specification: "eDNA",
      preservative: "",
      savedCode: "",
    });
    expect(drafts.find((item) => item.sampleType === "blank")).toMatchObject({
      depthM: "",
      quantity: "250",
      conservation: "LONGMIRE",
      specification: "Controle negativo",
    });
    expect(drafts.find((item) => item.sampleType === "plankton")).toMatchObject({ quantity: "1000", packaging: "Criobox" });
    expect(describeDefaultSamples(buildProjectCollectionDefaults())).toBe("5 de Água, 1 de Branco e 1 de Plâncton");
    expect(describeSampleCounts(drafts)).toBe("5 de Água, 1 de Branco e 1 de Plâncton");
  });

  it("o branco ganha código BR1, e as réplicas de água continuam AG1 a AG5", () => {
    const codes = buildDefaultSampleDrafts(options()).map((item) => sampleCodeOf(item, context).code);

    expect(codes).toContain("YVA-0136-071126-0905-AG5");
    expect(codes).toContain("YVA-0136-071126-0905-BR1");
    expect(codes).not.toContain("YVA-0136-071126-0905-AG6");
  });

  it("conservante “Outro” do padrão da campanha traz o texto; as outras opções, não", () => {
    const defaults = buildProjectCollectionDefaults();
    defaults.sampleTypes.water = { ...defaults.sampleTypes.water, conservation: "OUTRO", preservative: "RNAlater" };
    defaults.sampleTypes.plankton = { ...defaults.sampleTypes.plankton, preservative: "sobra antiga" };

    const drafts = buildDefaultSampleDrafts(options({ defaults }));

    expect(drafts.find((item) => item.sampleType === "water")).toMatchObject({ conservation: "OUTRO", preservative: "RNAlater" });
    expect(drafts.find((item) => item.sampleType === "plankton")).toMatchObject({ conservation: "LONGMIRE", preservative: "" });
  });

  it("não propõe nada quando a campanha zera as réplicas", () => {
    const defaults = buildProjectCollectionDefaults();
    defaults.sampleTypes.water.replicas = 0;
    defaults.sampleTypes.blank.replicas = 0;
    defaults.sampleTypes.plankton.replicas = 0;

    expect(buildDefaultSampleDrafts(options({ defaults }))).toEqual([]);
    expect(describeDefaultSamples(defaults)).toBe("");
  });

  it("tipo sem profundidade nasce sem profundidade", () => {
    const defaults = buildProjectCollectionDefaults();
    defaults.sampleTypes.soil = { ...defaults.sampleTypes.soil, replicas: 1, depthM: 3, quantity: 50 };

    const soil = buildDefaultSampleDrafts(options({ defaults })).find((item) => item.sampleType === "soil");

    expect(soil).toMatchObject({ depthM: "", quantity: "50" });
  });
});

describe("+ Amostra", () => {
  it("repete a última amostra do tipo, com o próximo número e sem posição nem código gravado", () => {
    const first = draft({ sequence: 2, depthM: "5", boxPosition: "A3", savedCode: "YVA-0136-071126-0905-AG2" });
    const next = addSampleDraft([first], "water", options());

    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ sampleType: "water", sequence: 3, depthM: "5", boxPosition: "", savedCode: "" });
    expect(next[1].id).not.toBe(first.id);
  });

  it("a amostra nova não herda o código manual nem a situação no Biolog da anterior", () => {
    const first = draft({
      manualCode: "407-R1",
      savedCode: "YVA-0136-071126-0905-AG1",
      biolog: { state: "registrada", at: "2026-11-29T12:00:00Z", consumerCode: null, reason: null, changedSinceReceipt: false },
    });
    const next = addSampleDraft([first], "water", options());

    expect(next[1].manualCode).toBe("");
    expect(next[1].biolog).toBeNull();
    expect(next[0].manualCode).toBe("407-R1");
  });

  it("primeira amostra de um tipo vem do padrão da campanha", () => {
    const next = addSampleDraft([draft()], "tissue", options());

    expect(next[1]).toMatchObject({ sampleType: "tissue", sequence: 1, depthM: "", conservation: "LONGMIRE" });
  });

  it("numera pelo maior número do tipo, e não pela quantidade", () => {
    expect(nextDraftSequence([draft({ sequence: 1 }), draft({ sequence: 4 })], "water")).toBe(5);
    expect(nextDraftSequence([draft({ sequence: 4 })], "plankton")).toBe(1);
  });

  it("o − tira a de maior número que ainda não saiu na planilha do Biolog", () => {
    const drafts = [
      draft({ id: "a", sequence: 1 }),
      draft({ id: "b", sequence: 3, exportedAt: "2026-11-09T15:00:00.000Z" }),
      draft({ id: "c", sequence: 2 }),
      draft({ id: "p", sampleType: "plankton" }),
    ];

    expect(lastRemovableSample(drafts, "water")?.id).toBe("c");
    expect(lastRemovableSample(drafts, "plankton")?.id).toBe("p");
    expect(lastRemovableSample(drafts, "soil")).toBeNull();
  });

  it("para no limite de amostras por registro", () => {
    const full = Array.from({ length: MAX_SAMPLES_PER_ENTRY }, (_, index) => draft({ id: `id-${index}`, sequence: index + 1 }));

    expect(addSampleDraft(full, "water", options())).toBe(full);
  });
});

describe("código da etiqueta", () => {
  it("acompanha o ponto, a data e a hora do registro", () => {
    expect(sampleCodeOf(draft({ sequence: 2 }), context)).toEqual({ code: "YVA-0136-071126-0905-AG2", error: "" });
    expect(
      sampleCodeOf(draft({ sampleType: "plankton" }), { ...context, date: "2026-11-08", time: "14:30", point: "771" }).code,
    ).toBe("YVA-0771-081126-1430-PL1");
  });

  it("sem ponto, sem data ou sem hora explica o que falta, em vez de inventar um código", () => {
    expect(sampleCodeOf(draft(), { ...context, point: "" })).toEqual({
      code: "",
      error: "Informe o ponto de coleta (SIA) para gerar o código da amostra.",
    });
    expect(sampleCodeOf(draft(), { ...context, date: "" }).error).toContain("data da coleta");
    expect(sampleCodeOf(draft(), { ...context, time: "" }).error).toContain("hora da coleta");
  });

  it("código antigo (sem a hora) fica como está, porque já pode estar na etiqueta", () => {
    const legacy = draft({ savedCode: "YVA-071126-0136-AG1" });

    expect(sampleCodeOf(legacy, { ...context, time: "10:00" })).toEqual({ code: "YVA-071126-0136-AG1", error: "" });
    expect(sampleCodeProblem([legacy], { ...context, time: "" })).toBe("");
    expect(sampleDraftsToInputs([legacy], context)[0].code).toBe("YVA-071126-0136-AG1");
  });

  it("código novo acompanha a hora até a amostra sair na planilha do Biolog", () => {
    const saved = draft({ savedCode: "YVA-0136-071126-0905-AG1" });

    expect(sampleCodeOf(saved, { ...context, time: "09:40" }).code).toBe("YVA-0136-071126-0940-AG1");
  });
});

describe("conferência antes de gravar", () => {
  it("aceita vírgula ou ponto e trata vazio como não informado", () => {
    expect(parseSampleNumber("0,5", 100)).toEqual({ value: 0.5, valid: true });
    expect(parseSampleNumber("12.25", 100)).toEqual({ value: 12.25, valid: true });
    expect(parseSampleNumber("", 100)).toEqual({ value: null, valid: true });
    expect(parseSampleNumber("0", 100)).toEqual({ value: 0, valid: true });
    expect(parseSampleNumber("-1", 100).valid).toBe(false);
    expect(parseSampleNumber("dois", 100).valid).toBe(false);
    expect(parseSampleNumber("101", 100).valid).toBe(false);
  });

  it("registro sem amostras não tem o que conferir", () => {
    expect(validateSampleDrafts([], { ...context, point: "" })).toEqual([]);
  });

  it("recusa amostras sem ponto, número repetido e número digitado errado", () => {
    expect(validateSampleDrafts([draft()], { ...context, point: "" })[0]).toContain("Informe o ponto de coleta (SIA)");
    expect(validateSampleDrafts([draft(), draft({ id: "outra" })], context)).toEqual([
      "Há duas amostras com o número AG1. Remova uma delas.",
    ]);
    expect(validateSampleDrafts([draft({ depthM: "fundo" })], context)).toEqual([
      "Água 1: a profundidade deve ser um número em metros (0 = superfície).",
    ]);
    expect(validateSampleDrafts([draft({ quantity: "1 litro" })], context)).toEqual([
      "Água 1: volume deve ser um número em mL.",
    ]);
    expect(validateSampleDrafts([draft()], context)).toEqual([]);
  });

  it("código manual: opcional, mas dois frascos do mesmo registro não podem ter o mesmo", () => {
    const two = (a: string, b: string) => [draft({ manualCode: a }), draft({ id: "outra", sequence: 2, manualCode: b })];

    expect(validateSampleDrafts(two("", ""), context)).toEqual([]);
    expect(validateSampleDrafts(two("407-R1", "407-R2"), context)).toEqual([]);
    expect(validateSampleDrafts(two("407-R1", " 407-r1 "), context)).toEqual([
      'Há duas amostras com o código manual "407-r1" neste registro. Cada frasco precisa de um código manual diferente.',
    ]);
    expect(repeatedManualCode(["A", undefined, null, "", "b", "B"])).toBe("B");
    expect(repeatedManualCode(["A", "B"])).toBeNull();
    expect(cleanManualCode("  r 1   x ")).toBe("r 1 x");
    expect(cleanManualCode(42)).toBe("");
  });

  it("o código manual gravado volta para o formulário", () => {
    const [back] = samplesToDrafts([
      {
        id: "s1", entryId: "e1", code: "YVA-0136-071126-0905-AG1", projectCode: "YVA", sampleType: "water", sequence: 1,
        depthM: 0, quantity: 250, quantityUnit: "mL", specification: "", conservation: "LONGMIRE", preservative: "",
        packaging: "Criobox", boxPosition: "", manualCode: "407-R1",
      },
    ]);

    expect(back.manualCode).toBe("407-R1");
  });

  it("monta o que vai para a nuvem com o código, a unidade do tipo e os números", () => {
    const [water, tissue] = sampleDraftsToInputs(
      [
        draft({
          depthM: "2,5",
          quantity: "500",
          specification: "  filtro 0,45 µm  ",
          preservative: " Longmire ",
          boxPosition: " A3 ",
          manualCode: "  407   r1 ",
        }),
        draft({ id: "t", sampleType: "tissue", depthM: "9", quantity: "", conservation: "AMOSTRA_BRUTA_CONGELADA" }),
      ],
      context,
    );

    expect(water).toEqual({
      id: "00000000-0000-4000-8000-0000000000aa",
      code: "YVA-0136-071126-0905-AG1",
      sampleType: "water",
      sequence: 1,
      depthM: 2.5,
      quantity: 500,
      quantityUnit: "mL",
      specification: "filtro 0,45 µm",
      conservation: "FILTRO_CONGELADO",
      preservative: "Longmire",
      packaging: "Isopor com gelo",
      boxPosition: "A3",
      manualCode: "407 r1",
      quantityConfirmed: null,
      filtrationStartTime: "",
      filtrationEndTime: "",
      notes: "",
    });
    // Tecido não tem profundidade: o que estiver digitado não é gravado.
    expect(tissue).toMatchObject({ code: "YVA-0136-071126-0905-TE1", depthM: null, quantity: null, quantityUnit: "g", manualCode: "" });
  });

  it("lê as amostras gravadas de volta para o formulário, na ordem do padrão", () => {
    const saved: FieldSample[] = [
      { ...sampleDraftsToInputs([draft({ sampleType: "plankton", depthM: "" })], context)[0], id: "p", entryId: "e", projectCode: "YVA" },
      { ...sampleDraftsToInputs([draft({ sequence: 2, depthM: "0,5" })], context)[0], id: "w2", entryId: "e", projectCode: "YVA" },
      { ...sampleDraftsToInputs([draft()], context)[0], id: "w1", entryId: "e", projectCode: "YVA" },
    ];

    const drafts = samplesToDrafts(saved);

    expect(drafts.map((item) => item.id)).toEqual(["w1", "w2", "p"]);
    expect(drafts[1]).toMatchObject({ depthM: "0,5", quantity: "1000", savedCode: "YVA-0136-071126-0905-AG2" });
    expect(drafts[2]).toMatchObject({ depthM: "", savedCode: "YVA-0136-071126-0905-PL1" });
  });

  it("plâncton gravado em mL até a 2.0.8 volta em L, e o plâncton novo é gravado em L", () => {
    const old: FieldSample = {
      ...sampleDraftsToInputs([draft({ sampleType: "plankton", quantity: "500" })], context)[0],
      quantityUnit: "mL",
      id: "p",
      entryId: "e",
      projectCode: "YVA",
    };

    expect(samplesToDrafts([old])[0].quantity).toBe("0,5");
    expect(sampleDraftsToInputs([draft({ sampleType: "plankton", quantity: "1000" })], context)[0]).toMatchObject({
      quantity: 1000,
      quantityUnit: "L",
    });
  });

  it("amostras guardadas no aparelho voltam ao formulário como novas, menos o código antigo", () => {
    const inputs = sampleDraftsToInputs(
      [draft({ preservative: "Longmire" }), draft({ id: "old", sequence: 2, savedCode: "YVA-071126-0136-AG2" })],
      context,
    );
    const drafts = sampleInputsToDrafts(inputs);

    expect(drafts.map((item) => item.savedCode)).toEqual(["", "YVA-071126-0136-AG2"]);
    expect(drafts[0]).toMatchObject({ preservative: "Longmire", exportedAt: "" });
    expect(sampleCodeOf(drafts[1], { ...context, time: "11:00" }).code).toBe("YVA-071126-0136-AG2");
  });
});

describe("amostra que já saiu na planilha do Biolog", () => {
  const exported = draft({ savedCode: "YVA-0136-071126-0905-AG1", exportedAt: "2026-11-09T15:00:00.000Z" });

  it("fica com o código gravado, mesmo com outra data, hora ou ponto no registro", () => {
    expect(sampleCodeOf(exported, { ...context, date: "2026-11-08", time: "10:00", point: "0140" })).toEqual({
      code: "YVA-0136-071126-0905-AG1",
      error: "",
    });
    // A que ainda não foi exportada segue a data, a hora e o ponto do registro.
    expect(
      sampleCodeOf(draft({ savedCode: "YVA-0136-071126-0905-AG1" }), { ...context, date: "2026-11-08" }).code,
    ).toBe("YVA-0136-081126-0905-AG1");
  });

  it("vai para a nuvem com o código gravado", () => {
    const inputs = sampleDraftsToInputs([exported, draft({ id: "b", sequence: 2 })], { ...context, date: "2026-11-08" });

    expect(inputs.map((input) => input.code)).toEqual(["YVA-0136-071126-0905-AG1", "YVA-0136-081126-0905-AG2"]);
    expect(inputs[0]).not.toHaveProperty("exportedAt");
  });

  it("registro que ficou sem ponto só reclama se houver amostra ainda não exportada", () => {
    const noPoint = { ...context, point: "" };

    expect(sampleCodeProblem([exported], noPoint)).toBe("");
    expect(validateSampleDrafts([exported], noPoint)).toEqual([]);
    expect(sampleCodeProblem([exported, draft({ id: "b", sequence: 2 })], noPoint)).toContain("Informe o ponto de coleta");
    expect(sampleCodeProblem([], noPoint)).toBe("");
  });

  it("a marca vem da amostra gravada, e a amostra nova copiada dela nasce sem a marca", () => {
    const saved: FieldSample = {
      id: "s1",
      entryId: "e1",
      code: "YVA-0136-071126-0905-AG1",
      projectCode: "YVA",
      sampleType: "water",
      sequence: 1,
      depthM: 0,
      quantity: 1000,
      quantityUnit: "mL",
      specification: "",
      conservation: "FILTRO_CONGELADO",
      preservative: "Longmire",
      packaging: "",
      boxPosition: "A1",
      exportedAt: "2026-11-09T15:00:00.000Z",
    };
    const drafts = samplesToDrafts([
      saved,
      { ...saved, id: "s2", code: "YVA-0136-071126-0905-PL1", sampleType: "plankton", exportedAt: null },
    ]);
    const withNew = addSampleDraft(drafts, "water", options());

    expect(drafts.map((item) => item.exportedAt)).toEqual(["2026-11-09T15:00:00.000Z", ""]);
    expect(drafts[0].preservative).toBe("Longmire");
    expect(withNew.at(-1)).toMatchObject({
      sampleType: "water",
      sequence: 2,
      preservative: "Longmire",
      savedCode: "",
      exportedAt: "",
    });
    expect(sampleCodeOf(withNew.at(-1)!, context).code).toBe("YVA-0136-071126-0905-AG2");
  });

  it("não troca de número quando a nuvem propõe o próximo livre", () => {
    const result = applySuggestedSequences(
      [exported, draft({ id: "b", sequence: 2 })],
      [
        { sampleId: exported.id, code: "x", suggestedSequence: 7, suggestedCode: "y", sameEntry: false },
        { sampleId: "b", code: "x", suggestedSequence: 8, suggestedCode: "y", sameEntry: false },
      ],
    );

    expect(result.map((item) => item.sequence)).toEqual([1, 8]);
  });

  it("diz o dia da exportação, e nada quando não há data que valha", () => {
    expect(exportedDateLabel(new Date(2026, 10, 9, 12, 0).toISOString())).toBe("09/11/2026");
    expect(exportedDateLabel("")).toBe("");
    expect(exportedDateLabel(null)).toBe("");
    expect(exportedDateLabel("ontem")).toBe("");
  });
});

describe("amostra vinda de fora (corpo da requisição)", () => {
  const valid = {
    id: "6F1F8D1E-2B7A-4A43-9A51-0D6C1F0F5A11",
    code: "yva-0136-071126-0905-ag1",
    sampleType: "water",
    sequence: 1,
    depthM: 0,
    quantity: "1000",
    conservation: "FILTRO_CONGELADO",
    preservative: "  Sílica gel ",
    packaging: "Isopor com gelo",
    specification: "eDNA",
    boxPosition: "A1",
    manualCode: "  407-R1 ",
    quantityUnit: "litros",
    extra: "ignorado",
  };

  it("normaliza id, código, unidade e descarta o que não é da amostra", () => {
    expect(normalizeSampleInput(valid)).toEqual({
      id: "6f1f8d1e-2b7a-4a43-9a51-0d6c1f0f5a11",
      code: "YVA-0136-071126-0905-AG1",
      sampleType: "water",
      sequence: 1,
      depthM: 0,
      quantity: 1000,
      quantityUnit: "mL",
      specification: "eDNA",
      conservation: "FILTRO_CONGELADO",
      preservative: "Sílica gel",
      packaging: "Isopor com gelo",
      boxPosition: "A1",
      manualCode: "407-R1",
      // Aparelho que não manda a conferência do volume, a filtração nem a observação: vale "não informado".
      quantityConfirmed: null,
      filtrationStartTime: "",
      filtrationEndTime: "",
      notes: "",
    });
    expect(
      normalizeSampleInput({ ...valid, quantityConfirmed: true, filtrationStartTime: "9:12", filtrationEndTime: "09:31:40", notes: "  Filtro entupiu " }),
    ).toMatchObject({ quantityConfirmed: true, filtrationStartTime: "09:12", filtrationEndTime: "09:31", notes: "Filtro entupiu" });
    expect(normalizeSampleInput({ ...valid, quantityConfirmed: "sim", filtrationStartTime: "25:00", notes: "x".repeat(600) })).toMatchObject({
      quantityConfirmed: null,
      filtrationStartTime: "",
    });
    expect(normalizeSampleInput({ ...valid, notes: "x".repeat(600) })?.notes).toHaveLength(500);
    expect(normalizeSampleInput({ ...valid, preservative: undefined })?.preservative).toBe("");
    // Aparelho ainda na versão anterior não manda o código manual: vale vazio.
    expect(normalizeSampleInput({ ...valid, manualCode: undefined })?.manualCode).toBe("");
    expect(normalizeSampleInput({ ...valid, manualCode: "x".repeat(40) })?.manualCode).toHaveLength(24);
  });

  it.each([
    ["id que não é uuid", { id: "abc" }],
    ["tipo desconhecido", { sampleType: "zooplankton" }],
    ["número zero", { sequence: 0 }],
    ["número acima de 999", { sequence: 1000 }],
    ["profundidade negativa", { depthM: -1 }],
    ["quantidade em texto", { quantity: "muito" }],
    ["conservação fora da lista", { conservation: "GELADEIRA" }],
  ])("recusa %s", (_name, override) => {
    expect(normalizeSampleInput({ ...valid, ...override })).toBeNull();
  });

  it("recusa o que não é objeto", () => {
    expect(normalizeSampleInput(null)).toBeNull();
    expect(normalizeSampleInput([valid])).toBeNull();
    expect(normalizeSampleInput("amostra")).toBeNull();
  });
});

describe("código repetido", () => {
  it("troca só o número das amostras em conflito pelo próximo livre", () => {
    const drafts = [draft({ id: "a", sequence: 1 }), draft({ id: "b", sequence: 2 }), draft({ id: "c", sampleType: "plankton" })];
    const next = applySuggestedSequences(drafts, [
      {
        sampleId: "a",
        code: "YVA-0136-071126-0905-AG1",
        suggestedSequence: 4,
        suggestedCode: "YVA-0136-071126-0905-AG4",
        sameEntry: false,
      },
    ]);

    expect(next.map((item) => `${item.id}:${item.sequence}`)).toEqual(["a:4", "b:2", "c:1"]);
  });
});

describe("campos de texto antigos do registro", () => {
  const samples = [draft({ id: "a" }), draft({ id: "b", sequence: 2 }), draft({ id: "c", sampleType: "plankton" })];

  it("resume as amostras: quantas de água e os códigos de plâncton", () => {
    expect(legacyFieldsFromSamples(samples, context)).toEqual({
      samplesReplicasEdna: "2 réplicas",
      zooplanktonId: "YVA-0136-071126-0905-PL1",
    });
    expect(legacyFieldsFromSamples([draft()], context).samplesReplicasEdna).toBe("1 réplica");
    expect(legacyFieldsFromSamples([], context)).toEqual({ samplesReplicasEdna: "", zooplanktonId: "" });
  });

  it("sem ponto não escreve código de plâncton pela metade", () => {
    expect(legacyFieldsFromSamples(samples, { ...context, point: "" }).zooplanktonId).toBe("");
  });

  it("só lista os códigos de plâncton que cabem inteiros no campo", () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      sampleType: "plankton" as const,
      sequence: index + 1,
      code: `YVA-0136-071126-0905-PL${index + 1}`,
    }));
    const text = legacyFieldsFromCodes(many).zooplanktonId;

    expect(text.length).toBeLessThanOrEqual(120);
    expect(text.split(", ").every((code) => /^YVA-0136-071126-0905-PL\d+$/.test(code))).toBe(true);
    expect(text.startsWith("YVA-0136-071126-0905-PL1, YVA-0136-071126-0905-PL2")).toBe(true);
  });

  it("preenche campo vazio e atualiza o texto que o próprio app escreveu", () => {
    const before = { samplesReplicasEdna: "2 réplicas", zooplanktonId: "YVA-071126-0136-PL1" };
    const after = { samplesReplicasEdna: "3 réplicas", zooplanktonId: "YVA-081126-0136-PL1" };

    expect(legacyFieldsPatch({ samplesReplicasEdna: "", zooplanktonId: null }, { samplesReplicasEdna: "", zooplanktonId: "" }, before)).toEqual(before);
    expect(legacyFieldsPatch(before, before, after)).toEqual(after);
    expect(legacyFieldsPatch(after, after, after)).toEqual({});
  });

  it("não troca o que a pessoa digitou ou veio da planilha", () => {
    const typed = { samplesReplicasEdna: "3 réplicas + 1 branco", zooplanktonId: "ZOO-17" };

    expect(
      legacyFieldsPatch(typed, { samplesReplicasEdna: "2 réplicas", zooplanktonId: "" }, { samplesReplicasEdna: "3 réplicas", zooplanktonId: "YVA-071126-0136-PL1" }),
    ).toEqual({});
  });

  it("limpa o texto do app quando as amostras saem do registro", () => {
    const before = { samplesReplicasEdna: "2 réplicas", zooplanktonId: "YVA-071126-0136-PL1" };

    expect(legacyFieldsPatch(before, before, { samplesReplicasEdna: "", zooplanktonId: "" })).toEqual({
      samplesReplicasEdna: "",
      zooplanktonId: "",
    });
  });
});

describe("resumo de uma amostra em uma linha", () => {
  it("diz superfície, quantidade com unidade, conservante, armazenamento e posição", () => {
    expect(describeSampleDraft(draft({ boxPosition: "A3" }))).toBe(
      "Superfície · 1000 mL · Filtro congelado · Isopor com gelo · eDNA · Posição A3",
    );
    expect(describeSampleDraft(draft({ conservation: "LONGMIRE", packaging: "Criobox", quantity: "250", quantityConfirmed: true }))).toBe(
      "Superfície · 250 mL · Longmire · Criobox · eDNA",
    );
    // O volume que ninguém conferiu sai marcado, na tela e nas planilhas.
    expect(describeSampleDraft(draft({ conservation: "LONGMIRE", packaging: "Criobox", quantity: "250", quantityConfirmed: false }))).toBe(
      "Superfície · 250 mL (não conferido) · Longmire · Criobox · eDNA",
    );
    expect(describeSampleDraft(draft({ conservation: "OUTRO", preservative: " RNAlater " }))).toBe(
      "Superfície · 1000 mL · RNAlater · Isopor com gelo · eDNA",
    );
    // Amostra gravada até a 2.0.8, com preservante à parte.
    expect(describeSampleDraft(draft({ preservative: " Longmire " }))).toBe(
      "Superfície · 1000 mL · Filtro congelado (Longmire) · Isopor com gelo · eDNA",
    );
    expect(describeSampleDraft(draft({ depthM: "2,5", specification: "", packaging: "" }))).toBe(
      "2,5 m de profundidade · 1000 mL · Filtro congelado",
    );
  });

  it("usa a unidade gravada na amostra (plâncton antigo em mL)", () => {
    expect(
      describeSampleDetails({
        sampleType: "plankton",
        depthM: 0,
        quantity: 500,
        quantityUnit: "mL",
        conservation: "LONGMIRE",
        packaging: "",
        specification: "",
        boxPosition: "",
      }),
    ).toBe("Superfície · 500 mL · Longmire");
  });

  it("omite o que não foi informado, a conservação “Outro” e a profundidade de quem não tem", () => {
    expect(
      describeSampleDetails({
        sampleType: "tissue",
        depthM: 3,
        quantity: null,
        conservation: "OUTRO",
        packaging: "",
        specification: "",
        boxPosition: "",
      }),
    ).toBe("");
  });
});

describe("volume conferido, filtração e observação de cada réplica", () => {
  it("amostra nova nasce com o volume do padrão ainda não conferido e sem filtração anotada", () => {
    const drafts = buildDefaultSampleDrafts(options());

    expect(drafts).toHaveLength(7);
    expect(drafts.every((item) => item.quantityConfirmed === false && !item.filtrationStartTime && !item.filtrationEndTime && !item.notes)).toBe(true);
    expect(countVolumesNotChecked(drafts)).toBe(7);
  });

  it("a réplica acrescentada copia o volume da anterior só como sugestão: falta conferir, e a filtração é dela", () => {
    const first = draft({ quantity: "180", quantityConfirmed: true, filtrationStartTime: "09:12", filtrationEndTime: "09:31", notes: "Filtro entupiu" });
    const [, added] = addSampleDraft([first], "water", options());

    expect(added).toMatchObject({ quantity: "180", quantityConfirmed: false, filtrationStartTime: "", filtrationEndTime: "", notes: "" });
  });

  it("diz se o volume foi conferido, inclusive nas amostras gravadas antes da regra", () => {
    const water = { sampleType: "water" as const, quantityUnit: "mL" };

    expect(volumeCheckOf({ ...water, quantity: 250, quantityConfirmed: true })).toBe("conferido");
    expect(volumeCheckOf({ ...water, quantity: 180, quantityConfirmed: false })).toBe("nao_conferido");
    expect(volumeCheckOf({ ...water, quantity: null, quantityConfirmed: true })).toBe("sem_volume");
    // Gravada antes da regra: igual ao sugerido não dá para saber; diferente, alguém digitou.
    expect(volumeCheckOf({ ...water, quantity: 250 })).toBe("nao_conferido");
    expect(volumeCheckOf({ ...water, quantity: 250, quantityConfirmed: null })).toBe("nao_conferido");
    expect(volumeCheckOf({ ...water, quantity: 180 })).toBe("conferido");
    expect(volumeCheckOf({ sampleType: "blank", quantity: 250 })).toBe("nao_conferido");
    expect(volumeCheckOf({ sampleType: "plankton", quantity: 1000, quantityUnit: "L" })).toBe("nao_conferido");
    // Plâncton gravado em mL até a 2.0.8: 1 000 000 mL são os 1000 L do padrão.
    expect(volumeCheckOf({ sampleType: "plankton", quantity: 1000000, quantityUnit: "mL" })).toBe("nao_conferido");
    expect(volumeCheckOf({ sampleType: "plankton", quantity: 800, quantityUnit: "L" })).toBe("conferido");
    // Tipo sem volume sugerido (tecido): qualquer valor foi digitado.
    expect(volumeCheckOf({ sampleType: "tissue", quantity: 2.5 })).toBe("conferido");
    expect(volumeCheckOfDraft(draft({ quantity: "", quantityConfirmed: false }))).toBe("sem_volume");
    expect(volumeCheckOfDraft(draft({ quantity: "250", quantityConfirmed: undefined }))).toBe("nao_conferido");
  });

  it("lê a hora no formato 09:05 e recusa o que não é hora", () => {
    expect(cleanTimeOfDay("09:05")).toBe("09:05");
    expect(cleanTimeOfDay(" 9:05 ")).toBe("09:05");
    expect(cleanTimeOfDay("09:05:59")).toBe("09:05");
    expect(cleanTimeOfDay("24:00")).toBe("");
    expect(cleanTimeOfDay("09:60")).toBe("");
    expect(cleanTimeOfDay("0905")).toBe("");
    expect(cleanTimeOfDay(null)).toBe("");
  });

  it("confere as horas da filtração e conta os minutos", () => {
    expect(filtrationTimeProblem({ filtrationStartTime: "09:12", filtrationEndTime: "09:31" })).toBe("");
    expect(filtrationTimeProblem({ filtrationStartTime: "09:12", filtrationEndTime: "" })).toBe("");
    expect(filtrationTimeProblem({})).toBe("");
    expect(filtrationTimeProblem({ filtrationStartTime: "09:31", filtrationEndTime: "09:12" })).toContain("antes de começar");
    expect(filtrationTimeProblem({ filtrationStartTime: "", filtrationEndTime: "09:12" })).toContain("começou");
    expect(filtrationTimeProblem({ filtrationStartTime: "9h12", filtrationEndTime: "" })).toContain("formato");

    expect(filtrationMinutes({ filtrationStartTime: "09:12", filtrationEndTime: "09:31" })).toBe(19);
    expect(filtrationMinutes({ filtrationStartTime: "09:12", filtrationEndTime: "09:12" })).toBe(0);
    expect(filtrationMinutes({ filtrationStartTime: "09:12", filtrationEndTime: "" })).toBeNull();
    expect(filtrationMinutes({ filtrationStartTime: "09:31", filtrationEndTime: "09:12" })).toBeNull();

    expect(describeFiltration({ filtrationStartTime: "09:12", filtrationEndTime: "09:31" })).toBe("09:12 a 09:31 (19 min)");
    expect(describeFiltration({ filtrationStartTime: "09:12", filtrationEndTime: "" })).toBe("Começou 09:12");
    expect(describeFiltration({})).toBe("");
  });

  it("só água e branco passam por filtro", () => {
    expect(usesFiltration("water")).toBe(true);
    expect(usesFiltration("blank")).toBe(true);
    expect(usesFiltration("plankton")).toBe(false);
    expect(usesFiltration("tissue")).toBe(false);
  });

  it("não deixa gravar filtração que termina antes de começar", () => {
    const errors = validateSampleDrafts([draft({ filtrationStartTime: "09:31", filtrationEndTime: "09:12" })], context);

    expect(errors).toEqual(["Água 1: a filtração não pode terminar antes de começar."]);
    expect(validateSampleDrafts([draft({ filtrationStartTime: "09:12", filtrationEndTime: "09:31" })], context)).toEqual([]);
  });

  it("manda para a nuvem o que a equipe anotou, e devolve igual ao formulário", () => {
    const filled = draft({ quantity: "180", quantityConfirmed: true, filtrationStartTime: "09:12", filtrationEndTime: "09:31", notes: " Filtro entupiu " });
    const [input] = sampleDraftsToInputs([filled], context);

    expect(input).toMatchObject({ quantity: 180, quantityConfirmed: true, filtrationStartTime: "09:12", filtrationEndTime: "09:31", notes: "Filtro entupiu" });
    expect(sampleInputsToDrafts([input])[0]).toMatchObject({
      quantity: "180", quantityConfirmed: true, filtrationStartTime: "09:12", filtrationEndTime: "09:31", notes: "Filtro entupiu",
    });
  });

  it("amostra gravada antes da regra continua sem a marca enquanto ninguém mexer no volume", () => {
    const saved: FieldSample = {
      id: "00000000-0000-4000-8000-0000000000aa", entryId: "e1", code: "YVA-0136-071126-0905-AG1", projectCode: "YVA",
      sampleType: "water", sequence: 1, depthM: 0, quantity: 250, quantityUnit: "mL", specification: "eDNA",
      conservation: "LONGMIRE", preservative: "", packaging: "Criobox", boxPosition: "",
    };
    const [loaded] = samplesToDrafts([saved]);

    expect(loaded.quantityConfirmed).toBeNull();
    expect(sampleDraftsToInputs([loaded], context)[0].quantityConfirmed).toBeNull();
    expect(describeSampleDetails(saved)).toBe("Superfície · 250 mL (não conferido) · Longmire · Criobox · eDNA");
    expect(describeSampleDetails({ ...saved, quantity: 180 })).toBe("Superfície · 180 mL · Longmire · Criobox · eDNA");
  });
});
