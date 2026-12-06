"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { Sheet, BigSheetContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Filtros no celular: só a busca e um botão "Filtros" ficam na tela; o resto
 * (seletores, pílulas, visualização) abre numa folha por baixo. Assim a lista
 * começa logo abaixo do título, em vez de depois de uma pilha de campos.
 */
export function MobileFilters({
  search,
  active = 0,
  onClear,
  title = "Filtros",
  resultLabel,
  children,
  className,
}: {
  search?: ReactNode;
  /** Quantos filtros estão diferentes do padrão (aparece no botão). */
  active?: number;
  onClear?: () => void;
  title?: string;
  /** Texto do botão que fecha a folha, ex.: "Ver 12 documentos". */
  resultLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("flex w-full items-center gap-2", className)}>
      {search && <div className="min-w-0 flex-1 [&_input]:h-11 [&_input]:rounded-xl">{search}</div>}
      <Sheet open={open} onOpenChange={setOpen}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={active ? `${title}: ${active} ${active === 1 ? "ativo" : "ativos"}` : title}
          className={cn(
            "press relative inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-[14px] font-semibold",
            active ? "border-gold/50 bg-gold/10 text-gold-fg" : "border-line-strong text-fg",
            !search && "w-full justify-center",
          )}
        >
          <SlidersHorizontal className="size-[18px]" aria-hidden />
          {title}
          {active > 0 && <span className="count grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 font-bold text-gold-ink">{active}</span>}
        </button>
        <BigSheetContent
          title={title}
          footer={
            <>
              <Button variant="primary" size="lg" className="w-full" onClick={() => setOpen(false)}>
                {resultLabel ?? "Ver resultados"}
              </Button>
              {onClear && active > 0 && (
                <Button variant="ghost" size="lg" className="w-full" onClick={onClear}>
                  Limpar filtros
                </Button>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-5">{children}</div>
        </BigSheetContent>
      </Sheet>
    </div>
  );
}

/** Campo com rótulo dentro da folha de filtros. Os seletores ocupam a largura toda. */
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="eyebrow">{label}</span>
      {/* Na folha, tudo com tamanho de dedo: seletores de 44 px e pílulas maiores. */}
      <div className="[&_[role=combobox]]:h-11 [&_[role=combobox]]:w-full [&_[role=combobox]]:text-[15px] [&_button[aria-pressed]]:h-10 [&_button[aria-pressed]]:px-3.5 [&_button[aria-pressed]]:text-[14px] [&>*]:w-full">{children}</div>
    </div>
  );
}

/**
 * Botão flutuante do celular para a ação principal da tela (ao alcance do polegar,
 * acima da barra de baixo). Do tablet para cima não aparece: o botão fica no cabeçalho.
 */
export function Fab({ icon, label, onClick, href }: { icon: ReactNode; label: string } & ({ onClick: () => void; href?: never } | { href: string; onClick?: never })) {
  const classes =
    "fab press fixed right-4 bottom-[calc(78px+env(safe-area-inset-bottom))] z-30 inline-flex h-14 items-center gap-2 rounded-full bg-gold pr-5 pl-4 text-[15px] font-bold text-gold-ink shadow-[0_12px_28px_-8px_rgba(225,175,55,0.6)] md:hidden [&_svg]:size-[22px]";
  return (
    <>
      {href ? (
        <Link href={href} className={classes}>
          {icon}
          {label}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={classes}>
          {icon}
          {label}
        </button>
      )}
    </>
  );
}
