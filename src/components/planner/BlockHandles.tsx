import { useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { RotateCw } from "lucide-react";
import { resizeTarget, type Rect, type ResizeHandle } from "@/lib/blocks";
import { cn } from "@/lib/cn";

const PLACE: Record<ResizeHandle, string> = {
  n: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize",
  s: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize",
  e: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  w: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  ne: "top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  sw: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
  nw: "top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  se: "bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
};

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Props {
  /** The planting's rect in the store (may stick out over the bed edge). */
  rect: Rect;
  /** The part of the rect shown right now inside the bed (of the live preview while dragging). */
  shown: Rect;
  cellSize: number;
  /** Where a resize towards `target` really ends (bed edge, other blocks, paths, minimum). */
  clamp: (target: Rect) => Rect;
  onPreview: (rect: Rect | null) => void;
  onCommit: (rect: Rect) => void;
  /** The handles to show: a row's two ends ("n"/"s" or "w"/"e"), none for a single. */
  handles: ResizeHandle[];
  /** Where the rotate button sits: "w" (middle of the west side, clear of N/S handles) or "nw". */
  rotateAt?: "w" | "nw";
  onRotate?: () => void;
}

const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Mouse only: the handles and the rotate button on the selected planting of a free
 * bed, over its part inside the bed (a handle of an end beyond the edge sits on the
 * edge). Dragging a handle snaps to the 10 cm cells and stops at the last rect that
 * fits; the release commits once. Arrow keys on a focused handle resize by one cell.
 */
export function BlockHandles({ rect, shown, cellSize, clamp, onPreview, onCommit, handles, rotateAt = "nw", onRotate }: Props) {
  const { t } = useTranslation();
  const cleanup = useRef<(() => void) | null>(null);
  const previewRef = useRef(onPreview);
  useEffect(() => { previewRef.current = onPreview; });
  // Unmounted mid-drag (selection or mode changed): drop the listeners and the preview.
  useEffect(() => () => {
    if (!cleanup.current) return;
    cleanup.current();
    previewRef.current(null);
  }, []);

  const startDrag = (handle: ResizeHandle) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    let last = rect;
    const at = (ev: PointerEvent) =>
      clamp(resizeTarget(rect, handle, Math.round((ev.clientX - sx) / cellSize), Math.round((ev.clientY - sy) / cellSize)));
    const move = (ev: PointerEvent) => {
      last = at(ev);
      onPreview(same(last, rect) ? null : last);
    };
    const up = (ev: PointerEvent) => {
      last = at(ev);
      stop();
      onPreview(null);
      if (!same(last, rect)) onCommit(last);
    };
    const cancel = () => {
      stop();
      onPreview(null);
    };
    // Escape cancels only the drag (capture, stopped): the planner must not also leave its mode.
    const key = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      cancel();
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      cleanup.current = null;
    };
    cleanup.current?.();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    cleanup.current = stop;
  };

  const onKey = (handle: ResizeHandle) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const d = KEYS[e.key];
    if (!d) return;
    const dx = /[ew]/.test(handle) ? d[0] : 0;
    const dy = /[ns]/.test(handle) ? d[1] : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const next = clamp(resizeTarget(rect, handle, dx, dy));
    if (!same(next, rect)) onCommit(next);
  };

  // Room for the 24 px button inside without covering the handles.
  const roomy = shown.w * cellSize >= 40 && shown.h * cellSize >= 40;

  return (
    <div
      className="pointer-events-none relative z-20"
      style={{ gridColumn: `${shown.x + 1} / span ${shown.w}`, gridRow: `${shown.y + 1} / span ${shown.h}` }}
    >
      {handles.map((h) => (
        <button
          key={h}
          type="button"
          data-handle={h}
          aria-label={t(`planner.resizeHandle.${h}`)}
          title={t(`planner.resizeHandle.${h}`)}
          onPointerDown={startDrag(h)}
          onKeyDown={onKey(h)}
          className={cn(
            "pointer-events-auto absolute size-3 rounded-full border-2 border-garden-600 bg-white shadow-xs dark:border-garden-300 dark:bg-gray-900",
            "focus-visible:ring-2 focus-visible:ring-garden-500 focus-visible:outline-none",
            PLACE[h],
          )}
        />
      ))}
      {onRotate && (
        // Inside the planting when there is room for it, else just beside its east edge.
        <button
          type="button"
          data-rotate
          aria-label={t("planner.rotate")}
          title={t("planner.rotate")}
          onClick={onRotate}
          className={cn(
            "pointer-events-auto absolute flex size-6 items-center justify-center rounded-md border border-gray-300 bg-white/95 text-gray-700 shadow-xs hover:text-garden-700",
            "dark:border-white/15 dark:bg-gray-900/95 dark:text-gray-200 dark:hover:text-garden-300",
            "focus-visible:ring-2 focus-visible:ring-garden-500 focus-visible:outline-none",
            roomy ? "left-1" : "left-full ml-1",
            rotateAt === "w" ? "top-1/2 -translate-y-1/2" : roomy ? "top-1" : "top-0",
          )}
        >
          <RotateCw size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
