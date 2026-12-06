/**
 * Situação de uma rifa como aparece na tela. Além de "Ativa" e "Encerrada"
 * (gravadas no registro), uma rifa ativa cuja data de sorteio já passou fica
 * "Sorteio pendente": alguém precisa sortear e encerrar a rifa. Mesma frase
 * em todas as telas (lista, painel lateral, página da rifa e Início).
 */
import type { Campaign, DateOnly } from "@/types";
import type { StatusMeta } from "@/lib/labels";
import { CAMPAIGN_STATUS } from "@/lib/labels";
import { daysBetween, formatDate, todayDateOnly } from "@/lib/format";

export type CampaignDisplayStatus = "active" | "draw_pending" | "closed";

export const DRAW_PENDING_META: StatusMeta = { label: "Sorteio pendente", tone: "warn" };

type DrawFields = Pick<Campaign, "status" | "drawDate">;

/** Rifa ativa com a data do sorteio já passada. */
export function isDrawPending(c: DrawFields, today: DateOnly = todayDateOnly()) {
  return c.status === "active" && !!c.drawDate && c.drawDate < today;
}

export function campaignDisplayStatus(c: DrawFields, today: DateOnly = todayDateOnly()): CampaignDisplayStatus {
  if (c.status === "closed") return "closed";
  return isDrawPending(c, today) ? "draw_pending" : "active";
}

export function campaignStatusMeta(c: DrawFields, today: DateOnly = todayDateOnly()): StatusMeta {
  return isDrawPending(c, today) ? DRAW_PENDING_META : CAMPAIGN_STATUS[c.status];
}

/** "Sorteio hoje", "Sorteio amanhã", "Sorteio em 5 dias", "Sorteio era para 04/12/2026", "Sorteio em 04/12/2026 (encerrada)". */
export function drawSentence(c: DrawFields, today: DateOnly = todayDateOnly()): string {
  if (!c.drawDate) return "Sem data de sorteio";
  const days = daysBetween(today, c.drawDate);
  if (c.status === "closed") return `Sorteio em ${formatDate(c.drawDate)}`;
  if (days < 0) return `Sorteio era para ${formatDate(c.drawDate)}`;
  if (days === 0) return "Sorteio hoje";
  if (days === 1) return "Sorteio amanhã";
  return `Sorteio em ${days} dias (${formatDate(c.drawDate)})`;
}
