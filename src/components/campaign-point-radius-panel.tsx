"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { siaMatchKey } from "@/lib/planned-coordinate";
import {
  MAX_POINT_RADIUS_EXCEPTIONS,
  POINT_RADIUS_DEFAULT_M,
  POINT_RADIUS_MAX_M,
  POINT_RADIUS_MIN_M,
  normalizePointRadius,
  type PointRadiusException,
} from "@/lib/point-confirmation";

const inputClassName =
  "w-28 rounded-lg border border-[var(--line-strong)] bg-white px-2 py-1.5 text-sm font-semibold text-[var(--brand-navy-strong)] outline-none focus:border-[var(--brand-blue)]";
const selectClassName =
  "min-w-0 flex-1 rounded-lg border border-[var(--line-strong)] bg-white px-2 py-1.5 text-sm font-semibold text-[var(--brand-navy-strong)] outline-none focus:border-[var(--brand-blue)]";
const smallButtonClassName =
  "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line-strong)] bg-white px-3 text-xs font-bold text-[var(--brand-navy-strong)] hover:bg-[var(--surface-soft)] disabled:opacity-60";

type PointOption = { sia: string; label: string };
type PointOptionsResponse = { options?: Array<{ sia?: string | null; locationName?: string | null }> };

/**
 * Parte dos padrões de coleta que trata do raio dos pontos: dentro dele o GPS sugere o
 * ponto no registro de campo; coleta registrada fora dele só é salva com justificativa.
 * Um raio vale para a campanha toda e cada ponto pode ter o seu.
 */
export function CampaignPointRadiusPanel({
  radiusM,
  exceptions,
  onChange,
}: {
  radiusM: number;
  exceptions: PointRadiusException[];
  onChange: (next: { pointRadiusM: number; pointRadiusExceptions: PointRadiusException[] }) => void;
}) {
  const [points, setPoints] = useState<PointOption[]>([]);
  // O que a pessoa está digitando: só vira raio quando é um número dentro dos limites.
  const [radiusText, setRadiusText] = useState(String(radiusM));

  useEffect(() => {
    setRadiusText(String(radiusM));
  }, [radiusM]);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/field-diary/point-options", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<PointOptionsResponse>) : { options: [] }))
      .then(({ options }) => {
        const bySia = new Map<string, PointOption>();

        for (const option of options ?? []) {
          const sia = String(option.sia ?? "").trim();
          const key = siaMatchKey(sia);

          if (key && !bySia.has(key)) {
            bySia.set(key, { sia, label: [sia, option.locationName].filter(Boolean).join(" · ") });
          }
        }

        setPoints([...bySia.values()].sort((a, b) => a.sia.localeCompare(b.sia, "pt-BR", { numeric: true })));
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, []);

  const used = new Set(exceptions.map((exception) => siaMatchKey(exception.sia)));
  const available = points.filter((point) => !used.has(siaMatchKey(point.sia)));
  const radiusIsValid = normalizePointRadius(radiusText, 0) > 0;

  function update(next: { pointRadiusM?: number; pointRadiusExceptions?: PointRadiusException[] }) {
    onChange({
      pointRadiusM: next.pointRadiusM ?? radiusM,
      pointRadiusExceptions: next.pointRadiusExceptions ?? exceptions,
    });
  }

  function updateException(index: number, patch: Partial<PointRadiusException>) {
    update({
      pointRadiusExceptions: exceptions.map((exception, position) =>
        position === index ? { ...exception, ...patch } : exception,
      ),
    });
  }

  return (
    <div className="mt-4 rounded-2xl border border-[var(--line-ghost)] bg-white p-4" aria-labelledby="point-radius-title">
      <h3 id="point-radius-title" className="text-sm font-black text-[var(--brand-navy-strong)]">
        Raio dos pontos
      </h3>
      <p className="mt-1 max-w-3xl text-sm text-[var(--ink-soft)]">
        No registro de campo, o GPS sugere o ponto da campanha mais próximo dentro deste raio e a pessoa confirma.
        Coleta registrada fora do raio do ponto só é salva com justificativa.
      </p>

      <label className="mt-3 flex flex-wrap items-center gap-2 text-caption font-bold text-slate-500">
        Raio de cada ponto
        <input
          type="number"
          min={POINT_RADIUS_MIN_M}
          max={POINT_RADIUS_MAX_M}
          step={50}
          inputMode="numeric"
          className={inputClassName}
          value={radiusText}
          aria-invalid={!radiusIsValid}
          aria-describedby="point-radius-hint"
          onChange={(event) => {
            setRadiusText(event.target.value);
            const next = normalizePointRadius(event.target.value, 0);

            if (next) {
              update({ pointRadiusM: next });
            }
          }}
          onBlur={() => setRadiusText(String(radiusM))}
        />
        <span className="text-xs font-semibold text-slate-500">metros</span>
      </label>
      <p id="point-radius-hint" className="mt-1 text-xs text-[var(--ink-soft)]">
        Padrão do projeto: {POINT_RADIUS_DEFAULT_M.toLocaleString("pt-BR")} m. Aceita de {POINT_RADIUS_MIN_M} a{" "}
        {POINT_RADIUS_MAX_M.toLocaleString("pt-BR")} m.
      </p>

      <h4 className="mt-4 text-caption font-bold text-slate-500">Pontos com raio diferente</h4>
      {exceptions.length ? (
        <ul className="mt-2 grid gap-2">
          {exceptions.map((exception, index) => {
            const key = siaMatchKey(exception.sia);
            const known = points.find((point) => siaMatchKey(point.sia) === key);

            return (
              <li key={key || index} className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Ponto ${index + 1} com raio diferente`}
                  className={selectClassName}
                  value={exception.sia}
                  onChange={(event) => updateException(index, { sia: event.target.value })}
                >
                  <option value={exception.sia}>{known?.label ?? exception.sia}</option>
                  {available.map((point) => (
                    <option key={point.sia} value={point.sia}>
                      {point.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={POINT_RADIUS_MIN_M}
                  max={POINT_RADIUS_MAX_M}
                  step={50}
                  inputMode="numeric"
                  aria-label={`Raio do ponto ${known?.label ?? exception.sia}, em metros`}
                  className={inputClassName}
                  defaultValue={exception.radiusM}
                  key={`${key}-${exception.radiusM}`}
                  onBlur={(event) => {
                    const next = normalizePointRadius(event.target.value, 0);

                    if (next && next !== exception.radiusM) {
                      updateException(index, { radiusM: next });
                    } else {
                      event.target.value = String(exception.radiusM);
                    }
                  }}
                />
                <span className="text-xs font-semibold text-slate-500">metros</span>
                <button
                  type="button"
                  className={smallButtonClassName}
                  onClick={() =>
                    update({ pointRadiusExceptions: exceptions.filter((_, position) => position !== index) })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remover
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-[var(--ink-soft)]">Nenhum. Todos os pontos usam o raio acima.</p>
      )}

      <button
        type="button"
        className={`${smallButtonClassName} mt-3`}
        disabled={!available.length || exceptions.length >= MAX_POINT_RADIUS_EXCEPTIONS}
        onClick={() =>
          update({ pointRadiusExceptions: [...exceptions, { sia: available[0].sia, radiusM }] })
        }
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Dar raio próprio a um ponto
      </button>
      {!points.length ? (
        <p className="mt-2 text-xs text-[var(--ink-soft)]">
          A lista de pontos aparece depois que a planilha de pontos da campanha é importada.
        </p>
      ) : null}
    </div>
  );
}
