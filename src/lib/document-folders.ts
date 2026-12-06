/**
 * Pastas de documentos: regras compartilhadas pela interface, pelo serviço de
 * demonstração e pelo servidor.
 */
import type { DocumentFolder, ID } from "@/types";

/** Profundidade máxima (pasta → subpasta → …). */
export const MAX_FOLDER_DEPTH = 5;
export const FOLDER_NAME_MIN = 2;
export const FOLDER_NAME_MAX = 80;

/** Nome limpo e válido, ou a mensagem de erro. */
export function checkFolderName(raw: string): { name: string } | { error: string } {
  const name = (raw ?? "").trim().replace(/\s+/g, " ");
  if (name.length < FOLDER_NAME_MIN) return { error: `Informe um nome de pasta com pelo menos ${FOLDER_NAME_MIN} caracteres.` };
  if (name.length > FOLDER_NAME_MAX) return { error: `O nome da pasta pode ter no máximo ${FOLDER_NAME_MAX} caracteres.` };
  return { name };
}

/** Já existe pasta com o mesmo nome no mesmo lugar (mesma categoria e mesma pasta-mãe)? */
export function folderNameTaken(folders: DocumentFolder[], categoryId: ID, parentId: ID | null | undefined, name: string, exceptId?: ID) {
  const key = name.toLocaleLowerCase("pt-BR");
  return folders.some((f) => f.id !== exceptId && f.categoryId === categoryId && (f.parentId ?? null) === (parentId ?? null) && f.name.toLocaleLowerCase("pt-BR") === key);
}

/** Caminho da raiz até a pasta (inclusive). Para em ciclos ou pastas ausentes. */
export function folderPath(folders: DocumentFolder[], id: ID | null | undefined): DocumentFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: DocumentFolder[] = [];
  const seen = new Set<ID>();
  let current = id ? byId.get(id) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

/** Ids da pasta e de todas as subpastas dela. */
export function folderSubtree(folders: DocumentFolder[], id: ID): Set<ID> {
  const out = new Set<ID>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Rótulo "Pasta / Subpasta" para seletores e listagens. */
export function folderLabel(folders: DocumentFolder[], id: ID | null | undefined) {
  return folderPath(folders, id)
    .map((f) => f.name)
    .join(" / ");
}

/** Pastas de uma categoria em ordem de árvore, com o rótulo do caminho completo (para `<select>`). */
export function folderOptions(folders: DocumentFolder[], categoryId: ID) {
  const inCat = folders.filter((f) => f.categoryId === categoryId);
  const out: { id: ID; label: string }[] = [];
  const walk = (parentId: ID | null, prefix: string, depth: number) => {
    if (depth > MAX_FOLDER_DEPTH) return;
    inCat
      .filter((f) => (f.parentId ?? null) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .forEach((f) => {
        const label = prefix ? `${prefix} / ${f.name}` : f.name;
        out.push({ id: f.id, label });
        walk(f.id, label, depth + 1);
      });
  };
  walk(null, "", 1);
  return out;
}
