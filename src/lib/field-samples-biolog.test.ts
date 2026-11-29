import { describe, expect, it } from "vitest";
import { biologStatusGuidance, biologStatusLabel, isInBiolog, needsBiologAttention, type BiologStatus } from "@/lib/field-samples";
import { biologStatusFromHandoff } from "@/lib/field-samples-server";
import { readSamples } from "@/lib/field-samples-client";

// Selo da amostra conforme o recibo do Biolog.

const status = (overrides: Partial<BiologStatus> = {}): BiologStatus => ({
  state: "registrada", at: "2026-11-29T13:00:00.000Z", consumerCode: null, reason: null, changedSinceReceipt: false, ...overrides,
});

describe("situação da amostra no Biolog", () => {
  it("diz quando entrou, quando foi recebida e quando há correção a enviar", () => {
    expect(biologStatusLabel(status())).toMatch(/^Já importada pelo Biolog em \d{2}\/\d{2}/);
    expect(biologStatusGuidance(status())).toContain("Correções desta amostra são feitas no Biolog");
    expect(biologStatusGuidance(status({ changedSinceReceipt: true }))).toContain("só muda com o aceite deles");
    expect(biologStatusLabel(status({ state: "recebida_no_laboratorio" }))).toMatch(/^Recebida no laboratório/);
    expect(biologStatusLabel(status({ changedSinceReceipt: true }))).toContain("correção pendente de envio");
    expect(biologStatusLabel(status({ state: "recusada", reason: "Campanha sem correspondente" }))).toContain("Campanha sem correspondente");
    expect(biologStatusLabel(null)).toBe("");
  });

  it("mostra a amostra segurada para conferência, com o motivo e o que fazer", () => {
    const held = status({ state: "em_conferencia", reason: "Mesmo ponto e data da amostra 0412" });
    expect(biologStatusLabel(held)).toMatch(/^Aguardando conferência no Biolog desde \d{2}\/\d{2}.*: Mesmo ponto e data da amostra 0412$/);
    expect(biologStatusGuidance(held)).toContain("corrija aqui e salve");
    expect(biologStatusGuidance({ ...held, changedSinceReceipt: true })).toContain("o Biolog confere de novo");
    expect(isInBiolog(held)).toBe(false);
    expect(needsBiologAttention(held)).toBe(true);
    expect(needsBiologAttention(status({ state: "recusada", reason: "x" }))).toBe(true);
    expect(needsBiologAttention(status({ state: "divergente", reason: "x" }))).toBe(false);
  });

  it("o recibo gravado como recusa marcada vira 'em conferência' na tela", () => {
    const base = { consumerCode: null, lastReceiptAt: "2026-11-29T13:00:00.000Z", changedSinceReceipt: false };
    expect(biologStatusFromHandoff({ ...base, state: "recusada", reason: "Em conferência no Biolog: data fora das fases" })).toMatchObject({
      state: "em_conferencia", reason: "data fora das fases",
    });
    expect(biologStatusFromHandoff({ ...base, state: "recusada", reason: "Projeto errado" })).toMatchObject({
      state: "recusada", reason: "Projeto errado",
    });
    expect(biologStatusFromHandoff({ ...base, state: "registrada", reason: null })).toMatchObject({ state: "registrada" });
  });

  it("só a recusada pode ser retirada no Yva'e", () => {
    expect(isInBiolog(status())).toBe(true);
    expect(isInBiolog(status({ state: "divergente", reason: "data" }))).toBe(true);
    expect(isInBiolog(status({ state: "recusada", reason: "x" }))).toBe(false);
    expect(isInBiolog(undefined)).toBe(false);
  });

  it("a tela recebe a situação que a rota manda junto com a amostra", () => {
    const base = { id: "s1", code: "YVA-0429-131126-0949-AG1", sampleType: "water", conservation: "LONGMIRE" };
    const [withStatus, without, broken, held] = readSamples([
      { ...base, biolog: status({ state: "divergente", reason: "quantidade" }) },
      { ...base, id: "s2", biolog: null },
      { ...base, id: "s3", biolog: { state: "outro", at: "x" } },
      { ...base, id: "s4", biolog: status({ state: "em_conferencia", reason: "duplicidade" }) },
    ]);
    expect(held.biolog?.state).toBe("em_conferencia");
    expect(withStatus.biolog).toEqual(status({ state: "divergente", reason: "quantidade" }));
    expect(isInBiolog(withStatus.biolog)).toBe(true);
    expect(without.biolog).toBeNull();
    expect(broken.biolog).toBeNull();
  });

  it("a tela recebe o código manual do frasco, e vazio quando a amostra não tem", () => {
    const base = { id: "s1", code: "YVA-0429-131126-0949-AG1", sampleType: "water", conservation: "LONGMIRE" };
    const [labelled, plain] = readSamples([{ ...base, manualCode: "429-R1" }, { ...base, id: "s2" }]);

    expect(labelled.manualCode).toBe("429-R1");
    expect(plain.manualCode).toBe("");
  });
});
