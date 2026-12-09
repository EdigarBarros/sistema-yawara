/**
 * Compartilhamento de pasta por link: criação, página pública sem login,
 * leitura do arquivo pelo servidor, limites de pasta e de visibilidade,
 * prazo e desativação. Dados fictícios, criados só para o teste.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import type { FolderShare, InstitutionalDocument, SharedFolderView } from "@/types";
import { FILE_CHUNK_BYTES, SHARED_READ_BYTES } from "../src/core/files";
import { documentSharesActions } from "../src/modules/document-shares";
import { documentsActions } from "../src/modules/documents";
import { systemActions } from "../src/modules/system";
import { auditFor, caller, db, expectCode, resetEmulators, seedPeople, seedStructure } from "./helpers";

const documents = caller("documents", { ...documentsActions, ...documentSharesActions });
const system = caller("system", systemActions);

const ALL = { scope: "all", roleIds: [], userIds: [] };
const SECRETARIA = { scope: "department", departmentId: "secretaria", roleIds: [], userIds: [] };
const EVENTOS = { scope: "department", departmentId: "eventos", roleIds: [], userIds: [] };

function pdf(size: number) {
  const head = Buffer.from("%PDF-1.4\n% documento ficticio de teste\n");
  const body = Buffer.alloc(size - head.length);
  for (let i = 0; i < body.length; i++) body[i] = 0x41 + (i % 26);
  return Buffer.concat([head, body]);
}

async function upload(uid: string, content: Buffer) {
  const t = await system<{ uploadId: string }>("prepareUpload", uid, { purpose: "document", fileName: "contrato.pdf", size: content.length, contentType: "application/pdf" });
  for (let i = 0; i * FILE_CHUNK_BYTES < content.length; i++) {
    await system("uploadChunk", uid, { uploadId: t.uploadId, index: i, data: content.subarray(i * FILE_CHUNK_BYTES, (i + 1) * FILE_CHUNK_BYTES).toString("base64") });
  }
  return t.uploadId;
}

async function createDoc(uid: string, input: Record<string, unknown>, content?: Buffer) {
  return documents<InstitutionalDocument>("create", uid, {
    input: { description: "", categoryId: "contratos", status: "current", ...input },
    uploadId: content ? await upload(uid, content) : null,
  });
}

async function readAll(token: string, documentId: string) {
  const parts: Buffer[] = [];
  let size = 1;
  for (let index = 0; Buffer.concat(parts).length < size; index++) {
    const r = await documents<{ data: string; size: number }>("readShareFile", undefined, { token, documentId, index });
    size = r.size;
    parts.push(Buffer.from(r.data, "base64"));
  }
  return Buffer.concat(parts);
}

let previous: string | undefined;
beforeAll(() => {
  previous = process.env.FILE_STORAGE;
  process.env.FILE_STORAGE = "database";
});
afterAll(() => {
  if (previous === undefined) delete process.env.FILE_STORAGE;
  else process.env.FILE_STORAGE = previous;
});
beforeEach(async () => {
  await resetEmulators();
  await seedStructure();
  await seedPeople();
});

async function scenario() {
  // Quem compartilha é a diretoria de Eventos (sem documents.admin): o link só mostra o que ela vê.
  const pasta = await documents<{ id: string }>("createFolder", "evt", { name: "Eventos 2027", categoryId: "contratos" });
  const sub = await documents<{ id: string }>("createFolder", "evt", { name: "Calourada", categoryId: "contratos", parentId: pasta.id });
  const fora = await documents<{ id: string }>("createFolder", "evt", { name: "Financeiro interno", categoryId: "contratos" });
  const content = pdf(SHARED_READ_BYTES + 700_000);
  const visivel = await createDoc("evt", { name: "Contrato do espaço", folderId: pasta.id, departmentId: "eventos", access: EVENTOS }, content);
  const naSub = await createDoc("evt", { name: "Lista da calourada", folderId: sub.id, departmentId: "eventos", access: ALL }, pdf(2000));
  await createDoc("evt", { name: "Sem arquivo", folderId: pasta.id, departmentId: "eventos", access: ALL });
  const arquivado = await createDoc("evt", { name: "Arquivado", folderId: pasta.id, departmentId: "eventos", access: ALL }, pdf(1500));
  await documents("archive", "evt", { id: arquivado.id });
  // Documento na mesma pasta, mas que quem cria o link não pode ver.
  const deOutro = await createDoc("sec", { name: "Só da secretaria", folderId: pasta.id, departmentId: "secretaria", access: SECRETARIA }, pdf(1500));
  const deFora = await createDoc("evt", { name: "Fora da pasta", folderId: fora.id, departmentId: "eventos", access: ALL }, pdf(1500));
  return { pasta, sub, fora, content, visivel, naSub, arquivado, deOutro, deFora };
}

describe("compartilhar pasta por link", () => {
  it("cria o link, abre sem login só com o que quem criou pode ver, e o arquivo baixado é idêntico", async () => {
    const s = await scenario();
    await expectCode(documents("createShare", "ass", { folderId: s.pasta.id, expiresInDays: 7 }), "forbidden");
    const share = await documents<FolderShare>("createShare", "evt", { folderId: s.pasta.id, label: "Diretora de Eventos", expiresInDays: 7 });
    expect(share.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(share).toMatchObject({ folderId: s.pasta.id, label: "Diretora de Eventos", status: "active", createdBy: "evt", opens: 0 });
    expect(Date.parse(share.expiresAt!) - Date.parse(share.createdAt)).toBe(7 * 86_400_000);
    expect((await auditFor(share.id)).map((a) => a.action)).toContain("documents.createShare");

    const view = await documents<SharedFolderView>("openShare", undefined, { token: share.token });
    expect(view.path.map((p) => p.name)).toEqual(["Eventos 2027"]);
    expect(view.subfolders.map((f) => f.name)).toEqual(["Calourada"]);
    expect(view.documents.map((d) => d.name)).toEqual(["Contrato do espaço"]);
    expect(view.documents[0].file).toEqual({ name: "contrato.pdf", size: s.content.length, mimeType: "application/pdf" });
    expect(view.sharedBy).toBe("Eventos Teste");

    const inner = await documents<SharedFolderView>("openShare", undefined, { token: share.token, folderId: s.sub.id });
    expect(inner.path.map((p) => p.name)).toEqual(["Eventos 2027", "Calourada"]);
    expect(inner.documents.map((d) => d.name)).toEqual(["Lista da calourada"]);

    expect((await readAll(share.token, s.visivel.id)).equals(s.content)).toBe(true);
    expect((await readAll(share.token, s.naSub.id)).length).toBe(2000);

    const listed = await documents<FolderShare[]>("listShares", "evt", { folderId: s.pasta.id });
    expect((await documents<FolderShare[]>("listShares", "fin", { folderId: s.pasta.id })).length).toBe(0);
    expect((await documents<FolderShare[]>("listShares", "sec", { folderId: s.pasta.id })).length).toBe(1);
    expect(listed.map((x) => x.id)).toEqual([share.id]);
    expect(listed[0].opens).toBe(1);
  });

  it("nunca mostra outra pasta, documento arquivado ou documento que quem criou não vê", async () => {
    const s = await scenario();
    const { token } = await documents<FolderShare>("createShare", "evt", { folderId: s.sub.id, expiresInDays: null });
    // A pasta-mãe e uma pasta vizinha não fazem parte do link.
    await expectCode(documents("openShare", undefined, { token, folderId: s.pasta.id }), "not_found");
    await expectCode(documents("openShare", undefined, { token, folderId: s.fora.id }), "not_found");
    for (const doc of [s.visivel, s.deFora, s.deOutro, s.arquivado]) {
      await expectCode(documents("readShareFile", undefined, { token, documentId: doc.id, index: 0 }), "not_found");
    }
    const parent = await documents<FolderShare>("createShare", "evt", { folderId: s.pasta.id, expiresInDays: 1 });
    for (const doc of [s.deFora, s.deOutro, s.arquivado]) {
      await expectCode(documents("readShareFile", undefined, { token: parent.token, documentId: doc.id, index: 0 }), "not_found");
    }
  });

  it("desativado, expirado, conta de quem criou desativada ou token errado: o link para de funcionar", async () => {
    const s = await scenario();
    const share = await documents<FolderShare>("createShare", "evt", { folderId: s.pasta.id, expiresInDays: 30 });
    await expectCode(documents("openShare", undefined, { token: share.token.slice(0, -2) + "zz" }), "not_found");
    await expectCode(documents("openShare", undefined, { token: "curto" }), "invalid");

    // Prazo vencido.
    await db.doc(`folderShares/${share.id}`).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
    await expectCode(documents("openShare", undefined, { token: share.token }), "not_found");
    await db.doc(`folderShares/${share.id}`).update({ expiresAt: null });
    await documents("openShare", undefined, { token: share.token });

    // Conta de quem criou desativada.
    await db.doc("members/evt").update({ status: "inactive" });
    await expectCode(documents("openShare", undefined, { token: share.token }), "not_found");
    await db.doc("members/evt").update({ status: "active" });

    // Só quem criou (ou documents.admin) desativa.
    await expectCode(documents("revokeShare", "fin", { id: share.id }), "forbidden");
    const revoked = await documents<FolderShare>("revokeShare", "evt", { id: share.id });
    expect(revoked.status).toBe("revoked");
    await expectCode(documents("openShare", undefined, { token: share.token }), "not_found");
    await expectCode(documents("readShareFile", undefined, { token: share.token, documentId: s.visivel.id, index: 0 }), "not_found");
  });
});
