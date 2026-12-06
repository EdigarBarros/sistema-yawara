/**
 * Pastas de documentos e exclusão de categorias (modo demonstração, com as
 * mesmas regras do servidor em functions/src/modules/documents.ts e system.ts).
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Audience } from "@/types";
import { buildSeed } from "@/data/demo/seed";
import { DEP, USR } from "@/data/demo/organization";
import { DOC, DOC_CAT, DOC_FOLDER } from "@/data/demo/documents";
import { folderLabel, folderOptions, folderSubtree, MAX_FOLDER_DEPTH } from "@/lib/document-folders";
import { getDB, setDBForTests } from "@/services/local/db";
import { disableLatencyForTests, setActorForTests } from "@/services/local/context";
import { localDocuments as documents } from "@/services/local/documents";
import { localSettings as settings } from "@/services/local/system";

disableLatencyForTests();

const ALL: Audience = { scope: "all", roleIds: [], userIds: [] };

beforeEach(() => {
  setDBForTests(buildSeed(new Date("2026-10-14T15:00:00-03:00")));
});

describe("pastas de documentos", () => {
  it("cria pasta e subpasta dentro de Contratos e coloca um documento nela", async () => {
    setActorForTests(USR.caio);
    const pasta = await documents.createFolder({ name: "  Patrocínios   2026 ", categoryId: DOC_CAT.contratos });
    expect(pasta).toMatchObject({ name: "Patrocínios 2026", categoryId: DOC_CAT.contratos, parentId: null, createdBy: USR.caio });
    const sub = await documents.createFolder({ name: "Assinados", categoryId: DOC_CAT.contratos, parentId: pasta.id });

    const doc = await documents.create(
      { name: "Contrato com patrocinador", description: "", categoryId: DOC_CAT.contratos, folderId: sub.id, departmentId: DEP.financeiro, access: ALL, status: "draft" },
      null,
    );
    expect(doc.folderId).toBe(sub.id);
    const folders = await documents.listFolders();
    expect(folderLabel(folders, sub.id)).toBe("Patrocínios 2026 / Assinados");
    expect(folderSubtree(folders, pasta.id)).toEqual(new Set([pasta.id, sub.id]));
    expect(folderOptions(folders, DOC_CAT.contratos).map((o) => o.label)).toContain("Patrocínios 2026 / Assinados");
  });

  it("recusa nome repetido no mesmo lugar, pasta de outra categoria e profundidade demais", async () => {
    setActorForTests(USR.caio);
    await expect(documents.createFolder({ name: "locação de espaços", categoryId: DOC_CAT.contratos })).rejects.toMatchObject({ code: "conflict" });
    // Mesmo nome dentro de outra pasta é permitido.
    await expect(documents.createFolder({ name: "Locação de espaços", categoryId: DOC_CAT.contratos, parentId: DOC_FOLDER.parcerias })).resolves.toBeTruthy();
    await expect(documents.createFolder({ name: "Errada", categoryId: DOC_CAT.atas, parentId: DOC_FOLDER.parcerias })).rejects.toMatchObject({ code: "invalid" });
    await expect(
      documents.create({ name: "Doc fora do lugar", description: "", categoryId: DOC_CAT.atas, folderId: DOC_FOLDER.parcerias, departmentId: DEP.financeiro, access: ALL, status: "draft" }, null),
    ).rejects.toMatchObject({ code: "invalid" });

    let parent: string | null = null;
    for (let i = 1; i <= MAX_FOLDER_DEPTH; i++) parent = (await documents.createFolder({ name: `Nível ${i}`, categoryId: DOC_CAT.outros, parentId: parent })).id;
    await expect(documents.createFolder({ name: "Fundo demais", categoryId: DOC_CAT.outros, parentId: parent })).rejects.toMatchObject({ code: "invalid" });
  });

  it("perfil sem documents.create não cria pasta; só quem criou (ou admin) renomeia e apaga", async () => {
    setActorForTests(USR.pedro);
    await expect(documents.createFolder({ name: "Minha pasta", categoryId: DOC_CAT.contratos })).rejects.toMatchObject({ code: "forbidden" });

    setActorForTests(USR.caio);
    await expect(documents.renameFolder(DOC_FOLDER.locacoes, "Outro nome")).rejects.toMatchObject({ code: "forbidden" });
    expect((await documents.renameFolder(DOC_FOLDER.parcerias, "Parcerias")).name).toBe("Parcerias");

    // Helena tem documents.admin.
    setActorForTests(USR.helena);
    expect((await documents.renameFolder(DOC_FOLDER.locacoes, "Locações")).name).toBe("Locações");
  });

  it("só apaga pasta vazia: com subpasta ou documento (mesmo arquivado) é recusado", async () => {
    setActorForTests(USR.bruno);
    await expect(documents.deleteFolder(DOC_FOLDER.locacoes)).rejects.toMatchObject({ code: "conflict" }); // tem subpasta
    await expect(documents.deleteFolder(DOC_FOLDER.calourada)).rejects.toMatchObject({ code: "conflict" }); // tem o contrato
    await documents.archive(DOC.contratoEspaco);
    await expect(documents.deleteFolder(DOC_FOLDER.calourada)).rejects.toMatchObject({ code: "conflict" }); // arquivado conta

    await documents.restore(DOC.contratoEspaco);
    const moved = await documents.update(DOC.contratoEspaco, { folderId: DOC_FOLDER.locacoes });
    expect(moved.folderId).toBe(DOC_FOLDER.locacoes);
    expect(moved.history.at(-1)?.summary).toBe("Documento movido para: Locação de espaços");
    await documents.deleteFolder(DOC_FOLDER.calourada);
    expect(getDB().documentFolders.some((f) => f.id === DOC_FOLDER.calourada)).toBe(false);
  });

  it("mudar a categoria sem informar pasta leva o documento para a raiz da nova categoria", async () => {
    setActorForTests(USR.bruno);
    const d = await documents.update(DOC.contratoEspaco, { categoryId: DOC_CAT.administrativos });
    expect(d.categoryId).toBe(DOC_CAT.administrativos);
    expect(d.folderId).toBeNull();
  });
});

describe("apagar categoria de documentos", () => {
  it("recusa categoria com documentos; apaga categoria vazia junto com as pastas vazias dela", async () => {
    setActorForTests(USR.rebeca);
    await expect(settings.deleteDocumentCategory(DOC_CAT.contratos)).rejects.toMatchObject({ code: "conflict" });

    const cat = await settings.createDocumentCategory("Rascunhos antigos");
    const folder = await documents.createFolder({ name: "2024", categoryId: cat.id });
    await settings.deleteDocumentCategory(cat.id);
    expect(getDB().documentCategories.some((c) => c.id === cat.id)).toBe(false);
    expect(getDB().documentFolders.some((f) => f.id === folder.id)).toBe(false);
  });

  it("perfil sem settings.edit não apaga categorias", async () => {
    setActorForTests(USR.rebeca);
    const cat = await settings.createDocumentCategory("Categoria vazia");
    setActorForTests(USR.caio);
    await expect(settings.deleteDocumentCategory(cat.id)).rejects.toMatchObject({ code: "forbidden" });
  });
});
