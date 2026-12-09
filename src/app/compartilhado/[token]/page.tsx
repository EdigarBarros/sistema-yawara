"use client";

import { Suspense, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Download, ExternalLink, Eye, Folder, FolderOpen, Loader2, ShieldCheck } from "lucide-react";
import type { SharedDocumentItem } from "@/types";
import { services } from "@/services";
import { downloadName } from "@/services/firebase/files";
import { isSafeLink } from "@/lib/file-links";
import { errorMessage, notifyError } from "@/lib/notify";
import { formatBytes, formatDate, formatDateTime } from "@/lib/format";
import { isDemoMode } from "@/lib/mode";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { DemoNotice, FullPageLoader } from "@/components/shared/states";
import { BrandEmblem } from "@/components/layout/brand";
import { FileTypeIcon } from "@/components/shared/file-type-icon";

/** Tipos que o navegador mostra sozinho numa aba (o restante é baixado). */
function opensInBrowser(mime: string) {
  return mime.startsWith("image/") || mime === "application/pdf" || mime.startsWith("text/") || mime.startsWith("video/");
}

function DocumentRow({ token, doc }: { token: string; doc: SharedDocumentItem }) {
  const [progress, setProgress] = useState<number | null>(null);
  const isLink = !!doc.file.url;

  const fetchFile = async (mode: "open" | "download") => {
    if (isLink) {
      if (isSafeLink(doc.file.url!)) window.open(doc.file.url, "_blank", "noopener,noreferrer");
      return;
    }
    // Abre a aba ainda dentro do clique (evita bloqueio de pop-up) e a preenche depois do download.
    const win = mode === "open" ? window.open("", "_blank") : null;
    setProgress(0);
    try {
      const blob = await services.documents.loadSharedFile(token, doc.id, doc.file, setProgress);
      const url = URL.createObjectURL(blob);
      if (win) {
        win.location.href = url;
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = downloadName(doc.file);
        a.rel = "noopener";
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      win?.close();
      notifyError(error, "Não foi possível baixar o arquivo agora. Tente novamente.");
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <FileTypeIcon name={doc.file.name} isLink={isLink} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-medium text-fg">{doc.name}</p>
        <p className="truncate text-[12px] text-fg-muted">
          {isLink ? "Link externo" : formatBytes(doc.file.size)} · atualizado em {formatDate(doc.updatedAt)}
          {doc.description ? ` · ${doc.description}` : ""}
        </p>
        {busy && (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Baixando ${doc.name}`}>
            <div className="h-full bg-gold transition-[width]" style={{ width: `${Math.max(4, progress * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {isLink ? (
          <Button size="sm" variant="secondary" onClick={() => void fetchFile("open")}>
            <ExternalLink /> Abrir
          </Button>
        ) : (
          <>
            {opensInBrowser(doc.file.mimeType) && (
              <Button size="icon-sm" variant="ghost" disabled={busy} onClick={() => void fetchFile("open")} aria-label={`Abrir ${doc.name}`} title="Abrir">
                <Eye />
              </Button>
            )}
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void fetchFile("download")} aria-label={`Baixar ${doc.name}`}>
              {busy ? <Loader2 className="animate-spin" /> : <Download />} <span className="hidden sm:inline">{busy ? `${Math.round(progress * 100)}%` : "Baixar"}</span>
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function SharedFolder({ token }: { token: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const folderId = params.get("pasta") ?? undefined;
  const view = useQuery({
    queryKey: ["sharedFolder", token, folderId ?? ""],
    queryFn: () => services.documents.openShare(token, folderId),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const go = (id: string | null) => router.push(id ? `?pasta=${encodeURIComponent(id)}` : "?", { scroll: false });

  if (view.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (view.isError) {
    return (
      <div role="alert" className="rounded-xl border border-danger/35 bg-danger/10 px-5 py-4 text-[14px]">
        <strong className="text-fg">Não foi possível abrir esta pasta.</strong> <span className="text-fg-muted">{errorMessage(view.error)}</span>
      </div>
    );
  }
  const data = view.data!;
  const root = data.path[0];
  const current = data.path.at(-1)!;
  const empty = data.subfolders.length === 0 && data.documents.length === 0;

  return (
    <div>
      <div className="mb-5">
        <p className="eyebrow !text-gold-fg">Pasta compartilhada</p>
        <h1 className="font-display text-[28px] leading-tight font-bold break-words">{root.name}</h1>
        <p className="mt-1 text-[13px] text-fg-muted">
          Compartilhada por <span className="font-medium text-fg">{data.sharedBy}</span>
          {data.label ? ` com ${data.label}` : ""}
          {data.expiresAt ? ` · disponível até ${formatDateTime(data.expiresAt)}` : ""}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        {data.path.length > 1 && (
          <nav aria-label="Pastas" className="flex flex-wrap items-center gap-1 border-b border-line px-4 py-2.5 text-[13px] sm:px-5">
            {data.path.map((f, i) => (
              <span key={f.id} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-3.5 text-fg-subtle" aria-hidden />}
                <button
                  type="button"
                  onClick={() => go(i === 0 ? null : f.id)}
                  className={cn("max-w-[14rem] truncate rounded-md px-1.5 py-1 hover:bg-surface-2", f.id === current.id ? "font-semibold text-fg" : "text-fg-muted")}
                  aria-current={f.id === current.id ? "page" : undefined}
                >
                  {f.name}
                </button>
              </span>
            ))}
          </nav>
        )}

        {view.isFetching && !view.isLoading && <div className="h-0.5 animate-pulse bg-gold/60" aria-hidden />}

        {empty ? (
          <div className="grid place-items-center px-5 py-12 text-center">
            <FolderOpen className="size-8 text-fg-subtle" aria-hidden />
            <p className="mt-2 font-medium">Pasta vazia</p>
            <p className="text-[13px] text-fg-muted">Ainda não há documentos disponíveis aqui.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {data.subfolders.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => go(f.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2 sm:px-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-gold/10 text-gold-fg">
                    <Folder className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{f.name}</span>
                  <ChevronRight className="size-4 text-fg-subtle" aria-hidden />
                </button>
              </li>
            ))}
            {data.documents.map((d) => (
              <DocumentRow key={d.id} token={token} doc={d} />
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 flex items-start gap-2 text-[12px] text-fg-subtle">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        Acesso somente para ver e baixar. Não compartilhe este link com quem não deve ver estes documentos.
      </p>
    </div>
  );
}

function SharePage() {
  const { token } = useParams<{ token: string }>();
  return (
    <main className="atmos min-h-dvh px-5 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[760px]">
        <div className="mb-8 flex items-center gap-3">
          <BrandEmblem size={40} priority />
          <div>
            <p className="font-display text-[17px] leading-tight font-bold">Atlética Yawara</p>
            <p className="text-[12px] text-fg-muted">Central de documentos</p>
          </div>
        </div>
        {isDemoMode ? (
          <DemoNotice tone="warn">Links de compartilhamento só funcionam com o Firebase configurado. Esta é a versão de demonstração.</DemoNotice>
        ) : token ? (
          <SharedFolder token={token} />
        ) : (
          <DemoNotice tone="warn">Link incompleto. Abra novamente o link recebido.</DemoNotice>
        )}
      </div>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<FullPageLoader label="Abrindo a pasta…" />}>
      <SharePage />
    </Suspense>
  );
}
