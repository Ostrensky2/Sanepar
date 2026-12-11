import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findHelpModuleForPath, helpModules, teamRules, teamRulesForModule } from "@/lib/help-content";
import { buildSampleCode, currentConservationTypes, isLegacySampleCode } from "@/lib/field-standard";

// A Ajuda acompanha o que o app faz: regra que vale para todos fica em destaque, e
// os exemplos de código de amostra são os que o app gera de verdade.

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const textOf = (value: unknown) => JSON.stringify(value);
const diary = helpModules.find((module) => module.title === "Diário de campo")!;

describe("regras para toda a equipe", () => {
  it("a primeira é preparar o celular com internet antes do campo", () => {
    expect(teamRules[0].title).toContain("Antes de cada saída a campo");
    expect(teamRules[0].steps.join(" ")).toContain("Central de dados › Diário de campo");
    expect(teamRules[0].steps.join(" ")).toContain("Adicionar à tela inicial");
  });

  it("cada regra aponta para módulos que existem, e o Diário de campo mostra todas no “?”", () => {
    const titles = new Set(helpModules.map((module) => module.title));

    for (const rule of teamRules) {
      expect(rule.modules.length).toBeGreaterThan(0);
      expect(rule.modules.every((title) => titles.has(title))).toBe(true);
    }
    expect(teamRulesForModule("Diário de campo")).toEqual(teamRules);
    expect(teamRulesForModule("Início")).toEqual([]);
  });

  it("ficam no alto da Ajuda e no painel “?” da tela", () => {
    const page = read("src/app/(dashboard)/ajuda/page.tsx");

    expect(page).toContain("<HelpTeamRules rules={teamRules} />");
    expect(page.indexOf("<HelpTeamRules")).toBeLessThan(page.indexOf("filteredModules.map"));
    expect(read("src/components/help-drawer.tsx")).toContain("teamRulesForModule(helpModule.title)");
    expect(findHelpModuleForPath("/dados/diario-de-campo")?.title).toBe("Diário de campo");
  });
});

describe("regra do volume por réplica", () => {
  it("diz para conferir o volume, marcar a filtração e anotar a condição da água", () => {
    const rule = teamRules.find((item) => item.title.includes("volume de cada réplica"));
    const text = textOf(rule);

    expect(rule).toBeDefined();
    for (const expected of ["Confirmar 250 mL", "não conferido", "“Filtração”", "“Começou”", "“Terminou”", "Muito turva", "últimas 24 horas", "Turbidez (NTU)", "Observação desta réplica"]) {
      expect(text).toContain(expected);
    }
    expect(rule?.modules).toContain("Diário de campo");
  });

  it("os textos da regra são os mesmos da tela", () => {
    const panel = read("src/components/field-diary/samples-panel.tsx");
    const water = read("src/components/field-diary/water-observation-panel.tsx");

    for (const expected of [">Filtração<", "Começou", "Terminou", "Observação desta réplica", "Falta conferir o volume de"]) {
      expect(panel).toContain(expected);
    }
    expect(panel).toMatch(/Confirmar \{quantityText\} \{type\.quantityUnit\}/);
    expect(water).toContain("Condição da água no ponto");
    expect(water).toContain("Choveu nas últimas 24 horas?");
  });
});

describe("regra do GPS com confirmação", () => {
  it("diz que o GPS só sugere, que o raio é de 2 km e que fora dele é preciso justificar", () => {
    const rule = teamRules.find((item) => item.title.includes("O GPS só sugere o ponto"));
    const text = textOf(rule);

    expect(rule).toBeDefined();
    for (const expected of [
      "Confirmar este ponto",
      "Escolher outro na lista",
      "Usar este ponto",
      "Manter o ponto escolhido",
      "2 km",
      "nunca põe nem troca o ponto sozinho",
      "Justificativa da distância",
      "Realocado",
      "Por ponto (SIA)",
    ]) {
      expect(text).toContain(expected);
    }
    expect(rule?.modules).toContain("Diário de campo");
  });

  it("os textos da regra são os mesmos da tela e o raio é o do código", () => {
    const panel = read("src/components/field-diary/collection-start.tsx");
    const distance = read("src/components/field-diary/point-distance-panel.tsx");
    const form = read("src/components/field-diary/form.tsx");
    const radius = read("src/components/campaign-point-radius-panel.tsx");

    for (const expected of ["Confirmar este ponto", "Escolher outro na lista", "Usar este ponto", "Manter o ponto escolhido"]) {
      expect(panel).toContain(expected);
    }
    expect(distance).toContain("Justificativa da distância");
    expect(form).toContain("Nenhum ponto da campanha a menos de");
    expect(radius).toContain("Raio dos pontos");
    expect(radius).toContain("Dar raio próprio a um ponto");
    expect(read("src/lib/point-confirmation.ts")).toContain("POINT_RADIUS_DEFAULT_M = 2000");
    // A Ajuda não promete mais a escolha automática de antes.
    expect(textOf([helpModules, teamRules])).not.toContain("escolhe sozinho");
    expect(textOf([helpModules, teamRules])).not.toContain("entra sozinho se estiver a até 1 km");
  });
});

describe("um só aviso de distância no registro de campo", () => {
  it("o aviso antigo de 200 m saiu: dentro do raio não há aviso, fora do raio fala o painel do raio", () => {
    const start = read("src/components/field-diary/collection-start.tsx");
    const panel = read("src/components/field-diary/point-distance-panel.tsx");

    // O bloco "Início da coleta" não fala mais de distância nem de realocação.
    expect(start).not.toContain("realocado");
    expect(start).not.toContain("coordenada planejada deste");
    // Fora do raio, o painel pede a justificativa e oferece marcar como realocado.
    expect(panel).toContain("Justificativa da distância");
    expect(panel).toContain("Marcar como realocado");
    expect(textOf(diary)).not.toContain("a mais de 200 m do ponto planejado");
    expect(textOf(diary)).toContain("dentro do raio do ponto, só mostra a distância");
  });
});

describe("planilha do Diário de campo por ponto", () => {
  it("a Ajuda explica as abas com os mesmos nomes que a planilha usa", () => {
    const campaigns = helpModules.find((module) => textOf(module).includes("Planilha para o Biolog (.xlsx)"))!;
    const help = textOf(campaigns);
    const workbook = read("src/lib/campaign-workbook-export.ts");
    const pointSheet = read("src/lib/point-collection-sheet.ts");

    for (const expected of ["Por ponto (SIA)", "Resumo por dia de campanha", "Diário de campo completo", "Leia-me", "Resumo agregado", "fundo âmbar", "Volume não conferido em"]) {
      expect(help).toContain(expected);
    }
    expect(help).toContain("Diário desta campanha (.xlsx)");
    expect(read("src/components/campaigns-page-content.tsx")).toContain("Diário desta campanha (.xlsx)");
    expect(pointSheet).toContain('POINT_SHEET_NAME = "Por ponto (SIA)"');
    expect(pointSheet).toContain('"Volume não conferido em"');
    expect(workbook).toContain('FIELD_DIARY_SUMMARY_SHEET_NAME = "Resumo por dia de campanha"');
    expect(workbook).toContain('FIELD_DIARY_GUIDE_SHEET_NAME = "Leia-me"');
  });
});

describe("Diário de campo na Ajuda", () => {
  it("o exemplo de código é o que o app gera, e o antigo é reconhecido como antigo", () => {
    const code = buildSampleCode({
      projectCode: "YVA",
      point: "0136",
      date: "2026-11-07",
      time: "09:05",
      sampleType: "water",
      sequence: 1,
    });
    const help = textOf([diary, teamRules]);

    const blank = buildSampleCode({
      projectCode: "YVA",
      point: "0136",
      date: "2026-11-07",
      time: "09:05",
      sampleType: "blank",
      sequence: 1,
    });

    expect(code).toBe("YVA-0136-071126-0905-AG1");
    expect(help).toContain(code);
    expect(textOf(teamRules)).toContain(blank);
    expect(help).toContain("YVA-071126-0136-AG1");
    expect(isLegacySampleCode("YVA-071126-0136-AG1")).toBe(true);
  });

  it("cobre sem sinal, réplicas, branco, conservante, ponto mais próximo, parâmetros e “Iniciar coleta”", () => {
    const help = textOf(diary);

    for (const expected of [
      "Iniciar coleta",
      "ponto da campanha mais próximo",
      "Usar este ponto",
      "BR1",
      "250 mL",
      "1000 L",
      "Criobox",
      "No aparelho, aguardando sinal",
      "Precisa de revisão",
      "Enviar agora",
      "“−” e “+”",
      "+ Amostra",
      "+ Parâmetro",
      "Situação do ponto",
    ]) {
      expect(help).toContain(expected);
    }
    for (const option of currentConservationTypes) {
      expect(help).toContain(option.label);
    }
  });

  it("a planilha para o Biolog e os padrões de coleta estão nos módulos certos", () => {
    const campaigns = textOf(helpModules.find((module) => module.title === "Campanhas e resultados"));
    const dataHub = textOf(helpModules.find((module) => module.title === "Central de dados"));

    expect(campaigns).toContain("Exportar › Planilha para o Biolog (.xlsx)");
    expect(dataHub).toContain("Padrões de coleta");
    expect(dataHub).toContain("conservante");
    expect(dataHub).toContain("branco");
  });
});

describe("atalho “Foto do ponto” no início da coleta", () => {
  it("a Ajuda usa o nome do botão e a legenda que o app põe na foto", async () => {
    const { POINT_PHOTO_CAPTION } = await import("@/lib/field-photo-upload");
    const panel = read("src/components/field-diary/collection-start.tsx");
    const help = textOf(diary);

    expect(POINT_PHOTO_CAPTION).toBe("Foto do ponto");
    expect(panel).toContain('"Foto do ponto"');
    // No celular, o botão abre a câmera de trás direto.
    expect(panel).toContain('capture="environment"');
    expect(help).toContain("Toque em “Foto do ponto”");
    expect(help).toContain("legenda “Foto do ponto”");
    expect(diary.controls.some((control) => control.label === "Foto do ponto")).toBe(true);
  });
});
