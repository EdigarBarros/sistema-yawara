"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, MessageCircle, ShieldCheck } from "lucide-react";
import type { DocumentFolder, FolderShare } from "@/types";
import { services } from "@/services";
import { useAction } from "@/hooks/use-action";
import { confirmAction } from "@/components/shared/confirm";
import { errorMessage, notifySuccess } from "@/lib/notify";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ChoiceCards, Field, Input } from "@/components/ui/form";
import { FormAlert } from "@/components/shared/form-alert";
import { Skeleton } from "@/components/ui/misc";

type Expiry = "1" | "7" | "30" | "never";

const EXPIRY_OPTIONS: { value: Expiry; label: string; description: string }[] = [
  { value: "1", label: "1 dia", description: "Para uma entrega rápida." },
  { value: "7", label: "7 dias", description: "O mais comum." },
  { value: "30", label: "30 dias", description: "Para um projeto em andamento." },
  { value: "never", label: "Sem prazo", description: "Vale até você desativar." },
];

/** Endereço público do link (no mesmo site da Central). */
export function shareUrl(token: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/compartilhado/${token}`;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function whatsappHref(folder: DocumentFolder, url: string) {
  const text = `Olá! Compartilhei com você a pasta "${folder.name}" da Atlética Yawara. É só abrir o link para ver e baixar os documentos: ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const STATUS_LABEL: Record<FolderShare["status"], string> = { active: "Ativo", expired: "Expirado", revoked: "Desativado" };

/** Compartilhar uma pasta por link: criar, copiar, enviar pelo WhatsApp e desativar. */
export function ShareFolderDialog({ open, onOpenChange, folder }: { open: boolean; onOpenChange: (o: boolean) => void; folder: DocumentFolder }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <ShareFolderBody folder={folder} onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function ShareFolderBody({ folder, onClose }: { folder: DocumentFolder; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ["folderShares", folder.id];
  const shares = useQuery({ queryKey: key, queryFn: () => services.documents.listShares(folder.id) });
  const [label, setLabel] = useState("");
  const [expiry, setExpiry] = useState<Expiry>("7");
  const [error, setError] = useState<string>();
  const [created, setCreated] = useState<FolderShare | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const create = useAction(
    () => services.documents.createShare({ folderId: folder.id, label, expiresInDays: expiry === "never" ? null : (Number(expiry) as 1 | 7 | 30) }),
    { silentError: true },
  );
  const revoke = useAction((id: string) => services.documents.revokeShare(id), { success: "Link desativado" });

  const copy = async (share: FolderShare) => {
    const ok = await copyText(shareUrl(share.token));
    if (ok) {
      setCopied(share.id);
      notifySuccess("Link copiado", "Agora é só colar na conversa.");
      setTimeout(() => setCopied((c) => (c === share.id ? null : c)), 2500);
    }
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(undefined);
    try {
      const share = await create.run();
      setCreated(share);
      setLabel("");
      await qc.invalidateQueries({ queryKey: key });
      void copy(share);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const others = (shares.data ?? []).filter((s) => s.id !== created?.id);
  const active = others.filter((s) => s.status === "active");
  const inactive = others.filter((s) => s.status !== "active").slice(0, 5);

  return (
    <DialogContent
      size="md"
      title={`Compartilhar “${folder.name}”`}
      description="Quem receber o link vê e baixa os documentos desta pasta (e das subpastas) direto na Central, sem precisar de login."
      footer={
        <Button variant="ghost" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      {created ? (
        <div className="rounded-xl border border-gold/40 bg-gold/[0.07] p-4">
          <p className="flex items-center gap-2 text-[13.5px] font-semibold text-fg">
            <Check className="size-4 text-gold-fg" /> Link criado{created.label ? ` para ${created.label}` : ""}
          </p>
          <div className="mt-3 flex gap-2">
            <Input readOnly value={shareUrl(created.token)} onFocus={(e) => e.currentTarget.select()} aria-label="Link de compartilhamento" className="font-mono text-[12px]" />
            <Button variant="primary" onClick={() => void copy(created)}>
              {copied === created.id ? <Check /> : <Copy />} {copied === created.id ? "Copiado" : "Copiar"}
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={whatsappHref(folder, shareUrl(created.token))} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "sm")}>
              <MessageCircle /> Enviar pelo WhatsApp
            </a>
            <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>
              Criar outro link
            </Button>
          </div>
          <p className="mt-3 text-[12px] text-fg-muted">{created.expiresAt ? `Vale até ${formatDateTime(created.expiresAt)}.` : "Vale até você desativar."}</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Para quem é?" optional hint="Só para você lembrar depois (ex.: Diretora de Eventos).">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex.: Diretora de Eventos" maxLength={80} />
          </Field>
          <Field label="Validade do link">
            <ChoiceCards name="share-expiry" value={expiry} onChange={setExpiry} options={EXPIRY_OPTIONS} ariaLabel="Validade do link" />
          </Field>
          <FormAlert message={error} />
          <Button type="submit" variant="primary" className="w-full" loading={create.pending}>
            <Link2 /> Criar link e copiar
          </Button>
        </form>
      )}

      <p className="mt-4 flex items-start gap-2 text-[12px] text-fg-subtle">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        Só leitura. Aparecem apenas os documentos que você pode ver; arquivados ficam de fora. Você pode desativar o link a qualquer momento.
      </p>

      <section className="mt-5">
        <h3 className="eyebrow mb-2">Links desta pasta</h3>
        {shares.isLoading ? (
          <Skeleton className="h-14 w-full" />
        ) : shares.isError ? (
          <FormAlert message={errorMessage(shares.error)} />
        ) : active.length + inactive.length === 0 ? (
          <p className="text-[13px] text-fg-muted">{created ? "Nenhum outro link." : "Nenhum link criado ainda."}</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {[...active, ...inactive].map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-fg">{s.label || "Sem nome"}</p>
                  <p className="text-[12px] text-fg-muted">
                    <span className={cn(s.status === "active" ? "text-gold-fg" : "text-fg-subtle")}>{STATUS_LABEL[s.status]}</span>
                    {" · "}
                    {s.status === "active" ? (s.expiresAt ? `até ${formatDateTime(s.expiresAt)}` : "sem prazo") : `criado ${formatRelative(s.createdAt)}`}
                    {" · "}
                    {s.opens === 1 ? "aberto 1 vez" : `aberto ${s.opens} vezes`}
                    {s.createdByName ? ` · por ${s.createdByName}` : ""}
                  </p>
                </div>
                {s.status === "active" && (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="secondary" onClick={() => void copy(s)}>
                      {copied === s.id ? <Check /> : <Copy />} {copied === s.id ? "Copiado" : "Copiar"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: "Desativar este link?",
                          description: "Quem tiver o link deixa de conseguir abrir a pasta na hora. Para compartilhar de novo, crie outro link.",
                          confirmLabel: "Desativar link",
                          tone: "danger",
                        });
                        if (!ok) return;
                        await revoke.runSafe(s.id);
                        await qc.invalidateQueries({ queryKey: key });
                      }}
                    >
                      Desativar
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </DialogContent>
  );
}
