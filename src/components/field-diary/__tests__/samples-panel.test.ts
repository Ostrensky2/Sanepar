import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SamplesPanel } from "../samples-panel";
import { WaterObservationPanel } from "../water-observation-panel";
import type { SampleDraft } from "@/lib/field-samples";

// Cartão da réplica: o volume e a filtração ficam à mão, sem abrir "Editar".

const noop = () => {};

function draft(overrides: Partial<SampleDraft> = {}): SampleDraft {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    sampleType: "water",
    sequence: 1,
    depthM: "0",
    quantity: "250",
    specification: "eDNA",
    conservation: "LONGMIRE",
    preservative: "",
    packaging: "Criobox",
    boxPosition: "",
    manualCode: "",
    quantityConfirmed: false,
    filtrationStartTime: "",
    filtrationEndTime: "",
    notes: "",
    savedCode: "",
    ...overrides,
  };
}

function panel(samples: SampleDraft[], expandedIds: string[] = []) {
  return renderToStaticMarkup(
    React.createElement(SamplesPanel, {
      status: "ready",
      samples,
      context: { projectCode: "YVA", date: "2026-11-07", time: "09:05", point: "0136" },
      defaultsDescription: "5 de Água, 1 de Branco e 1 de Plâncton",
      removedCount: 0,
      conflicts: [],
      message: "",
      expandedIds,
      onToggle: noop,
      onAdd: noop,
      onRemoveLast: noop,
      onChange: noop,
      onRemove: noop,
      onUndoRemove: noop,
      onUseDefaults: noop,
      onUseSuggestions: noop,
      onKeepSaved: noop,
      onRetry: noop,
    }),
  );
}

describe("cartão da réplica no registro de campo", () => {
  it("volume ainda não conferido: mostra o botão de confirmar com o volume e avisa quantas faltam", () => {
    const html = panel([draft(), draft({ id: "00000000-0000-4000-8000-000000000002", sequence: 2 })]);

    expect(html).toContain("Falta conferir o volume de 2 amostras.");
    expect(html).toContain('aria-label="Confirmar 250 mL na amostra AG1"');
    expect(html).toContain("Confirmar 250 mL");
    expect(html).toContain("250 mL (não conferido)");
    expect(html).not.toContain(">Conferido<");
    // O volume fica no cartão fechado, sem abrir "Editar".
    expect(html).toContain('aria-label="Volume da amostra AG1 (mL)"');
  });

  it("volume conferido: some o botão de confirmar e o aviso, e aparece como desfazer", () => {
    const html = panel([draft({ quantity: "180", quantityConfirmed: true })]);

    expect(html).not.toContain("Falta conferir");
    expect(html).not.toContain("Confirmar 180 mL");
    expect(html).toContain("Conferido");
    expect(html).toContain('aria-label="Desfazer a conferência do volume da amostra AG1"');
    expect(html).not.toContain("não conferido");
  });

  it("amostra gravada antes da regra, com o volume sugerido, também pede conferência", () => {
    expect(panel([draft({ quantityConfirmed: null, savedCode: "YVA-0136-071126-0905-AG1" })])).toContain("Confirmar 250 mL");
    expect(panel([draft({ quantityConfirmed: null, quantity: "180", savedCode: "YVA-0136-071126-0905-AG1" })])).not.toContain("Confirmar");
  });

  it("água e branco têm os botões da filtração; o fim só libera depois do começo", () => {
    const html = panel([draft(), draft({ id: "00000000-0000-4000-8000-000000000009", sampleType: "blank", sequence: 1 })]);

    expect(html.match(/>Começou<\/button>/g)).toHaveLength(2);
    expect(html.match(/>Terminou<\/button>/g)).toHaveLength(2);
    expect(html).toMatch(/<button type="button" disabled=""[^>]*aria-label="Marcar agora o fim da filtração da amostra AG1"/);
    expect(html).toContain('role="group" aria-label="Filtração da amostra AG1"');
    expect(html).toContain('aria-label="Marcar agora o começo da filtração da amostra BR1"');
  });

  it("filtração marcada vira hora que pode ser corrigida, com os minutos; hora trocada avisa", () => {
    const done = panel([draft({ filtrationStartTime: "09:12", filtrationEndTime: "09:31" })]);

    expect(done).toContain('type="time" aria-label="Hora em que a filtração da amostra AG1 começou"');
    expect(done).toContain('value="09:12"');
    expect(done).toContain('value="09:31"');
    expect(done).toContain("19 min");
    expect(done).not.toContain(">Começou</button>");

    const swapped = panel([draft({ filtrationStartTime: "09:31", filtrationEndTime: "09:12" })]);
    expect(swapped).toContain("a filtração não pode terminar antes de começar");
  });

  it("plâncton não passa por filtro: só o volume", () => {
    const html = panel([draft({ sampleType: "plankton", quantity: "1000" })]);

    expect(html).toContain("Confirmar 1000 L");
    expect(html).not.toContain("Filtração");
  });

  it("a observação da réplica aparece no cartão fechado e é editada em “Editar”", () => {
    const closed = panel([draft({ notes: "Filtro entupiu aos 180 mL" })]);
    const open = panel([draft({ notes: "Filtro entupiu aos 180 mL" })], ["00000000-0000-4000-8000-000000000001"]);

    expect(closed).toContain("Observação: Filtro entupiu aos 180 mL");
    expect(closed).not.toContain("<textarea");
    expect(open).toContain("Observação desta réplica");
    expect(open).toContain("<textarea");
  });
});

describe("condição da água no ponto", () => {
  it("mostra os quatro níveis de turbidez e as quatro respostas de chuva, com a escolhida marcada", () => {
    const html = renderToStaticMarkup(
      React.createElement(WaterObservationPanel, { turbidity: "turva", rain: "", onChange: noop }),
    );

    for (const label of ["Clara", "Pouco turva", "Turva", "Muito turva", "Não choveu", "Chuva fraca", "Chuva forte", "Não sei"]) {
      expect(html).toContain(`>${label}</button>`);
    }
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Turva<\/button>/);
    expect(html).toContain("Turbidez (NTU)");
  });
});
