/**
 * Copia os arquivos do PDF.js usados pela pré-visualização própria da Central
 * (leitor de PDF em segundo plano, fontes, mapas de caracteres e decodificadores
 * de imagem) para public/pdfjs. Roda antes de `dev` e `build`; a pasta não é versionada.
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const root = dirname(require.resolve("pdfjs-dist/package.json"));
const out = join(process.cwd(), "public", "pdfjs");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "legacy", "build", "pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) cpSync(join(root, dir), join(out, dir), { recursive: true });
console.log("PDF.js copiado para public/pdfjs");
