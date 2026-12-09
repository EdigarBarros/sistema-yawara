"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Archive, ArchiveRestore, CalendarDays, ClipboardList, Download, ExternalLink, Eye, FileUp, GraduationCap, Maximize2, Pencil, Share2, Tag, Trash2 } from "lucide-react";
import type { FileRef } from "@/types";
import { services } from "@/services";
import { downloadName } from "@/services/firebase/files";
import { cn } from "@/lib/utils";
import { isSafeLink } from "@/lib/file-links";
import { AUTO_PREVIEW_BYTES, canPreview, embedUrlForLink } from "@/lib/file-preview";
import { useAccess } from "@/hooks/use-access";
import { useAction } from "@/hooks/use-action";
import { useDirectory, useDocument, useDocumentCategories, useDocumentFolders } from "@/hooks/use-data";
import { folderLabel } from "@/lib/document-folders";
import { useBreadcrumbTitle } from "@/stores/breadcrumb";
import { canArchiveDocument, canEditDocument } from "@/lib/policies";
import { DOCUMENT_STATUS } from "@/lib/labels";
import { fileExtension, formatBytes, formatDateTime, formatDateTimeShort } from "@/lib/format";
import { notifyError } from "@/lib/notify";
import { isDemoMode } from "@/lib/mode";
import { isSupportRole } from "@/lib/support";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { DetailList, MetaItem, PageHeader, Panel } from "@/components/shared/page";
import { RecordErrorState, PageSkeleton, DemoNotice } from "@/components/shared/states";
import { FileActions, useFileObjectUrl } from "@/components/shared/file-actions";
import { DemoTag, OwnershipBadge, StatusBadge } from "@/components/shared/badges";
import { AudienceSummary } from "@/components/shared/audience";
import { HistoryTimeline } from "@/components/shared/history";
import { confirmAction } from "@/components/shared/confirm";
import { FilePreview, LinkEmbed, Loading, PreviewMessage } from "@/features/documents/preview/file-preview";
import { EditDocumentDialog, NewVersionDialog, ShareDocumentDialog } from "@/features/documents/document-dialogs";
import { DOC_SCOPE_LABELS } from "@/features/documents/document-form-dialog";

type FilePreviewState = ReturnType<typeof useFileObjectUrl>;

function Preview({
  file,
  sample,
  preview,
  onLoad,
  full,
  onFullChange,
}: {
  file: FileRef | null;
  sample: boolean;
  preview: FilePreviewState;
  onLoad: () => void;
  full: boolean;
  onFullChange: (full: boolean) => void;
}) {
  if (!file) return <Placeholder text="Este registro não tem arquivo anexado." />;
  if (file.url) {
    const embed = isSafeLink(file.url) ? embedUrlForLink(file.url) : null;
    if (embed) return <LinkEmbed src={embed} name={file.name} />;
    return <Placeholder text="Este arquivo está guardado fora da Central (link). Use “Abrir link” para vê-lo no serviço onde está." />;
  }
  if (!services.files.isAvailable(file)) {
    if (!isDemoMode) return <Placeholder text="O arquivo desta versão não está disponível no armazenamento." />;
    return (
      <Placeholder
        text={
          sample
            ? "Exemplo demonstrativo: não há um arquivo real anexado, apenas os dados do registro."
            : "O conteúdo deste arquivo ficou na memória de uma sessão anterior do navegador. Nesta etapa, os arquivos não são guardados em servidor."
        }
      />
    );
  }
  if (!canPreview(file)) return <Placeholder text={`Ainda não há pré-visualização para ${fileExtension(file.name)}. Use “Baixar”.`} />;
  if (preview.error) return <Placeholder text={preview.error} />;
  if (!preview.url && !preview.loading) {
    return (
      <PreviewMessage text={`Arquivo grande (${formatBytes(file.size)}). A pré-visualização só carrega quando você pedir, para poupar sua internet.`}>
        <Button variant="primary" onClick={onLoad}>
          <Eye /> Carregar pré-visualização
        </Button>
      </PreviewMessage>
    );
  }
  if (!preview.url) return <Loading text="Carregando o arquivo…" />;
  return <FilePreview file={file} url={preview.url} full={full} onFullChange={onFullChange} />;
}

/**
 * "Visualizar" e "Baixar" do arquivo atual. Com a pré-visualização já
 * carregada, usa a mesma URL local; senão, baixa o arquivo no clique
 * (Firebase: download autenticado, conferido pelas regras do Storage).
 */
function CurrentFileButtons({ file, url, onView }: { file: FileRef | null; url: string | null; onView?: () => void }) {
  const [busy, setBusy] = useState<"view" | "download" | null>(null);
  if (!file) return null;
  const outline = "inline-flex h-[38px] items-center gap-2 rounded-lg border border-line-strong px-4 text-[13.5px] font-semibold hover:bg-surface-2";
  const primary = "inline-flex h-[38px] items-center gap-2 rounded-lg bg-gold px-4 text-[13.5px] font-semibold text-gold-ink hover:bg-gold-hover";
  if (file.url) {
    // Link externo (implantação gratuita): o acesso é controlado pelo serviço onde o arquivo está.
    if (!isSafeLink(file.url)) return null;
    return (
      <a href={file.url} target="_blank" rel="noopener noreferrer" className={primary}>
        <ExternalLink className="size-4" /> Abrir link
      </a>
    );
  }
  // "Visualizar" abre a pré-visualização própria da Central em tela cheia (não o leitor do navegador).
  const viewButton = onView && (
    <Button onClick={onView}>
      <Maximize2 /> Visualizar
    </Button>
  );
  if (url) {
    return (
      <>
        {viewButton ?? (
          <a href={url} target="_blank" rel="noreferrer" className={outline}>
            <ExternalLink className="size-4" /> Visualizar
          </a>
        )}
        <a href={url} download={downloadName(file)} className={primary}>
          <Download className="size-4" /> Baixar
        </a>
      </>
    );
  }
  if (isDemoMode || !services.files.isAvailable(file)) return null;
  const run = (mode: "view" | "download") => {
    setBusy(mode);
    services.files
      .open(file, { download: mode === "download" })
      .catch((e) => notifyError(e))
      .finally(() => setBusy(null));
  };
  return (
    <>
      {viewButton ?? (
        <Button onClick={() => run("view")} loading={busy === "view"} disabled={!!busy}>
          {busy !== "view" && <ExternalLink />} Visualizar
        </Button>
      )}
      <Button variant="primary" onClick={() => run("download")} loading={busy === "download"} disabled={!!busy}>
        {busy !== "download" && <Download />} Baixar
      </Button>
    </>
  );
}

function Placeholder({ text }: { text: string }) {
  return <PreviewMessage text={text} />;
}

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const access = useAccess();
  const dir = useDirectory();
  const { data: doc, isLoading, isError, error, refetch } = useDocument(id);
  const { data: categories } = useDocumentCategories();
  const { data: folders } = useDocumentFolders();
  useBreadcrumbTitle(`/documentos/${id}`, doc?.name);
  const [dialog, setDialog] = useState<"edit" | "share" | "version" | null>(null);
  const archive = useAction(() => services.documents.archive(id), { success: "Documento arquivado", successDescription: "Continua disponível para consulta em “Arquivados”." });
  const restore = useAction(() => services.documents.restore(id), { success: "Documento restaurado" });
  const router = useRouter();
  const remove = useAction(() => services.documents.remove(id), { success: "Documento excluído", onSuccess: () => router.replace("/documentos") });
  // Firebase: só baixa automaticamente o que a página consegue mostrar (e não é grande demais); o restante é baixado no clique.
  const currentFile = doc?.versions.at(-1)?.file ?? null;
  const [loadKey, setLoadKey] = useState<string | null>(null);
  const fileKey = currentFile ? `${currentFile.path ?? ""}|${currentFile.blobId ?? ""}` : "";
  const autoLoad = !!currentFile && canPreview(currentFile) && (isDemoMode || currentFile.size <= AUTO_PREVIEW_BYTES || loadKey === fileKey);
  const preview = useFileObjectUrl(autoLoad ? currentFile : null);
  const [fullView, setFullView] = useState(false);
  const canViewHere = !!currentFile && !currentFile.url && canPreview(currentFile) && services.files.isAvailable(currentFile);
  const openView = () => {
    setLoadKey(fileKey);
    setFullView(true);
    document.getElementById("pre-visualizacao")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (isLoading) return <PageSkeleton />;
  if (isError || !doc) return <RecordErrorState error={error} notFound="Documento não encontrado" backHref="/documentos" onRetry={() => refetch()} />;

  const current = doc.versions[doc.versions.length - 1];
  const ctx = access.ctx;
  const canEdit = !!ctx && canEditDocument(ctx, doc);
  const canArchive = !!ctx && canArchiveDocument(ctx, doc);
  const category = categories?.find((c) => c.id === doc.categoryId)?.name;

  return (
    <>
      <PageHeader
        back={{ href: "/documentos", label: "Documentos" }}
        eyebrow={category}
        title={doc.name}
        badge={
          <>
            <StatusBadge meta={DOCUMENT_STATUS[doc.status]} />
            {doc.sample && <DemoTag />}
            <OwnershipBadge record={doc} />
          </>
        }
        meta={
          <>
            <MetaItem icon={<Tag />}>Versão {doc.versions.length}</MetaItem>
            <MetaItem icon={<CalendarDays />}>Atualizado em {formatDateTime(doc.updatedAt)}</MetaItem>
            <MetaItem>{dir.department(doc.departmentId)?.name}</MetaItem>
          </>
        }
        actions={
          <>
            <CurrentFileButtons file={current.file} url={preview.url} onView={canViewHere ? openView : undefined} />
            {canEdit && (
              <Button onClick={() => setDialog("share")}>
                <Share2 /> Compartilhar
              </Button>
            )}
          </>
        }
      />

      {doc.sample && (
        <DemoNotice className="mb-5">Este é um registro de exemplo criado para a demonstração. Não é um documento oficial da Atlética.</DemoNotice>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Panel title="Pré-visualização" description={current.file ? `${current.file.name} · ${current.file.url ? "link externo" : formatBytes(current.file.size)}` : undefined}>
            <div key={current.version} id="pre-visualizacao" className="anim-sheet-out scroll-mt-20">
              <Preview file={current.file} sample={doc.sample} preview={preview} onLoad={() => setLoadKey(fileKey)} full={fullView} onFullChange={setFullView} />
            </div>
          </Panel>
          {doc.description && (
            <Panel title="Descrição">
              <p className="text-[13.5px] leading-relaxed text-fg-muted">{doc.description}</p>
            </Panel>
          )}
          <Panel
            title="Versões"
            description="Versões anteriores nunca são apagadas"
            actions={
              canEdit &&
              doc.status !== "archived" && (
                <Button size="sm" onClick={() => setDialog("version")}>
                  <FileUp /> Nova versão
                </Button>
              )
            }
            bodyClassName="py-1.5"
          >
            <ul className="divide-y divide-line">
              {[...doc.versions].reverse().map((v, i) => {
                const latest = v.version === doc.versions.length;
                return (
                  <li key={v.version} className="anim-row flex items-center gap-3 px-5 py-3" style={{ animationDelay: `${i * 60}ms` }}>
                    {/* Folhas empilhadas: quanto mais antiga, mais "para trás" */}
                    <span className="relative grid size-9 shrink-0 place-items-center">
                      {!latest && <span aria-hidden className="absolute inset-0 translate-x-[3px] -translate-y-[3px] rounded-lg border border-line bg-surface-3" />}
                      <span
                        className={cn(
                          "relative grid size-9 place-items-center rounded-lg border font-mono text-[12px] font-semibold",
                          latest ? "border-gold/50 bg-gold/10 text-gold-fg" : "border-line bg-surface-2",
                        )}
                      >
                        v{v.version}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-[13.5px] font-medium">
                        {v.file?.name ?? "Sem arquivo"}
                        {v.version === doc.versions.length && <Badge tone="gold">Atual</Badge>}
                      </p>
                      <p className="truncate text-[12px] text-fg-subtle">
                        {dir.memberName(v.uploadedBy)} · {formatDateTimeShort(v.uploadedAt)}
                        {v.note && ` · ${v.note}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <FileActions file={v.file} label={`versão ${v.version}`} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            title="Detalhes"
            actions={
              canEdit && (
                <Button size="sm" variant="ghost" onClick={() => setDialog("edit")}>
                  <Pencil /> Editar
                </Button>
              )
            }
          >
            <DetailList
              items={[
                { label: "Categoria", value: category ?? "—" },
                { label: "Pasta", value: (doc.folderId && folderLabel(folders ?? [], doc.folderId)) || "—" },
                { label: "Departamento", value: dir.department(doc.departmentId)?.name ?? "—" },
                { label: "Formato", value: current.file ? (current.file.url ? "Link externo" : fileExtension(current.file.name)) : "—" },
                { label: "Tamanho", value: current.file ? (current.file.url ? "—" : formatBytes(current.file.size)) : "—" },
                { label: "Autor do envio", value: dir.memberName(doc.createdBy) },
                { label: "Data do envio", value: formatDateTime(doc.createdAt) },
                { label: "Situação", value: DOCUMENT_STATUS[doc.status].label },
              ]}
            />
            {(doc.links.eventId || doc.links.meetingId || doc.links.projectId) && (
              <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-[13px]">
                <p className="eyebrow mb-2">Vinculado a</p>
                {doc.links.eventId && (
                  <Link href={`/eventos/${doc.links.eventId}`} className="flex items-center gap-2 text-gold-fg hover:underline">
                    <CalendarDays className="size-4" /> Evento relacionado
                  </Link>
                )}
                {doc.links.meetingId && (
                  <Link href={`/secretaria/${doc.links.meetingId}`} className="flex items-center gap-2 text-gold-fg hover:underline">
                    <ClipboardList className="size-4" /> Reunião relacionada
                  </Link>
                )}
                {doc.links.projectId && (
                  <Link href={`/extensao/${doc.links.projectId}`} className="flex items-center gap-2 text-gold-fg hover:underline">
                    <GraduationCap className="size-4" /> Projeto relacionado
                  </Link>
                )}
              </div>
            )}
          </Panel>
          <Panel
            title="Quem tem acesso"
            actions={
              canEdit && (
                <Button size="sm" variant="ghost" onClick={() => setDialog("share")}>
                  <Share2 /> Alterar
                </Button>
              )
            }
          >
            <AudienceSummary module="documents" audience={doc.access} departmentId={doc.departmentId} labels={DOC_SCOPE_LABELS} alwaysIncluded={[doc.createdBy]} />
          </Panel>
          {canArchive && (
            <Panel title={doc.status === "archived" ? "Documento arquivado" : "Arquivar"}>
              <p className="mb-3 text-[13px] text-fg-muted">
                {doc.status === "archived" ? "Restaure para voltar a editar e enviar versões." : "Arquivar tira o documento da lista principal, sem apagar nada."}
              </p>
              {doc.status === "archived" ? (
                <Button onClick={() => restore.runSafe()} loading={restore.pending}>
                  <ArchiveRestore /> Restaurar
                </Button>
              ) : (
                <Button
                  variant="danger"
                  loading={archive.pending}
                  onClick={async () => {
                    if (await confirmAction({ title: "Arquivar documento?", description: "Ele continuará disponível em “Arquivados”, com todas as versões.", confirmLabel: "Arquivar", tone: "danger" }))
                      archive.runSafe();
                  }}
                >
                  <Archive /> Arquivar documento
                </Button>
              )}
            </Panel>
          )}
          {isSupportRole(access.role?.id) && (
            <Panel title="Excluir de vez (suporte)">
              <p className="mb-3 text-[13px] text-fg-muted">Apaga o documento e os arquivos de todas as versões. Não tem volta.</p>
              <Button
                variant="danger"
                loading={remove.pending}
                onClick={async () => {
                  if (
                    await confirmAction({
                      title: `Excluir “${doc.name}” de vez?`,
                      description: "O documento, todas as versões e os arquivos são apagados. Não dá para desfazer.",
                      confirmLabel: "Excluir de vez",
                      tone: "danger",
                    })
                  )
                    remove.runSafe();
                }}
              >
                <Trash2 /> Excluir documento
              </Button>
            </Panel>
          )}
          <Panel title="Histórico">
            <HistoryTimeline entries={doc.history} />
          </Panel>
        </div>
      </div>

      <EditDocumentDialog open={dialog === "edit"} onOpenChange={(o) => !o && setDialog(null)} doc={doc} />
      <ShareDocumentDialog open={dialog === "share"} onOpenChange={(o) => !o && setDialog(null)} doc={doc} />
      <NewVersionDialog open={dialog === "version"} onOpenChange={(o) => !o && setDialog(null)} doc={doc} />
    </>
  );
}
