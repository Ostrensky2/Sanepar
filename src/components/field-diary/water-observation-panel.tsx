"use client";

import {
  rainLast24hLabels,
  rainLast24hOptions,
  waterTurbidityLabels,
  waterTurbidityLevels,
  type RainLast24h,
  type WaterTurbidity,
} from "@/lib/water-observation";

/**
 * Condição da água no ponto, em dois toques: como a água está a olho (4 níveis) e se
 * choveu nas últimas 24 horas. Vale para o ponto todo (todas as réplicas). A turbidez
 * medida com aparelho (NTU) continua em "Parâmetros medidos".
 */
export function WaterObservationPanel({
  turbidity,
  rain,
  onChange,
}: {
  turbidity: WaterTurbidity | "";
  rain: RainLast24h | "";
  onChange: (patch: { waterTurbidity?: WaterTurbidity | ""; rainLast24h?: RainLast24h | "" }) => void;
}) {
  return (
    <section
      id="field-diary-water-observation"
      aria-labelledby="field-diary-water-observation-title"
      className="rounded-2xl border border-[var(--line-strong)] bg-[var(--surface-soft)] p-4"
    >
      <h3 id="field-diary-water-observation-title" className="text-sm font-black text-[var(--brand-navy-strong)]">
        Condição da água no ponto
      </h3>
      <p className="mt-1 text-sm text-[var(--ink-soft)]">
        Vale para todas as réplicas deste ponto. Se mediu com turbidímetro, anote também a Turbidez (NTU) em
        “Parâmetros medidos”.
      </p>
      <ChoiceButtons
        label="Como a água está, a olho"
        options={waterTurbidityLevels.map((value) => ({ value, label: waterTurbidityLabels[value] }))}
        value={turbidity}
        onChange={(waterTurbidity) => onChange({ waterTurbidity })}
      />
      <ChoiceButtons
        label="Choveu nas últimas 24 horas?"
        options={rainLast24hOptions.map((value) => ({ value, label: rainLast24hLabels[value] }))}
        value={rain}
        onChange={(rainLast24h) => onChange({ rainLast24h })}
      />
    </section>
  );
}

/** Uma escolha só, em botões grandes. Tocar de novo na escolhida limpa a resposta. */
function ChoiceButtons<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: Value; label: string }>;
  value: Value | "";
  onChange: (value: Value | "") => void;
}) {
  return (
    <div role="group" aria-label={label} className="mt-3">
      <p className="type-label text-slate-500">{label}</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {options.map((option) => {
          const selected = option.value === value;

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? "" : option.value)}
              className={`min-h-12 rounded-xl border px-3 text-sm font-bold transition ${
                selected
                  ? "border-[var(--brand-navy-strong)] bg-[var(--brand-navy-strong)] text-white"
                  : "border-[var(--line-strong)] bg-white text-[var(--brand-navy-strong)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
