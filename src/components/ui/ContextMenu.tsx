import { useCallback, useEffect, useId, useLayoutEffect, useRef } from "react";
import { MenuPanel, placePanelAt, type MenuItem } from "./Menu";

interface ContextMenuProps {
  items: Array<MenuItem | "separator">;
  /** Accessible name of the menu, e.g. "Aktionen für Tomate". */
  label: string;
  /** Viewport point of its top-left corner (the pointer); null = closed. */
  at: { x: number; y: number } | null;
  onClose: () => void;
}

/**
 * A menu at a point (right click). Opens with the first enabled item focused;
 * Esc, Tab, a click outside, scrolling, resizing and every chosen item close
 * it. After Esc or a chosen item the focus goes back to where it was before.
 */
export function ContextMenu({ items, label, at, onClose }: ContextMenuProps) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLElement | null>(null);
  const open = at !== null;
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => { onCloseRef.current = onClose; });

  // Remember the focus at opening (layout effect: before the panel takes it).
  useLayoutEffect(() => {
    if (open) before.current = document.activeElement as HTMLElement | null;
  }, [open]);

  const close = useCallback((returnFocus: boolean) => {
    onCloseRef.current();
    if (returnFocus) before.current?.focus?.();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) close(false);
    };
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Node) || !panelRef.current?.contains(e.target)) close(false);
    };
    const onResize = () => close(false);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, close]);

  const x = at?.x ?? 0, y = at?.y ?? 0;
  const place = useCallback((panel: HTMLElement) => placePanelAt(panel, { x, y }), [x, y]);

  if (!at) return null;
  return (
    <MenuPanel
      key={`${x}-${y}`}
      id={id}
      host={document.querySelector<HTMLElement>("dialog[open]") ?? document.body}
      label={label}
      items={items}
      place={place}
      onClose={close}
      initialFocus="first"
      panelRef={panelRef}
    />
  );
}
