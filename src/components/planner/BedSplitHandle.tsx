import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  /** Current share of the bed in percent (the measured default when none is stored). */
  value: number;
  min: number;
  max: number;
  /** Stores a new share (keys, end of a drag). */
  onChange: (pct: number) => void;
  /** Shows a share while dragging, without storing it. */
  onPreview: (pct: number) => void;
  /** Back to the default layout (Delete, double-click). */
  onReset: () => void;
  /** The element whose width is 100 % (the bed/figures grid). */
  containerRef: RefObject<HTMLElement | null>;
}

const STEP = 5;

/**
 * The divider between the bed and its figures: drag it, use the arrow keys
 * (±5 %, Home/End to the limits), Delete or double-click to reset. Pointer
 * events stop here so the grid's drag and path rectangle never see them.
 */
export function BedSplitHandle({ value, min, max, onChange, onPreview, onReset, containerRef }: Props) {
  const { t } = useTranslation();
  const dragging = useRef<number | null>(null);
  // Last share shown during the drag: stored once when the drag ends.
  const shown = useRef<number | null>(null);
  const clamp = (pct: number) => Math.round(Math.min(max, Math.max(min, pct)));

  const onKeyDown = (e: KeyboardEvent) => {
    const next = { ArrowRight: value + STEP, ArrowLeft: value - STEP, Home: min, End: max }[e.key];
    if (next !== undefined) onChange(clamp(next));
    else if (e.key === "Delete") onReset();
    else return;
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    dragging.current = e.pointerId;
    shown.current = null;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current !== e.pointerId) return;
    e.stopPropagation();
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    shown.current = clamp(((e.clientX - box.left) / box.width) * 100);
    onPreview(shown.current);
  };
  /** Ends a drag and stores what it showed (also when the capture is lost). */
  const endDrag = () => {
    dragging.current = null;
    if (shown.current !== null) onChange(shown.current);
    shown.current = null;
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current !== e.pointerId) return;
    e.stopPropagation();
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    endDrag();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t("planner.bedSplit")}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={`${Math.round(value)} %`}
      title={t("planner.bedSplitHint")}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      // Capture lost (window loses focus, handle hidden): end the drag, or hovering would move it.
      onLostPointerCapture={() => { if (dragging.current !== null) endDrag(); }}
      className="group absolute inset-y-0 -left-2 z-10 hidden w-4 cursor-col-resize touch-none focus-visible:outline-none @2xl:block"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-gray-100 group-hover:bg-garden-400 group-focus-visible:bg-garden-500 dark:bg-white/5" />
      {/* The pane is as tall as the bed: the grip rides along in the middle of the window. */}
      <span aria-hidden="true" className="sticky top-[calc(50dvh-1.25rem)] mx-auto mt-24 block h-10 w-1.5 rounded-full bg-gray-300 group-hover:bg-garden-500 group-focus-visible:ring-2 group-focus-visible:ring-garden-500 dark:bg-white/20" />
    </div>
  );
}
