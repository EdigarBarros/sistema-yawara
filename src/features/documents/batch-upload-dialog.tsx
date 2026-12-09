"use client";

import { useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, FileUp, Loader2, X, XCircle } from "lucide-react";
import { services } from "@/services";
import { isRetriable, newRequestId, withRequestId } from "@/services/firebase/call";
import { useAccess } from "@/hooks/use-access";
import { useDirectory, useDocumentCategories, useDocumentFolders } from "@/hooks/use-data";
import { folderOptions } from "@/lib/document-folders";
import { BATCH_MAX_FILES, documentNameFromFile, fileKey, mergeBatchFiles } from "@/lib/document-batch";
import { audienceSchema, audienceError } from "@/lib/validation";
import { emptyAudience } from "@/lib/permissions";
import { formatBytes } from "@/lib/format";
import { errorMessage, notifyError, notifySuccess } from "@/lib/notify";
import { isDemoMode } from "@/lib/mode";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/form";
import { Progress } from "@/components/ui/misc";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { AudiencePicker, AudienceSummary } from "@/components/shared/audience";
import { DOC_SCOPE_LABELS, DOC_SCOPES, DOCUMENT_FILE_ACCEPT, DOCUMENT_FILE_HINT, documentFileError } from "./document-form-dialog";

const schema = z.object({
  categoryId: z.string().min(1, "Escolha a categoria."),
  folderId: z.string(),
  departmentId: z.string().min(1, "Escolha o departamento."),
  status: z.enum(["current", "draft"]),
  access: audienceSchema,
});
type Values = z.infer<typeof schema>;

type ItemState = "waiting" | "sending" | "done" | "error";

interface BatchItem {
  key: string;
  file: File;
  name: string;
  state: ItemState;
  /** Problema do arquivo (formato, tamanho) ou erro do servidor. */
  error?: string;
  /** Mantido após falha de conexão: o reenvio não duplica o documento. */
  requestId?: string;
}

function toItem(file: File): BatchItem {
  const problem = documentFileError(file);
  return { key: fileKey(file), file, name: documentNameFromFile(file.name), state: problem ? "error" : "waiting", error: problem };
}

interface Props {
  /** Arquivos já escolhidos (ex.: soltos sobre a lista); `null` fecha a janela. */
  files: File[] | null;
  onClose: () => void;
  defaultCategoryId?: string;
  defaultFolderId?: string;
}

export function BatchUploadDialog({ files, onClose, ...rest }: Props) {
  // Enquanto envia, a janela não fecha (o envio seria interrompido no meio de um arquivo).
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={files !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      {files !== null && <BatchUploadBody initialFiles={files} onClose={onClose} onBusyChange={setBusy} {...rest} />}
    </Dialog>
  );
}

function BatchUploadBody({
  initialFiles,
  onClose,
  onBusyChange,
  defaultCategoryId,
  defaultFolderId,
}: Omit<Props, "files"> & { initialFiles: File[]; onBusyChange: (busy: boolean) => void }) {
  const access = useAccess();
  const dir = useDirectory();
  const queryClient = useQueryClient();
  const { data: categories, isError: categoriesFailed } = useDocumentCategories();
  const { data: folders } = useDocumentFolders();
  const inputRef = useRef<HTMLInputElement>(null);
  // Sinal de parada lido entre um arquivo e outro.
  const stopRef = useRef(false);
  const [items, setItems] = useState<BatchItem[]>(() => mergeBatchFiles([], initialFiles).files.map(toItem));
  const [notice, setNotice] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [phase, setPhaseState] = useState<"select" | "sending" | "finished">("select");
  const [stopping, setStopping] = useState(false);
  const setPhase = (next: "select" | "sending" | "finished") => {
    setPhaseState(next);
    onBusyChange(next === "sending");
  };

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      categoryId: defaultCategoryId ?? "",
      folderId: defaultFolderId ?? "",
      departmentId: access.role?.departmentId ?? "",
      status: "current",
      access: emptyAudience("department"),
    },
  });
  const { control, formState, register, setValue, trigger, getValues } = form;
  const accessValue = useWatch({ control, name: "access" });
  const departmentId = useWatch({ control, name: "departmentId" });
  const categoryId = useWatch({ control, name: "categoryId" });
  const folderChoices = categoryId ? folderOptions(folders ?? [], categoryId) : [];

  const sending = phase === "sending";
  const locked = phase !== "select";
  const pending = items.filter((i) => i.state === "waiting");
  const failed = items.filter((i) => i.state === "error");
  const done = items.filter((i) => i.state === "done");
  // Depois do envio: os que falharam (menos os de formato/tamanho inválido) e os que ficaram na fila ao parar.
  const leftover = items.filter((i) => i.state === "waiting" || (i.state === "error" && !documentFileError(i.file)));
  const finishedCount = done.length + (phase === "select" ? 0 : failed.length);

  const patch = (key: string, changes: Partial<BatchItem>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...changes } : i)));

  function addFiles(list: FileList | File[] | null) {
    if (!list || locked) return;
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    const merged = mergeBatchFiles(
      items.map((i) => i.file),
      incoming,
    );
    const known = new Set(items.map((i) => i.key));
    setItems([...items, ...merged.files.filter((f) => !known.has(fileKey(f))).map(toItem)]);
    const parts = [
      merged.duplicates > 0 && `${merged.duplicates} arquivo${merged.duplicates > 1 ? "s já estavam" : " já estava"} na lista`,
      merged.overLimit > 0 && `${merged.overLimit} ficou${merged.overLimit > 1 ? "ram" : ""} de fora (até ${BATCH_MAX_FILES} por envio)`,
    ].filter(Boolean);
    setNotice(parts.length ? `${parts.join("; ")}.` : undefined);
  }

  /** Envia um por vez: se um arquivo falhar, os outros continuam. */
  async function sendAll(v: Values, queue: BatchItem[]) {
    stopRef.current = false;
    setStopping(false);
    setPhase("sending");
    let ok = 0;
    let ko = 0;
    for (const item of queue) {
      if (stopRef.current) break;
      const requestId = item.requestId ?? newRequestId();
      patch(item.key, { state: "sending", error: undefined, requestId });
      try {
        await withRequestId(requestId, () =>
          services.documents.create(
            {
              name: item.name,
              description: "",
              categoryId: v.categoryId,
              folderId: v.folderId || null,
              departmentId: v.departmentId,
              status: v.status,
              access: v.access.scope === "department" ? { ...v.access, departmentId: v.departmentId } : v.access,
            },
            item.file,
          ),
        );
        patch(item.key, { state: "done", requestId: undefined });
        ok++;
      } catch (e) {
        patch(item.key, { state: "error", error: errorMessage(e), requestId: isRetriable(e) ? requestId : undefined });
        ko++;
      }
    }
    setPhase("finished");
    if (ok > 0) {
      await queryClient.invalidateQueries();
      notifySuccess(
        ok === 1 ? "1 documento adicionado" : `${ok} documentos adicionados`,
        ko > 0 ? `${ko} não ${ko > 1 ? "foram enviados" : "foi enviado"}: veja os detalhes na lista.` : undefined,
      );
    } else if (ko > 0) {
      notifyError(new Error("Nenhum arquivo foi enviado. Veja os detalhes na lista."));
    }
  }

  /** Confere as configurações e envia a fila (fora do handleSubmit para poder ler o sinal de parada). */
  async function start(queue: BatchItem[], before?: () => void) {
    if (!(await trigger())) return;
    before?.();
    await sendAll(getValues(), queue);
  }

  function onSubmit() {
    if (pending.length === 0) {
      setNotice(items.length ? "Nenhum arquivo pode ser enviado: confira os avisos na lista." : "Escolha pelo menos um arquivo.");
      return;
    }
    setNotice(undefined);
    void start(pending);
  }

  function retry() {
    const keys = new Set(leftover.map((i) => i.key));
    void start(leftover, () => setItems((list) => list.map((i) => (keys.has(i.key) ? { ...i, state: "waiting", error: undefined } : i))));
  }

  const total = items.length;
  const current = items.find((i) => i.state === "sending");

  return (
    <DialogContent
      size="lg"
      modal
      title="Enviar vários arquivos"
      description={
        isDemoMode
          ? "Cada arquivo vira um documento, com as mesmas configurações. Nesta demonstração, os arquivos ficam só neste navegador."
          : "Cada arquivo vira um documento próprio, com as mesmas configurações abaixo. O nome de cada documento é o nome do arquivo (dá para renomear depois)."
      }
      footer={
        phase === "select" ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={onSubmit} disabled={pending.length === 0}>
              <FileUp /> {pending.length <= 1 ? "Enviar arquivo" : `Enviar ${pending.length} arquivos`}
            </Button>
          </>
        ) : sending ? (
          <>
            <Button variant="ghost" onClick={() => {
                stopRef.current = true;
                setStopping(true);
              }}
              disabled={stopping}
            >
              {stopping ? "Parando…" : "Parar depois deste"}
            </Button>
            <Button variant="primary" loading>
              Enviando {Math.min(finishedCount + 1, total)} de {total}
            </Button>
          </>
        ) : (
          <>
            {leftover.length > 0 && (
              <Button variant="secondary" onClick={retry}>
                {failed.length > 0 ? "Tentar de novo" : "Continuar"} ({leftover.length})
              </Button>
            )}
            <Button variant="primary" onClick={onClose}>
              Concluir
            </Button>
          </>
        )
      }
    >
      <div className="space-y-6">
        <section>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-medium">
              Arquivos <span className="text-gold-fg">*</span>
            </p>
            {total > 0 && (
              <p className="text-[12px] text-fg-subtle" aria-live="polite">
                {locked ? `${done.length} de ${total} enviado${done.length === 1 ? "" : "s"}` : `${total} escolhido${total === 1 ? "" : "s"}`}
                {failed.length > 0 && ` · ${failed.length} com problema`}
              </p>
            )}
          </div>

          {!locked && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors",
                dragging ? "border-gold/70 bg-gold/[0.06]" : "border-line-strong bg-sunken",
              )}
            >
              <FileUp className="size-5 text-fg-subtle" aria-hidden />
              <p className="text-[13px] text-fg-muted">
                Arraste os arquivos para cá ou{" "}
                <button type="button" onClick={() => inputRef.current?.click()} className="font-semibold text-gold-fg hover:underline">
                  escolha no computador ou celular
                </button>
              </p>
              <p className="text-[12px] text-fg-subtle">
                {DOCUMENT_FILE_HINT} Até {BATCH_MAX_FILES} arquivos por envio.
              </p>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={DOCUMENT_FILE_ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {notice && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
              {notice}
            </p>
          )}

          {sending && <Progress className="mb-3" value={finishedCount} max={total} label="Arquivos enviados" />}

          {total > 0 && (
            <ul aria-label="Arquivos escolhidos" className={cn("max-h-72 space-y-1.5 overflow-y-auto", !locked && "mt-3")}>
              {items.map((item) => (
                <li key={item.key} className={cn("flex items-center gap-3 rounded-lg border bg-sunken px-3 py-2", item.state === "error" ? "border-danger/40" : "border-line")}>
                  <FileTypeIcon name={item.file.name} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium" title={item.file.name}>
                      {item.file.name}
                    </p>
                    <p className={cn("truncate text-[12px]", item.state === "error" ? "text-danger" : "text-fg-subtle")}>
                      {item.state === "error" ? item.error : `${formatBytes(item.file.size)} · documento “${item.name}”`}
                    </p>
                  </div>
                  <ItemStatus item={item} locked={locked} onRemove={() => setItems((list) => list.filter((i) => i.key !== item.key))} />
                </li>
              ))}
            </ul>
          )}
          {current && <p className="sr-only" aria-live="polite">{`Enviando ${current.file.name}`}</p>}
        </section>

        <fieldset disabled={locked} className="space-y-6 disabled:opacity-70">
          <section className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Categoria"
              required
              error={categoriesFailed ? "Não foi possível carregar as categorias. Feche e abra a janela para tentar de novo." : formState.errors.categoryId?.message}
            >
              <Select {...register("categoryId", { onChange: () => setValue("folderId", "") })}>
                <option value="">Selecione…</option>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Pasta" optional hint={categoryId && folderChoices.length === 0 ? "Esta categoria ainda não tem pastas." : undefined}>
              <Select {...register("folderId")} disabled={!categoryId || folderChoices.length === 0}>
                <option value="">Sem pasta (raiz da categoria)</option>
                {folderChoices.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Departamento" required error={formState.errors.departmentId?.message}>
              <Select {...register("departmentId")}>
                {dir.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Situação" required>
              <Select {...register("status")}>
                <option value="current">Vigente</option>
                <option value="draft">Em elaboração</option>
              </Select>
            </Field>
          </section>

          <section className="space-y-3">
            <p className="text-[13px] font-medium">Quem pode acessar</p>
            <Controller
              control={control}
              name="access"
              render={({ field }) => (
                <AudiencePicker
                  name="batch-access"
                  value={field.value}
                  onChange={field.onChange}
                  scopes={[...DOC_SCOPES]}
                  labels={DOC_SCOPE_LABELS}
                  departmentId={departmentId}
                  error={audienceError(formState.errors.access)}
                />
              )}
            />
            <div className="rounded-lg border border-line bg-sunken px-4 py-3">
              <AudienceSummary module="documents" audience={accessValue} departmentId={departmentId} labels={DOC_SCOPE_LABELS} alwaysIncluded={access.user ? [access.user.id] : []} />
            </div>
          </section>
        </fieldset>
      </div>
    </DialogContent>
  );
}

function ItemStatus({ item, locked, onRemove }: { item: BatchItem; locked: boolean; onRemove: () => void }) {
  if (!locked) {
    return (
      <button type="button" onClick={onRemove} className="grid size-8 shrink-0 place-items-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg" aria-label={`Tirar ${item.file.name} da lista`}>
        <X className="size-4" />
      </button>
    );
  }
  const meta = {
    waiting: { icon: <Clock className="size-4 text-fg-subtle" />, label: "Na fila" },
    sending: { icon: <Loader2 className="size-4 animate-spin text-gold" />, label: "Enviando" },
    done: { icon: <CheckCircle2 className="size-4 text-ok" />, label: "Enviado" },
    error: { icon: <XCircle className="size-4 text-danger" />, label: "Não enviado" },
  }[item.state];
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-fg-muted">
      {meta.icon}
      <span className="max-sm:sr-only">{meta.label}</span>
    </span>
  );
}
