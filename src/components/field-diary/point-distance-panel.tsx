"use client";

import { MapPin, TriangleAlert } from "lucide-react";
import { formatDistance } from "@/lib/collection-capture";
import {
  POINT_DISTANCE_REASON_MAX_LENGTH,
  describePointDistance,
  isOutsidePointRadius,
  pointDistanceJustification,
} from "@/lib/point-confirmation";
import type { PointExecutionStatus } from "@/lib/point-execution-status";

type PointDistanceEntry = {
  plannedDistanceM?: number | null;
  pointRadiusM?: number | null;
  gpsAccuracyM?: number | null;
  pointDistanceReason?: string | null;
  relocationReason?: string | null;
};

/**
 * Distância entre a coordenada do registro e a planejada do ponto. Dentro do raio, só
 * informa. Fora do raio, pede a justificativa: sem ela o registro não é salvo. Em ponto
 * marcado como realocado, o motivo da realocação já vale como justificativa.
 * Sem distância no registro (ponto sem coordenada planejada, registro antigo), não mostra nada.
 */
export function PointDistancePanel({
  entry,
  executionStatus,
  onChangeReason,
}: {
  entry: PointDistanceEntry;
  executionStatus: PointExecutionStatus;
  onChangeReason: (reason: string) => void;
}) {
  const description = describePointDistance(entry);

  if (!description) {
    return null;
  }

  if (!isOutsidePointRadius(entry)) {
    return (
      <p id="field-diary-point-distance" className="flex items-start gap-2 text-sm font-semibold text-[var(--ink-soft)]">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{description}.</span>
      </p>
    );
  }

  const reason = entry.pointDistanceReason ?? "";
  const relocationExplains =
    !reason.trim() && Boolean(pointDistanceJustification({ ...entry, executionStatus }));
  const isMissing = !reason.trim() && !relocationExplains;

  return (
    <section
      id="field-diary-point-distance"
      aria-labelledby="field-diary-point-distance-title"
      className="rounded-2xl border border-amber-300 bg-amber-50 p-4"
    >
      <p
        id="field-diary-point-distance-title"
        className="flex items-start gap-2 text-sm font-bold text-amber-900"
      >
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          A coleta está a {formatDistance(Number(entry.plannedDistanceM))} do ponto planejado, fora do raio de{" "}
          {formatDistance(Number(entry.pointRadiusM))} deste ponto.
        </span>
      </p>
      <p className="mt-1 text-sm text-amber-900">
        Se o ponto está errado, escolha o certo na lista. Se a coleta foi mesmo aqui, escreva por quê: sem a
        justificativa o registro não é salvo.
      </p>
      <label className="mt-3 grid gap-1 text-sm font-bold text-amber-900">
        Justificativa da distância
        <textarea
          id="field-diary-point-distance-reason"
          value={reason}
          onChange={(event) => onChangeReason(event.target.value)}
          rows={2}
          maxLength={POINT_DISTANCE_REASON_MAX_LENGTH}
          aria-invalid={isMissing}
          aria-required={!relocationExplains}
          placeholder="Ex.: acesso ao ponto planejado fechado; coleta feita na ponte mais próxima"
          className="min-h-20 rounded-xl border border-amber-400 bg-white px-3 py-2 text-base font-semibold text-[var(--brand-navy-strong)] outline-none focus:border-amber-600"
        />
      </label>
      {relocationExplains ? (
        <p className="mt-2 text-sm font-semibold text-amber-900">
          O ponto está marcado como realocado: o motivo da realocação já vale como justificativa.
        </p>
      ) : null}
    </section>
  );
}
