import { describe, expect, it } from "vitest";
import { biologStatusLabel, isInBiolog, type BiologStatus } from "@/lib/field-samples";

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
});
