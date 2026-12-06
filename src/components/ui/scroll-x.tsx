"use client";

import { useEffect, useRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Faixa com rolagem lateral (abas, pílulas). Quando há mais itens fora da tela,
 * a borda daquele lado esmaece: fica claro que dá para arrastar. A rolagem
 * encaixa no início de cada item.
 */
export function ScrollX({ children, className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.toggleAttribute("data-more-left", el.scrollLeft > 2);
      el.toggleAttribute("data-more-right", el.scrollLeft < max - 2);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={cn("scroll-x overflow-x-auto", className)} {...rest}>
      {children}
    </div>
  );
}
