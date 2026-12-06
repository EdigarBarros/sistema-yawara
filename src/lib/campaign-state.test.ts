import { describe, expect, it } from "vitest";
import { campaignDisplayStatus, campaignStatusMeta, drawSentence } from "./campaign-state";

const T = "2026-12-06";

describe("situação da rifa na tela", () => {
  it("ativa com sorteio vencido fica “Sorteio pendente” (âmbar)", () => {
    const c = { status: "active" as const, drawDate: "2026-12-04" };
    expect(campaignDisplayStatus(c, T)).toBe("draw_pending");
    expect(campaignStatusMeta(c, T)).toEqual({ label: "Sorteio pendente", tone: "warn" });
    expect(drawSentence(c, T)).toBe("Sorteio era para 04/12/2026");
  });
  it("mesma frase para hoje, amanhã, futuro, encerrada e sem data", () => {
    expect(drawSentence({ status: "active", drawDate: T }, T)).toBe("Sorteio hoje");
    expect(drawSentence({ status: "active", drawDate: "2026-12-07" }, T)).toBe("Sorteio amanhã");
    expect(drawSentence({ status: "active", drawDate: "2026-12-16" }, T)).toBe("Sorteio em 10 dias (16/12/2026)");
    expect(drawSentence({ status: "closed", drawDate: "2026-12-04" }, T)).toBe("Sorteio em 04/12/2026");
    expect(campaignDisplayStatus({ status: "closed", drawDate: "2026-12-04" }, T)).toBe("closed");
    expect(drawSentence({ status: "active" }, T)).toBe("Sem data de sorteio");
  });
});
