"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist/types/src/display/api";
import { Button } from "@/components/ui/button";

/** Arquivos copiados de pdfjs-dist por scripts/copy-pdfjs.mjs. */
const PDFJS_BASE = "/pdfjs/";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjsPromise: Promise<PdfJs> | null = null;

/** Carrega o PDF.js só quando um PDF é aberto (build "legacy": funciona também em celulares mais antigos). */
function loadPdfJs() {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((mod) => {
    mod.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}pdf.worker.min.mjs`;
    return mod;
  });
  return pdfjsPromise;
}

/**
 * Leitor de PDF próprio da Central: desenha cada página no próprio site
 * (não depende do leitor de PDF do navegador, que não existe em boa parte dos
 * celulares). As páginas são desenhadas conforme aparecem na tela.
 */
export function PdfViewer({ blob, name }: { blob: Blob; name: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let task: { destroy(): Promise<void> } | null = null;
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const data = new Uint8Array(await blob.arrayBuffer());
        const loading = pdfjs.getDocument({
          data,
          cMapUrl: `${PDFJS_BASE}cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `${PDFJS_BASE}standard_fonts/`,
          wasmUrl: `${PDFJS_BASE}wasm/`,
          iccUrl: `${PDFJS_BASE}iccs/`,
        });
        task = loading;
        const loaded = await loading.promise;
        if (cancelled) void loading.destroy();
        else setDoc(loaded);
      } catch (e) {
        if (cancelled) return;
        const msg = (e as { name?: string })?.name === "PasswordException" ? "Este PDF é protegido por senha. Baixe para abrir." : "Não foi possível ler este PDF aqui. Use “Baixar” para abri-lo no seu aparelho.";
        setError(msg);
      }
    })();
    return () => {
      cancelled = true;
      if (task) void task.destroy();
    };
  }, [blob]);

  // Largura disponível (a página ocupa a largura do painel, vezes o zoom).
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (error) return <p className="rounded-lg border border-dashed border-line-strong bg-sunken px-6 py-14 text-center text-[13px] text-fg-muted">{error}</p>;

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-sunken">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5 text-[12.5px] text-fg-muted">
        <span>{doc ? `${doc.numPages} ${doc.numPages === 1 ? "página" : "páginas"}` : "Abrindo o PDF…"}</span>
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" aria-label="Diminuir zoom" disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
            <Minus />
          </Button>
          <button type="button" className="w-12 text-center tabular-nums hover:text-fg" onClick={() => setZoom(1)} title="Ajustar à largura">
            {Math.round(zoom * 100)}%
          </button>
          <Button size="icon-sm" variant="ghost" aria-label="Aumentar zoom" disabled={zoom >= 3} onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}>
            <Plus />
          </Button>
        </div>
      </div>
      <div ref={boxRef} className="preview-scroll max-h-[75vh] overflow-auto p-2 sm:p-3" aria-label={`Páginas de ${name}`}>
        {!doc ? (
          <div className="grid place-items-center py-16">
            <Loader2 className="size-6 animate-spin text-gold" aria-hidden />
          </div>
        ) : (
          width > 0 && (
            <div className="mx-auto flex flex-col items-center gap-3" style={{ width: Math.max(width - 16, 0) * zoom }}>
              {Array.from({ length: doc.numPages }, (_, i) => (
                <PdfPage key={i} doc={doc} number={i + 1} width={Math.max(width - 16, 0) * zoom} />
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}

function PdfPage({ doc, number, width }: { doc: PDFDocumentProxy; number: number; width: number }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [visible, setVisible] = useState(number <= 2);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    const el = holderRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || page) return;
    let cancelled = false;
    doc.getPage(number).then((p) => {
      if (cancelled) return;
      const vp = p.getViewport({ scale: 1 });
      setRatio(vp.height / vp.width);
      setPage(p);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, page, doc, number]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!page || !canvas || width <= 0) return;
    const base = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale: (width / base.width) * dpr });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const task = page.render({ canvas, viewport });
    task.promise.catch(() => undefined);
    return () => task.cancel();
  }, [page, width]);

  return (
    <div ref={holderRef} className="relative w-full overflow-hidden rounded-sm bg-white shadow-sm" style={{ aspectRatio: `1 / ${ratio}` }}>
      <canvas ref={canvasRef} className="block h-full w-full" aria-label={`Página ${number}`} />
      {!page && (
        <div className="absolute inset-0 grid place-items-center">
          <Loader2 className="size-5 animate-spin text-fg-subtle" aria-hidden />
        </div>
      )}
      <span className="pointer-events-none absolute bottom-1.5 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white">{number}</span>
    </div>
  );
}
