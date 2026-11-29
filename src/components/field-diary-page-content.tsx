"use client";

import {
  CalendarDays,
  Eye,
  FileSpreadsheet,
  ListFilter,
  Lock,
  LoaderCircle,
  Pencil,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { SectionCard } from "@/components/section-card";
import {
  DashboardSkeleton,
  ErrorBoundary,
} from "@/components/operational-feedback";
import {
  campaignOptions,
  inputClassName,
  operationalStageLabels,
  type FieldDiaryCampaignScope,
  type OperationalStage,
  type ViewMode,
} from "@/components/field-diary/constants";
import {
  formatCoordinatePair,
  formatDate,
  getCampaignCalendarMonthStart,
  getCollectionDayForDate,
  getOperationalStage,
  groupEntriesByFieldDay,
  hasCoordinatePair,
  summarizeFieldDiaryEntries,
  validateEntry,
} from "@/components/field-diary/helpers";
import {
  CampaignChoicePanel,
  FieldDiaryMonthCalendar,
  formatSiaCode,
  SelectedFieldDiaryDay,
} from "@/components/field-diary/calendar";
import { FieldDiaryForm } from "@/components/field-diary/form";
import { FieldDiaryImport } from "@/components/field-diary/import";
import {
  Checklist,
  EmptyState,
  Field,
  IconButton,
  ImportButton,
  NewEntryButton,
  StageBadge,
} from "@/components/field-diary/ui";
import { FieldDiaryView } from "@/components/field-diary/view";
import {
  activityOptions,
  cacheFieldDiaryEntries,
  createEmptyFieldDiaryPayload,
  dedupeFieldDiaryEntries,
  readFieldDiaryEntries,
  waterVisualConditionOptions,
  type FieldDiaryEntry,
  type FieldDiaryPayload,
} from "@/lib/field-diary";
import { campaignIdentityMatches } from "@/lib/campaign-identity";
import { readSelectedCampaignId, writeSelectedCampaignId } from "@/lib/selected-campaign";
import { getStoredSession } from "@/lib/auth-users";
import {
  RECORD_NOT_SAVED,
  type CollectedChange,
  type FieldRecordSaveOutcome,
} from "@/lib/field-collection-client";
import { DeviceStateBadge, FieldOutboxNotice } from "@/components/field-diary/outbox-notice";
import { BiologPendingNotice } from "@/components/field-diary/biolog-pending-notice";
import { useFieldOutbox } from "@/components/field-outbox-sync";
import { findFieldOutboxRecord, mergeEntriesWithOutbox } from "@/lib/field-outbox";
import { FIELD_OUTBOX_SYNCED_EVENT, submitFieldRecord } from "@/lib/field-record-sync";
import { readLastFieldTeam, rememberLastFieldTeam } from "@/lib/last-field-team";
import { countLabel } from "@/lib/number-format";

type Filters = {
  campaign: string;
  date: string;
  dateFrom: string;
  dateTo: string;
  location: string;
  municipality: string;
  occurrence: "todos" | "sim" | "nao";
  activities: string[];
  waterConditions: string[];
  occurrenceType: string;
  status: string;
  followUp: string;
  responsible: string;
  campaignDay: string;
  dayFrom: string;
  dayTo: string;
  operationalStage: OperationalStage | "";
  hasCoordinates: "todos" | "sim" | "nao";
  hasFollowUpNotes: "todos" | "sim" | "nao";
  search: string;
};

const emptyFilters: Filters = {
  campaign: "",
  date: "",
  dateFrom: "",
  dateTo: "",
  location: "",
  municipality: "",
  occurrence: "todos",
  activities: [],
  waterConditions: [],
  occurrenceType: "",
  status: "",
  followUp: "",
  responsible: "",
  campaignDay: "",
  dayFrom: "",
  dayTo: "",
  operationalStage: "",
  hasCoordinates: "todos",
  hasFollowUpNotes: "todos",
  search: "",
};

function uniqueSorted(values: Array<string | number | null | undefined>) {
  const set = new Set<string>();
  for (const value of values) {
    const trimmed = String(value ?? "").trim();
    if (trimmed) set.add(trimmed);
  }
  return [...set].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}

export function FieldDiaryPageContent({
  campaignScope,
  readOnly = false,
  hideHeader = false,
  compactSummaryMetrics = false,
}: {
  campaignScope?: FieldDiaryCampaignScope;
  readOnly?: boolean;
  hideHeader?: boolean;
  compactSummaryMetrics?: boolean;
} = {}) {
  const initialScopedCalendarStart = campaignScope
    ? getCampaignCalendarMonthStart(campaignScope.id, campaignScope.name, [])
    : "";
  // Registros da nuvem; `entries` junta os guardados neste aparelho que ainda não subiram.
  const [cloudEntries, setEntries] = useState<FieldDiaryEntry[]>([]);
  const outboxRecords = useFieldOutbox();
  const entries = useMemo(() => mergeEntriesWithOutbox(cloudEntries, outboxRecords), [cloudEntries, outboxRecords]);
  const [filters, setFilters] = useState<Filters>(() =>
    campaignScope ? { ...emptyFilters, date: initialScopedCalendarStart } : emptyFilters,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [formEntry, setFormEntry] = useState<FieldDiaryPayload | null>(null);
  const [viewEntry, setViewEntry] = useState<FieldDiaryEntry | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isConsolidating, setIsConsolidating] = useState(false);
  const [isAdvancedFiltersOpen, setIsAdvancedFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("daily");
  const [message, setMessage] = useState("");
  const [selectedDiaryCampaignId, setSelectedDiaryCampaignId] = useState("");
  const [selectedDiaryDate, setSelectedDiaryDate] = useState(initialScopedCalendarStart);
  const [visibleCalendarMonth, setVisibleCalendarMonth] = useState(initialScopedCalendarStart);
  const isCampaignScoped = Boolean(campaignScope);
  const campaignScopeId = campaignScope?.id ?? "";
  const campaignScopeName = campaignScope?.name ?? "";
  const selectedDiaryCampaign = useMemo(
    () => campaignOptions.find((campaign) => campaign.id === selectedDiaryCampaignId) ?? null,
    [selectedDiaryCampaignId],
  );
  const activeCampaignId = campaignScopeId || selectedDiaryCampaign?.id || "";
  const activeCampaignName = campaignScopeName || selectedDiaryCampaign?.name || "";
  const hasActiveDiaryCampaign = Boolean(isCampaignScoped || selectedDiaryCampaign);
  // Registros da campanha ativa ainda preliminares (podem ser consolidados/travados).
  const preliminaryCampaignCount = useMemo(
    () =>
      entries.filter((entry) => {
        if (
          !campaignIdentityMatches(
            { campaignId: entry.campaignId, campaignName: entry.campaignName },
            { campaignId: activeCampaignId, campaignName: activeCampaignName },
          )
        ) {
          return false;
        }
        const governance = entry.governanceStatus ?? "importado";
        return governance === "importado" || governance === "em_revisao";
      }).length,
    [entries, activeCampaignId, activeCampaignName],
  );

  async function handleConsolidateCampaign() {
    if (!activeCampaignName || isConsolidating) {
      return;
    }

    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Consolidar "${activeCampaignName}"? Os registros preliminares desta campanha ficam travados: ` +
          "uma nova importação de planilha não poderá mais sobrescrevê-los automaticamente (gerará conflito).",
      )
    ) {
      return;
    }

    setIsConsolidating(true);
    setMessage("");

    try {
      const response = await fetch("/api/field-diary/consolidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignName: activeCampaignName }),
      });
      const payload = (await response.json()) as { consolidated?: number; error?: string };

      if (!response.ok || payload.error) {
        throw new Error(payload.error ?? "Falha ao consolidar a campanha.");
      }

      const consolidatedEntries = cloudEntries.map((entry) => {
        const governance = entry.governanceStatus ?? "importado";
        if (
          entry.campaignName === activeCampaignName &&
          (governance === "importado" || governance === "em_revisao")
        ) {
          return { ...entry, governanceStatus: "consolidado" as const };
        }
        return entry;
      });

      setEntries(consolidatedEntries);
      cacheFieldDiaryEntries(consolidatedEntries);
      setMessage(`Campanha consolidada: ${countLabel(payload.consolidated ?? 0, "registro protegido", "registros protegidos")} contra sobrescrita.`);
    } catch {
      setMessage("Não foi possível consolidar a campanha agora.");
    } finally {
      setIsConsolidating(false);
    }
  }
  const calendarMonthStart = useMemo(
    () => getCampaignCalendarMonthStart(activeCampaignId, activeCampaignName, entries),
    [activeCampaignId, activeCampaignName, entries],
  );
  const activeCalendarMonth = visibleCalendarMonth || calendarMonthStart;
  const hasUserPickedDiaryDateRef = useRef(false);

  useEffect(() => {
    async function loadEntries() {
      setIsLoading(true);
      const loadedEntries = await readFieldDiaryEntries();
      setEntries(loadedEntries);
      setIsLoading(false);
    }

    void loadEntries();

    // O que estava guardado no aparelho subiu: a lista passa a mostrar o que a nuvem gravou.
    async function reloadAfterSync() {
      setEntries(await readFieldDiaryEntries());
    }

    window.addEventListener(FIELD_OUTBOX_SYNCED_EVENT, reloadAfterSync);
    return () => window.removeEventListener(FIELD_OUTBOX_SYNCED_EVENT, reloadAfterSync);
  }, []);

  // Link antigo "Planilhas de campo" (/dados/campo) chega com ?importar=1 e abre o importador único.
  useEffect(() => {
    if (readOnly || new URLSearchParams(window.location.search).get("importar") !== "1") return;
    queueMicrotask(() => setIsImportOpen(true));
  }, [readOnly]);

  const scopedEntries = useMemo(
    () =>
      entries.filter(
        (entry) =>
          !activeCampaignId ||
          campaignIdentityMatches(
            { campaignId: entry.campaignId, campaignName: entry.campaignName },
            { campaignId: activeCampaignId, campaignName: activeCampaignName },
          ),
      ),
    [activeCampaignId, activeCampaignName, entries],
  );

  // Sem interação do usuário, o calendário abre no primeiro dia que tem
  // registros da campanha em vez do dia 1 do mês (que pode estar vazio).
  useEffect(() => {
    if (isLoading || hasUserPickedDiaryDateRef.current || !hasActiveDiaryCampaign) {
      return;
    }

    const entryDates = scopedEntries
      .map((entry) => entry.entryDate.slice(0, 10))
      .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))
      .sort();

    if (!entryDates.length || (selectedDiaryDate && entryDates.includes(selectedDiaryDate))) {
      return;
    }

    const firstEntryDate = entryDates[0];
    const timeout = window.setTimeout(() => {
      setSelectedDiaryDate(firstEntryDate);
      setVisibleCalendarMonth(`${firstEntryDate.slice(0, 7)}-01`);
      setFilters((current) => ({
        ...current,
        date: firstEntryDate,
        dateFrom: "",
        dateTo: "",
      }));
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [hasActiveDiaryCampaign, isLoading, scopedEntries, selectedDiaryDate]);

  const filterOptions = useMemo(() => {
    const activities = new Set<string>();
    const waterConditions = new Set<string>();
    for (const entry of scopedEntries) {
      for (const activity of entry.activities) activities.add(activity);
      for (const condition of entry.waterVisualConditions) waterConditions.add(condition);
    }
    return {
      campaigns: uniqueSorted(scopedEntries.map((entry) => entry.campaignName)),
      municipalities: uniqueSorted(scopedEntries.map((entry) => entry.municipality)),
      responsibles: uniqueSorted(scopedEntries.map((entry) => entry.createdByName)),
      campaignDays: uniqueSorted(scopedEntries.map((entry) => String(entry.campaignDay))),
      // Pontos da campanha para escolher na lista (o usuário não precisa saber o número do SIA).
      locations: [...new Map(scopedEntries.filter((entry) => entry.sia || entry.locationName).map((entry) => [diaryPointKey(entry), [entry.sia, entry.locationName, entry.municipality].filter(Boolean).join(" · ")])).entries()]
        .sort((a, b) => a[1].localeCompare(b[1], "pt-BR", { numeric: true })),
      occurrenceTypes: uniqueSorted(scopedEntries.map((entry) => entry.occurrenceType)),
      statuses: uniqueSorted(scopedEntries.map((entry) => entry.status)),
      followUps: uniqueSorted(scopedEntries.map((entry) => entry.requiresFollowUp)),
      activities: [...activities].sort((a, b) => a.localeCompare(b, "pt-BR")),
      waterConditions: [...waterConditions].sort((a, b) => a.localeCompare(b, "pt-BR")),
    };
  }, [scopedEntries]);

  const filteredEntries = useMemo(
    () =>
      scopedEntries.filter((entry) => {

        // Data e Intervalo de Datas
        if (filters.date && entry.entryDate !== filters.date) return false;
        if (filters.dateFrom && entry.entryDate < filters.dateFrom) return false;
        if (filters.dateTo && entry.entryDate > filters.dateTo) return false;

        // Dia e Intervalo de Dias da Campanha
        if (filters.campaignDay && String(entry.campaignDay) !== filters.campaignDay) return false;
        const dayFrom = filters.dayFrom ? Number(filters.dayFrom) : null;
        const dayTo = filters.dayTo ? Number(filters.dayTo) : null;
        if (dayFrom !== null && entry.campaignDay < dayFrom) return false;
        if (dayTo !== null && entry.campaignDay > dayTo) return false;

        // Filtro de coordenadas
        if (filters.hasCoordinates !== "todos") {
          const has = hasCoordinatePair(entry);
          if (filters.hasCoordinates === "sim" ? !has : has) return false;
        }

        // Filtro de observações de pendência/acompanhamento
        if (filters.hasFollowUpNotes !== "todos") {
          const has = Boolean(String(entry.followUpNotes ?? "").trim());
          if (filters.hasFollowUpNotes === "sim" ? !has : has) return false;
        }

        // Busca livre
        if (filters.search) {
          const haystack = [
            entry.campaignName,
            entry.locationName,
            entry.sia,
            entry.municipality,
            entry.createdByName,
            entry.fieldTeamName,
            (entry.fieldTeamMembers ?? []).join(" "),
            entry.occurrenceType,
            entry.occurrenceDescription,
            entry.followUpNotes,
            entry.dailySummary,
            entry.activities.join(" "),
            entry.waterVisualConditions.join(" "),
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(filters.search.toLowerCase())) return false;
        }

        // Multi-select Atividades e Condições
        if (filters.activities.length) {
          const set = new Set(entry.activities);
          if (!filters.activities.every((a) => set.has(a))) return false;
        }
        if (filters.waterConditions.length) {
          const set = new Set(entry.waterVisualConditions);
          if (!filters.waterConditions.every((c) => set.has(c))) return false;
        }

        return (
          (isCampaignScoped || !filters.campaign || entry.campaignName === filters.campaign) &&
          (!filters.location || diaryPointKey(entry) === filters.location) &&
          (!filters.municipality || entry.municipality === filters.municipality) &&
          (filters.occurrence === "todos" ||
            (filters.occurrence === "sim" ? entry.hasOccurrence : !entry.hasOccurrence)) &&
          (!filters.occurrenceType || (entry.occurrenceType ?? "") === filters.occurrenceType) &&
          (!filters.status || entry.status === filters.status) &&
          (!filters.followUp || entry.requiresFollowUp === filters.followUp) &&
          (!filters.responsible || (entry.createdByName ?? "") === filters.responsible) &&
          (!filters.operationalStage || getOperationalStage(entry) === filters.operationalStage)
        );
      }),
    [scopedEntries, filters, isCampaignScoped],
  );

  const scopedSummary = useMemo(() => summarizeFieldDiaryEntries(scopedEntries), [scopedEntries]);
  const filteredSummary = useMemo(() => summarizeFieldDiaryEntries(filteredEntries), [filteredEntries]);
  const selectedDayEntries = useMemo(
    () => scopedEntries.filter((entry) => entry.entryDate.slice(0, 10) === selectedDiaryDate),
    [scopedEntries, selectedDiaryDate],
  );
  const selectedDayGroup = useMemo(
    () => groupEntriesByFieldDay(selectedDayEntries)[0] ?? null,
    [selectedDayEntries],
  );
  // O dia escolhido no calendário é navegação, não filtro avançado.
  const activeFilterCount = Object.entries(filters).filter(([key, value]) => {
    if (key === "date") return false;
    if (key === "occurrence" || key === "hasCoordinates" || key === "hasFollowUpNotes") {
      return value !== "todos";
    }
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    return Boolean(value);
  }).length;
  const shouldShowCompleteList = hasActiveDiaryCampaign && viewMode === "list";

  function openNewForm(rawDefaults: Partial<FieldDiaryPayload> = {}) {
    // Proteção: um clique passado direto como argumento (onClick={openNewForm})
    // trazia o evento do React para dentro do registro, com referências
    // circulares que impediam o envio para a nuvem.
    const defaults = isPlainDefaults(rawDefaults) ? rawDefaults : {};
    if (!isCampaignScoped && !selectedDiaryCampaign && !defaults.campaignName && !defaults.campaignId) {
      setMessage("Escolha a campanha antes de criar um registro no Diário de campo.");
      return;
    }

    const session = getStoredSession();
    const payload = createEmptyFieldDiaryPayload();
    const defaultCampaign = defaults.campaignName
      ? campaignOptions.find((campaign) => campaign.name === defaults.campaignName)
      : null;
    const normalizedDefaults = defaultCampaign && !defaults.campaignId
      ? { ...defaults, campaignId: defaultCampaign.id }
      : defaults;
    const scopedCampaign = campaignScope
      ? {
          campaignId: campaignScope.id,
          campaignName: campaignScope.name,
        }
      : selectedDiaryCampaign
        ? {
            campaignId: selectedDiaryCampaign.id,
            campaignName: selectedDiaryCampaign.name,
          }
      : {};

    setMessage("");
    setFormEntry({
      ...payload,
      campaignId: "",
      campaignName: "",
      // Dia da campanha de hoje (ou do dia pedido), contado pelos dias que já têm
      // registro. Antes vinha sempre 1, e o registro novo caía no "D1" do calendário.
      campaignDay: activeCampaignId
        ? getCollectionDayForDate(scopedEntries, normalizedDefaults.entryDate || payload.entryDate)
        : payload.campaignDay,
      ...normalizedDefaults,
      ...scopedCampaign,
      createdBy: session?.userId ?? "",
      // Sem equipe digitada, vem a última usada neste aparelho.
      createdByName: normalizedDefaults.createdByName || readLastFieldTeam() || session?.name || "",
    });
  }

  function entryToFormPayload(entry: FieldDiaryEntry): FieldDiaryPayload {
    return {
      id: entry.id,
      campaignId: entry.campaignId || activeCampaignId,
      campaignName: entry.campaignName || activeCampaignName,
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
      municipality: entry.municipality,
      activities: entry.activities,
      waterVisualConditions: entry.waterVisualConditions,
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

  function openEditForm(entry: FieldDiaryEntry) {
    setMessage("");
    setFormEntry(entryToFormPayload(entry));
  }

  async function handleSave(
    payload: FieldDiaryPayload,
    collected?: CollectedChange,
  ): Promise<FieldRecordSaveOutcome> {
    const scopedPayload = campaignScope
      ? {
          ...payload,
          campaignId: campaignScope.id,
          campaignName: campaignScope.name,
        }
      : payload;
    const error = validateEntry(scopedPayload);

    if (error) {
      setMessage(error);
      return RECORD_NOT_SAVED;
    }

    const result = await submitFieldRecord(scopedPayload, collected);

    if (result.status === "none") {
      setMessage(result.error);
      return RECORD_NOT_SAVED;
    }

    // Guardado só no aparelho: a lista mostra pela fila do aparelho (useFieldOutbox).
    if (result.status !== "device") {
      setEntries((current) =>
        [
          result.entry,
          ...current.filter((entry) => entry.id !== result.entry.id),
        ].sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.updatedAt.localeCompare(a.updatedAt)),
      );
    }
    rememberLastFieldTeam(result.entry.createdByName);

    if (result.status === "cloud" && result.message) {
      // O registro já está gravado: o formulário passa a editar esse registro, para a
      // nova tentativa não criar outro.
      setFormEntry(entryToFormPayload(result.entry));
      setMessage(result.message);
      return result.outcome;
    }

    setFormEntry(null);
    setMessage(result.status === "cloud" ? "Registro salvo no Diário de campo." : result.message);
    return result.outcome;
  }

  function selectDiaryCampaign(campaignId: string) {
    setSelectedDiaryCampaignId(campaignId);
    const selected = campaignOptions.find((campaign) => campaign.id === campaignId);
    setFilters((current) => ({
      ...current,
      campaign: "",
      date: "",
      dateFrom: "",
      dateTo: "",
      campaignDay: "",
      dayFrom: "",
      dayTo: "",
    }));
    const campaignStart = selected
      ? getCampaignCalendarMonthStart(selected.id, selected.name, entries)
      : "";
    hasUserPickedDiaryDateRef.current = false;
    setSelectedDiaryDate(campaignStart);
    setVisibleCalendarMonth(campaignStart);
    setViewMode("daily");
    setMessage("");
    writeSelectedCampaignId(campaignId);
  }

  // Abre direto na campanha em foco (escolhida em qualquer tela) em vez de pedir a escolha.
  const hasAutoSelectedCampaignRef = useRef(false);
  useEffect(() => {
    if (isCampaignScoped || isLoading || hasAutoSelectedCampaignRef.current) return;
    hasAutoSelectedCampaignRef.current = true;
    if (selectedDiaryCampaignId) return;
    const stored = readSelectedCampaignId();
    const latestEntry = [...entries].sort((a, b) => b.entryDate.localeCompare(a.entryDate))[0];
    const fallback = latestEntry
      ? campaignOptions.find((campaign) => campaignIdentityMatches({ campaignId: latestEntry.campaignId, campaignName: latestEntry.campaignName }, { campaignId: campaign.id, campaignName: campaign.name }))?.id
      : undefined;
    const initialId = campaignOptions.some((campaign) => campaign.id === stored) ? stored : fallback ?? campaignOptions[0]?.id;
    if (initialId) queueMicrotask(() => selectDiaryCampaign(initialId));
  });

  return (
    <div className="space-y-6">
      {!hideHeader && campaignScope ? (
        <SectionCard
          title="Diário de campo"
          description={
            readOnly
              ? `Consulta operacional vinculada à ${campaignScope.name}.`
              : `Registro operacional vinculado à ${campaignScope.name}.`
          }
          action={
            readOnly ? null :
            <div className="flex flex-wrap gap-2">
              <ImportButton onClick={() => setIsImportOpen(true)} />
              {hasActiveDiaryCampaign && preliminaryCampaignCount > 0 ? (
                <ConsolidateCampaignButton
                  onClick={() => void handleConsolidateCampaign()}
                  pending={isConsolidating}
                />
              ) : null}
              <NewEntryButton onClick={() => openNewForm()} label="Novo registro" />
            </div>
          }
        >
          <p className="text-sm leading-6 text-[var(--ink-soft)]">
            Memória operacional da campanha. Detalhes de uso em Ajuda → Diário de campo.
          </p>
        </SectionCard>
      ) : !hideHeader ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {readOnly ? null : (
            <div className="flex flex-wrap items-start justify-end gap-2">
              <ImportButton onClick={() => setIsImportOpen(true)} />
              {hasActiveDiaryCampaign && preliminaryCampaignCount > 0 ? (
                <ConsolidateCampaignButton
                  onClick={() => void handleConsolidateCampaign()}
                  pending={isConsolidating}
                />
              ) : null}
              <NewEntryButton onClick={() => openNewForm()} label="Novo registro" />
            </div>
          )}
        </div>
      ) : null}
      {readOnly && hideHeader ? (
        <div className={compactSummaryMetrics ? "lg:pr-[19rem]" : ""}>
          <div className={`rounded-2xl border border-[var(--line-ghost)] bg-[var(--surface-soft)] text-xs font-semibold text-[var(--ink-soft)] ${compactSummaryMetrics ? "px-3 py-2" : "px-4 py-3"}`}>
          Somente leitura. Para editar, use <Link className="underline underline-offset-2" href="/dados/diario-de-campo">Central de dados › Diário de campo</Link>.
          </div>
        </div>
      ) : null}

      {!isCampaignScoped && !hideHeader ? (
        <CampaignChoicePanel
          selectedCampaignId={selectedDiaryCampaignId}
          onSelectCampaign={selectDiaryCampaign}
        />
      ) : null}

      {!readOnly ? <FieldOutboxNotice records={outboxRecords} /> : null}

      <BiologPendingNotice
        campaignId={activeCampaignId}
        campaignName={activeCampaignName}
        entries={entries}
        onOpenEntry={setViewEntry}
      />

      {message ? (
        <div className="rounded-2xl border border-[var(--line-ghost)] bg-white px-4 py-3 text-sm font-semibold text-[var(--brand-navy-strong)] shadow-[var(--shadow-soft)]">
          {message}
        </div>
      ) : null}

      {hasActiveDiaryCampaign ? (
        <>
          <ErrorBoundary title="Falha no resumo do Diário de campo">
            <div className={compactSummaryMetrics ? "lg:pr-[19rem]" : ""}>
            {/* Uma linha no lugar de 4 cartões: só o que tem número, e a ocorrência sempre (é o que importa em campo). */}
            <p role="status" className="rounded-2xl border border-[var(--line-ghost)] bg-white px-4 py-3 text-sm text-[var(--ink-soft)]">
              {diarySummaryParts(scopedSummary).map((part, index) => (
                <span key={part.text} className={part.tone === "alert" ? "font-bold text-[var(--brand-danger)]" : index === 0 ? "font-bold text-[var(--brand-navy-strong)]" : undefined}>
                  {index ? " · " : ""}{part.text}
                </span>
              ))}
              {filteredSummary.total !== scopedSummary.total ? (
                <span className="font-semibold text-[var(--brand-navy-strong)]">
                  {" — "}{activeFilterCount === 0 && filters.date ? `${filteredSummary.total} no dia ${filters.date.split("-").reverse().join("/")}` : `${filteredSummary.total} com os filtros atuais`}
                </span>
              ) : null}
            </p>
            </div>
          </ErrorBoundary>

          <ErrorBoundary title="Falha na consulta do Diário de campo">
      <SectionCard
        title="Filtros"
        description="Localize dias e pontos de campo."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsAdvancedFiltersOpen((open) => !open)}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-ghost)] bg-white px-3 py-2 text-xs font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-soft)]"
            >
              <ListFilter className="h-3.5 w-3.5" />
              Filtros avançados
              {activeFilterCount ? ` (${activeFilterCount})` : ""}
            </button>
            <button
              type="button"
              onClick={() => setFilters(emptyFilters)}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-ghost)] bg-white px-3 py-2 text-xs font-bold text-[var(--ink-soft)] transition hover:text-[var(--brand-navy-strong)]"
            >
              <Search className="h-3.5 w-3.5" />
              Limpar
            </button>
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 [&>*]:min-w-0 [&_input]:w-full [&_input]:min-w-0 [&_select]:w-full [&_select]:min-w-0">
          <Field label="Busca livre">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={filters.search}
                onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
                className={`${inputClassName} pl-9`}
                placeholder="Texto em qualquer campo"
              />
            </div>
          </Field>
          {!isCampaignScoped ? (
            <Field label="Campanha">
              <select
                value={filters.campaign}
                onChange={(event) => setFilters((current) => ({ ...current, campaign: event.target.value }))}
                className={inputClassName}
              >
                <option value="">Todas</option>
                {filterOptions.campaigns.map((campaign) => (
                  <option key={campaign} value={campaign}>
                    {campaign}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Data">
            <input
              type="date"
              value={filters.date}
              onChange={(event) => setFilters((current) => ({ ...current, date: event.target.value }))}
              className={inputClassName}
            />
          </Field>
          <Field label="Dia">
            <select
              value={filters.campaignDay}
              onChange={(event) => setFilters((current) => ({ ...current, campaignDay: event.target.value }))}
              className={inputClassName}
            >
              <option value="">Todos</option>
              {filterOptions.campaignDays.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ponto / SIA">
            <select
              value={filters.location}
              onChange={(event) => setFilters((current) => ({ ...current, location: event.target.value }))}
              className={inputClassName}
            >
              <option value="">Todos</option>
              {filterOptions.locations.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Situação">
            <select
              value={filters.operationalStage}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  operationalStage: event.target.value as Filters["operationalStage"],
                }))
              }
              className={inputClassName}
            >
              <option value="">Todas</option>
              {Object.entries(operationalStageLabels).map(([stage, label]) => (
                <option key={stage} value={stage}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {isAdvancedFiltersOpen ? (
          <div className="mt-4 border-t border-[var(--line-ghost)] pt-4 space-y-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <Field label="Data inicial">
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(event) => setFilters((current) => ({ ...current, dateFrom: event.target.value }))}
                  className={inputClassName}
                />
              </Field>
              <Field label="Data final">
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(event) => setFilters((current) => ({ ...current, dateTo: event.target.value }))}
                  className={inputClassName}
                />
              </Field>
              <Field label="Dia da campanha (de)">
                <input
                  type="number"
                  min={1}
                  value={filters.dayFrom}
                  onChange={(event) => setFilters((current) => ({ ...current, dayFrom: event.target.value }))}
                  className={inputClassName}
                  placeholder="Ex: 1"
                />
              </Field>
              <Field label="Dia da campanha (até)">
                <input
                  type="number"
                  min={1}
                  value={filters.dayTo}
                  onChange={(event) => setFilters((current) => ({ ...current, dayTo: event.target.value }))}
                  className={inputClassName}
                  placeholder="Ex: 5"
                />
              </Field>
              <Field label="Município">
                <select
                  value={filters.municipality}
                  onChange={(event) => setFilters((current) => ({ ...current, municipality: event.target.value }))}
                  className={inputClassName}
                >
                  <option value="">Todos</option>
                  {filterOptions.municipalities.map((municipality) => (
                    <option key={municipality} value={municipality}>
                      {municipality}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Responsável">
                <select
                  value={filters.responsible}
                  onChange={(event) => setFilters((current) => ({ ...current, responsible: event.target.value }))}
                  className={inputClassName}
                >
                  <option value="">Todos</option>
                  {filterOptions.responsibles.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tem coordenadas?">
                <select
                  value={filters.hasCoordinates}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, hasCoordinates: event.target.value as Filters["hasCoordinates"] }))
                  }
                  className={inputClassName}
                >
                  <option value="todos">Todos</option>
                  <option value="sim">Sim</option>
                  <option value="nao">Não</option>
                </select>
              </Field>
              <Field label="Pendência registrada?">
                <select
                  value={filters.hasFollowUpNotes}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, hasFollowUpNotes: event.target.value as Filters["hasFollowUpNotes"] }))
                  }
                  className={inputClassName}
                >
                  <option value="todos">Todos</option>
                  <option value="sim">Com pendência</option>
                  <option value="nao">Sem pendência</option>
                </select>
              </Field>
              <Field label="Houve ocorrência?">
                <select
                  value={filters.occurrence}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, occurrence: event.target.value as Filters["occurrence"] }))
                  }
                  className={inputClassName}
                >
                  <option value="todos">Todos</option>
                  <option value="sim">Sim</option>
                  <option value="nao">Não</option>
                </select>
              </Field>
              <Field label="Tipo de ocorrência">
                <select
                  value={filters.occurrenceType}
                  onChange={(event) => setFilters((current) => ({ ...current, occurrenceType: event.target.value }))}
                  className={inputClassName}
                  disabled={filters.occurrence === "nao"}
                >
                  <option value="">Todos</option>
                  {filterOptions.occurrenceTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Acompanhamento">
                <select
                  value={filters.followUp}
                  onChange={(event) => setFilters((current) => ({ ...current, followUp: event.target.value }))}
                  className={inputClassName}
                >
                  <option value="">Todos</option>
                  {filterOptions.followUps.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status do registro">
                <select
                  value={filters.status}
                  onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}
                  className={inputClassName}
                >
                  <option value="">Todos</option>
                  {filterOptions.statuses.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-4 lg:grid-cols-2 border-t border-[var(--line-ghost)] pt-4">
              <Checklist
                label="Atividades realizadas"
                options={activityOptions}
                values={filters.activities}
                onChange={(activities) => setFilters((current) => ({ ...current, activities }))}
              />
              <Checklist
                label="Condições visuais da água"
                options={waterVisualConditionOptions}
                values={filters.waterConditions}
                onChange={(waterConditions) => setFilters((current) => ({ ...current, waterConditions }))}
              />
            </div>
          </div>
        ) : null}
      </SectionCard>
          </ErrorBoundary>

          <ErrorBoundary title="Falha no calendário do Diário de campo">
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(18rem,1fr)_minmax(0,2fr)]">
              <FieldDiaryMonthCalendar
                campaignName={activeCampaignName}
                monthStart={activeCalendarMonth}
                entries={scopedEntries}
                selectedDate={selectedDiaryDate}
                onMonthChange={setVisibleCalendarMonth}
                onSelectDate={(date) => {
                  hasUserPickedDiaryDateRef.current = true;
                  setSelectedDiaryDate(date);
                  setFilters((current) => ({
                    ...current,
                    date,
                    dateFrom: "",
                    dateTo: "",
                  }));
                }}
              />
              <SelectedFieldDiaryDay
                campaignId={activeCampaignId}
                campaignName={activeCampaignName}
                selectedDate={selectedDiaryDate}
                group={selectedDayGroup}
                onNewEntry={
                  readOnly
                    ? undefined
                    : (date) =>
                        openNewForm({
                          campaignId: activeCampaignId,
                          campaignName: activeCampaignName,
                          campaignDay: getCollectionDayForDate(scopedEntries, date),
                          entryDate: date,
                        })
                }
                onViewEntry={setViewEntry}
                onEditEntry={readOnly ? undefined : openEditForm}
              />
            </div>
          </ErrorBoundary>
        </>
      ) : (
        null
      )}


      {shouldShowCompleteList ? (
      <ErrorBoundary title="Falha na lista do Diário de campo">
      <SectionCard
        title="Lista completa"
        description={`${countLabel(filteredEntries.length, "registro encontrado", "registros encontrados")}.`}
        action={
          <div className="inline-flex rounded-xl border border-[var(--line-ghost)] bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode("daily")}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-[var(--ink-soft)] transition hover:bg-[var(--surface-soft)]"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Por dia
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--brand-navy-strong)] px-3 py-2 text-xs font-bold text-white transition"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Lista
            </button>
          </div>
        }
      >
        {isLoading ? (
          <DashboardSkeleton rows={4} />
        ) : filteredEntries.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--line-ghost)] text-caption text-slate-500">
                  <th className="px-3 py-3">Data</th>
                  <th className="px-3 py-3">Campanha</th>
                  <th className="px-3 py-3">Dia</th>
                  <th className="px-3 py-3">Local / SIA</th>
                  <th className="px-3 py-3">Coordenadas</th>
                  <th className="px-3 py-3">Município</th>
                  <th className="px-3 py-3">Situação</th>
                  <th className="px-3 py-3">Equipe</th>
                  <th className="px-3 py-3">Fotos</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const stage = getOperationalStage(entry);

                  return (
                    <tr key={entry.id} className="border-b border-[var(--line-ghost)] align-top">
                      <td className="px-3 py-4 font-bold text-[var(--brand-navy-strong)]">{formatDate(entry.entryDate)}</td>
                      <td className="px-3 py-4">{entry.campaignName}</td>
                      <td className="px-3 py-4">{entry.campaignDay}</td>
                      <td className="px-3 py-4">
                        <span className="block font-semibold">{entry.locationName || "Sem local"}</span>
                        {entry.sia ? <span className="text-xs text-slate-500">{formatSiaCode(entry.sia)}</span> : null}
                        <DeviceStateBadge state={entry.deviceState} problem={entry.deviceProblem} />
                      </td>
                      <td className="px-3 py-4 text-xs font-semibold text-slate-600">
                        {formatCoordinatePair(entry.latitude, entry.longitude)}
                      </td>
                      <td className="px-3 py-4">{entry.municipality || "Não informado"}</td>
                      <td className="px-3 py-4">
                        <StageBadge stage={stage} />
                      </td>
                      <td className="px-3 py-4">{entry.createdByName || "Não informado"}</td>
                      <td className="px-3 py-4">{(entry.photos ?? []).length}</td>
                      <td className="px-3 py-4">
                        <span className="block">{entry.status}</span>
                        <GovernanceBadge entry={entry} />
                      </td>
                      <td className="px-3 py-4">
                        <div className="flex gap-2">
                          <IconButton label="Visualizar" onClick={() => setViewEntry(entry)} icon={Eye} />
                          {!readOnly ? (
                            <IconButton label="Editar" onClick={() => openEditForm(entry)} icon={Pencil} />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Nenhum registro encontrado"
            description="Crie um novo registro ou ajuste os filtros para consultar outros dias de campo."
          />
        )}
      </SectionCard>
      </ErrorBoundary>
      ) : null}

      {isImportOpen && !readOnly ? (
        <FieldDiaryImport
          onClose={() => setIsImportOpen(false)}
          onImported={(imported) => {
            const nextEntries = [
              ...imported,
              ...cloudEntries.filter((e) => !imported.some((i) => i.id === e.id)),
            ];
            const dedupedEntries = dedupeFieldDiaryEntries(nextEntries);

            setEntries(dedupedEntries);
            cacheFieldDiaryEntries(dedupedEntries);
            setIsImportOpen(false);
            setMessage(`${countLabel(imported.length, "registro importado", "registros importados")} com sucesso.`);
          }}
        />
      ) : null}

      {formEntry && !readOnly ? (
        <FieldDiaryForm
          entry={formEntry}
          pendingRecord={findFieldOutboxRecord(formEntry.id, outboxRecords)}
          message={message}
          campaignScope={campaignScope}
          onChange={setFormEntry}
          onSave={handleSave}
          onClose={() => {
            setFormEntry(null);
            setMessage("");
          }}
        />
      ) : null}

      {viewEntry ? (
        <FieldDiaryView
          entry={viewEntry}
          onClose={() => setViewEntry(null)}
          onEdit={
            readOnly
              ? undefined
              : () => {
                  setViewEntry(null);
                  openEditForm(viewEntry);
                }
          }
        />
      ) : null}
    </div>
  );
}

function ConsolidateCampaignButton({
  onClick,
  pending,
}: {
  onClick: () => void;
  pending: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      title="Trava os registros preliminares desta campanha: uma nova importação não poderá mais sobrescrevê-los automaticamente."
      className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-ghost)] bg-white px-4 py-2.5 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-soft)] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
      Consolidar campanha
    </button>
  );
}

function GovernanceBadge({ entry }: { entry: FieldDiaryEntry }) {
  if (entry.missingInImport) {
    return (
      <span className="mt-1 inline-block rounded bg-[rgba(190,18,60,0.10)] px-1.5 py-0.5 text-xs font-black text-rose-900">
        Ausente na importação
      </span>
    );
  }

  const governance = entry.governanceStatus ?? "importado";
  const config: Record<string, { label: string; className: string }> = {
    importado: { label: "Preliminar", className: "bg-[var(--surface-soft)] text-slate-600" },
    em_revisao: { label: "Em revisão", className: "bg-[rgba(234,179,8,0.14)] text-amber-900" },
    consolidado: { label: "Consolidado", className: "bg-[rgba(5,150,105,0.10)] text-emerald-800" },
    corrigido: { label: "Corrigido", className: "bg-[rgba(2,132,199,0.10)] text-sky-800" },
  };
  const { label, className } = config[governance] ?? config.importado;

  return (
    <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs font-black ${className}`}>
      {label}
    </span>
  );
}

/** Resumo do diário em partes legíveis; zeros saem, exceto ocorrências (sempre ditas). */
function diarySummaryParts(summary: { total: number; recorded: number; occurrence: number; planned: number; incomplete: number }) {
  const count = (value: number, one: string, many: string) => `${value.toLocaleString("pt-BR")} ${value === 1 ? one : many}`;
  const parts: Array<{ text: string; tone?: "alert" }> = [{ text: count(summary.total, "registro", "registros") }];
  if (summary.recorded + summary.occurrence) parts.push({ text: `${(summary.recorded + summary.occurrence).toLocaleString("pt-BR")} com relato de campo` });
  if (summary.planned) parts.push({ text: count(summary.planned, "planejado, ainda sem relato", "planejados, ainda sem relato") });
  if (summary.incomplete) parts.push({ text: count(summary.incomplete, "incompleto", "incompletos") });
  parts.push(summary.occurrence ? { text: count(summary.occurrence, "com ocorrência", "com ocorrência"), tone: "alert" } : { text: "nenhuma ocorrência relatada" });
  return parts;
}

function isPlainDefaults(value: unknown): value is Partial<FieldDiaryPayload> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === Object.prototype || prototype === null) && !("nativeEvent" in value);
}

/** Identifica o ponto de um registro do diário: o SIA quando houver, senão o nome do local. */
function diaryPointKey(entry: { sia?: string | null; locationName: string }) {
  return entry.sia || entry.locationName;
}
