"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shared/page";
import { ScrollX } from "@/components/ui/scroll-x";

const LINKS = [
  { href: "/financeiro", label: "Visão geral" },
  { href: "/financeiro/lancamentos", label: "Lançamentos" },
  { href: "/financeiro/relatorios", label: "Relatórios" },
];

/** Navegação interna do Financeiro. */
export function FinanceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Seções do Financeiro" className="mb-6">
      <ScrollX className="-mx-4 px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {LINKS.map((l) => {
          const active = pathname === l.href;
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-10 items-center border-b-2 px-3 text-[13.5px] font-medium transition-colors",
                  active ? "border-gold text-fg" : "border-transparent text-fg-muted hover:text-fg",
                )}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
      </ScrollX>
    </nav>
  );
}

/**
 * Cabeçalho único das três abas do Financeiro: título, descrição e abas ficam
 * sempre no mesmo lugar; só a faixa de baixo (texto da aba + botões) muda.
 * Assim a barra de abas não "pula" quando se troca de aba.
 */
export function FinanceHeader({ hint, actions }: { hint?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <>
      <PageHeader eyebrow="Controle interno" title="Financeiro" description="Receitas, despesas e pendências da Atlética." />
      <FinanceNav />
      {(hint || actions) && (
        <div className="-mt-2 mb-5 flex min-h-[38px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-[13px] text-fg-muted">{hint}</p>
          {actions && <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">{actions}</div>}
        </div>
      )}
    </>
  );
}
