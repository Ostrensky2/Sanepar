"use client";

import { Check, ChevronDown, ChevronUp, Minus, Plus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { inputClassName } from "@/components/field-diary/constants";
import { Field } from "@/components/field-diary/ui";
import { localTimeOfDay } from "@/lib/collection-capture";
import {
  MAX_SAMPLES_PER_ENTRY,
  SAMPLE_NOTES_MAX_LENGTH,
  SAMPLE_POSITION_MAX_LENGTH,
  SAMPLE_MANUAL_CODE_MAX_LENGTH,
  countVolumesNotChecked,
  describeSampleCounts,
  biologStatusGuidance,
  biologStatusLabel,
  describeSampleDraft,
  exportedDateLabel,
  filtrationMinutes,
  filtrationTimeProblem,
  isInBiolog,
  lastRemovableSample,
  sampleCodeOf,
  sampleCodeProblem,
  sampleShortLabel,
  usesFiltration,
  volumeCheckOfDraft,
  type SampleCodeConflict,
  type SampleCodeContext,
  type SampleDraft,
} from "@/lib/field-samples";
import {
  COLLECTION_TEXT_MAX_LENGTH,
  conservationTypes,
  currentConservationTypes,
  getSampleType,
  sampleTypes,
  type ConservationType,
  type SampleTypeId,
} from "@/lib/field-standard";

/** "loading": consultando a nuvem; "unavailable": o banco ainda não aceita amostras. */
export type SamplesPanelStatus = "loading" | "ready" | "unavailable" | "failed";

// Dentro do cartão o campo nunca passa da largura do celular, mesmo com opção comprida.
const fieldClassName = `${inputClassName} w-full min-w-0`;

const secondaryButtonClassName =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--line-strong)] bg-white px-4 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)] disabled:opacity-60";

const primaryButtonClassName =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand-navy-strong)] px-4 text-sm font-bold text-white transition hover:bg-[var(--brand-navy)] disabled:opacity-60";

// Campo curto do cartão (volume, hora): cabe ao lado do botão no celular.
const compactFieldClassName = `${inputClassName} min-h-12 w-28 min-w-0`;
const timeFieldClassName = `${inputClassName} min-h-12 w-36 min-w-0`;

/**
 * Bloco "Amostras do ponto" do registro de campo. Só mostra e pergunta; quem guarda
 * as amostras e grava é o formulário.
 */
export function SamplesPanel({
  status,
  samples,
  context,
  defaultsDescription,
  removedCount,
  conflicts,
  message,
  expandedIds,
  onToggle,
  onAdd,
  onRemoveLast,
  onChange,
  onRemove,
  onUndoRemove,
  onUseDefaults,
  onUseSuggestions,
  onKeepSaved,
  onRetry,
}: {
  status: SamplesPanelStatus;
  samples: SampleDraft[];
  context: SampleCodeContext;
  /** O que a campanha propõe por ponto ("3 de Água e 1 de Plâncton"); vazio = nada. */
  defaultsDescription: string;
  /** Amostras já gravadas que saem do registro quando ele for salvo. */
  removedCount: number;
  conflicts: SampleCodeConflict[];
  message: string;
  expandedIds: string[];
  onToggle: (id: string) => void;
  /** `expand: false` = acrescentada pelo "+" das réplicas, sem abrir o cartão. */
  onAdd: (sampleType: SampleTypeId, options?: { expand?: boolean }) => void;
  /** "−" das réplicas: tira a última amostra do tipo. */
  onRemoveLast: (sampleType: SampleTypeId) => void;
  onChange: (id: string, patch: Partial<SampleDraft>) => void;
  onRemove: (id: string) => void;
  onUndoRemove: () => void;
  onUseDefaults: () => void;
  onUseSuggestions: () => void;
  onKeepSaved: () => void;
  onRetry: () => void;
}) {
  const [typeToAdd, setTypeToAdd] = useState<SampleTypeId>("water");
  const codeProblem = sampleCodeProblem(samples, context);
  const volumesNotChecked = countVolumesNotChecked(samples);
  const conflictIds = new Set(conflicts.map((conflict) => conflict.sampleId));
  const canAdd = samples.length < MAX_SAMPLES_PER_ENTRY;

  return (
    <section
      id="field-diary-samples"
      aria-labelledby="field-diary-samples-title"
      className="rounded-2xl border border-[var(--line-strong)] bg-[var(--surface-soft)] p-4"
    >
      <h3 id="field-diary-samples-title" className="text-sm font-black text-[var(--brand-navy-strong)]">
        Amostras do ponto
      </h3>

      {status === "loading" ? (
        <p role="status" className="mt-1 text-sm text-[var(--ink-soft)]">
          Carregando as amostras…
        </p>
      ) : null}

      {status === "unavailable" ? (
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          As amostras do ponto entram depois da atualização do banco de dados. O registro pode ser salvo
          normalmente.
        </p>
      ) : null}

      {status === "failed" ? (
        <div role="alert" className="mt-2">
          <p className="text-sm font-semibold text-[var(--brand-danger)]">
            Não foi possível carregar as amostras já gravadas neste registro. Sem elas o aplicativo não mexe nas
            amostras, para não repetir código.
          </p>
          <button type="button" onClick={onRetry} className={`${secondaryButtonClassName} mt-3`}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Tentar de novo
          </button>
        </div>
      ) : null}

      {status === "ready" ? (
        <>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {samples.length
              ? `${describeSampleCounts(samples)}. O código é o que vai na etiqueta.`
              : "Nenhuma amostra neste registro. O aplicativo gera o código da etiqueta de cada uma."}
          </p>

          <ReplicaCounters
            samples={samples}
            canAdd={canAdd}
            onAdd={(sampleType) => onAdd(sampleType, { expand: false })}
            onRemoveLast={onRemoveLast}
          />

          {codeProblem ? (
            <p role="alert" className="mt-2 text-sm font-semibold text-amber-900">
              {codeProblem}
            </p>
          ) : null}

          {volumesNotChecked ? (
            <p role="status" className="mt-2 text-sm font-semibold text-amber-900">
              {volumesNotChecked === 1
                ? "Falta conferir o volume de 1 amostra."
                : `Falta conferir o volume de ${volumesNotChecked} amostras.`}{" "}
              Em cada uma, toque em “Confirmar” se o volume estiver certo, ou digite o volume que foi filtrado.
            </p>
          ) : null}

          {samples.length ? (
            <ul className="mt-3 grid gap-2">
              {samples.map((sample) => (
                <SampleCard
                  key={sample.id}
                  sample={sample}
                  context={context}
                  isExpanded={expandedIds.includes(sample.id)}
                  hasConflict={conflictIds.has(sample.id)}
                  onToggle={() => onToggle(sample.id)}
                  onChange={(patch) => onChange(sample.id, patch)}
                  onRemove={() => onRemove(sample.id)}
                />
              ))}
            </ul>
          ) : null}

          {conflicts.length ? (
            <ConflictAlert
              conflicts={conflicts}
              onUseSuggestions={onUseSuggestions}
              onKeepSaved={onKeepSaved}
            />
          ) : null}

          {removedCount ? (
            <p role="status" className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--ink-soft)]">
              {removedCount === 1
                ? "1 amostra já gravada sai do registro quando você salvar."
                : `${removedCount} amostras já gravadas saem do registro quando você salvar.`}
              <button
                type="button"
                onClick={onUndoRemove}
                className="rounded-lg px-2 py-1 font-bold text-[var(--brand-navy-strong)] underline"
              >
                Desfazer
              </button>
            </p>
          ) : null}

          {message ? (
            <p role="alert" className="mt-3 text-sm font-semibold text-[var(--brand-danger)]">
              {message}
            </p>
          ) : null}

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            {!samples.length && defaultsDescription ? (
              <button
                type="button"
                onClick={onUseDefaults}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand-navy-strong)] px-4 text-sm font-bold text-white transition hover:bg-[var(--brand-navy)]"
              >
                Usar o padrão da campanha ({defaultsDescription})
              </button>
            ) : null}
            <div className="flex gap-2">
              <select
                aria-label="Tipo da amostra a acrescentar"
                value={typeToAdd}
                onChange={(event) => setTypeToAdd(event.target.value as SampleTypeId)}
                className={`${inputClassName} min-h-12 min-w-0 flex-1 sm:flex-none`}
              >
                {sampleTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onAdd(typeToAdd)}
                disabled={!canAdd}
                className={secondaryButtonClassName}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Amostra
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Tipos que sempre aparecem no contador (os que a Sanepar coleta em todo ponto). */
const ALWAYS_COUNTED: SampleTypeId[] = ["water", "blank", "plankton"];

/**
 * Quantas réplicas de cada tipo há neste ponto, com "−" e "+". Não há número fixo:
 * a equipe coloca quantas quiser (até o limite do registro).
 */
function ReplicaCounters({
  samples,
  canAdd,
  onAdd,
  onRemoveLast,
}: {
  samples: SampleDraft[];
  canAdd: boolean;
  onAdd: (sampleType: SampleTypeId) => void;
  onRemoveLast: (sampleType: SampleTypeId) => void;
}) {
  const shown = sampleTypes.filter(
    (type) => ALWAYS_COUNTED.includes(type.id) || samples.some((sample) => sample.sampleType === type.id),
  );

  return (
    <div role="group" aria-label="Réplicas neste ponto" className="mt-3 grid gap-2 sm:grid-cols-3">
      {shown.map((type) => {
        const count = samples.filter((sample) => sample.sampleType === type.id).length;
        const canRemove = Boolean(lastRemovableSample(samples, type.id));

        return (
          <div
            key={type.id}
            className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-[var(--line-ghost)] bg-white px-3"
          >
            <span className="min-w-0 text-sm font-bold text-[var(--brand-navy-strong)]">
              {type.label}
              <span className="block text-xs font-semibold text-[var(--ink-soft)]">
                {type.isControl ? "controle negativo" : "réplicas neste ponto"}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onRemoveLast(type.id)}
                disabled={!canRemove}
                aria-label={`Tirar uma amostra de ${type.label}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--line-strong)] bg-white text-lg font-black text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)] disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <output aria-live="polite" className="w-8 text-center text-base font-black text-[var(--brand-navy-strong)]">
                {count}
              </output>
              <button
                type="button"
                onClick={() => onAdd(type.id)}
                disabled={!canAdd}
                aria-label={`Acrescentar uma amostra de ${type.label}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-[var(--brand-navy-strong)] text-white transition hover:bg-[var(--brand-navy)] disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function SampleCard({
  sample,
  context,
  isExpanded,
  hasConflict,
  onToggle,
  onChange,
  onRemove,
}: {
  sample: SampleDraft;
  context: SampleCodeContext;
  isExpanded: boolean;
  hasConflict: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<SampleDraft>) => void;
  onRemove: () => void;
}) {
  const type = getSampleType(sample.sampleType);
  const shortLabel = sampleShortLabel(sample);
  const { code } = sampleCodeOf(sample, context);
  const details = describeSampleDraft(sample);
  const codeChanged = Boolean(sample.savedCode && code && sample.savedCode !== code);
  const exportedOn = exportedDateLabel(sample.exportedAt);
  const inBiolog = isInBiolog(sample.biolog);
  const biologLabel = biologStatusLabel(sample.biolog);
  const detailsId = `sample-details-${sample.id}`;

  return (
    <li
      className={`rounded-xl border bg-white p-3 ${hasConflict ? "border-amber-400" : "border-[var(--line-ghost)]"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-500">
          {type.label} {sample.sequence}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-controls={detailsId}
            aria-label={`${isExpanded ? "Fechar" : "Editar"} a amostra ${shortLabel}`}
            className="inline-flex min-h-12 items-center gap-1 rounded-xl px-3 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)]"
          >
            {isExpanded ? "Fechar" : "Editar"}
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={inBiolog}
            title={inBiolog ? "Esta amostra já está no Biolog e não pode ser retirada aqui." : undefined}
            aria-label={`Remover a amostra ${shortLabel}`}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl text-[var(--brand-danger)] transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {/* O código ocupa a largura toda do cartão, para caber numa linha no celular. */}
      <p className="overflow-x-auto whitespace-nowrap font-mono text-base font-black text-[var(--brand-navy-strong)]">
        {code || `…-${shortLabel}`}
      </p>
      {sample.manualCode?.trim() ? (
        <p className="mt-1 text-sm font-bold text-[var(--brand-navy-strong)]">
          Código manual: <span className="font-mono">{sample.manualCode.trim()}</span>
        </p>
      ) : null}
      <p className="mt-1 text-sm text-[var(--ink-soft)]">{details || "Sem detalhes informados."}</p>
      {sample.notes?.trim() ? (
        <p className="mt-1 text-sm text-[var(--ink-soft)]">Observação: {sample.notes.trim()}</p>
      ) : null}

      <SampleTraceFields sample={sample} onChange={onChange} />

      {codeChanged ? (
        <p role="status" className="mt-2 flex items-start gap-2 text-sm font-semibold text-amber-900">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            O código gravado era {sample.savedCode}. Mudou junto com a data, a hora, o ponto ou o número da amostra: se a
            etiqueta já foi escrita, corrija a etiqueta.
          </span>
        </p>
      ) : null}

      {biologLabel ? (
        <p
          role="status"
          className={`mt-2 text-sm font-semibold ${biologToneClass(sample.biolog?.state)}`}
        >
          {biologLabel}. {biologStatusGuidance(sample.biolog)}
        </p>
      ) : sample.exportedAt ? (
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          Já saiu na planilha do Biolog{exportedOn ? ` em ${exportedOn}` : ""}. O código não muda mais; se retirar a
          amostra aqui, retire também no Biolog.
        </p>
      ) : null}

      {isExpanded ? (
        <div id={detailsId} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Código manual, se a equipe escreveu um no frasco ou no filtro">
            <input
              value={sample.manualCode ?? ""}
              onChange={(event) => onChange({ manualCode: event.target.value })}
              className={fieldClassName}
              placeholder="Ex: 407-R1"
              maxLength={SAMPLE_MANUAL_CODE_MAX_LENGTH}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          {type.usesDepth ? (
            <Field label="Profundidade (m), 0 = superfície">
              <input
                value={sample.depthM}
                onChange={(event) => onChange({ depthM: event.target.value })}
                className={fieldClassName}
                inputMode="decimal"
                placeholder="0"
                maxLength={8}
              />
            </Field>
          ) : null}
          <Field label="Conservante">
            <select
              value={sample.conservation}
              onChange={(event) => {
                const conservation = event.target.value as ConservationType;
                // Escolhida uma opção da lista, o texto do "Outro" não vale mais.
                onChange(conservation === "OUTRO" ? { conservation } : { conservation, preservative: "" });
              }}
              className={fieldClassName}
            >
              {conservationOptionsFor(sample.conservation).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.current ? option.label : `${option.label} (opção antiga)`}
                </option>
              ))}
            </select>
          </Field>
          {/* "Outro": a pessoa escreve qual. Amostra antiga com preservante à parte também mostra o texto. */}
          {sample.conservation === "OUTRO" || sample.preservative ? (
            <Field label={sample.conservation === "OUTRO" ? "Qual conservante?" : "Conservante (como estava escrito)"}>
              <input
                value={sample.preservative}
                onChange={(event) => onChange({ preservative: event.target.value })}
                className={fieldClassName}
                placeholder="Ex: RNAlater"
                maxLength={COLLECTION_TEXT_MAX_LENGTH}
              />
            </Field>
          ) : null}
          <Field label="Armazenamento">
            <input
              value={sample.packaging}
              onChange={(event) => onChange({ packaging: event.target.value })}
              className={fieldClassName}
              placeholder="Ex: Criobox"
              maxLength={COLLECTION_TEXT_MAX_LENGTH}
            />
          </Field>
          <Field label="Especificação">
            <input
              value={sample.specification}
              onChange={(event) => onChange({ specification: event.target.value })}
              className={fieldClassName}
              placeholder="Ex: filtro 0,45 µm"
              maxLength={COLLECTION_TEXT_MAX_LENGTH}
            />
          </Field>
          <Field label="Posição na caixa">
            <input
              value={sample.boxPosition}
              onChange={(event) => onChange({ boxPosition: event.target.value })}
              className={fieldClassName}
              placeholder="Ex: A3"
              maxLength={SAMPLE_POSITION_MAX_LENGTH}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Observação desta réplica">
              <textarea
                value={sample.notes ?? ""}
                onChange={(event) => onChange({ notes: event.target.value })}
                className={`${fieldClassName} min-h-20`}
                placeholder="Ex: filtro entupiu, trocou de filtro, água com muito sedimento"
                maxLength={SAMPLE_NOTES_MAX_LENGTH}
              />
            </Field>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/**
 * O que a equipe anota em cada réplica sem abrir o cartão: o volume (com a conferência
 * em um toque) e, nas amostras filtradas, quando a filtração começou e terminou.
 */
function SampleTraceFields({
  sample,
  onChange,
}: {
  sample: SampleDraft;
  onChange: (patch: Partial<SampleDraft>) => void;
}) {
  const type = getSampleType(sample.sampleType);
  const shortLabel = sampleShortLabel(sample);
  const check = volumeCheckOfDraft(sample);
  const quantityText = sample.quantity.trim();
  const filtrationProblem = filtrationTimeProblem(sample);
  const minutes = filtrationMinutes(sample);

  return (
    <div className="mt-3 grid gap-3 border-t border-[var(--line-ghost)] pt-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="type-label grid gap-1 text-slate-500">
          {type.quantityLabel} ({type.quantityUnit})
          <input
            value={sample.quantity}
            // Quem digita o volume já está conferindo: não precisa tocar em "Confirmar".
            onChange={(event) =>
              onChange({ quantity: event.target.value, quantityConfirmed: Boolean(event.target.value.trim()) })
            }
            aria-label={`${type.quantityLabel} da amostra ${shortLabel} (${type.quantityUnit})`}
            className={compactFieldClassName}
            inputMode="decimal"
            maxLength={10}
          />
        </label>
        {check === "nao_conferido" ? (
          <button
            type="button"
            onClick={() => onChange({ quantityConfirmed: true })}
            aria-label={`Confirmar ${quantityText} ${type.quantityUnit} na amostra ${shortLabel}`}
            className={primaryButtonClassName}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Confirmar {quantityText} {type.quantityUnit}
          </button>
        ) : null}
        {check === "conferido" ? (
          <>
            <span className="inline-flex min-h-12 items-center gap-1 text-sm font-bold text-emerald-800">
              <Check className="h-4 w-4" aria-hidden="true" />
              Conferido
            </span>
            <button
              type="button"
              onClick={() => onChange({ quantityConfirmed: false })}
              aria-label={`Desfazer a conferência do volume da amostra ${shortLabel}`}
              className="inline-flex min-h-12 items-center rounded-xl px-3 text-sm font-bold text-[var(--brand-navy-strong)] underline"
            >
              Desfazer
            </button>
          </>
        ) : null}
        {check === "sem_volume" ? (
          <span className="inline-flex min-h-12 items-center text-sm font-semibold text-amber-900">Sem volume informado</span>
        ) : null}
      </div>

      {usesFiltration(sample.sampleType) ? (
        <div role="group" aria-label={`Filtração da amostra ${shortLabel}`}>
          <p className="type-label text-slate-500">Filtração</p>
          <div className="mt-1 flex flex-wrap items-end gap-2">
            {sample.filtrationStartTime ? (
              <label className="type-label grid gap-1 text-slate-500">
                Começou
                <input
                  type="time"
                  value={sample.filtrationStartTime}
                  onChange={(event) => onChange({ filtrationStartTime: event.target.value })}
                  aria-label={`Hora em que a filtração da amostra ${shortLabel} começou`}
                  className={timeFieldClassName}
                />
              </label>
            ) : (
              <button
                type="button"
                onClick={() => onChange({ filtrationStartTime: localTimeOfDay(new Date()) })}
                aria-label={`Marcar agora o começo da filtração da amostra ${shortLabel}`}
                className={`${secondaryButtonClassName} min-w-28 flex-1 sm:flex-none`}
              >
                Começou
              </button>
            )}
            {sample.filtrationEndTime ? (
              <label className="type-label grid gap-1 text-slate-500">
                Terminou
                <input
                  type="time"
                  value={sample.filtrationEndTime}
                  onChange={(event) => onChange({ filtrationEndTime: event.target.value })}
                  aria-label={`Hora em que a filtração da amostra ${shortLabel} terminou`}
                  className={timeFieldClassName}
                />
              </label>
            ) : (
              <button
                type="button"
                onClick={() => onChange({ filtrationEndTime: localTimeOfDay(new Date()) })}
                disabled={!sample.filtrationStartTime}
                aria-label={`Marcar agora o fim da filtração da amostra ${shortLabel}`}
                className={`${secondaryButtonClassName} min-w-28 flex-1 sm:flex-none`}
              >
                Terminou
              </button>
            )}
            {minutes !== null ? (
              <span className="inline-flex min-h-12 items-center text-sm font-bold text-[var(--brand-navy-strong)]">
                {minutes} min
              </span>
            ) : null}
          </div>
          {filtrationProblem ? (
            <p role="alert" className="mt-1 text-sm font-semibold text-amber-900">
              Confira as horas: {filtrationProblem}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** As opções de hoje e, numa amostra antiga, a que ela tem gravada. */
function conservationOptionsFor(current: ConservationType) {
  const saved = conservationTypes.find((option) => option.value === current && !option.current);

  return saved ? [...currentConservationTypes, saved] : currentConservationTypes;
}

function ConflictAlert({
  conflicts,
  onUseSuggestions,
  onKeepSaved,
}: {
  conflicts: SampleCodeConflict[];
  onUseSuggestions: () => void;
  onKeepSaved: () => void;
}) {
  const inThisRecord = conflicts.some((conflict) => conflict.sameEntry);
  const codes = conflicts.map((conflict) => conflict.code).join(", ");
  const suggestions = conflicts.map((conflict) => conflict.suggestedCode.split("-").pop()).join(", ");

  return (
    <div role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
      <p className="flex items-start gap-2 text-sm font-semibold text-amber-900">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {conflicts.length === 1 ? "Este código já existe" : "Estes códigos já existem"}
          {inThisRecord ? " neste mesmo registro, gravado por outro aparelho" : " em outro registro"}: {codes}. As
          amostras ainda não foram salvas.
        </span>
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onUseSuggestions}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-amber-400 bg-white px-4 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
        >
          Usar o próximo número livre ({suggestions})
        </button>
        {inThisRecord ? (
          <button
            type="button"
            onClick={onKeepSaved}
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-amber-400 bg-white px-4 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
          >
            Ficar com as amostras já gravadas
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Cor do aviso do Biolog: vermelho para recusa, âmbar para conferência, azul para o resto. */
function biologToneClass(state: string | undefined) {
  if (state === "recusada") return "text-[var(--brand-danger)]";
  if (state === "em_conferencia") return "text-amber-900";
  return "text-[var(--brand-navy-strong)]";
}
