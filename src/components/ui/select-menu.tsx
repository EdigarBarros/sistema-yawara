"use client";

import {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import * as PO from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  group?: string;
  disabled?: boolean;
}

/** Texto puro de um nó (rótulos de <option> montados com {a} · {b}). */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

/** Lê <option> e <optgroup> (inclusive dentro de fragmentos e listas) como opções. */
export function optionsFromChildren(children: ReactNode, group?: string): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (
      !isValidElement<{
        children?: ReactNode;
        value?: unknown;
        label?: string;
        disabled?: boolean;
      }>(child)
    )
      return;
    if (child.type === Fragment) out.push(...optionsFromChildren(child.props.children, group));
    else if (child.type === "optgroup") out.push(...optionsFromChildren(child.props.children, child.props.label));
    else if (child.type === "option") {
      const label = textOf(child.props.children);
      out.push({
        value: child.props.value === undefined ? label : String(child.props.value),
        label,
        group,
        disabled: child.props.disabled,
      });
    }
  });
  return out;
}

interface SelectMenuProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  id?: string;
  className?: string;
  /** "field" para formulários (40 px); "filter" para barras de filtro (36 px). */
  variant?: "field" | "filter";
  placeholder?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
  "aria-required"?: boolean | "true" | "false";
  onBlur?: () => void;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Seletor com a mesma cara dos menus da Central (no lugar do <select> nativo,
 * que muda de aparência em cada sistema). Teclado: setas, Home/End, Enter,
 * Esc e digitar as primeiras letras.
 */
export const SelectMenu = forwardRef<HTMLButtonElement, SelectMenuProps>(function SelectMenu(
  { value, onChange, options, disabled, id, className, variant = "field", placeholder = "Selecione…", onBlur, onClick, ...aria },
  ref,
) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  const enabledFrom = useCallback(
    (start: number, step: 1 | -1) => {
      for (let i = start; i >= 0 && i < options.length; i += step) if (!options[i].disabled) return i;
      return -1;
    },
    [options],
  );

  const openList = () => {
    if (disabled) return;
    setActive(selectedIndex >= 0 ? selectedIndex : Math.max(0, enabledFrom(0, 1)));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const choose = (i: number) => {
    const o = options[i];
    if (!o || o.disabled) return;
    setOpen(false);
    if (o.value !== value) onChange(o.value);
  };

  const onListKey = (e: KeyboardEvent) => {
    const move = (next: number) => {
      if (next >= 0) setActive(next);
      e.preventDefault();
    };
    switch (e.key) {
      case "ArrowDown":
        return move(enabledFrom(active + 1, 1));
      case "ArrowUp":
        return move(enabledFrom(active - 1, -1));
      case "Home":
        return move(enabledFrom(0, 1));
      case "End":
        return move(enabledFrom(options.length - 1, -1));
      case "PageDown":
        return move(enabledFrom(Math.min(options.length - 1, active + 8), -1));
      case "PageUp":
        return move(enabledFrom(Math.max(0, active - 8), 1));
      case "Enter":
      case " ":
        e.preventDefault();
        return choose(active);
      case "Tab":
        setOpen(false);
        return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current = {
        text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(),
        at: now,
      };
      const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      const hit = options.findIndex((o) => !o.disabled && norm(o.label).startsWith(norm(typed.current.text)));
      if (hit >= 0) setActive(hit);
    }
  };

  const onTriggerKey = (e: KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      openList();
    }
  };

  let lastGroup: string | undefined;
  return (
    <PO.Root open={open} onOpenChange={(o) => (o ? openList() : setOpen(false))}>
      <PO.Trigger asChild>
        <button
          ref={ref}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          disabled={disabled}
          onKeyDown={onTriggerKey}
          onBlur={onBlur}
          onClick={onClick}
          {...aria}
          className={cn(
            "group flex w-full min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-sunken pr-2.5 pl-3 text-left text-fg transition-[border-color,box-shadow]",
            "focus-visible:border-gold/60 focus-visible:ring-[3px] focus-visible:ring-gold/15 focus-visible:outline-none data-[state=open]:border-gold/60",
            "aria-[invalid=true]:border-danger/70 disabled:cursor-not-allowed disabled:opacity-60",
            variant === "field" ? "h-10 text-[14px]" : "h-9 text-[13px] sm:w-auto",
            className,
          )}
        >
          <span className={cn("min-w-0 flex-1 truncate", !selected && "text-fg-subtle")}>{selected?.label || placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform group-data-[state=open]:rotate-180" aria-hidden />
        </button>
      </PO.Trigger>
      <PO.Portal>
        <PO.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          // Cliques no menu (que fica num portal) não devem chegar à linha da tabela por trás.
          onClick={(e) => e.stopPropagation()}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            listRef.current?.focus();
          }}
          className="z-[60] min-w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-lg border border-line-strong bg-surface p-1 shadow-pop outline-none data-[state=open]:animate-pop-in"
        >
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-label={aria["aria-label"]}
            aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
            onKeyDown={onListKey}
            className="max-h-[min(320px,var(--radix-popover-content-available-height))] max-w-[min(420px,calc(100vw-24px))] overflow-y-auto outline-none"
          >
            {options.length === 0 && <li className="px-2.5 py-2 text-[13px] text-fg-subtle">Nenhuma opção</li>}
            {options.map((o, i) => {
              const header = o.group && o.group !== lastGroup ? o.group : null;
              lastGroup = o.group;
              return (
                <Fragment key={`${o.group ?? ""}:${o.value}:${i}`}>
                  {header && (
                    <li role="presentation" className="eyebrow px-2.5 pt-2.5 pb-1">
                      {header}
                    </li>
                  )}
                  <li
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={o.value === value}
                    aria-disabled={o.disabled || undefined}
                    onMouseMove={() => !o.disabled && active !== i && setActive(i)}
                    onClick={() => choose(i)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[13.5px] select-none",
                      i === active && "bg-surface-2",
                      o.value === value ? "font-medium text-fg" : "text-fg-muted",
                      o.disabled && "cursor-not-allowed opacity-45",
                      o.group && "pl-4",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label || placeholder}</span>
                    {o.value === value && <Check className="size-4 shrink-0 text-gold-fg" aria-hidden />}
                  </li>
                </Fragment>
              );
            })}
          </ul>
        </PO.Content>
      </PO.Portal>
    </PO.Root>
  );
});

type NativeSelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/**
 * Substituto do <select> com a mesma API (filhos <option>/<optgroup>, value,
 * onChange com evento e ref), para servir tanto a estados controlados quanto
 * ao register() do react-hook-form. Um <select> escondido guarda o valor; o
 * botão visível mostra o menu.
 */
export const Select = forwardRef<HTMLSelectElement, NativeSelectProps>(function Select(
  { className, children, value, defaultValue, onChange, onBlur, disabled, name, id, required, ...rest },
  ref,
) {
  const nativeRef = useRef<HTMLSelectElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const controlled = value !== undefined;
  const [inner, setInner] = useState<string>(defaultValue === undefined ? "" : String(defaultValue));
  const options = optionsFromChildren(children);
  const current = controlled ? String(value ?? "") : inner;

  useImperativeHandle(ref, () => {
    const el = nativeRef.current as HTMLSelectElement;
    // Validação com foco no primeiro erro: foca o botão visível, não o select escondido.
    if (el) el.focus = () => triggerRef.current?.focus();
    return el;
  });

  // Intercepta select.value = x (o react-hook-form preenche e reinicia campos
  // assim, sem disparar eventos) para o botão mostrar o valor certo.
  useLayoutEffect(() => {
    const el = nativeRef.current;
    if (!el || controlled) return;
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!;
    Object.defineProperty(el, "value", {
      configurable: true,
      get: () => proto.get!.call(el),
      set: (v: string) => {
        proto.set!.call(el, v);
        setInner(proto.get!.call(el));
      },
    });
    setInner(proto.get!.call(el));
    return () => {
      delete (el as unknown as { value?: string }).value;
    };
  }, [controlled]);

  // Quando as opções chegam depois (listas carregadas da API), relê o valor.
  const optionKey = options.map((o) => o.value).join("\u0001");
  useLayoutEffect(() => {
    const el = nativeRef.current;
    if (el && !controlled) setInner(el.value);
  }, [optionKey, controlled]);

  const pick = (v: string) => {
    const el = nativeRef.current;
    if (!el) return;
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!;
    proto.set!.call(el, v);
    if (!controlled) setInner(v);
    // O React escuta o evento nativo "change" para chamar onChange.
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };

  return (
    <>
      <select
        ref={nativeRef}
        name={name}
        value={controlled ? (value ?? "") : undefined}
        defaultValue={controlled ? undefined : defaultValue}
        onChange={onChange}
        disabled={disabled}
        required={required}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
      >
        {children}
      </select>
      <SelectMenu
        ref={triggerRef}
        id={id}
        value={current}
        onChange={pick}
        options={options}
        disabled={disabled}
        className={className}
        onBlur={() =>
          nativeRef.current &&
          onBlur?.({
            target: nativeRef.current,
            currentTarget: nativeRef.current,
            type: "blur",
          } as never)
        }
        onClick={rest.onClick as SelectMenuProps["onClick"]}
        aria-label={rest["aria-label"]}
        aria-invalid={rest["aria-invalid"] as boolean | undefined}
        aria-describedby={rest["aria-describedby"]}
        aria-required={(rest["aria-required"] as boolean | undefined) ?? required}
      />
    </>
  );
});
