import type { Audience, FileRef, HistoryEntry, ID, ISODateTime } from "./common";

export interface DocumentCategory {
  id: ID;
  name: string;
  description?: string;
}

/**
 * Pasta dentro de uma categoria (ex.: Contratos → Patrocínios). Pode ter
 * subpastas (`parentId`). Serve só para organizar: quem vê cada documento
 * continua sendo definido pelo compartilhamento do próprio documento.
 */
export interface DocumentFolder {
  id: ID;
  name: string;
  categoryId: ID;
  /** Pasta-mãe; ausente/`null` = pasta na raiz da categoria. */
  parentId?: ID | null;
  createdBy: ID;
  createdAt: ISODateTime;
  updatedAt?: ISODateTime;
}

export type DocumentStatus = "current" | "draft" | "archived";

export interface DocumentVersion {
  version: number;
  /** `null` nos exemplos demonstrativos que não têm arquivo anexado. */
  file: FileRef | null;
  uploadedBy: ID;
  uploadedAt: ISODateTime;
  note?: string;
}

export interface DocumentLinks {
  eventId?: ID;
  meetingId?: ID;
  projectId?: ID;
}

export interface InstitutionalDocument {
  id: ID;
  name: string;
  description: string;
  categoryId: ID;
  /** Pasta dentro da categoria; ausente/`null` = raiz da categoria. */
  folderId?: ID | null;
  departmentId: ID;
  access: Audience;
  status: DocumentStatus;
  /** Versões em ordem crescente. A última é a vigente; as anteriores nunca são apagadas. */
  versions: DocumentVersion[];
  links: DocumentLinks;
  /** Registro de exemplo criado pela demonstração (não é documento oficial). */
  sample: boolean;
  createdBy: ID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  history: HistoryEntry[];
}

/* --------------------- compartilhamento de pasta por link --------------------- */

export type FolderShareStatus = "active" | "expired" | "revoked";

/**
 * Link de compartilhamento de uma pasta (visto por quem criou o link ou por
 * quem administra Documentos). Quem abre o link vê e baixa, sem login, os
 * documentos da pasta e das subpastas que QUEM CRIOU o link pode ver.
 */
export interface FolderShare {
  id: ID;
  folderId: ID;
  /** Para quem/por que (ex.: "Diretora de Eventos"). */
  label: string;
  /** Parte secreta do endereço (`/compartilhado/<token>`). */
  token: string;
  createdBy: ID;
  createdByName: string;
  createdAt: ISODateTime;
  /** `null` = sem prazo. */
  expiresAt: ISODateTime | null;
  revokedAt: ISODateTime | null;
  status: FolderShareStatus;
  /** Quantas vezes o link foi aberto e quando foi a última. */
  opens: number;
  lastOpenedAt: ISODateTime | null;
}

/** Arquivo de um documento como aparece na página pública (sem caminhos internos). */
export interface SharedFileInfo {
  name: string;
  size: number;
  mimeType: string;
  /** Só para arquivos guardados como link externo. */
  url?: string;
}

export interface SharedDocumentItem {
  id: ID;
  name: string;
  description: string;
  updatedAt: ISODateTime;
  file: SharedFileInfo;
}

/** Conteúdo de uma pasta aberta pelo link público. */
export interface SharedFolderView {
  label: string;
  sharedBy: string;
  expiresAt: ISODateTime | null;
  /** Caminho da pasta compartilhada até a pasta aberta (a primeira é a pasta do link). */
  path: { id: ID; name: string }[];
  subfolders: { id: ID; name: string }[];
  documents: SharedDocumentItem[];
}
