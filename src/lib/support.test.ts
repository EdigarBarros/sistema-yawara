import { describe, expect, it } from "vitest";
import { computeAccess } from "./access-tokens";
import { allPermissions } from "./modules";
import { normalizeSupportRole, supportRoleDefinition } from "./support";
import type { Member, Role } from "@/types";

const stale: Role = { ...supportRoleDefinition(), id: "suporte", createdAt: "", updatedAt: "", active: false, level: "director", permissions: ["events.view"] };

describe("cargo de suporte desatualizado no banco", () => {
  it("vale como ativo, de presidência e com todas as permissões", () => {
    const r = normalizeSupportRole(stale);
    expect(r.active).toBe(true);
    expect(r.level).toBe("presidency");
    expect(r.permissions).toEqual([...allPermissions()].sort());
  });
  it("não mexe nos outros cargos", () => {
    const other = { ...stale, id: "tesoureiro" };
    expect(normalizeSupportRole(other)).toBe(other);
  });
  it("o acesso calculado da conta do suporte sai completo", () => {
    const m: Member = { id: "u1", name: "S", email: "", roleId: "suporte", status: "active", joinedAt: "", departmentIds: [] };
    expect(computeAccess(m, stale).permissions).toHaveLength(allPermissions().length);
  });
});
