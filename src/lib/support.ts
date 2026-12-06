/**
 * SUPORTE DO SISTEMA
 * ---------------------------------------------------------------------------
 * Cargo acima da Presidência, para quem mantém a Central (suporte técnico).
 * Tem todas as permissões e o alcance da Presidência, e é protegido: somente
 * quem está no próprio cargo de suporte pode alterar a conta ou o cargo de
 * suporte, ou atribuí-lo a alguém. A Presidência continua administrando todo
 * o resto normalmente.
 *
 * O cargo não faz parte da estrutura padrão: é criado pelo script
 * scripts/support.ts, que também move a conta escolhida para ele.
 */
import type { ID, Role } from "@/types";
import { allPermissions } from "./modules";

export const SUPPORT_ROLE_ID = "suporte";

export const LOCK_SUPPORT = "O Suporte do sistema só pode ser alterado ou atribuído por quem está no próprio cargo de suporte.";

export function isSupportRole(roleId: ID | null | undefined) {
  return roleId === SUPPORT_ROLE_ID;
}

/**
 * O cargo de suporte vale sempre como ativo, de presidência e com TODAS as
 * permissões, mesmo que o documento guardado no banco esteja incompleto,
 * inativo ou desatualizado (ex.: criado antes de novas permissões). Sem isso,
 * a conta do suporte perde a capacidade de atribuir cargos e a lista de cargos
 * disponíveis fica vazia. Outros cargos passam sem alteração.
 */
export function normalizeSupportRole<T extends Pick<Role, "id" | "permissions" | "active" | "level" | "isBoard">>(role: T): T;
export function normalizeSupportRole<T extends Pick<Role, "id" | "permissions" | "active" | "level" | "isBoard">>(role: T | undefined): T | undefined;
export function normalizeSupportRole<T extends Pick<Role, "id" | "permissions" | "active" | "level" | "isBoard">>(role: T | undefined) {
  if (!role || !isSupportRole(role.id)) return role;
  return { ...role, active: true, level: "presidency", isBoard: true, permissions: [...new Set([...role.permissions, ...allPermissions()])].sort() };
}

/** Definição do cargo (sem datas), usada pelo script que o cria. */
export function supportRoleDefinition(): Omit<Role, "id" | "createdAt" | "updatedAt"> {
  return {
    name: "Suporte do sistema",
    description: "Manutenção técnica da Central. Acima da Presidência; só pode ser alterado pelo próprio suporte.",
    departmentId: "presidencia",
    level: "presidency",
    isBoard: true,
    active: true,
    homePreset: "presidency",
    permissions: [...allPermissions()].sort(),
  };
}
