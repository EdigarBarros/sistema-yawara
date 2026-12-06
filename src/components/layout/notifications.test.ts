import { describe, expect, it } from "vitest";
import { groupNotifications } from "./notifications";

describe("notificações agrupadas", () => {
  it("separa em Hoje, Esta semana e Anteriores e omite grupos vazios", () => {
    const now = new Date(2026, 11, 6, 15, 0);
    const at = (d: number, h = 10, m = 11) => new Date(2026, m, d, h).toISOString();
    const groups = groupNotifications([{ createdAt: at(6, 9) }, { createdAt: at(4) }, { createdAt: at(30, 0, 10) }, { createdAt: at(20, 10, 10) }], now);
    expect(groups.map((g) => [g.title, g.items.length])).toEqual([
      ["Hoje", 1],
      ["Esta semana", 2],
      ["Anteriores", 1],
    ]);
    expect(groupNotifications([{ createdAt: at(6) }], now).map((g) => g.title)).toEqual(["Hoje"]);
  });
});
