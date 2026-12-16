import { describe, expect, it } from "vitest";
import {
  FIELD_DIARY_ENTRY_FIELDS,
  FIELD_DIARY_FIELDS_OUTSIDE_FORM,
  fieldDiaryEntryToPayload,
  type FieldDiaryEntry,
} from "@/lib/field-diary";

// Defeito achado em 11/12/2026: ao reabrir um registro, a turbidez visual e a chuva nas
// últimas 24 h não voltavam para o formulário (o campo novo tinha ficado fora da cópia).
// A tela mostrava o bloco vazio e, se a pessoa marcasse só um dos dois, o outro era apagado.

const stored: FieldDiaryEntry = {
  id: "entry-136",
  campaignId: "campanha-4",
  campaignName: "4ª Campanha - Primavera 2026",
  campaignDay: 5,
  entryDate: "2026-11-07",
  fieldTeamName: "Equipe A",
  fieldTeamMembers: ["Rafaela", "Vilmar"],
  collectionTime: "09:05",
  locationName: "Rio Iraí",
  sia: "136",
  samplesReplicasEdna: "5 réplicas",
  zooplanktonId: "PL1",
  latitude: "-25.440000",
  longitude: "-49.150000",
  coordinateSource: "gps",
  gpsAccuracyM: 6,
  collectionStartedAt: "2026-11-07T12:05:00.000Z",
  executionStatus: "relocated",
  relocationReason: "Ponte interditada",
  plannedDistanceM: 3400,
  pointRadiusM: 2000,
  pointChoice: "lista",
  pointDistanceReason: "Acesso só pela outra margem",
  municipality: "Pinhais",
  activities: ["Coleta realizada"],
  waterVisualConditions: ["Água turva"],
  waterTurbidity: "turva",
  rainLast24h: "forte",
  hasOccurrence: true,
  occurrenceType: "Acesso",
  occurrenceDescription: "Estrada alagada",
  requiresFollowUp: "Sim",
  followUpNotes: "Voltar na próxima semana",
  weatherConditions: "Nublado",
  pointAccessibility: "Acesso difícil",
  dailySummary: "Coleta concluída",
  status: "Enviado",
  createdBy: "user-1",
  createdByName: "Rafaela",
  createdAt: "2026-11-07T12:05:00.000Z",
  updatedAt: "2026-11-07T12:40:00.000Z",
  photos: [],
  governanceStatus: "corrigido",
  collectionOrder: 3,
  missingInImport: false,
} as FieldDiaryEntry;

describe("registro gravado aberto de novo no formulário", () => {
  it("volta com a turbidez visual e a chuva nas últimas 24 h", () => {
    const payload = fieldDiaryEntryToPayload(stored, "campanha-x", "Outra campanha");

    expect(payload.waterTurbidity).toBe("turva");
    expect(payload.rainLast24h).toBe("forte");
  });

  it("leva todo campo do registro que o formulário mostra ou edita", () => {
    const payload = fieldDiaryEntryToPayload(stored, "campanha-x", "Outra campanha") as Record<string, unknown>;
    const outsideForm = new Set<string>(FIELD_DIARY_FIELDS_OUTSIDE_FORM);

    for (const field of FIELD_DIARY_ENTRY_FIELDS) {
      if (outsideForm.has(field)) {
        expect(field in payload, `${field} não deveria ir para o formulário`).toBe(false);
        continue;
      }

      // Campo novo do registro precisa entrar em fieldDiaryEntryToPayload (ou na lista
      // dos que ficam fora do formulário): senão some da tela ao reabrir.
      expect(field in payload, `${field} ficou fora do formulário`).toBe(true);
      expect(payload[field], field).toEqual(stored[field]);
    }
  });

  it("registro sem campanha fica com a campanha da tela; campos vazios não viram undefined", () => {
    const payload = fieldDiaryEntryToPayload(
      { ...stored, campaignId: null, campaignName: "", waterTurbidity: undefined, rainLast24h: undefined, relocationReason: null },
      "campanha-x",
      "Outra campanha",
    );

    expect(payload).toMatchObject({
      campaignId: "campanha-x",
      campaignName: "Outra campanha",
      waterTurbidity: "",
      rainLast24h: "",
      relocationReason: "",
    });
  });
});
