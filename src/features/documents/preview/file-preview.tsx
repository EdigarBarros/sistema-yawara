"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { FileText, Loader2, Maximize2, X } from "lucide-react";
import type { FileRef } from "@/types";
import { cn } from "@/lib/utils";
import { parseCsv, previewKind, type PreviewKind } from "@/lib/file-preview";
import { readOdtText, readSlides, readSpreadsheet, revokeSlides, type SheetPreview, type SlidePreview, type TextBlock } from "@/lib/office-preview";
import { Button } from "@/components/ui/button";

const PdfViewer = dynamic(() => import("./pdf-viewer").then((m) => m.PdfViewer), { ssr: false, loading: () => <Loading text="Abrindo o leitor de PDF…" /> });

export function Loading({ text = "Carregando a pré-visualização…" }: { text?: string }) {
  return (
    <div role="status" className="grid place-items-center rounded-lg border border-dashed border-line-strong bg-sunken px-6 py-14 text-center">
      <Loader2 className="mb-3 size-6 animate-spin text-gold" aria-hidden />
      <p className="text-[13px] text-fg-muted">{text}</p>
    </div>
  );
}

export function PreviewMessage({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-lg border border-dashed border-line-strong bg-sunken px-6 py-14 text-center">
      <FileText className="mb-3 size-8 text-fg-subtle" />
      <p className="max-w-sm text-[13px] text-fg-muted">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

const FALLBACK = "Não foi possível mostrar este arquivo aqui. Use “Baixar” para abri-lo no seu aparelho.";

/** Lê o conteúdo da URL local (blob:) uma vez. */
function useBlob(url: string) {
  const [state, setState] = useState<{ url: string; blob: Blob | null; error: boolean }>({ url: "", blob: null, error: false });
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((r) => r.blob())
      .then((blob) => !cancelled && setState({ url, blob, error: false }))
      .catch(() => !cancelled && setState({ url, blob: null, error: true }));
    return () => {
      cancelled = true;
    };
  }, [url]);
  return state.url === url ? state : { blob: null, error: false };
}

/**
 * Pré-visualização própria da Central para qualquer arquivo: PDF, imagens,
 * vídeo, áudio, Word, Excel, PowerPoint, LibreOffice, CSV e texto.
 * Tem botão de tela cheia. O que não dá para mostrar cai no "Baixar".
 */
export function FilePreview({ file, url, full: fullProp, onFullChange }: { file: FileRef; url: string; full?: boolean; onFullChange?: (full: boolean) => void }) {
  const kind = previewKind(file);
  const [fullState, setFullState] = useState(false);
  const full = fullProp ?? fullState;
  const setFull = (next: boolean | ((f: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(full) : next;
    if (onFullChange) onFullChange(value);
    else setFullState(value);
  };

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (onFullChange) onFullChange(false);
      else setFullState(false);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [full, onFullChange]);

  const body = <PreviewBody kind={kind} file={file} url={url} full={full} />;
  if (kind === "none") return body;
  const toggle = (
    <Button size="sm" variant="ghost" onClick={() => setFull((f) => !f)}>
      {full ? <X /> : <Maximize2 />} {full ? "Fechar" : "Tela cheia"}
    </Button>
  );
  if (full) {
    // Portal no <body>: o painel tem animação (transform), que prenderia o "fixed" dentro dele.
    return (
      <>
        <PreviewMessage text="Aberto em tela cheia." />
        {createPortal(
          <div className="fixed inset-0 z-[100] flex flex-col bg-bg/95 p-2 backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-label={`Pré-visualização de ${file.name}`}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="truncate text-[13.5px] font-semibold">{file.name}</p>
              {toggle}
            </div>
            <div className="min-h-0 flex-1 overflow-auto [&_.preview-scroll]:max-h-none">{body}</div>
          </div>,
          document.body,
        )}
      </>
    );
  }
  return (
    <div>
      <div className="mb-2 flex items-center justify-end">{toggle}</div>
      {body}
    </div>
  );
}

function PreviewBody({ kind, file, url, full }: { kind: PreviewKind; file: FileRef; url: string; full: boolean }) {
  switch (kind) {
    case "image":
      return (
        // eslint-disable-next-line @next/next/no-img-element -- arquivo local (blob) carregado com autorização
        <img src={url} alt={`Pré-visualização de ${file.name}`} className={cn("w-full rounded-lg border border-line bg-sunken object-contain", full ? "h-full max-h-none" : "max-h-[520px]")} />
      );
    case "video":
      return (
        <video src={url} controls playsInline preload="metadata" className={cn("w-full rounded-lg border border-line bg-black", full ? "h-full" : "max-h-[560px]")}>
          Seu navegador não reproduz este vídeo. Use “Baixar”.
        </video>
      );
    case "audio":
      return (
        <div className="rounded-lg border border-line bg-sunken px-4 py-8">
          <p className="mb-3 truncate text-center text-[13px] font-medium">{file.name}</p>
          <audio src={url} controls preload="metadata" className="w-full">
            Seu navegador não reproduz este áudio. Use “Baixar”.
          </audio>
        </div>
      );
    case "none":
      return <PreviewMessage text={`Ainda não há pré-visualização para arquivos ${file.name.split(".").pop()?.toUpperCase() ?? ""}. Use “Baixar”.`} />;
    default:
      return <BlobPreview kind={kind} file={file} url={url} />;
  }
}

function BlobPreview({ kind, file, url }: { kind: PreviewKind; file: FileRef; url: string }) {
  const { blob, error } = useBlob(url);
  if (error) return <PreviewMessage text={FALLBACK} />;
  if (!blob) return <Loading />;
  switch (kind) {
    case "pdf":
      return <PdfViewer blob={blob} name={file.name} />;
    case "docx":
      return <DocxView blob={blob} />;
    case "sheet":
      return <SheetView blob={blob} ods={/\.ods$/i.test(file.name) || file.mimeType.includes("opendocument")} />;
    case "slides":
      return <SlidesView blob={blob} odp={/\.odp$/i.test(file.name) || file.mimeType.includes("opendocument")} />;
    case "odt":
      return <OdtView blob={blob} />;
    case "csv":
      return <CsvView blob={blob} />;
    default:
      return <TextView blob={blob} />;
  }
}

/* --------------------------------- Word --------------------------------- */

function DocxView({ blob }: { blob: Blob }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    import("docx-preview")
      .then(({ renderAsync }) =>
        renderAsync(blob, el, undefined, { className: "docx", inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true, renderComments: false, useBase64URL: true }),
      )
      .then(() => !cancelled && setState("ok"))
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
      el.innerHTML = "";
    };
  }, [blob]);

  // A página do Word tem largura fixa (A4): reduz para caber no painel e no celular.
  useEffect(() => {
    const box = boxRef.current;
    const el = ref.current;
    if (!box || !el || state !== "ok") return;
    const fit = () => {
      const page = el.querySelector<HTMLElement>("section.docx");
      if (!page) return;
      const pageWidth = page.offsetWidth + 24;
      const available = box.clientWidth;
      el.style.zoom = pageWidth > available ? String(available / pageWidth) : "";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [state]);

  return (
    <>
      {state === "loading" && <Loading text="Montando o documento…" />}
      {state === "error" && <PreviewMessage text={FALLBACK} />}
      <div ref={boxRef} className={cn("preview-scroll max-h-[75vh] overflow-auto rounded-lg border border-line bg-sunken", state !== "ok" && "hidden")}>
        <div ref={ref} className="text-black [&_.docx-wrapper]:bg-transparent! [&_.docx-wrapper]:p-3 [&_.docx-wrapper>section.docx]:mb-3 [&_.docx-wrapper>section.docx]:shadow-sm" />
      </div>
    </>
  );
}

/* -------------------------------- planilhas ------------------------------- */

function SheetView({ blob, ods }: { blob: Blob; ods: boolean }) {
  const [sheets, setSheets] = useState<SheetPreview[] | null>(null);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => {
    let cancelled = false;
    readSpreadsheet(blob, ods ? "ods" : "xlsx")
      .then((s) => !cancelled && setSheets(s))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [blob, ods]);
  if (error) return <PreviewMessage text={FALLBACK} />;
  if (!sheets) return <Loading text="Lendo a planilha…" />;
  if (!sheets.length) return <PreviewMessage text="A planilha está vazia." />;
  const sheet = sheets[Math.min(active, sheets.length - 1)];
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      {sheets.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-2 py-1.5" role="tablist">
          {sheets.map((s, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={cn("shrink-0 rounded-md px-2.5 py-1 text-[12.5px]", i === active ? "bg-gold/15 font-semibold text-gold-fg" : "text-fg-muted hover:bg-surface-2")}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <Table rows={sheet.rows} emptyText="Esta aba está vazia." />
      {sheet.truncated && <p className="border-t border-line bg-surface px-3 py-2 text-[12px] text-fg-subtle">Mostrando só o começo da planilha. Baixe para ver tudo.</p>}
    </div>
  );
}

function Table({ rows, emptyText, header = false }: { rows: string[][]; emptyText: string; header?: boolean }) {
  if (!rows.length) return <p className="px-4 py-10 text-center text-[13px] text-fg-muted">{emptyText}</p>;
  const width = Math.max(...rows.map((r) => r.length));
  const [head, ...rest] = header ? rows : [null, ...rows];
  return (
    <div className="preview-scroll max-h-[70vh] overflow-auto bg-surface">
      <table className="w-max min-w-full border-collapse text-[12.5px]">
        {head && (
          <thead className="sticky top-0 bg-surface-2">
            <tr>
              <th className="border-b border-r border-line px-2 py-1.5 text-fg-subtle" />
              {Array.from({ length: width }, (_, c) => (
                <th key={c} className="max-w-[320px] border-b border-r border-line px-2 py-1.5 text-left font-semibold">
                  {head[c] ?? ""}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rest.map((row, r) => (
            <tr key={r} className="odd:bg-surface even:bg-sunken/50">
              <td className="sticky left-0 border-b border-r border-line bg-surface-2 px-2 py-1 text-right font-mono text-[11px] text-fg-subtle">{r + 1}</td>
              {Array.from({ length: width }, (_, c) => (
                <td key={c} className="max-w-[320px] whitespace-pre-wrap border-b border-r border-line px-2 py-1 align-top">
                  {row?.[c] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------ apresentações ----------------------------- */

function SlidesView({ blob, odp }: { blob: Blob; odp: boolean }) {
  const [slides, setSlides] = useState<SlidePreview[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let loaded: SlidePreview[] = [];
    readSlides(blob, odp ? "odp" : "pptx")
      .then((s) => {
        loaded = s;
        if (cancelled) revokeSlides(s);
        else setSlides(s);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
      revokeSlides(loaded);
    };
  }, [blob, odp]);
  if (error) return <PreviewMessage text={FALLBACK} />;
  if (!slides) return <Loading text="Lendo a apresentação…" />;
  if (!slides.length) return <PreviewMessage text="A apresentação não tem slides." />;
  return (
    <div className="preview-scroll max-h-[75vh] space-y-3 overflow-auto rounded-lg border border-line bg-sunken p-3">
      <p className="text-[12px] text-fg-subtle">Conteúdo de cada slide (textos e imagens). Para ver o visual exato, baixe a apresentação.</p>
      {slides.map((s, i) => (
        <section key={i} className="rounded-lg border border-line bg-surface p-4 shadow-sm">
          <p className="eyebrow mb-1">Slide {i + 1}</p>
          {s.title && <h3 className="mb-2 text-[15px] font-semibold">{s.title}</h3>}
          {s.paragraphs.map((p, j) => (
            <p key={j} className="text-[13px] leading-relaxed text-fg-muted">
              {p}
            </p>
          ))}
          {s.images.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {s.images.map((src, j) => (
                // eslint-disable-next-line @next/next/no-img-element -- imagem local (blob) extraída do arquivo
                <img key={j} src={src} alt={`Imagem ${j + 1} do slide ${i + 1}`} className="max-h-48 w-full rounded border border-line bg-white object-contain" />
              ))}
            </div>
          )}
          {!s.title && !s.paragraphs.length && !s.images.length && <p className="text-[13px] text-fg-subtle">Slide sem texto.</p>}
        </section>
      ))}
    </div>
  );
}

/* ---------------------------- texto e documentos ---------------------------- */

function OdtView({ blob }: { blob: Blob }) {
  const [blocks, setBlocks] = useState<TextBlock[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    readOdtText(blob)
      .then((b) => !cancelled && setBlocks(b))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [blob]);
  if (error) return <PreviewMessage text={FALLBACK} />;
  if (!blocks) return <Loading text="Lendo o documento…" />;
  return (
    <div className="preview-scroll max-h-[75vh] overflow-auto rounded-lg border border-line bg-sunken p-3">
      <article className="mx-auto max-w-[760px] space-y-2 rounded bg-white px-6 py-8 text-[14px] leading-relaxed text-neutral-900 shadow-sm sm:px-10">
        {blocks.length ? blocks.map((b, i) => (b.heading ? <h3 key={i} className="pt-2 text-[16px] font-semibold">{b.text}</h3> : <p key={i}>{b.text}</p>)) : <p className="text-neutral-500">Documento sem texto.</p>}
      </article>
    </div>
  );
}

const MAX_TEXT = 400_000;

function useText(blob: Blob) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    blob
      .slice(0, MAX_TEXT)
      .text()
      .then((t) => !cancelled && setText(t))
      .catch(() => !cancelled && setText(""));
    return () => {
      cancelled = true;
    };
  }, [blob]);
  return text;
}

function CsvView({ blob }: { blob: Blob }) {
  const text = useText(blob);
  if (text === null) return <Loading />;
  const rows = parseCsv(text);
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <Table rows={rows} header emptyText="O arquivo está vazio." />
      {(blob.size > MAX_TEXT || rows.length >= 1000) && <p className="border-t border-line bg-surface px-3 py-2 text-[12px] text-fg-subtle">Mostrando só o começo do arquivo. Baixe para ver tudo.</p>}
    </div>
  );
}

function TextView({ blob }: { blob: Blob }) {
  const text = useText(blob);
  if (text === null) return <Loading />;
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <pre className="preview-scroll max-h-[70vh] overflow-auto whitespace-pre-wrap break-words bg-surface p-4 font-mono text-[12.5px] leading-relaxed">{text || "O arquivo está vazio."}</pre>
      {blob.size > MAX_TEXT && <p className="border-t border-line bg-surface px-3 py-2 text-[12px] text-fg-subtle">Mostrando só o começo do arquivo. Baixe para ver tudo.</p>}
    </div>
  );
}

/* ---------------------------------- links ---------------------------------- */

/** Link do Google Drive/Docs ou YouTube, embutido na página (o acesso continua sendo do serviço do link). */
export function LinkEmbed({ src, name }: { src: string; name: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-sunken">
      <iframe
        src={src}
        title={`Pré-visualização de ${name}`}
        className="h-[70vh] max-h-[640px] w-full bg-white"
        allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
      />
      <p className="border-t border-line bg-surface px-3 py-2 text-[12px] text-fg-subtle">Se não aparecer, o arquivo pode não estar compartilhado com sua conta Google. Use “Abrir link”.</p>
    </div>
  );
}
