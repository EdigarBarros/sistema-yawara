/**
 * Envio de vários arquivos de uma vez na aba Documentos: cada arquivo vira um
 * documento próprio, com as mesmas configurações (categoria, pasta,
 * departamento, situação e público). Regras puras, sem dependência de tela.
 */

/** Limites do nome do documento (os mesmos do servidor: functions/src/modules/documents.ts). */
export const DOCUMENT_NAME_MIN = 3;
export const DOCUMENT_NAME_MAX = 200;

/** Quantos arquivos cabem num mesmo envio (evita lotes que travariam o navegador). */
export const BATCH_MAX_FILES = 50;

/**
 * Nome do documento a partir do nome do arquivo: sem a extensão, sem espaços
 * repetidos e dentro dos limites do servidor. Nomes curtos demais ("a.pdf")
 * mantêm a extensão; se ainda assim ficarem curtos, ganham o prefixo "Documento".
 */
export function documentNameFromFile(fileName: string): string {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const full = clean(fileName ?? "");
  const base = clean(full.replace(/\.[^.\s]{1,8}$/, ""));
  let name = base.length >= DOCUMENT_NAME_MIN ? base : full;
  if (name.length < DOCUMENT_NAME_MIN) name = clean(`Documento ${name}`);
  return name.slice(0, DOCUMENT_NAME_MAX).trim();
}

/** Identidade de um arquivo escolhido (para não enviar o mesmo arquivo duas vezes no mesmo lote). */
export function fileKey(file: { name: string; size: number; lastModified?: number }): string {
  return `${file.name}:${file.size}:${file.lastModified ?? 0}`;
}

/**
 * Junta os arquivos novos aos já escolhidos, sem repetir e sem passar do limite.
 * Devolve também quantos ficaram de fora por repetição ou por limite.
 */
export function mergeBatchFiles<T extends { name: string; size: number; lastModified?: number }>(
  current: T[],
  incoming: T[],
  max = BATCH_MAX_FILES,
): { files: T[]; duplicates: number; overLimit: number } {
  const seen = new Set(current.map(fileKey));
  const files = [...current];
  let duplicates = 0;
  let overLimit = 0;
  for (const file of incoming) {
    const key = fileKey(file);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    if (files.length >= max) {
      overLimit++;
      continue;
    }
    seen.add(key);
    files.push(file);
  }
  return { files, duplicates, overLimit };
}
