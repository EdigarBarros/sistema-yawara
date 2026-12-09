/**
 * Pré-visualização própria da Central: decide como cada arquivo é mostrado,
 * sem depender do visualizador do navegador (que falha em celulares e em
 * alguns PDFs).
 */
import type { FileRef } from "@/types";

export type PreviewKind = "pdf" | "image" | "video" | "audio" | "docx" | "sheet" | "slides" | "odt" | "csv" | "text" | "none";

const EXT_KIND: Record<string, PreviewKind> = {
  pdf: "pdf",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  mp4: "video",
  mov: "video",
  webm: "video",
  m4v: "video",
  mp3: "audio",
  m4a: "audio",
  wav: "audio",
  ogg: "audio",
  oga: "audio",
  docx: "docx",
  xlsx: "sheet",
  ods: "sheet",
  pptx: "slides",
  odp: "slides",
  odt: "odt",
  csv: "csv",
  txt: "text",
};

const MIME_KIND: Record<string, PreviewKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "sheet",
  "application/vnd.oasis.opendocument.spreadsheet": "sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "slides",
  "application/vnd.oasis.opendocument.presentation": "slides",
  "application/vnd.oasis.opendocument.text": "odt",
  "text/csv": "csv",
};

/** Como o arquivo é pré-visualizado (pelo tipo conferido pelo servidor; a extensão é o reserva). */
export function previewKind(file: Pick<FileRef, "name" | "mimeType"> | null | undefined): PreviewKind {
  if (!file) return "none";
  const mime = (file.mimeType ?? "").toLowerCase();
  if (MIME_KIND[mime]) return MIME_KIND[mime];
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("text/") && mime !== "text/uri-list") return "text";
  const ext = file.name?.match(/\.([A-Za-z0-9]{1,8})$/)?.[1]?.toLowerCase();
  return (ext && EXT_KIND[ext]) || "none";
}

/** A Central consegue mostrar este arquivo por conta própria? */
export function canPreview(file: Pick<FileRef, "name" | "mimeType"> | null | undefined) {
  return previewKind(file) !== "none";
}

/**
 * Até este tamanho a pré-visualização carrega sozinha ao abrir a página.
 * Acima disso (vídeos grandes, por exemplo), só com um toque, para não gastar
 * a internet de quem só queria ver os dados do registro.
 */
export const AUTO_PREVIEW_BYTES = 30 * 1024 * 1024;

/**
 * Link externo que dá para embutir na página: Google Drive/Docs/Planilhas/
 * Apresentações e YouTube. Devolve null para os demais (que só abrem em nova aba).
 */
export function embedUrlForLink(value: string | null | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^www\./, "");
  if (host === "drive.google.com") {
    const id = url.pathname.match(/\/file\/d\/([\w-]{10,})/)?.[1] ?? (url.pathname === "/open" || url.pathname === "/uc" ? url.searchParams.get("id") : null);
    return id && /^[\w-]{10,}$/.test(id) ? `https://drive.google.com/file/d/${id}/preview` : null;
  }
  if (host === "docs.google.com") {
    const m = url.pathname.match(/^\/(document|spreadsheets|presentation)\/d\/([\w-]{10,})/);
    return m ? `https://docs.google.com/${m[1]}/d/${m[2]}/preview` : null;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
    const id = host === "youtu.be" ? url.pathname.slice(1) : url.pathname.startsWith("/shorts/") ? url.pathname.split("/")[2] : url.searchParams.get("v");
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  return null;
}

/** Lê um CSV (vírgula ou ponto e vírgula, com aspas) em linhas e colunas. */
export function parseCsv(text: string, maxRows = 1000): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.slice(0, clean.indexOf("\n") >= 0 ? clean.indexOf("\n") : undefined);
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length >= maxRows) return rows;
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
