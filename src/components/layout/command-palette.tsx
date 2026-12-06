"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as RD from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  CornerDownLeft,
  FilePlus2,
  FolderOpen,
  GraduationCap,
  History,
  Loader2,
  Megaphone,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Ticket,
  Trophy,
  Wallet,
} from "lucide-react";
import type { SearchResult, SearchResultKind } from "@/types";
import { useSearch } from "@/hooks/use-data";
import { useAccess } from "@/hooks/use-access";
import { useSession } from "@/stores/session";
import { useUI } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/notify";
import { Kbd } from "@/components/ui/misc";

const GROUPS: Record<SearchResultKind, { label: string; icon: React.ReactNode }> = {
  campaign: { label: "Campanhas", icon: <Ticket /> },
  event: { label: "Eventos", icon: <CalendarDays /> },
  document: { label: "Documentos", icon: <FolderOpen /> },
  meeting: { label: "Reuniões", icon: <ClipboardList /> },
  finance: { label: "Lançamentos financeiros", icon: <Wallet /> },
  project: { label: "Ensino e Extensão", icon: <GraduationCap /> },
  content: { label: "Marketing", icon: <Megaphone /> },
  team: { label: "Esportes", icon: <Trophy /> },
};
const ORDER: SearchResultKind[] = ["campaign", "event", "document", "meeting", "finance", "project", "team", "content"];
/** Espera entre a digitação e a busca (evita uma consulta ao servidor por tecla). */
const DEBOUNCE_MS = 250;

/** Atalhos mostrados com a busca vazia (só os que o perfil pode usar). */
const QUICK_ACTIONS: { title: string; href: string; icon: React.ReactNode; permission: string }[] = [
  { title: "Nova rifa", href: "/campanhas/nova", icon: <Plus />, permission: "campaigns.create" },
  { title: "Registrar venda", href: "/campanhas", icon: <ReceiptText />, permission: "campaigns.register" },
  { title: "Novo evento", href: "/eventos?novo=1", icon: <CalendarPlus />, permission: "events.create" },
  { title: "Enviar documento", href: "/documentos?novo=1", icon: <FilePlus2 />, permission: "documents.create" },
  { title: "Registrar reunião", href: "/secretaria/registrar", icon: <ClipboardList />, permission: "meetings.create" },
  { title: "Nova receita", href: "/financeiro/lancamentos?novo=income", icon: <ArrowDownCircle />, permission: "finance.register" },
  { title: "Nova despesa", href: "/financeiro/lancamentos?novo=expense", icon: <ArrowUpCircle />, permission: "finance.register" },
];
const RECENT_KEY = "central-yawara:recent-search";
const RECENT_MAX = 5;

type Recent = Pick<SearchResult, "kind" | "id" | "title" | "subtitle" | "href">;

function readRecents(userId: string): Recent[] {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}") as Record<string, Recent[]>;
    return Array.isArray(all[userId]) ? all[userId] : [];
  } catch {
    return [];
  }
}

function saveRecent(userId: string, r: Recent) {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}") as Record<string, Recent[]>;
    const list = [r, ...(all[userId] ?? []).filter((x) => !(x.kind === r.kind && x.id === r.id))].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify({ ...all, [userId]: list }));
  } catch {
    /* navegador sem armazenamento: só não guarda os recentes */
  }
}

/** Item navegável da lista (resultado, recente ou atalho). */
type Row = { key: string; title: string; subtitle?: string; href: string; icon: React.ReactNode; recent?: Recent };

/** Busca global (Ctrl K) nos dados que o perfil em uso pode ver. */
export function CommandPalette() {
  const router = useRouter();
  const open = useUI((s) => s.searchOpen);
  const setOpen = useUI((s) => s.setSearchOpen);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [debounced, setDebounced] = useState("");
  const { data, isFetching, isError, error, refetch } = useSearch(debounced);
  const listRef = useRef<HTMLDivElement>(null);
  const access = useAccess();
  const userId = useSession((s) => s.userId) ?? "anon";
  // Relido a cada abertura (a lista é guardada no navegador).
  const recents = useMemo(() => (open ? readRecents(userId) : []), [open, userId]);
  const empty = query.trim().length < 2;
  const typing = debounced !== query;
  const busy = isFetching || (typing && query.trim().length >= 2);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useUI.getState().searchOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  const results = useMemo(() => (query.trim().length >= 2 && !isError ? (data ?? []) : []), [data, query, isError]);
  const grouped = useMemo(() => {
    const flat: Row[] = [];
    const toRow = (r: Recent): Row => ({ key: `${r.kind}-${r.id}`, title: r.title, subtitle: r.subtitle, href: r.href, icon: GROUPS[r.kind]?.icon, recent: r });
    const groups: { key: string; label: string; items: Row[] }[] = empty
      ? [
          { key: "recent", label: "Abertos recentemente", items: recents.map(toRow) },
          {
            key: "actions",
            label: "Ações rápidas",
            items: QUICK_ACTIONS.filter((a) => access.can(a.permission as Parameters<typeof access.can>[0])).map((a) => ({ key: a.href, title: a.title, href: a.href, icon: a.icon })),
          },
        ]
      : ORDER.map((kind) => ({ key: kind, label: GROUPS[kind].label, items: results.filter((r) => r.kind === kind).map(toRow) }));
    const visible = groups.filter((g) => g.items.length > 0);
    for (const g of visible) flat.push(...g.items);
    return { groups: visible, flat };
  }, [results, empty, recents, access]);

  const go = (r: Row) => {
    if (r.recent) saveRecent(userId, r.recent);
    setOpen(false);
    setQuery("");
    router.push(r.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, grouped.flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && grouped.flat[active]) {
      e.preventDefault();
      go(grouped.flat[active]);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <RD.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <RD.Content className="fixed top-[8vh] left-1/2 z-50 w-[min(94vw,640px)] -translate-x-1/2 overflow-hidden rounded-xl border border-line-strong bg-surface shadow-pop outline-none data-[state=open]:animate-pop-in">
          <RD.Title className="sr-only">Busca global</RD.Title>
          <RD.Description className="sr-only">Procure rifas, eventos, documentos, reuniões, lançamentos, projetos e conteúdos.</RD.Description>
          <div className="flex items-center gap-3 border-b border-line px-4">
            {busy ? <Loader2 className="size-[18px] animate-spin text-gold" /> : <Search className="size-[18px] text-fg-subtle" />}
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Buscar rifas, eventos, documentos, reuniões…"
              aria-label="Buscar na Central"
              className="h-14 flex-1 bg-transparent text-[15px] focus:outline-none"
            />
            {/* Toque: botão "Fechar" no lugar da dica de teclado. */}
            <span className="hidden md:inline">
              <Kbd>Esc</Kbd>
            </span>
            <RD.Close className="-mr-2 h-11 shrink-0 rounded-lg px-2.5 text-[14px] font-semibold text-gold-fg md:hidden">Fechar</RD.Close>
          </div>
          <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2" role="listbox">
            {empty && (
              <p className="flex items-center gap-2 px-3 pt-2 pb-1 text-[12px] text-fg-subtle">
                <History className="size-3.5 shrink-0" aria-hidden /> Digite pelo menos 2 letras para buscar. A busca considera apenas o que o seu perfil pode ver.
              </p>
            )}
            {query.trim().length >= 2 && !busy && isError && (
              <div role="alert" className="flex flex-col items-center gap-3 px-3 py-6 text-center text-[13px] text-fg-muted">
                <span className="flex items-center gap-2 font-medium text-fg">
                  <AlertTriangle className="size-4 text-danger" aria-hidden /> Não foi possível buscar agora.
                </span>
                <span>{errorMessage(error)}</span>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[12.5px] font-medium text-fg hover:bg-surface-2 [&_svg]:size-3.5"
                >
                  <RotateCcw /> Tentar novamente
                </button>
              </div>
            )}
            {query.trim().length >= 2 && !busy && !isError && grouped.flat.length === 0 && (
              <p className="px-3 py-6 text-center text-[13px] text-fg-muted">Nenhum resultado para “{query}”.</p>
            )}
            {grouped.groups.map((g) => (
              <div key={g.key} className="mb-1">
                <div className="eyebrow px-3 pt-3 pb-1.5">{g.label}</div>
                {g.items.map((r) => {
                  const index = grouped.flat.indexOf(r);
                  const isActive = index === active;
                  return (
                    <button
                      key={r.key}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-index={index}
                      onMouseMove={() => setActive(index)}
                      onClick={() => go(r)}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left", isActive ? "bg-surface-2" : "")}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-md border border-line bg-surface-2 text-fg-muted [&_svg]:size-4">
                        {r.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{r.title}</span>
                        {r.subtitle && <span className="block truncate text-[12px] text-fg-subtle">{r.subtitle}</span>}
                      </span>
                      {isActive && <CornerDownLeft className="hidden size-4 text-fg-subtle md:block" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="hidden items-center gap-4 border-t border-line px-4 py-2.5 text-[12px] text-fg-subtle md:flex">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> navegar
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>Enter</Kbd> abrir
            </span>
          </div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
