import { describe, expect, it } from "vitest";
import { optionsFromChildren } from "@/components/ui/select-menu";
import type { Department, Role } from "@/types";
import { roleOptionList } from "./org-dialogs";

const deps = [
  { id: "presidencia", name: "Presidência" },
  { id: "eventos", name: "Eventos" },
] as Department[];
const roles = [
  { id: "presidente", name: "Presidente", departmentId: "presidencia", active: true },
  { id: "diretor-eventos", name: "Diretor(a) de Eventos", departmentId: "eventos", active: true },
  { id: "antigo", name: "Antigo", departmentId: "eventos", active: false },
] as Role[];

describe("seletor de cargos", () => {
  it("o seletor enxerga os cargos agrupados por departamento", () => {
    const opts = optionsFromChildren(roleOptionList(deps, roles));
    expect(opts.map((o) => o.value)).toEqual(["presidente", "diretor-eventos", "antigo"]);
    expect(opts[0].group).toBe("Presidência");
    expect(opts[2].label).toContain("desativado");
  });
});
