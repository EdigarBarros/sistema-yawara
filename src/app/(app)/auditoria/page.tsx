"use client";

import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, Copy, Filter, MoreHorizontal, RotateCcw, ScrollText, Trash2, X } from "lucide-react";
import type { AuditLogEntry, AuditOutcome, AuditQuery } from "@/types";
import { services } from "@/services";
import { useAccess } from "@/hooks/use-access";
import { useAction } from "@/hooks/use-action";
import { useDirectory } from "@/hooks/use-data";
import { useSession } from "@/stores/session";
import { MODULES } from "@/lib/modules";
import { formatDateTime } from "@/lib/format";
import { errorMessage } from "@/lib/notify";
import { isDemoMode } from "@/lib/mode";
import { isSupportRole } from "@/lib/support";
import type { Tone } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { PageHeader } from "@/components/shared/page";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterSelect, Toolbar } from "@/components/shared/filters";
import { FilterField, MobileFilters } from "@/components/shared/mobile-filters";
import { useIsPhone } from "@/hooks/use-media";
import { DemoNotice, EmptyState, ErrorState, RestrictedState } from "@/components/shared/states";
import { confirmAction } from "@/components/shared/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { actionLabel, moduleLabel, resourceLabel } from "./audit-labels";

/** Registros por página (cursor). */
const PAGE_SIZE = 50;

type FilterField = "module" | "actorId" | "outcome" | "resourceId";
type ActiveFilter = { field: FilterField; value: string } | null;

const OUTCOMES: Record<AuditOutcome, { label: string; tone: Tone }> = {
  success: { label: "Sucesso", tone: "ok" },
  denied: { label: "Recusada", tone: "danger" },
  failed: { label: "Falhou", tone: "warn" },
};

/** Link para o registro, quando ele tem página própria (o acesso é conferido na própria página). */
function resourceHref(e: AuditLogEntry): string | null {
  if (!e.resourceId) return null;
  const id = encodeURIComponent(e.resourceId);
  switch (e.resourceType) {
    case "campaign":
      return `/campanhas/${id}`;
    case "event":
      return `/eventos/${id}`;
    case "document":
      return `/documentos/${id}`;
    case "meeting":
      return `/secretaria/${id}`;
    case "project":
      return `/extensao/${id}`;
    case "content":
      return `/marketing?item=${id}`;
    case "financeEntry":
      return `/financeiro/lancamentos?id=${id}`;
    default:
      return null;
  }
}

function toQuery(filter: ActiveFilter): AuditQuery {
  if (!filter) return {};
  switch (filter.field) {
    case "module":
      return { module: filter.value as AuditQuery["module"] };
    case "actorId":
      return { actorId: filter.value };
    case "outcome":
      return { outcome: filter.value as AuditOutcome };
    case "resourceId":
      return { resourceId: filter.value };
  }
}

export default function AuditPage() {
  const access = useAccess();
  const dir = useDirectory();
  const uid = useSession((s) => s.userId) ?? "anon";
  const allowed = access.can("audit.view");
  const [filter, setFilter] = useState<ActiveFilter>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const phone = useIsPhone();

  const audit = useInfiniteQuery({
    queryKey: [uid, "audit", filter?.field ?? "", filter?.value ?? ""],
    queryFn: ({ pageParam }) => services.audit.list({ ...toQuery(filter), after: pageParam, pageSize: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: allowed,
    retry: false,
  });

  // Suporte do sistema: apaga registros (o servidor aceita até 100 por chamada).
  const support = !isDemoMode && isSupportRole(access.role?.id);
  const removeLogs = useAction(
    async (ids: string[]) => {
      for (let i = 0; i < ids.length; i += 100) await services.audit.remove(ids.slice(i, i + 100));
      return ids.length;
    },
    { success: (n) => (n === 1 ? "Registro apagado" : `${n} registros apagados`) },
  );
  const confirmRemove = async (ids: string[]) => {
    const many = ids.length > 1;
    const ok = await confirmAction({
      title: many ? `Apagar ${ids.length} registros da auditoria?` : "Apagar este registro da auditoria?",
      description: many
        ? `Serão apagados os ${ids.length} registros que estão carregados nesta tela${filter ? ", com o filtro atual" : ""}. Os que ainda não foram carregados ficam. Não dá para desfazer; fica um registro dizendo quantos foram apagados e por quem.`
        : "Não dá para desfazer. Fica um registro dizendo que foi apagado e por quem.",
      confirmLabel: many ? `Apagar ${ids.length} registros` : "Apagar",
      tone: "danger",
      typeToConfirm: many ? "APAGAR" : undefined,
    });
    if (ok) await removeLogs.runSafe(ids);
  };
  const deleteButton = (e: AuditLogEntry) =>
    support && (
      <Button size="sm" variant="ghost" className="text-danger" disabled={removeLogs.pending} onClick={() => void confirmRemove([e.id])}>
        <Trash2 /> Apagar registro
      </Button>
    );

  if (!allowed) {
    return (
      <RestrictedState
        title="Auditoria disponível só para quem tem a permissão"
        description={
          isDemoMode
            ? undefined
            : "A auditoria exige a permissão “Consultar a auditoria”. Se precisar de acesso, fale com a presidência."
        }
      />
    );
  }

  const rows = audit.data?.pages.flatMap((p) => p.entries) ?? [];
  const valueOf = (field: FilterField) => (filter?.field === field ? filter.value : "");
  const choose = (field: FilterField) => (value: string) => setFilter(value ? { field, value } : null);

  const authorName = (e: AuditLogEntry) => {
    if (!e.actorId) return e.actorName || "Sistema";
    return dir.member(e.actorId)?.name ?? (e.actorName || "Integrante removido");
  };

  const resourceCell = (e: AuditLogEntry) => {
    const label = resourceLabel(e);
    if (!e.resourceId) return <span className="text-fg-muted">{label}</span>;
    const href = resourceHref(e);
    return (
      <span className="flex min-w-0 flex-col">
        {href ? (
          <Link href={href} onClick={(ev) => ev.stopPropagation()} className="truncate text-fg hover:text-gold-fg hover:underline">
            {label}
          </Link>
        ) : (
          <span className="truncate">{label}</span>
        )}
      </span>
    );
  };

  const outcomeBadge = (e: AuditLogEntry) => {
    const meta = OUTCOMES[e.outcome] ?? { label: e.outcome, tone: "neutral" as Tone };
    return (
      <Badge tone={meta.tone} dot>
        {meta.label}
      </Badge>
    );
  };

  const toggle = (e: AuditLogEntry) => setOpenId((cur) => (cur === e.id ? null : e.id));
  const details = (e: AuditLogEntry) => (
    <AuditDetails
      entry={e}
      authorName={authorName(e)}
      extra={deleteButton(e)}
      onFilterResource={
        e.resourceId && filter?.field !== "resourceId"
          ? () => {
              setFilter({ field: "resourceId", value: e.resourceId! });
              setOpenId(null);
            }
          : undefined
      }
    />
  );

  const columns: Column<AuditLogEntry>[] = [
    { key: "at", header: "Data e hora", className: "whitespace-nowrap tnum text-fg-muted", cell: (e) => formatDateTime(e.at) },
    { key: "actor", header: "Autor", cell: (e) => <span className="font-medium">{authorName(e)}</span> },
    { key: "module", header: "Módulo", hideBelow: "lg", cell: (e) => <span className="text-fg-muted">{moduleLabel(e.module)}</span> },
    { key: "action", header: "Ação", cell: (e) => <span>{actionLabel(e.action)}</span> },
    { key: "resource", header: "Registro", hideBelow: "xl", cell: resourceCell },
    {
      key: "summary",
      header: "Resumo",
      cell: (e) => <span className={cn("max-w-[420px] text-[13px] text-fg-muted", openId === e.id ? "block" : "line-clamp-2")}>{e.summary}</span>,
    },
    { key: "outcome", header: "Resultado", cell: outcomeBadge },
    {
      key: "open",
      header: <span className="sr-only">Detalhes</span>,
      align: "right" as const,
      cell: (e) => <ChevronDown aria-hidden className={cn("ml-auto size-4 text-fg-subtle transition-transform", openId === e.id && "rotate-180")} />,
    },
  ];

  const memberOptions = [...dir.members].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((m) => ({ value: m.id, label: m.name }));
  const moduleSelect = (
    <FilterSelect
      label="Módulo"
      value={valueOf("module")}
      onChange={choose("module")}
      options={[{ value: "", label: "Todos os módulos" }, ...MODULES.map((m) => ({ value: m.key, label: m.label })), { value: "auth", label: "Acesso e contas" }]}
    />
  );
  const authorSelect = <FilterSelect label="Autor" value={valueOf("actorId")} onChange={choose("actorId")} options={[{ value: "", label: "Todos os autores" }, ...memberOptions]} />;
  const outcomeSelect = (
    <FilterSelect
      label="Resultado"
      value={valueOf("outcome")}
      onChange={choose("outcome")}
      options={[{ value: "", label: "Todos os resultados" }, ...Object.entries(OUTCOMES).map(([value, o]) => ({ value, label: o.label }))]}
    />
  );
  const recordBadge = filter?.field === "resourceId" && (
    <Badge tone="gold" className="h-8 gap-2 pr-1">
      Só um registro
      <button type="button" onClick={() => setFilter(null)} aria-label="Remover filtro de registro" className="grid size-5 place-items-center rounded-full hover:bg-gold/20">
        <X className="size-3" />
      </button>
    </Badge>
  );

  return (
    <>
      <PageHeader
        eyebrow="Administração"
        title="Auditoria"
        description={
          isDemoMode
            ? "Histórico das operações importantes: quem fez, quando, em qual módulo e com qual resultado."
            : support
              ? "Registro oficial das operações importantes, gravado pelo servidor com autor verificado e horário do servidor. Como suporte, você pode apagar registros."
              : "Registro oficial das operações importantes, gravado pelo servidor com autor verificado e horário do servidor. Não pode ser alterado nem apagado pela Central."
        }
        actions={
          <>
            <Button variant="secondary" loading={audit.isRefetching && !audit.isFetchingNextPage} onClick={() => void audit.refetch()}>
              <RotateCcw /> Atualizar
            </Button>
            {support && rows.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" size="icon" aria-label="Mais ações da auditoria" loading={removeLogs.pending}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    tone="danger"
                    icon={<Trash2 />}
                    hint={`Os ${rows.length} registros carregados nesta tela${filter ? " (com o filtro atual)" : ""}`}
                    onSelect={() => void confirmRemove(rows.map((e) => e.id))}
                  >
                    Apagar {rows.length === 1 ? "1 registro" : `${rows.length} registros`}…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />

      {isDemoMode && (
        <DemoNotice className="mb-5">
          Demonstração: esta lista é montada a partir dos históricos dos registros fictícios deste navegador. No ambiente real, a auditoria oficial vem do
          servidor (Cloud Functions), inclui tentativas recusadas, inícios de sessão e exportações, e não pode ser alterada.
        </DemoNotice>
      )}

      <section className="rounded-xl border border-line bg-surface">
        {phone ? (
          <div className="space-y-2 border-b border-line p-3">
            <MobileFilters active={filter && filter.field !== "resourceId" ? 1 : 0} onClear={() => setFilter(null)} resultLabel="Ver registros">
              <p className="text-[13px] text-fg-muted">Um filtro por vez: ao escolher outro, o anterior é substituído.</p>
              <FilterField label="Módulo">{moduleSelect}</FilterField>
              <FilterField label="Autor">{authorSelect}</FilterField>
              <FilterField label="Resultado">{outcomeSelect}</FilterField>
            </MobileFilters>
            {recordBadge}
          </div>
        ) : (
          <Toolbar>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              {moduleSelect}
              {authorSelect}
              {outcomeSelect}
              {recordBadge}
            </div>
            <p className="text-[12px] text-fg-subtle lg:max-w-[260px] lg:text-right">Um filtro por vez: ao escolher outro, o anterior é substituído.</p>
          </Toolbar>
        )}

        {audit.isError && !audit.data ? (
          <ErrorState message={errorMessage(audit.error)} onRetry={() => void audit.refetch()} />
        ) : (
          <>
            <DataTable
              caption="Registros de auditoria"
              rows={rows}
              columns={columns}
              loading={audit.isPending}
              pageSize={10_000}
              getRowId={(e) => e.id}
              onRowClick={toggle}
              expandedId={openId}
              renderExpanded={details}
              rowClassName={(e) => (e.outcome !== "success" ? "bg-danger/[0.03]" : undefined)}
              mobileCard={(e) => (
                <div className="min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 truncate font-semibold">{actionLabel(e.action)}</p>
                    {outcomeBadge(e)}
                  </div>
                  <p className="text-[12px] text-fg-subtle">
                    {formatDateTime(e.at)} · {authorName(e)} · {moduleLabel(e.module)}
                  </p>
                  <p className={cn("text-[12.5px] text-fg-muted", openId !== e.id && "line-clamp-2")}>{e.summary}</p>
                </div>
              )}
              empty={
                <EmptyState
                  icon={<ScrollText />}
                  title="Nenhum registro encontrado"
                  description={filter ? "Nenhuma operação corresponde ao filtro escolhido." : "As operações importantes aparecem aqui assim que forem realizadas."}
                  action={
                    filter && (
                      <Button variant="secondary" size="sm" onClick={() => setFilter(null)}>
                        Limpar filtro
                      </Button>
                    )
                  }
                />
              }
            />
            {audit.isFetchNextPageError && (
              <p role="alert" className="flex items-center justify-center gap-2 border-t border-line px-4 py-3 text-[12.5px] text-danger">
                <AlertTriangle className="size-4" aria-hidden /> {errorMessage(audit.error)}
              </p>
            )}
            {audit.hasNextPage && (
              <div className="flex justify-center border-t border-line px-4 py-3">
                <Button variant="secondary" loading={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>
                  Carregar mais
                </Button>
              </div>
            )}
            {rows.length > 0 && !audit.hasNextPage && !audit.isPending && (
              <p className="border-t border-line px-4 py-3 text-center text-[12px] text-fg-subtle">
                {rows.length === 1 ? "1 registro" : `${rows.length} registros`} · fim da lista
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}

/** Detalhes de um registro aberto: resumo inteiro, dados extras e identificadores atrás de "Copiar". */
function AuditDetails({ entry: e, authorName, onFilterResource, extra }: { entry: AuditLogEntry; authorName: string; onFilterResource?: () => void; extra?: React.ReactNode }) {
  const facts = Object.entries(e.details ?? {}).filter(([, v]) => v !== null && v !== "");
  return (
    <div className="grid gap-3 rounded-lg border border-line bg-surface p-4 text-[13px] md:grid-cols-[1fr_auto]" onClick={(ev) => ev.stopPropagation()}>
      <div className="min-w-0 space-y-2.5">
        <p className="text-fg">{e.summary}</p>
        <p className="text-[12px] text-fg-subtle">
          {formatDateTime(e.at)} · {authorName}
          {e.onBehalfByName && ` (pelo suporte: ${e.onBehalfByName})`} · {moduleLabel(e.module)} · {resourceLabel(e)}
        </p>
        {facts.length > 0 && (
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k} className="flex min-w-0 gap-2">
                <dt className="shrink-0 text-fg-subtle">{k}</dt>
                <dd className="min-w-0 truncate text-fg-muted">{String(v)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-2 md:max-w-[260px] md:justify-end">
        {e.resourceId && <CopyButton label="Copiar ID do registro" value={e.resourceId} />}
        <CopyButton label="Copiar código da operação" value={e.requestId ? `${e.action} · ${e.requestId}` : e.action} />
        {onFilterResource && (
          <Button size="sm" variant="ghost" onClick={onFilterResource}>
            <Filter /> Só este registro
          </Button>
        )}
        {extra}
      </div>
    </div>
  );
}

function CopyButton({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      title={value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          /* sem área de transferência: o valor fica no título do botão */
        }
      }}
    >
      {done ? <Check /> : <Copy />} {done ? "Copiado" : label}
    </Button>
  );
}
