import type { AuditLogEntry, ModuleKey } from "@/types";
import { MODULE_MAP } from "@/lib/modules";

export function moduleLabel(module: AuditLogEntry["module"]) {
  if (module === "auth") return "Acesso e contas";
  return MODULE_MAP[module as ModuleKey]?.label ?? module;
}

/** Nomes legíveis dos tipos de registro. */
export const RESOURCE_LABELS: Record<string, string> = {
  campaign: "Campanha",
  sale: "Venda",
  event: "Evento",
  document: "Documento",
  meeting: "Reunião",
  financeEntry: "Lançamento",
  financeReport: "Relatório financeiro",
  content: "Conteúdo",
  project: "Projeto",
  member: "Integrante",
  role: "Cargo",
  department: "Departamento",
  invitation: "Convite",
  settings: "Configurações",
  documentCategory: "Categoria de documento",
  documentFolder: "Pasta de documentos",
  financeCategory: "Categoria financeira",
  session: "Sessão",
  // Operação recusada antes de identificar o registro.
  operation: "Operação",
};

/**
 * Rótulo da coluna "Registro". Tipo desconhecido (ex.: recusas antigas, que
 * gravavam o nome interno da API, como "campaigns") mostra o nome do módulo,
 * nunca o identificador técnico.
 */
export function resourceLabel(entry: Pick<AuditLogEntry, "resourceType" | "module">) {
  return RESOURCE_LABELS[entry.resourceType] ?? moduleLabel(entry.module);
}

/** Nomes legíveis das operações (a parte depois do ponto em "modulo.acao"). */
export const ACTION_LABELS: Record<string, string> = {
  // Servidor (Cloud Functions)
  create: "Criação",
  update: "Edição",
  export: "Exportação",
  archive: "Arquivamento",
  restore: "Restauração",
  approve: "Aprovação",
  setStatus: "Mudança de situação",
  setAccess: "Mudança de acesso",
  addVersion: "Nova versão",
  duplicate: "Duplicação",
  close: "Encerramento",
  reopen: "Reabertura",
  recount: "Conferência de totais",
  registerSale: "Registro de venda",
  updateSale: "Edição de venda",
  setSaleStatus: "Mudança de situação da venda",
  confirmPayment: "Confirmação de pagamento",
  revertPayment: "Confirmação de pagamento desfeita",
  cancelSale: "Cancelamento de venda",
  releaseSale: "Liberação de números",
  addTask: "Tarefa adicionada",
  updateTask: "Tarefa alterada",
  addScheduleItem: "Programação: item adicionado",
  removeScheduleItem: "Programação: item removido",
  addSupplier: "Fornecedor adicionado",
  updateSupplier: "Fornecedor alterado",
  addAttendee: "Participante adicionado",
  setAttendance: "Presença registrada",
  addSpeaker: "Palestrante adicionado",
  removeSpeaker: "Palestrante removido",
  setCertificateStatus: "Situação dos certificados",
  linkDocument: "Documento vinculado",
  addFiles: "Arquivos adicionados",
  attachReceipt: "Comprovante anexado",
  createRole: "Cargo criado",
  updateRole: "Cargo alterado",
  createDepartment: "Departamento criado",
  updateDepartment: "Departamento alterado",
  updateMember: "Integrante alterado",
  inviteMember: "Convite enviado",
  renewInvitation: "Convite renovado",
  revokeInvitation: "Convite revogado",
  acceptInvitation: "Convite aceito",
  signIn: "Início de sessão",
  updateInstitution: "Dados institucionais alterados",
  setModuleEnabled: "Módulo ativado ou desativado",
  createDocumentCategory: "Categoria de documento criada",
  renameDocumentCategory: "Categoria de documento renomeada",
  deleteDocumentCategory: "Categoria de documento apagada",
  createFolder: "Pasta de documentos criada",
  renameFolder: "Pasta de documentos renomeada",
  deleteFolder: "Pasta de documentos apagada",
  createFinanceCategory: "Categoria financeira criada",
  renameFinanceCategory: "Categoria financeira renomeada",
  createMember: "Integrante cadastrado",
  deleteMember: "Integrante removido",
  supportUpdateAccount: "Conta ajustada pelo suporte",
  updateMyPhoto: "Foto do perfil alterada",
  remove: "Exclusão",
  removeItem: "Item removido",
  setActionDone: "Encaminhamento concluído",
  recordExport: "Exportação",
  saveAthlete: "Atleta salvo",
  saveCompetition: "Competição salva",
  saveLineup: "Escalação salva",
  saveMatch: "Jogo salvo",
  saveTraining: "Treino salvo",
  deleteAuditLogs: "Registros de auditoria apagados",
  deleteLogs: "Registros de auditoria apagados",
  removeUnlinkedAccount: "Conta sem vínculo removida",
  invitationLink: "Link de convite gerado",
  startViewAs: "Início do “ver como”",
  stopViewAs: "Fim do “ver como”",
  connectDrive: "Google Drive conectado",
  sessionStarted: "Início de sessão",
  // Demonstração (históricos dos registros)
  created: "Criação",
  updated: "Edição",
  status: "Mudança de situação",
  shared: "Compartilhamento",
  archived: "Arquivamento",
  restored: "Restauração",
  sale: "Venda",
  payment: "Pagamento",
  cancelled: "Cancelamento",
  released: "Liberação",
  closed: "Encerramento",
  reopened: "Reabertura",
  version: "Nova versão",
  duplicated: "Duplicação",
  attachment: "Anexo",
};

export function actionLabel(action: string) {
  const verb = action.includes(".") ? action.slice(action.indexOf(".") + 1) : action;
  if (ACTION_LABELS[verb]) return ACTION_LABELS[verb];
  // Operação nova sem nome cadastrado: separa as palavras em vez de mostrar o código.
  const words = verb.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
