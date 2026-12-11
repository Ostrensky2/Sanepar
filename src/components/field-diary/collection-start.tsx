"use client";

import { Camera, LocateFixed, MapPin, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { formatDistance } from "@/lib/collection-capture";
import type { CampaignPlannedPoint } from "@/lib/nearest-point";

/** O que mostrar depois de uma captura (ver lib/collection-capture e lib/nearest-point). */
export type CaptureFeedback = {
  notices: string[];
  farFromPlanned: { distanceM: number } | null;
  needsCoordinateCheck: boolean;
  /**
   * Ponto da campanha mais próximo do celular, quando não é o escolhido. O app só
   * sugere: "confirm" = o registro ainda não tem ponto e a pessoa confirma este;
   * "switch" = o registro já tem ponto e a pessoa decide se troca.
   */
  nearestSuggestion?: {
    point: CampaignPlannedPoint;
    label: string;
    distanceM: number;
    mode: "confirm" | "switch";
  } | null;
};

/**
 * Bloco "Início da coleta" do registro de campo. Só mostra e pergunta; quem lê o
 * GPS e grava no registro é o formulário.
 */
export function CollectionStartPanel({
  isLocating,
  startedLabel,
  getOverwriteWarning,
  feedback,
  canMarkRelocated,
  pointPhoto,
  onPointPhoto,
  onStart,
  onReadPosition,
  onUseNearest,
  onChooseAnother,
  onKeepPoint,
  onMarkRelocated,
}: {
  isLocating: boolean;
  /** "11/11/2026 às 10:32" quando a coleta já foi iniciada neste registro. */
  startedLabel: string;
  /** Pergunta a fazer quando iniciar de novo troca dados já gravados; vazio = não pergunta. */
  getOverwriteWarning: () => string;
  feedback: CaptureFeedback | null;
  canMarkRelocated: boolean;
  /** Fotos já ligadas ao registro e o envio em andamento, para o atalho "Foto do ponto". */
  pointPhoto: { count: number; isUploading: boolean; message: string };
  /** A pessoa tirou ou escolheu a foto do ponto: o formulário guarda e envia. */
  onPointPhoto: (file: File) => void;
  onStart: () => void;
  onReadPosition: () => void;
  /** A pessoa aceitou a sugestão: o ponto mais próximo do celular entra no registro. */
  onUseNearest: () => void;
  /** A pessoa prefere escolher o ponto na lista. */
  onChooseAnother: () => void;
  /** A pessoa fica com o ponto que já tinha escolhido. */
  onKeepPoint: () => void;
  onMarkRelocated: () => void;
}) {
  const [overwriteWarning, setOverwriteWarning] = useState("");
  const isConfirming = Boolean(overwriteWarning);

  function start() {
    const warning = isConfirming ? "" : getOverwriteWarning();

    if (warning) {
      setOverwriteWarning(warning);
      return;
    }

    setOverwriteWarning("");
    onStart();
  }

  return (
    <section
      aria-labelledby="collection-start-title"
      className="rounded-2xl border border-[var(--line-strong)] bg-[var(--surface-soft)] p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 id="collection-start-title" className="text-sm font-black text-[var(--brand-navy-strong)]">
            Início da coleta
          </h3>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {startedLabel
              ? `Coleta iniciada em ${startedLabel}.`
              : "Toque ao chegar no ponto. O aplicativo grava a hora, a data e a posição do celular e sugere o ponto da campanha mais próximo para você confirmar."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {startedLabel && !isConfirming ? (
            <button
              type="button"
              onClick={onReadPosition}
              disabled={isLocating}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--line-strong)] bg-white px-4 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)] disabled:cursor-wait disabled:opacity-70"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Ler o GPS de novo
            </button>
          ) : null}
          {isConfirming ? null : (
            <button
              type="button"
              onClick={start}
              disabled={isLocating}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand-navy-strong)] px-5 text-sm font-bold text-white transition hover:bg-[var(--brand-navy)] disabled:cursor-wait disabled:opacity-70"
            >
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
              {isLocating ? "Lendo o GPS…" : "Iniciar coleta"}
            </button>
          )}
        </div>
      </div>

      {isConfirming ? (
        <div role="alertdialog" aria-labelledby="collection-start-confirm" className="mt-3 rounded-xl bg-white p-3">
          <p id="collection-start-confirm" className="text-sm font-semibold text-[var(--brand-navy-strong)]">
            {overwriteWarning}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={start}
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--brand-navy-strong)] px-4 text-sm font-bold text-white transition hover:bg-[var(--brand-navy)]"
            >
              Trocar pelos dados de agora
            </button>
            <button
              type="button"
              onClick={() => setOverwriteWarning("")}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-white px-4 text-sm font-bold text-[var(--ink-soft)]"
            >
              Manter como está
            </button>
          </div>
        </div>
      ) : null}

      <div role="status" aria-live="polite">
        {feedback?.notices.length ? (
          <ul className="mt-3 grid gap-1 text-sm font-semibold text-[var(--brand-navy-strong)]">
            {feedback.notices.map((notice) => (
              <li key={notice}>{notice}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label
          className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--line-strong)] bg-white px-4 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)] focus-within:ring-2 focus-within:ring-[var(--brand-blue)]/30 ${
            pointPhoto.isUploading ? "cursor-wait opacity-70" : ""
          }`}
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          {pointPhoto.isUploading ? "Guardando a foto…" : "Foto do ponto"}
          <input
            id="field-diary-point-photo"
            className="sr-only"
            type="file"
            accept=".png,.jpg,.jpeg,image/png,image/jpeg"
            capture="environment"
            disabled={pointPhoto.isUploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";

              if (file) {
                onPointPhoto(file);
              }
            }}
          />
        </label>
        <p className="text-sm text-[var(--ink-soft)]" role="status" aria-live="polite">
          {pointPhoto.count === 0
            ? "Nenhuma foto neste registro ainda."
            : `${pointPhoto.count} ${pointPhoto.count === 1 ? "foto" : "fotos"} neste registro. A legenda fica em “Imagens da coleta”.`}
        </p>
      </div>
      {pointPhoto.message ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-[var(--brand-navy-strong)]">
          {pointPhoto.message}
        </p>
      ) : null}

      {feedback?.nearestSuggestion ? (
        <div className="mt-3 rounded-xl border border-[var(--line-strong)] bg-white p-3">
          <p className="flex items-start gap-2 text-sm font-semibold text-[var(--brand-navy-strong)]">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              O ponto da campanha mais próximo do celular é {feedback.nearestSuggestion.label}, a{" "}
              {formatDistance(feedback.nearestSuggestion.distanceM)}.
              {feedback.nearestSuggestion.mode === "confirm" ? " É este o ponto da coleta?" : ""}
            </span>
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onUseNearest}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand-navy-strong)] px-4 text-sm font-bold text-white transition hover:bg-[var(--brand-navy)]"
            >
              <MapPin className="h-4 w-4" aria-hidden="true" />
              {feedback.nearestSuggestion.mode === "confirm" ? "Confirmar este ponto" : "Usar este ponto"}
            </button>
            <button
              type="button"
              onClick={feedback.nearestSuggestion.mode === "confirm" ? onChooseAnother : onKeepPoint}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-white px-4 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)]"
            >
              {feedback.nearestSuggestion.mode === "confirm" ? "Escolher outro na lista" : "Manter o ponto escolhido"}
            </button>
          </div>
        </div>
      ) : null}

      {feedback?.farFromPlanned ? (
        <div role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="flex items-start gap-2 text-sm font-semibold text-amber-900">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              O celular está a {formatDistance(feedback.farFromPlanned.distanceM)} da coordenada planejada deste
              ponto. Se a coleta foi feita em outro lugar, marque o ponto como realocado e escreva o motivo.
            </span>
          </p>
          {canMarkRelocated ? (
            <button
              type="button"
              onClick={onMarkRelocated}
              className="mt-3 inline-flex min-h-12 items-center justify-center rounded-xl border border-amber-400 bg-white px-4 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
            >
              Marcar como realocado
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
