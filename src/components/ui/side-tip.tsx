"use client";

import { cloneElement, useState, type FocusEvent, type MouseEvent, type ReactElement } from "react";
import { createPortal } from "react-dom";

type TipTarget = ReactElement<{
  onMouseEnter?: (e: MouseEvent<HTMLElement>) => void;
  onMouseLeave?: (e: MouseEvent<HTMLElement>) => void;
  onFocus?: (e: FocusEvent<HTMLElement>) => void;
  onBlur?: (e: FocusEvent<HTMLElement>) => void;
}>;

/**
 * Rótulo à direita de um ícone (barra lateral recolhida), no mouse e no foco
 * do teclado. Vai num portal para não ser cortado pela rolagem do menu.
 */
export function SideTip({ label, enabled = true, children }: { label: string; enabled?: boolean; children: TipTarget }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  if (!enabled) return children;
  const show = (e: { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ top: r.top + r.height / 2, left: r.right + 10 });
  };
  const hide = () => setPos(null);
  const props = children.props;
  return (
    <>
      {cloneElement(children, {
        onMouseEnter: (e) => (show(e), props.onMouseEnter?.(e)),
        onMouseLeave: (e) => (hide(), props.onMouseLeave?.(e)),
        onFocus: (e) => (show(e), props.onFocus?.(e)),
        onBlur: (e) => (hide(), props.onBlur?.(e)),
      })}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            style={{ top: pos.top, left: pos.left }}
            className="pointer-events-none fixed z-[70] -translate-y-1/2 animate-fade-in rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap text-fg shadow-pop"
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  );
}
