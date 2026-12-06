"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarClock, CheckCheck, ClipboardCheck, FileText, Lock, Sparkles, Ticket } from "lucide-react";
import type { AppNotification } from "@/types";
import { services } from "@/services";
import { useNotifications } from "@/hooks/use-data";
import { useAction } from "@/hooks/use-action";
import { useSession } from "@/stores/session";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isDemoMode } from "@/lib/mode";
import { errorMessage } from "@/lib/notify";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, InlineLoader } from "@/components/shared/states";

export const NOTIFICATION_ICONS: Record<AppNotification["kind"], React.ReactNode> = {
  document_shared: <FileText />,
  event_updated: <CalendarClock />,
  campaign_closed: <Lock />,
  campaign_shared: <Ticket />,
  meeting_registered: <ClipboardCheck />,
  content_approved: <Sparkles />,
  report_shared: <FileText />,
};

/** Separa as notificações em Hoje / Esta semana / Anteriores (na ordem recebida). */
export function groupNotifications<T extends { createdAt: string }>(items: T[], now = new Date()) {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekAgo = startOfDay - 6 * 24 * 60 * 60 * 1000;
  const groups: { title: string; items: T[] }[] = [
    { title: "Hoje", items: [] },
    { title: "Esta semana", items: [] },
    { title: "Anteriores", items: [] },
  ];
  for (const n of items) {
    const t = new Date(n.createdAt).getTime();
    groups[t >= startOfDay ? 0 : t >= weekAgo ? 1 : 2].items.push(n);
  }
  return groups.filter((g) => g.items.length > 0);
}

/** Notificações internas — nenhum e-mail ou mensagem externa é enviado. */
export function NotificationsButton() {
  const router = useRouter();
  const userId = useSession((s) => s.userId) ?? "";
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useNotifications();
  const [open, setOpen] = useState(false);

  // Tempo real (quando a fonte de dados oferece): novas notificações atualizam a lista sem recarregar a página.
  useEffect(() => {
    const service = services.notifications;
    if (!userId || !service.subscribe) return;
    return service.subscribe(() => {
      void queryClient.invalidateQueries({ queryKey: [userId, "notifications"] });
    });
  }, [userId, queryClient]);

  const markRead = useAction((id: string) => services.notifications.markRead(id));
  const markAll = useAction(() => services.notifications.markAllRead(), { success: "Notificações marcadas como lidas" });
  const unread = (data ?? []).filter((n) => !n.readBy.includes(userId)).length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="relative grid size-9 shrink-0 place-items-center rounded-lg border border-line-strong text-fg-muted hover:bg-surface-2 hover:text-fg data-[state=open]:bg-surface-2"
        aria-label={unread > 0 ? `Notificações: ${unread} não lidas` : "Notificações"}
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 grid min-w-[18px] place-items-center rounded-full bg-gold px-1 font-sans text-[11px] tabular-nums leading-[18px] font-semibold text-gold-ink ring-2 ring-bg">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <p className="text-[14px] font-semibold">Notificações</p>
            <p className="text-[12px] text-fg-subtle">{isDemoMode ? "Avisos internos da demonstração" : "Avisos internos da Central"}</p>
          </div>
          {unread > 0 && (
            <Button size="sm" variant="ghost" loading={markAll.pending} onClick={() => markAll.runSafe()}>
              <CheckCheck /> Marcar todas
            </Button>
          )}
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {isLoading && <InlineLoader />}
          {!isLoading && isError && <ErrorState className="py-8" message={errorMessage(error)} onRetry={() => refetch()} />}
          {!isLoading && !isError && (data?.length ?? 0) === 0 && <EmptyState compact title="Nada por aqui" description="Quando algo for compartilhado com você, aparecerá nesta lista." />}
          {groupNotifications(data ?? []).map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h3 className="eyebrow sticky top-0 z-[1] border-b border-line bg-surface/95 px-4 pt-3 pb-1.5 backdrop-blur">{g.title}</h3>
              <ul className="divide-y divide-line">
                {g.items.map((n) => {
                  const isUnread = !n.readBy.includes(userId);
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isUnread) markRead.runSafe(n.id);
                          setOpen(false);
                          router.push(n.href);
                        }}
                        className={cn("flex w-full gap-3 px-4 py-3 text-left hover:bg-surface-2", isUnread && "bg-gold/[0.04]")}
                      >
                        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-fg-muted [&_svg]:size-4">
                          {NOTIFICATION_ICONS[n.kind]}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-2">
                            <span className={cn("text-[13px] leading-snug", isUnread ? "font-semibold text-fg" : "text-fg-muted")}>{n.title}</span>
                            {isUnread && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-gold" aria-label="Não lida" />}
                          </span>
                          <span className="mt-0.5 block text-[12px] leading-snug text-fg-muted">{n.body}</span>
                          <span className="mt-1 block text-[12px] text-fg-subtle">{formatRelative(n.createdAt)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
