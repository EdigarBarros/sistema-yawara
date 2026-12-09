/**
 * COMPARTILHAMENTO DE PASTA POR LINK
 * ---------------------------------------------------------------------------
 * Quem pode adicionar documentos (documents.create) gera um link para uma pasta
 * da aba Documentos. Quem recebe o link abre `/compartilhado/<token>` sem login
 * e só vê e baixa os documentos da pasta e das subpastas dela.
 *
 * Segurança:
 *  - Token aleatório de 32 bytes (256 bits, base64url): impossível de adivinhar.
 *    Fica em `folderShares/{id}`, coleção que só o servidor lê (as regras do
 *    Firestore negam tudo ao navegador), para quem criou poder copiar o link de novo.
 *  - O link nunca dá mais acesso do que quem o criou tem: a cada abertura o
 *    servidor carrega a conta de quem criou (precisa estar ativa, com cargo
 *    ativo) e mostra só os documentos que essa pessoa pode ver
 *    (`canSeeDocument`). Mudou o público de um documento ou a conta foi
 *    desativada, o link deixa de mostrar na hora.
 *  - Só a pasta do link e as subpastas dela: a pasta pedida precisa ter a pasta
 *    do link na cadeia de pastas-mãe. Documentos arquivados não aparecem; só a
 *    versão vigente (a última) pode ser baixada.
 *  - Somente leitura. O link pode ter prazo (1, 7 ou 30 dias) e ser desativado
 *    a qualquer momento por quem criou ou por quem administra Documentos.
 *  - Módulo Documentos desativado = nenhum link funciona.
 */
import { randomBytes } from "node:crypto";
import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";
import { z } from "zod";
import { MAX_FOLDER_DEPTH } from "@/lib/document-folders";
import { canSeeDocument } from "@/lib/policies";
import type { FileRef, FolderShare, FolderShareStatus, InstitutionalDocument, SharedDocumentItem, SharedFolderView } from "@/types";
import { db, FieldValue, Timestamp } from "../core/admin";
import { requireModuleEnabled, requirePermission, type Actor } from "../core/actor";
import { auditInTx } from "../core/audit";
import { loadActorOutsideTx, mutation, query, type RunContext } from "../core/dispatch";
import { AppError, fail } from "../core/errors";
import { LINK_MIME, readStoredRange, SHARED_READ_BYTES } from "../core/files";
import { requireDoc } from "../core/records";
import { documentFromSnap, folderFromSnap } from "./documents";

const COLLECTION = "folderShares";

const id = z.string({ error: "Identificador inválido." }).regex(/^[A-Za-z0-9_-]{1,128}$/, "Identificador inválido.");
const INVALID_LINK = "Este link de compartilhamento não é válido. Confira se ele foi copiado inteiro.";
const tokenSchema = z.string({ error: INVALID_LINK }).trim().regex(/^[A-Za-z0-9_-]{40,64}$/, INVALID_LINK);

const createSchema = z.strictObject({
  folderId: id,
  label: z.string().trim().max(80, "Use no máximo 80 caracteres.").optional().default(""),
  expiresInDays: z.union([z.literal(1), z.literal(7), z.literal(30), z.null()]),
});

export function newShareToken() {
  return randomBytes(32).toString("base64url");
}

function isoOf(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return typeof value === "string" ? value : null;
}

export function shareStatus(data: DocumentData, now = Date.now()): FolderShareStatus {
  if (data.revokedAt) return "revoked";
  const expires = data.expiresAt instanceof Timestamp ? data.expiresAt.toMillis() : null;
  return expires !== null && expires <= now ? "expired" : "active";
}

function shareFromSnap(snap: DocumentSnapshot): FolderShare {
  const d = snap.data()!;
  return {
    id: snap.id,
    folderId: d.folderId,
    label: d.label ?? "",
    token: d.token,
    createdBy: d.createdBy,
    createdByName: d.createdByName ?? "",
    createdAt: d.createdAt,
    expiresAt: isoOf(d.expiresAt),
    revokedAt: isoOf(d.revokedAt),
    status: shareStatus(d),
    opens: Number(d.opens ?? 0),
    lastOpenedAt: isoOf(d.lastOpenedAt),
  };
}

function canManageShare(actor: Actor, share: { createdBy: string }) {
  return share.createdBy === actor.uid || actor.can("documents.admin");
}

function auditShare(tx: FirebaseFirestore.Transaction, actor: Actor, ctx: RunContext, action: string, shareId: string, summary: string, details: Record<string, string | number | boolean | null>) {
  auditInTx(
    tx,
    { uid: actor.uid, name: actor.name },
    { action: `documents.${action}`, module: "documents", resourceType: "folderShare", resourceId: shareId, summary, details },
    ctx.requestId,
    ctx.now,
  );
}

/* ------------------------------ link público ------------------------------ */

/** Erro do link público (mesma mensagem para o que não existe e o que a pessoa não pode ver). */
function unavailable(message = "Este link de compartilhamento não está mais disponível. Peça um novo link a quem compartilhou."): never {
  throw new AppError("not_found", message);
}

interface OpenedShare {
  ref: FirebaseFirestore.DocumentReference;
  data: DocumentData;
  owner: Actor;
}

/** Confere o link (existe, ativo, no prazo), o módulo e a conta de quem criou. */
async function openToken(token: string): Promise<OpenedShare> {
  const found = await db.collection(COLLECTION).where("token", "==", token).limit(1).get();
  const snap = found.docs[0];
  if (!snap) unavailable(INVALID_LINK);
  const data = snap.data();
  const status = shareStatus(data);
  if (status === "revoked") unavailable("Este link foi desativado por quem compartilhou. Peça um novo link.");
  if (status === "expired") unavailable("Este link expirou. Peça um novo link a quem compartilhou.");
  const settings = (await db.doc("settings/system").get()).data();
  if (settings?.modules?.documents === false) unavailable("Os documentos da Atlética estão indisponíveis no momento.");
  let owner: Actor;
  try {
    owner = await loadActorOutsideTx(String(data.createdBy));
  } catch {
    unavailable();
  }
  if (!owner.can("documents.view")) unavailable();
  return { ref: snap.ref, data, owner };
}

/**
 * Caminho da pasta do link até `folderId` (inclusive). Recusa qualquer pasta
 * que não esteja dentro da pasta do link.
 */
async function pathWithin(rootId: string, folderId: string) {
  const chain: { id: string; name: string; categoryId: string }[] = [];
  let cursor: string | null = folderId;
  for (let depth = 0; cursor && depth <= MAX_FOLDER_DEPTH + 1; depth++) {
    const snap = await db.doc(`documentFolders/${cursor}`).get();
    if (!snap.exists) unavailable("Esta pasta não existe mais.");
    const folder = folderFromSnap(snap);
    chain.unshift({ id: folder.id, name: folder.name, categoryId: folder.categoryId });
    if (folder.id === rootId) return chain;
    cursor = folder.parentId ?? null;
  }
  unavailable("Esta pasta não faz parte do link compartilhado.");
}

/** Arquivo vigente (última versão) de um documento que o link mostra; null quando não mostra. */
function sharedFile(owner: Actor, doc: InstitutionalDocument): FileRef | null {
  if (doc.status === "archived" || !canSeeDocument(owner.ctx, doc)) return null;
  const file = doc.versions.at(-1)?.file ?? null;
  return file && (file.path || file.url) ? file : null;
}

function presentFile(file: FileRef): SharedDocumentItem["file"] {
  return file.url ? { name: file.name, size: 0, mimeType: LINK_MIME, url: file.url } : { name: file.name, size: file.size, mimeType: file.mimeType };
}

export const documentSharesActions = {
  /** Cria um link para a pasta. Devolve o link completo só para quem o criou. */
  createShare: mutation({
    module: "documents",
    schema: createSchema,
    async run(tx, actor, { folderId, label, expiresInDays }, ctx): Promise<{ id: string }> {
      actor = actor!;
      requirePermission(actor, "documents.create", "Seu perfil não pode compartilhar pastas.");
      await requireModuleEnabled(tx, "documents");
      const folder = folderFromSnap(requireDoc(await tx.get(db.doc(`documentFolders/${folderId}`)), "Pasta"));
      const ref = db.collection(COLLECTION).doc();
      const expiresAt = expiresInDays ? Timestamp.fromMillis(Date.parse(ctx.now) + expiresInDays * 86_400_000) : null;
      tx.create(ref, {
        folderId,
        categoryId: folder.categoryId,
        label,
        token: newShareToken(),
        createdBy: actor.uid,
        createdByName: actor.name,
        createdAt: ctx.now,
        expiresAt,
        revokedAt: null,
        opens: 0,
        lastOpenedAt: null,
      });
      auditShare(tx, actor, ctx, "createShare", ref.id, `Link de compartilhamento criado para a pasta ${folder.name}`, {
        folderId,
        expiresInDays: expiresInDays ?? null,
      });
      return { id: ref.id };
    },
    async present(r, actor) {
      const snap = await db.doc(`${COLLECTION}/${r.id}`).get();
      if (!snap.exists || !actor || !canManageShare(actor, snap.data() as { createdBy: string })) fail("forbidden", "O link foi criado, mas você não pode vê-lo.");
      return shareFromSnap(snap);
    },
  }),

  /** Links da pasta que a pessoa pode gerenciar (os seus; todos para quem administra Documentos). */
  listShares: query({
    module: "documents",
    schema: z.strictObject({ folderId: id }),
    async run(actor, { folderId }): Promise<FolderShare[]> {
      actor = actor!;
      requirePermission(actor, "documents.create", "Seu perfil não pode compartilhar pastas.");
      const snap = await db.collection(COLLECTION).where("folderId", "==", folderId).limit(100).get();
      return snap.docs
        .filter((d) => canManageShare(actor!, d.data() as { createdBy: string }))
        .map(shareFromSnap)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
  }),

  /** Desativa o link na hora (não tem volta: para compartilhar de novo, crie outro link). */
  revokeShare: mutation({
    module: "documents",
    schema: z.strictObject({ id }),
    async run(tx, actor, { id: shareId }, ctx): Promise<{ id: string }> {
      actor = actor!;
      const snap = requireDoc(await tx.get(db.doc(`${COLLECTION}/${shareId}`)), "Link");
      const data = snap.data()!;
      if (!canManageShare(actor, data as { createdBy: string })) fail("forbidden", "Só quem criou o link (ou quem administra Documentos) pode desativá-lo.");
      if (data.revokedAt) return { id: shareId };
      tx.update(snap.ref, { revokedAt: ctx.now, revokedBy: actor.uid });
      auditShare(tx, actor, ctx, "revokeShare", shareId, "Link de compartilhamento de pasta desativado", { folderId: String(data.folderId) });
      return { id: shareId };
    },
    async present(r) {
      return shareFromSnap(await db.doc(`${COLLECTION}/${r.id}`).get());
    },
  }),

  /** Página pública: conteúdo de uma pasta do link (sem login). */
  openShare: query({
    module: "documents",
    public: true,
    schema: z.strictObject({ token: tokenSchema, folderId: id.optional() }),
    async run(_actor, { token, folderId }, ctx): Promise<SharedFolderView> {
      const share = await openToken(token);
      const rootId = String(share.data.folderId);
      const path = await pathWithin(rootId, folderId ?? rootId);
      const current = path.at(-1)!;
      const [folders, docs] = await Promise.all([
        db.collection("documentFolders").where("parentId", "==", current.id).get(),
        db.collection("documents").where("folderId", "==", current.id).get(),
      ]);
      const documents: SharedDocumentItem[] = [];
      for (const snap of docs.docs) {
        const doc = documentFromSnap(snap);
        if (doc.categoryId !== current.categoryId) continue;
        const file = sharedFile(share.owner, doc);
        if (!file) continue;
        documents.push({ id: doc.id, name: doc.name, description: doc.description, updatedAt: doc.updatedAt, file: presentFile(file) });
      }
      if (!folderId) await share.ref.update({ opens: FieldValue.increment(1), lastOpenedAt: ctx.now }).catch(() => undefined);
      return {
        label: share.data.label ?? "",
        sharedBy: share.owner.name,
        expiresAt: isoOf(share.data.expiresAt),
        path: path.map(({ id: fid, name }) => ({ id: fid, name })),
        subfolders: folders.docs
          .map((d) => folderFromSnap(d))
          .filter((f) => f.categoryId === current.categoryId)
          .map((f) => ({ id: f.id, name: f.name }))
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
        documents: documents.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      };
    },
  }),

  /** Página pública: uma parte (até 3 MB) do arquivo vigente de um documento do link. */
  readShareFile: query({
    module: "documents",
    public: true,
    schema: z.strictObject({ token: tokenSchema, documentId: id, index: z.number().int().min(0).max(400) }),
    async run(_actor, { token, documentId, index }) {
      const share = await openToken(token);
      const snap = await db.doc(`documents/${documentId}`).get();
      if (!snap.exists) unavailable("Este documento não está mais disponível neste link.");
      const doc = documentFromSnap(snap);
      const file = sharedFile(share.owner, doc);
      if (!file || !doc.folderId) unavailable("Este documento não está mais disponível neste link.");
      const path = await pathWithin(String(share.data.folderId), doc.folderId);
      if (path.at(-1)!.categoryId !== doc.categoryId) unavailable("Este documento não está mais disponível neste link.");
      if (file.url) return { url: file.url, size: 0, data: "" };
      const start = index * SHARED_READ_BYTES;
      if (start >= file.size) fail("invalid", "Parte do arquivo fora do esperado.");
      const bytes = await readStoredRange(file, start, Math.min(start + SHARED_READ_BYTES, file.size) - 1);
      return { data: bytes.toString("base64"), size: file.size };
    },
  }),
};
