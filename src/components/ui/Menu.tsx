import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { MoreHorizontal } from "lucide-react";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  icon?: LucideIcon;
  /** Destructive entries render in the danger tone; keep them last. */
  danger?: boolean;
  disabled?: boolean;
  /** Keyboard shortcut shown at the end of the entry, e.g. "Strg+C". */
  shortcut?: string;
  /** Tooltip, e.g. why a disabled entry is not available. */
  title?: string;
}

interface MenuProps {
  items: Array<MenuItem | "separator">;
  /** Accessible name of the trigger (and its tooltip), e.g. "Weitere Aktionen". */
  label: string;
  /** Custom trigger content; defaults to a "…" icon button. */
  trigger?: ReactNode;
  /** Which edge the panel aligns to. */
  align?: "start" | "end";
  className?: string;
  /** Own look for a custom trigger (e.g. a small "+2" chip); its accessible name is then `label`. */
  triggerClassName?: string;
}

export const SUPPORTS_POPOVER = typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";
const GAP = 4;
const EDGE = 8;

/**
 * Places the panel next to the trigger in viewport coordinates: below it when
 * there is room, otherwise above (flip), otherwise wherever it fits best with
 * its own scroll. Horizontally it aligns to the requested edge and is clamped
 * into the viewport.
 */
export function placePanel(panel: HTMLElement, trigger: HTMLElement, align: "start" | "end") {
  const r = trigger.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  panel.style.maxHeight = "";
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const below = vh - r.bottom - GAP - EDGE;
  const above = r.top - GAP - EDGE;
  let top: number;
  let side: "bottom" | "top";
  if (h <= below || below >= above) {
    side = "bottom";
    top = r.bottom + GAP;
    if (h > below) panel.style.maxHeight = `${Math.max(below, 120)}px`;
  } else {
    side = "top";
    const fit = Math.min(h, above);
    if (h > above) panel.style.maxHeight = `${above}px`;
    top = r.top - GAP - fit;
  }
  let left = align === "end" ? r.right - w : r.left;
  left = Math.min(Math.max(left, EDGE), Math.max(EDGE, vw - w - EDGE));
  panel.style.top = `${Math.round(top)}px`;
  panel.style.left = `${Math.round(left)}px`;
  panel.dataset.side = side;
}

/**
 * Places the panel with its top-left corner at a viewport point (a context
 * menu at the pointer). Without room to the right it opens to the left of the
 * point, without room below above it; finally it is clamped into the viewport.
 */
export function placePanelAt(panel: HTMLElement, point: { x: number; y: number }) {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  panel.style.maxHeight = "";
  const w = panel.offsetWidth;
  let h = panel.offsetHeight;
  if (h > vh - 2 * EDGE) {
    h = vh - 2 * EDGE;
    panel.style.maxHeight = `${h}px`;
  }
  let left = point.x + w + EDGE > vw ? point.x - w : point.x;
  let top = point.y + h + EDGE > vh ? point.y - h : point.y;
  left = Math.min(Math.max(left, EDGE), Math.max(EDGE, vw - w - EDGE));
  top = Math.min(Math.max(top, EDGE), Math.max(EDGE, vh - h - EDGE));
  panel.style.top = `${Math.round(top)}px`;
  panel.style.left = `${Math.round(left)}px`;
}

interface MenuPanelProps {
  id: string;
  host: HTMLElement;
  label: string;
  items: Array<MenuItem | "separator">;
  /** Positions the panel; called before paint and on resize/scroll. */
  place: (panel: HTMLElement) => void;
  /** Closes the menu; returnFocus after Esc or a chosen item. */
  onClose: (returnFocus: boolean) => void;
  /** Item to focus once shown (keyboard opening); null keeps the focus where it is. */
  initialFocus: "first" | "last" | null;
  panelRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * The open panel of a menu (WAI-ARIA menu): ↑/↓/Home/End move over enabled
 * items, Esc closes and returns focus, Tab closes. Portalled into `host` and,
 * where supported, shown as a popover so it sits in the top layer.
 */
export function MenuPanel({ id, host, label, items, place, onClose, initialFocus, panelRef }: MenuPanelProps) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = items
    .map((item, i) => (item !== "separator" && !item.disabled ? i : -1))
    .filter((i) => i >= 0);
  const focusItem = useCallback((index: number) => itemRefs.current[index]?.focus(), []);
  const placeRef = useRef(place);
  useLayoutEffect(() => { placeRef.current = place; });

  // Show in the top layer and position before paint; follow on scroll/resize.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (SUPPORTS_POPOVER) {
      try {
        panel.showPopover();
      } catch {
        /* already shown or unsupported */
      }
    }
    const update = () => placeRef.current(panel);
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [panelRef]);

  useEffect(() => {
    if (!initialFocus) return;
    const target = initialFocus === "first" ? enabled[0] : enabled[enabled.length - 1];
    const frame = requestAnimationFrame(() => focusItem(target));
    return () => cancelAnimationFrame(frame);
    // Only when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMenuKeyDown = (e: KeyboardEvent) => {
    const current = itemRefs.current.findIndex((el) => el === document.activeElement);
    const pos = enabled.indexOf(current);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // keep a surrounding <dialog> open
      onClose(true);
    } else if (e.key === "Tab") {
      onClose(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusItem(enabled[(pos + 1) % enabled.length]);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusItem(enabled[(pos - 1 + enabled.length) % enabled.length]);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusItem(enabled[0]);
    } else if (e.key === "End") {
      e.preventDefault();
      focusItem(enabled[enabled.length - 1]);
    }
  };

  return createPortal(
    <div
      ref={panelRef}
      id={id}
      popover={SUPPORTS_POPOVER ? "manual" : undefined}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={onMenuKeyDown}
      style={{ position: "fixed", inset: "auto", margin: 0, top: 0, left: 0 }}
      className="z-50 min-w-48 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 text-inherit shadow-lg dark:border-white/10 dark:bg-gray-800"
    >
      {items.map((item, i) =>
        item === "separator" ? (
          <hr key={`sep-${i}`} className="my-1 border-gray-100 dark:border-white/10" />
        ) : (
          <button
            key={item.label}
            ref={(el) => { itemRefs.current[i] = el; }}
            type="button"
            role="menuitem"
            tabIndex={-1}
            disabled={item.disabled}
            title={item.title}
            onClick={() => {
              onClose(true);
              item.onSelect();
            }}
            className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm focus-visible:outline-none disabled:opacity-50 sm:min-h-9 ${
              item.danger
                ? "text-danger hover:bg-danger/10 focus:bg-danger/10"
                : "text-gray-800 hover:bg-gray-100 focus:bg-gray-100 dark:text-gray-100 dark:hover:bg-white/10 dark:focus:bg-white/10"
            }`}
          >
            {item.icon && <item.icon size={16} aria-hidden="true" className="shrink-0" />}
            <span className="flex-1">{item.label}</span>
            {item.shortcut && (
              <kbd className="ml-4 font-sans text-xs text-gray-500 dark:text-gray-400">{item.shortcut}</kbd>
            )}
          </button>
        ),
      )}
    </div>,
    host,
  );
}

/**
 * Overflow/action menu (WAI-ARIA menu button). Enter/Space/↓ opens and focuses
 * the first item, ↑ the last; the panel (see MenuPanel) does the rest. A click
 * outside closes. It flips above the trigger when there is no room below.
 */
export function Menu({ items, label, trigger, align = "end", className = "", triggerClassName }: MenuProps) {
  // The portal target while open (the surrounding <dialog> or <body>), else null.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [initialFocus, setInitialFocus] = useState<"first" | "last" | null>(null);
  const open = host !== null;
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const show = useCallback((focus: "first" | "last" | null) => {
    setInitialFocus(focus);
    setHost(triggerRef.current?.closest("dialog") ?? document.body);
  }, []);

  const close = useCallback((returnFocus: boolean) => {
    setHost(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open, close]);

  const place = useCallback((panel: HTMLElement) => {
    if (triggerRef.current) placePanel(panel, triggerRef.current, align);
  }, [align]);

  // Already open (by mouse): move the focus into the panel; otherwise open it focused.
  const enter = (where: "first" | "last") => {
    const enabled = panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');
    if (open && enabled?.length) enabled[where === "first" ? 0 : enabled.length - 1].focus();
    else show(where);
  };

  const onTriggerKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      enter("first");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      enter("last");
    }
  };

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={trigger && !triggerClassName ? undefined : label}
        title={trigger && !triggerClassName ? undefined : label}
        onClick={() => (open ? close(false) : show(null))}
        onKeyDown={onTriggerKeyDown}
        className={
          triggerClassName ?? (trigger
            ? "inline-flex min-h-11 items-center sm:min-h-10 gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 shadow-xs hover:bg-gray-50 dark:border-white/15 dark:bg-white/5 dark:text-gray-100 dark:hover:bg-white/10"
            : "inline-flex size-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 sm:size-9 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-100")
        }
      >
        {trigger ?? <MoreHorizontal size={18} aria-hidden="true" />}
      </button>
      {host && (
        <MenuPanel
          id={menuId}
          host={host}
          label={label}
          items={items}
          place={place}
          onClose={close}
          initialFocus={initialFocus}
          panelRef={panelRef}
        />
      )}
    </div>
  );
}
