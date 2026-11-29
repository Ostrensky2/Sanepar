import { describe, expect, it } from "vitest";
import { biologStatusLabel, isInBiolog, type BiologStatus } from "@/lib/field-samples";
import { readSamples } from "@/lib/field-samples-client";

// Selo da amostra conforme o recibo do Biolog.

const status = (overrides: Partial<BiologStatus> = {}): BiologStatus => ({
  state: "registrada", at: "2026-11-29T13:00:00.000Z", consumerCode: null, reason: null, changedSinceReceipt: false, ...overrides,
});

describe("situação da amostra no Biolog", () => {
  it("diz quando entrou, quando foi recebida e quando há correção a enviar", () => {
    expect(biologStatusLabel(status())).toMatch(/^No Biolog em \d{2}\/\d{2}/);
    expect(biologStatusLabel(status({ state: "recebida_no_laboratorio" }))).toMatch(/^Recebida no laboratório/);
    expect(biologStatusLabel(status({ changedSinceReceipt: true }))).toContain("correção pendente de envio");
    expect(biologStatusLabel(status({ state: "recusada", reason: "Campanha sem correspondente" }))).toContain("Campanha sem correspondente");
    expect(biologStatusLabel(null)).toBe("");
  });

  it("só a recusada pode ser retirada no Yva'e", () => {
    expect(isInBiolog(status())).toBe(true);
    expect(isInBiolog(status({ state: "divergente", reason: "data" }))).toBe(true);
    expect(isInBiolog(status({ state: "recusada", reason: "x" }))).toBe(false);
    expect(isInBiolog(undefined)).toBe(false);
  });

  it("a tela recebe a situação que a rota manda junto com a amostra", () => {
    const base = { id: "s1", code: "YVA-0429-131126-0949-AG1", sampleType: "water", conservation: "LONGMIRE" };
    const [withStatus, without, broken] = readSamples([
      { ...base, biolog: status({ state: "divergente", reason: "quantidade" }) },
      { ...base, id: "s2", biolog: null },
      { ...base, id: "s3", biolog: { state: "outro", at: "x" } },
    ]);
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
