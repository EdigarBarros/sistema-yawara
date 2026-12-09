/**
 * Leitura dos arquivos do Office/LibreOffice (que são pacotes .zip com XML)
 * para a pré-visualização própria da Central. Roda só no navegador e mostra
 * o conteúdo (texto, tabelas, imagens), não a diagramação exata: para isso
 * existe o botão "Baixar".
 */
import JSZip from "jszip";

export interface SheetPreview {
  name: string;
  rows: string[][];
  /** A planilha tinha mais linhas/colunas do que as mostradas. */
  truncated: boolean;
}

export interface SlidePreview {
  title: string;
  paragraphs: string[];
  /** URLs locais (blob:) das imagens do slide. Revogue com `revokeSlides`. */
  images: string[];
}

export interface TextBlock {
  heading: boolean;
  text: string;
}

const MAX_ROWS = 500;
const MAX_COLS = 40;

function xml(text: string) {
  return new DOMParser().parseFromString(text, "application/xml");
}

function all(node: Document | Element, local: string): Element[] {
  return Array.from(node.getElementsByTagNameNS("*", local));
}

function attr(el: Element, local: string) {
  for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value;
  return null;
}

/** Atributo r:id (referência a outra parte do pacote), diferente do `id` numérico do mesmo elemento. */
function relId(el: Element) {
  for (const a of Array.from(el.attributes)) if (a.localName === "id" && (a.namespaceURI ?? "").includes("relationships")) return a.value;
  return null;
}

async function text(zip: JSZip, path: string) {
  const f = zip.file(path);
  return f ? f.async("string") : null;
}

/** Caminho relativo de um .rels resolvido a partir da pasta da parte. */
function resolvePath(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

async function rels(zip: JSZip, partPath: string) {
  const dir = partPath.split("/").slice(0, -1).join("/");
  const name = partPath.split("/").pop();
  const content = await text(zip, `${dir}/_rels/${name}.rels`);
  const map = new Map<string, { target: string; type: string }>();
  if (!content) return map;
  for (const r of all(xml(content), "Relationship")) {
    const id = r.getAttribute("Id");
    const target = r.getAttribute("Target");
    if (id && target && r.getAttribute("TargetMode") !== "External") map.set(id, { target: resolvePath(partPath, target), type: r.getAttribute("Type") ?? "" });
  }
  return map;
}

/* ------------------------------- planilhas ------------------------------- */

function colIndex(ref: string) {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function excelDate(serial: number, withTime: boolean) {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(serial);
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return withTime && (d.getUTCHours() || d.getUTCMinutes()) ? `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : date;
}

function formatNumber(raw: string) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  return Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 6 });
}

async function readXlsx(zip: JSZip): Promise<SheetPreview[]> {
  const wbPath = "xl/workbook.xml";
  const wb = await text(zip, wbPath);
  if (!wb) throw new Error("Planilha sem conteúdo legível.");
  const wbRels = await rels(zip, wbPath);
  const shared = await text(zip, "xl/sharedStrings.xml");
  const strings = shared ? all(xml(shared), "si").map((si) => all(si, "t").map((t) => t.textContent ?? "").join("")) : [];

  // Estilos de data (para mostrar 15/10/2026 em vez de 46310).
  const dateStyles = new Set<number>();
  const styles = await text(zip, "xl/styles.xml");
  if (styles) {
    const doc = xml(styles);
    const custom = new Map<number, string>();
    for (const f of all(doc, "numFmt")) custom.set(Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? "");
    const cellXfs = all(doc, "cellXfs")[0];
    if (cellXfs) {
      Array.from(cellXfs.children).forEach((xf, i) => {
        const id = Number(xf.getAttribute("numFmtId") ?? 0);
        const code = (custom.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "").toLowerCase();
        if (BUILTIN_DATE_FORMATS.has(id) || (/[dy]/.test(code) && !/[#0]/.test(code))) dateStyles.add(i);
      });
    }
  }

  const sheets: SheetPreview[] = [];
  for (const s of all(xml(wb), "sheet")) {
    const rid = relId(s);
    const target = rid ? wbRels.get(rid)?.target : null;
    const content = target ? await text(zip, target) : null;
    if (!content) continue;
    const rows: string[][] = [];
    let truncated = false;
    for (const row of all(xml(content), "row")) {
      const r = Number(row.getAttribute("r") ?? rows.length + 1) - 1;
      if (r >= MAX_ROWS) {
        truncated = true;
        break;
      }
      const cells: string[] = [];
      for (const c of Array.from(row.children).filter((el) => el.localName === "c")) {
        const col = colIndex(c.getAttribute("r") ?? "");
        if (col >= MAX_COLS) {
          truncated = true;
          continue;
        }
        const type = c.getAttribute("t");
        const v = all(c, "v")[0]?.textContent ?? "";
        let value: string;
        if (type === "s") value = strings[Number(v)] ?? "";
        else if (type === "inlineStr") value = all(c, "t").map((t) => t.textContent ?? "").join("");
        else if (type === "b") value = v === "1" ? "VERDADEIRO" : "FALSO";
        else if (type === "str" || type === "e") value = v;
        else if (v && dateStyles.has(Number(c.getAttribute("s") ?? -1))) value = excelDate(Number(v), Number(v) % 1 !== 0);
        else value = v ? formatNumber(v) : "";
        cells[col] = value;
      }
      rows[r] = Array.from(cells, (x) => x ?? "");
    }
    sheets.push({ name: s.getAttribute("name") ?? `Planilha ${sheets.length + 1}`, rows: trimRows(Array.from(rows, (x) => x ?? [])), truncated });
  }
  return sheets;
}

async function readOds(zip: JSZip): Promise<SheetPreview[]> {
  const content = await text(zip, "content.xml");
  if (!content) throw new Error("Planilha sem conteúdo legível.");
  const sheets: SheetPreview[] = [];
  for (const table of all(xml(content), "table")) {
    const rows: string[][] = [];
    let truncated = false;
    for (const row of all(table, "table-row")) {
      const repeatRows = Math.min(Number(attr(row, "number-rows-repeated") ?? 1), MAX_ROWS);
      const cells: string[] = [];
      for (const cell of Array.from(row.children).filter((el) => el.localName === "table-cell" || el.localName === "covered-table-cell")) {
        const repeat = Math.min(Number(attr(cell, "number-columns-repeated") ?? 1), MAX_COLS);
        const value = all(cell, "p").map((p) => p.textContent ?? "").join("\n");
        for (let i = 0; i < repeat && cells.length < MAX_COLS; i++) cells.push(value);
      }
      for (let i = 0; i < repeatRows; i++) rows.push(cells);
      if (rows.length >= MAX_ROWS) {
        truncated = true;
        break;
      }
    }
    sheets.push({ name: attr(table, "name") ?? `Planilha ${sheets.length + 1}`, rows: trimRows(rows), truncated });
  }
  return sheets;
}

/** Tira linhas e colunas vazias do fim (planilhas costumam "sobrar" muito espaço). */
function trimRows(rows: string[][]) {
  const filled = rows.map((r) => {
    let end = r.length;
    while (end > 0 && !r[end - 1]?.trim()) end--;
    return r.slice(0, end);
  });
  let last = filled.length;
  while (last > 0 && filled[last - 1].length === 0) last--;
  const out = filled.slice(0, last);
  const width = Math.max(0, ...out.map((r) => r.length));
  return out.map((r) => [...r, ...Array(width - r.length).fill("")]);
}

export async function readSpreadsheet(blob: Blob, kind: "xlsx" | "ods"): Promise<SheetPreview[]> {
  const zip = await JSZip.loadAsync(blob);
  return kind === "ods" ? readOds(zip) : readXlsx(zip);
}

/* ------------------------------ apresentações ----------------------------- */

const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml" };

async function imageUrl(zip: JSZip, path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const type = IMAGE_TYPES[ext];
  const f = zip.file(path);
  if (!type || !f) return null;
  return URL.createObjectURL(new Blob([await f.async("arraybuffer")], { type }));
}

function paragraphsOf(node: Element, paraLocal: string, textLocal: string | null) {
  return all(node, paraLocal)
    .map((p) => (textLocal ? all(p, textLocal).map((t) => t.textContent ?? "").join("") : (p.textContent ?? "")).trim())
    .filter(Boolean);
}

async function readPptx(zip: JSZip): Promise<SlidePreview[]> {
  const presPath = "ppt/presentation.xml";
  const pres = await text(zip, presPath);
  if (!pres) throw new Error("Apresentação sem conteúdo legível.");
  const presRels = await rels(zip, presPath);
  const slides: SlidePreview[] = [];
  for (const s of all(xml(pres), "sldId")) {
    const target = presRels.get(relId(s) ?? "")?.target;
    const content = target ? await text(zip, target) : null;
    if (!target || !content) continue;
    const doc = xml(content);
    let title = "";
    const paragraphs: string[] = [];
    for (const sp of all(doc, "sp")) {
      const ph = all(sp, "ph")[0]?.getAttribute("type");
      const paras = paragraphsOf(sp, "p", "t");
      if (!title && (ph === "title" || ph === "ctrTitle")) title = paras.join(" ");
      else paragraphs.push(...paras);
    }
    // Tabelas do slide (a:tbl): cada linha vira um parágrafo "a | b | c".
    for (const tr of all(doc, "tr")) {
      const line = all(tr, "tc").map((tc) => paragraphsOf(tc, "p", "t").join(" ")).join(" | ");
      if (line.replace(/[|\s]/g, "")) paragraphs.push(line);
    }
    const slideRels = await rels(zip, target);
    const images: string[] = [];
    for (const blip of all(doc, "blip")) {
      const rel = slideRels.get(attr(blip, "embed") ?? "");
      const url = rel ? await imageUrl(zip, rel.target) : null;
      if (url) images.push(url);
    }
    slides.push({ title, paragraphs, images });
  }
  return slides;
}

async function readOdp(zip: JSZip): Promise<SlidePreview[]> {
  const content = await text(zip, "content.xml");
  if (!content) throw new Error("Apresentação sem conteúdo legível.");
  const slides: SlidePreview[] = [];
  for (const page of all(xml(content), "page")) {
    const paras = paragraphsOf(page, "p", null);
    const images: string[] = [];
    for (const img of all(page, "image")) {
      const href = attr(img, "href");
      const url = href ? await imageUrl(zip, href.replace(/^\.\//, "")) : null;
      if (url) images.push(url);
    }
    slides.push({ title: paras[0] ?? "", paragraphs: paras.slice(1), images });
  }
  return slides;
}

export async function readSlides(blob: Blob, kind: "pptx" | "odp"): Promise<SlidePreview[]> {
  const zip = await JSZip.loadAsync(blob);
  return kind === "odp" ? readOdp(zip) : readPptx(zip);
}

export function revokeSlides(slides: SlidePreview[]) {
  for (const s of slides) for (const url of s.images) URL.revokeObjectURL(url);
}

/* ------------------------------ texto (.odt) ------------------------------ */

export async function readOdtText(blob: Blob): Promise<TextBlock[]> {
  const zip = await JSZip.loadAsync(blob);
  const content = await text(zip, "content.xml");
  if (!content) throw new Error("Documento sem conteúdo legível.");
  const body = all(xml(content), "text")[0];
  const blocks: TextBlock[] = [];
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (child.localName === "h" || child.localName === "p") {
        const t = (child.textContent ?? "").trim();
        if (t) blocks.push({ heading: child.localName === "h", text: t });
      } else walk(child);
    }
  };
  if (body) walk(body);
  return blocks;
}
