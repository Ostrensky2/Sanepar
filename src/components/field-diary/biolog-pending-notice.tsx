"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";
import { formatDate } from "@/components/field-diary/helpers";
import {
  describePendingCount,
  fetchBiologPending,
  pendingForCampaign,
  type BiologPendingItem,
} from "@/lib/biolog-pending";
import type { FieldDiaryEntry } from "@/lib/field-diary";
import { exportedDateLabel } from "@/lib/field-samples";

/**
 * Aviso do Diário de campo: amostras que o Biolog não importou porque segurou para
 * um coordenador ou a supervisora conferirem (possível duplicidade, campanha sem
 * correspondente, data fora das fases...) ou porque recusou. Mostra o motivo e
 * leva ao registro, para conferir e corrigir aqui. Sem pendência, não aparece.
 */
export function BiologPendingNotice({
  campaignId,
  campaignName,
  entries,
  onOpenEntry,
}: {
  /** Campanha mostrada; vazia = todas. */
  campaignId: string;
  campaignName: string;
  entries: FieldDiaryEntry[];
  onOpenEntry: (entry: FieldDiaryEntry) => void;
}) {
  const [all, setAll] = useState<BiologPendingItem[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBiologPending(controller.signal).then((result) => {
      if (!controller.signal.aborted && result.ok && result.available) setAll(result.items);
    });
    return () => controller.abort();
  }, []);

  const items = useMemo(
    () => pendingForCampaign(all, { id: campaignId, name: campaignName }),
    [all, campaignId, campaignName],
  );
  const entriesById = useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);

  if (!items.length) return null;

  return (
    <section role="status" aria-live="polite" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden />
          <div className="min-w-0 text-sm leading-6">
            <p className="font-bold text-amber-900">{describePendingCount(items)}</p>
            <p className="text-amber-900">
              {items.length === 1
                ? "O Biolog não importou esta amostra e mostra o motivo."
                : "O Biolog não importou estas amostras e mostra o motivo de cada uma."}{" "}
              Se a data, o ponto, as coordenadas ou a campanha estiverem errados, corrija o registro aqui e salve. Se
              estiver tudo certo, um coordenador ou a supervisora confirma no Biolog.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1 rounded-xl border border-amber-400 bg-white px-4 text-sm font-bold text-amber-900 transition hover:bg-amber-100"
        >
          {open ? "Fechar a lista" : "Ver a lista"}
          {open ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
        </button>
      </div>

      {open ? (
        <ul className="mt-3 grid gap-2 lg:grid-cols-2">
          {items.map((item) => {
            const entry = entriesById.get(item.entryId);
            const where = [item.campaignName, item.date ? formatDate(item.date) : "", pointLabel(item)].filter(Boolean).join(" · ");

            return (
              <li key={item.sampleId} className="rounded-xl border border-amber-200 bg-white px-3 py-2">
                <p className="text-xs font-bold text-amber-800">
                  {item.state === "em_conferencia" ? "Aguardando conferência no Biolog" : "Recusada pelo Biolog"}
                  {exportedDateLabel(item.at) ? ` desde ${exportedDateLabel(item.at)}` : ""}
                </p>
                <p className="break-all font-mono text-sm font-black text-[var(--brand-navy-strong)]">{item.sampleCode}</p>
                {item.manualCode ? (
                  <p className="text-xs font-bold text-[var(--brand-navy-strong)]">
                    Código manual: <span className="font-mono">{item.manualCode}</span>
                  </p>
                ) : null}
                {where ? <p className="text-xs text-slate-700">{where}</p> : null}
                <p className="mt-1 text-sm font-semibold text-amber-900">Motivo: {item.reason || "sem motivo informado"}</p>
                {item.changedSinceReceipt ? (
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">
                    O registro já foi corrigido aqui: na próxima importação o Biolog confere de novo.
                  </p>
                ) : null}
                {entry ? (
                  <button
                    type="button"
                    onClick={() => onOpenEntry(entry)}
                    className="mt-2 inline-flex min-h-12 items-center rounded-xl px-3 text-sm font-bold text-[var(--brand-navy-strong)] transition hover:bg-[var(--surface-muted)]"
                  >
                    Abrir o registro
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function pointLabel(item: BiologPendingItem) {
  if (item.sia && item.locationName) return `SIA ${item.sia} (${item.locationName})`;
  if (item.sia) return `SIA ${item.sia}`;
  return item.locationName;
}
