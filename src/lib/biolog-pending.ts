/**
 * Pendências com o Biolog: amostras que o Biolog não importou porque segurou para
 * conferência humana ("Aguardando conferência no Biolog") ou recusou. A rota
 * /api/field-diary/biolog-pending lista; o Diário de campo mostra o aviso.
 */

import { campaignIdentityMatches } from "@/lib/campaign-identity";
import type { BiologStatus } from "@/lib/field-samples";

export type BiologPendingItem = {
  sampleId: string;
  sampleCode: string;
  manualCode: string;
  entryId: string;
  campaignId: string;
  campaignName: string;
  /** AAAA-MM-DD */
  date: string;
  sia: string;
  locationName: string;
  state: Extract<BiologStatus["state"], "recusada" | "em_conferencia">;
  reason: string;
  /** Quando chegou o recibo (ISO). */
  at: string;
  /** O registro foi corrigido no Yva'e depois do recibo: o Biolog reavalia na próxima importação. */
  changedSinceReceipt: boolean;
};

export type BiologPendingRead = { ok: true; available: boolean; items: BiologPendingItem[] } | { ok: false };

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Confere o que veio da rota; item malformado fica de fora. */
export function readPendingItems(value: unknown): BiologPendingItem[] {
  if (!Array.isArray(value)) return [];
  const items: BiologPendingItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.sampleId !== "string" || typeof item.entryId !== "string" || typeof item.sampleCode !== "string") continue;
    if (item.state !== "recusada" && item.state !== "em_conferencia") continue;
    items.push({
      sampleId: item.sampleId,
      sampleCode: item.sampleCode,
      manualCode: text(item.manualCode),
      entryId: item.entryId,
      campaignId: text(item.campaignId),
      campaignName: text(item.campaignName),
      date: text(item.date),
      sia: text(item.sia),
      locationName: text(item.locationName),
      state: item.state,
      reason: text(item.reason),
      at: text(item.at),
      changedSinceReceipt: item.changedSinceReceipt === true,
    });
  }
  return items;
}

export async function fetchBiologPending(signal?: AbortSignal): Promise<BiologPendingRead> {
  try {
    const response = await fetch("/api/field-diary/biolog-pending", { cache: "no-store", signal });
    if (!response.ok) return { ok: false };
    const payload = (await response.json()) as { available?: unknown; items?: unknown };
    return { ok: true, available: payload.available === true, items: readPendingItems(payload.items) };
  } catch {
    return { ok: false };
  }
}

/** Só as da campanha mostrada (mesma regra de campanha do Diário de campo); sem campanha, todas. */
export function pendingForCampaign(items: BiologPendingItem[], campaign: { id: string; name: string }) {
  if (!campaign.id && !campaign.name) return items;
  return items.filter((item) =>
    campaignIdentityMatches(
      { campaignId: item.campaignId, campaignName: item.campaignName },
      { campaignId: campaign.id, campaignName: campaign.name },
    ),
  );
}

/** "3 amostras aguardando conferência no Biolog e 1 recusada". */
export function describePendingCount(items: BiologPendingItem[]) {
  const review = items.filter((item) => item.state === "em_conferencia").length;
  const refused = items.length - review;
  const samples = (count: number) => `${count} ${count === 1 ? "amostra" : "amostras"}`;
  const refusedWord = refused === 1 ? "recusada" : "recusadas";
  if (review && refused) return `${samples(review)} aguardando conferência no Biolog e ${refused} ${refusedWord}`;
  if (review) return `${samples(review)} aguardando conferência no Biolog`;
  if (refused) return `${samples(refused)} ${refusedWord} pelo Biolog`;
  return "";
}
