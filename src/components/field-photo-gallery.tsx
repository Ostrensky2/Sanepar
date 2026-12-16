"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { PointSelect, matchesPointFilter, type PointOption } from "@/components/point-select";
import type { GalleryPhoto } from "@/lib/field-photo-gallery";
import { ResultsInterpretationHelp } from "@/modules/results/components/results-interpretation-help";

type GalleryResponse = { photos: GalleryPhoto[]; records: number; archive?: "ok" | "unavailable" };

const endpoint = "/api/field-photos";
const imagePattern = /^\/api\/field-photos\/image\?path=[^&]+&size=(thumb|full)$/;
const selectClass = "mt-1 block min-h-11 w-full rounded-lg border border-[var(--line-strong)] bg-white px-3 text-base font-normal text-[var(--ink)]";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
const fullDate = (date: string | null) => (date ? date.split("-").reverse().join("/") : "Sem data");
const shortDate = (date: string | null) => (date ? date.slice(8, 10) + "/" + date.slice(5, 7) : "");
const pointLabel = (photo: GalleryPhoto) => photo.sia ?? "Ponto não informado";
const people = (photo: GalleryPhoto) => [...new Set(photo.members ?? [])].join(", ");

/** Legenda curta do cartão, no mesmo formato do Tapê: "93 · 28/11 11:16". */
export function galleryCaption(photo: GalleryPhoto) {
  return [pointLabel(photo), [shortDate(photo.date), photo.time].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
}

export function FieldPhotoGallery() {
  const [state, setState] = useState<GalleryResponse | "error" | null>(null);
  const [campaign, setCampaign] = useState("");
  const [point, setPoint] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: "no-store", credentials: "same-origin", redirect: "error" })
      .then(async (response) => {
        if (!response.ok) throw Error();
        return (await response.json()) as GalleryResponse;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        // Só endereços da própria galeria; qualquer outro valor é descartado.
        setState({ ...data, photos: (data.photos ?? []).filter((photo) => imagePattern.test(photo.thumb) && imagePattern.test(photo.full)) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, []);

  const all = useMemo(() => (state && state !== "error" ? state.photos : []), [state]);
  const campaigns = useMemo(
    () => [...new Map(all.map((photo) => [photo.campaignName, photo.campaignNumber ?? 99])).entries()].sort((a, b) => a[1] - b[1]).map(([name]) => name),
    [all],
  );
  const inCampaign = useMemo(() => all.filter((photo) => !campaign || photo.campaignName === campaign), [all, campaign]);
  const pointOptions = useMemo<PointOption[]>(
    () => inCampaign.filter((photo) => photo.sia).map((photo) => ({ sia: photo.sia as string, municipality: photo.municipality, waterBody: photo.locationName })),
    [inCampaign],
  );
  const visible = useMemo(
    () => inCampaign.filter((photo) => matchesPointFilter(point, { sia: photo.sia ?? "", municipality: photo.municipality })),
    [inCampaign, point],
  );
  const days = useMemo(() => {
    const groups = new Map<string, { date: string | null; items: { photo: GalleryPhoto; index: number }[] }>();
    visible.forEach((photo, index) => {
      const key = photo.date ?? "sem-data";
      if (!groups.has(key)) groups.set(key, { date: photo.date, items: [] });
      groups.get(key)!.items.push({ photo, index });
    });
    return [...groups.values()];
  }, [visible]);
  const records = useMemo(() => new Set(visible.map((photo) => photo.recordKey)).size, [visible]);

  return (
    <section aria-labelledby="galeria-fotos-titulo" className="glass-panel radius-panel p-6">
      <p className="type-eyebrow text-[var(--brand-teal)]">Fotos de campo</p>
      <div className="flex items-center gap-1">
        <h2 id="galeria-fotos-titulo" className="heading-font type-section-title text-[var(--brand-navy-strong)]">Fotos de campo por dia de coleta</h2>
        <GalleryHelp />
      </div>
      {!state ? (
        <p role="status" className="type-body mt-2 text-[var(--ink-soft)]">Carregando as fotos…</p>
      ) : state === "error" ? (
        <p role="status" className="type-body mt-2 text-[var(--ink-soft)]">Não foi possível carregar as fotos agora. Tente de novo em instantes.</p>
      ) : (
        <>
          <p className="type-body mt-1 text-[var(--ink-soft)]" aria-live="polite">
            {plural(visible.length, "foto", "fotos")} em {plural(records, "registro", "registros")}. Clique para ampliar.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:max-w-3xl">
            <label className="block text-sm font-semibold">
              Campanha
              <select className={selectClass} value={campaign} onChange={(event) => { setCampaign(event.target.value); setPoint(""); }}>
                <option value="">Todas as campanhas</option>
                {campaigns.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <PointSelect label="Ponto (SIA)" points={pointOptions} value={point} onChange={setPoint} municipalities />
          </div>
          {state.archive === "unavailable" && (
            <p className="type-metadata mt-3 text-[var(--ink-soft)]">As fotos antigas do acervo revisado não puderam ser lidas agora; a galeria mostra só as fotos do Diário de campo.</p>
          )}
          {!visible.length ? (
            <p className="type-body mt-6 text-[var(--ink-soft)]">Nenhuma foto para esta escolha.</p>
          ) : (
            <div className="mt-6 space-y-8">
              {days.map((day) => (
                <div key={day.date ?? "sem-data"}>
                  <h3 className="text-sm text-[var(--brand-navy-strong)]">
                    <strong>{fullDate(day.date)}</strong>
                    <span className="text-[var(--ink-soft)]"> · {plural(day.items.length, "foto", "fotos")}</span>
                  </h3>
                  <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {day.items.map(({ photo, index }) => (
                      <li key={photo.key}>
                        <button
                          type="button"
                          onClick={() => setOpen(index)}
                          className="group block w-full overflow-hidden rounded-lg border border-[var(--line-ghost)] bg-white text-left shadow-sm transition hover:border-[var(--brand-teal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-blue)]"
                          aria-label={`Ampliar foto do ponto ${pointLabel(photo)}, ${fullDate(photo.date)}${photo.time ? " " + photo.time : ""}`}
                        >
                          <Thumb photo={photo} />
                          <span className="block px-2 py-1.5">
                            <span className="block text-xs font-semibold tabular-nums text-[var(--brand-navy-strong)]">{galleryCaption(photo)}</span>
                            {photo.locationName ? <span className="block truncate text-xs text-[var(--ink-soft)]">{photo.locationName}</span> : null}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {open !== null && visible[open] ? (
        <PhotoViewer photos={visible} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      ) : null}
    </section>
  );
}

function Thumb({ photo }: { photo: GalleryPhoto }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="block aspect-[4/3] w-full overflow-hidden bg-[var(--surface-soft)]">
      {failed ? (
        <span className="flex h-full items-center justify-center p-2 text-center text-xs text-[var(--ink-soft)]">Foto indisponível</span>
      ) : (
        /* Mesma origem: a sessão vai junto e a foto continua privada. */
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={photo.thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
      )}
    </span>
  );
}

function PhotoViewer({ photos, index, onIndex, onClose }: { photos: GalleryPhoto[]; index: number; onIndex: (index: number) => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const photo = photos[index];
  const go = useCallback((step: number) => onIndex((index + step + photos.length) % photos.length), [index, onIndex, photos.length]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const details: [string, string | null][] = [
    ["Campanha", photo.campaignName],
    ["Ponto", photo.sia ? [/^\d+$/.test(photo.sia) ? `SIA ${photo.sia}` : photo.sia, photo.locationName].filter(Boolean).join(" · ") : photo.locationName],
    ["Município", photo.municipality],
    ["Data e hora da coleta", [fullDate(photo.date), photo.time].filter(Boolean).join(" às ")],
    ["Equipe", photo.team],
    ["Coletores", people(photo) || null],
    ["Registrado por", photo.recordedBy],
    ["Tempo", photo.weather],
    ["Condição da água", photo.waterConditions.join(", ") || null],
    ["Legenda", photo.caption],
    ["Origem", photo.source === "diario" ? "Diário de campo" : "Acervo revisado (foto antiga do ponto, vínculo com campanha e ponto conferido)"],
  ];

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Foto do ponto ${pointLabel(photo)}`}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
      className="m-auto h-[min(92vh,900px)] w-[min(96vw,1200px)] max-w-none overflow-hidden rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col lg:flex-row">
        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={photo.full} src={photo.full} alt={`Foto do ponto ${pointLabel(photo)} em ${fullDate(photo.date)}`} referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" />
          {photos.length > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} aria-label="Foto anterior" className="absolute left-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[var(--brand-navy-strong)] hover:bg-white"><ChevronLeft aria-hidden="true" className="h-6 w-6" /></button>
              <button type="button" onClick={() => go(1)} aria-label="Próxima foto" className="absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[var(--brand-navy-strong)] hover:bg-white"><ChevronRight aria-hidden="true" className="h-6 w-6" /></button>
            </>
          )}
        </div>
        <aside className="max-h-[40%] shrink-0 overflow-y-auto border-t border-[var(--line-ghost)] p-5 lg:max-h-none lg:w-80 lg:border-l lg:border-t-0">
          <div className="flex items-start justify-between gap-2">
            <p className="heading-font text-lg font-bold text-[var(--brand-navy-strong)]">{galleryCaption(photo)}</p>
            <button type="button" onClick={() => dialogRef.current?.close()} aria-label="Fechar foto" className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-soft)] hover:bg-[var(--surface-soft)]"><X aria-hidden="true" className="h-5 w-5" /></button>
          </div>
          <p className="type-metadata text-[var(--ink-soft)]">Foto {index + 1} de {photos.length}</p>
          <dl className="mt-4 space-y-3 text-sm">
            {details.filter(([, value]) => value).map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">{label}</dt>
                <dd className="text-[var(--ink)]">{value}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </dialog>
  );
}

function GalleryHelp() {
  return (
    <ResultsInterpretationHelp title="Sobre a galeria de fotos">
      <p>Esta galeria junta, num lugar só, todas as fotos de campo já enviadas ao app, organizadas pelo dia da coleta (mais recentes primeiro).</p>
      <p>Cada miniatura mostra o ponto (SIA), a data e a hora da coleta. Clique para ampliar e ver os demais dados do registro: campanha, local, município, equipe, coletores, tempo, condição da água e legenda. No visualizador, use as setas (ou as teclas ← →) para passar de uma foto para outra.</p>
      <p>As fotos vêm de dois lugares: do <strong>Diário de campo</strong> (fotos tiradas no registro de cada ponto) e do <strong>acervo revisado</strong> (fotos antigas dos pontos, cujo vínculo com a campanha e o ponto foi conferido). Nada é copiado nem mudado: as mesmas fotos continuam aparecendo no Diário, no mapa e na ficha do ponto.</p>
      <p>Os filtros de campanha e de ponto reduzem a galeria; o ponto também pode ser escolhido pelo município. A contagem “fotos em registros” acompanha o filtro.</p>
      <p>As fotos são privadas: só quem tem acesso às campanhas as vê. A versão exibida é reduzida e não leva a localização gravada no arquivo; o original fica guardado sem alteração.</p>
    </ResultsInterpretationHelp>
  );
}
