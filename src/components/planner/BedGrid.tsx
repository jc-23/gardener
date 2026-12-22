import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type MouseEventHandler, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { isGroup, milpaLayout, milpaSettings, type Pt } from "@/lib/plantGroup";
import { groupCountsText, groupLabel } from "./groupText";
import { useTranslation } from "react-i18next";
import { useDndContext, useDndMonitor, useDraggable, useDroppable, type DragMoveEvent, type DragOverEvent } from "@dnd-kit/core";
import { Check, TriangleAlert, NotebookText, Footprints } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import type { CellConflict, CellSide } from "@/lib/placementValidation";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { Menu } from "@/components/ui/Menu";
import { cn } from "@/lib/cn";
import { miniCellPx } from "@/lib/overviewWide";
import { familyColors, familyOf } from "@/data/plantFamilies";
import { FREE_CELL_CM, blockSpacing, canRotate, clampBlockResize, cellSizeOf, clampRowResize, isFreeBed, kindOf, minimumSpans, plantCount, rectOf, rectsOverlap, spanRect, stationCentresCm, tooTight, type PlantingPreview, type Rect } from "@/lib/blocks";
import { useStore } from "@/store";
import { useShallow } from "zustand/react/shallow";
import type { CellPos } from "@/lib/moveCell";
import { plantingKey, refOfKey } from "@/lib/plantingRef";
import type { Layer, SeasonChain } from "@/lib/sequence";
import { BlockHandles } from "./BlockHandles";
import { blockSizeText } from "./BlockInspector";
import { useFormat } from "@/hooks/useFormat";

/**
 * Cell tint = the crop's family (same colours as the crop-rotation legend):
 * Mangold, Spinat and Rote Bete share one, so a bed reads as rotation groups.
 */
const familyTint = (plant: Plant | undefined) => (plant ? familyColors[familyOf(plant.id, plant)] : "transparent");

export type GridMode = "inspect" | "place" | "path" | "move";

const EDGE: Record<CellSide, string> = {
  top: "inset 0 3px 0 0 var(--color-warning)",
  right: "inset -3px 0 0 0 var(--color-warning)",
  bottom: "inset 0 -3px 0 0 var(--color-warning)",
  left: "inset 3px 0 0 0 var(--color-warning)",
};

function conflictShadow(conflict?: CellConflict): string | undefined {
  if (!conflict || conflict.sides.length === 0) return undefined;
  return conflict.sides.map((s) => EDGE[s]).join(", ");
}

/** Stone-slab pattern for path cells. */
function PathMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="text-gray-500 dark:text-earth-300">
      <rect x="3" y="3" width="7" height="5" rx="1" fill="currentColor" opacity="0.45" />
      <rect x="12" y="3" width="9" height="5" rx="1" fill="currentColor" opacity="0.3" />
      <rect x="2" y="10" width="9" height="4" rx="1" fill="currentColor" opacity="0.3" />
      <rect x="13" y="10" width="8" height="4" rx="1" fill="currentColor" opacity="0.45" />
      <rect x="4" y="16" width="7" height="5" rx="1" fill="currentColor" opacity="0.4" />
      <rect x="13" y="16" width="8" height="5" rx="1" fill="currentColor" opacity="0.3" />
    </svg>
  );
}

// --- Editable cell ----------------------------------------------------------

/** A planting shown as a small round badge on the ground of another (crop sequences). */
interface SeqBadge {
  key: string;
  plantId: string;
  emoji: string;
  label: string;
  leaving: boolean;
  selected: boolean;
}

/** Crop sequences: how one shown planting is drawn in the chosen section. */
interface SeqMarks {
  leaving: boolean;
  tagText: string | null;
  more: number;
  badges: SeqBadge[];
}

const HATCH = "repeating-linear-gradient(45deg, transparent 0 6px, rgb(0 0 0 / 0.09) 6px 12px)";

function SeqBadgeButton({ badge, onSelectKey, className }: { badge: SeqBadge; onSelectKey?: (key: string) => void; className?: string }) {
  return (
    <button
      type="button"
      data-badge
      data-leaving={badge.leaving ? "true" : undefined}
      aria-label={badge.label}
      aria-pressed={badge.selected}
      title={badge.label}
      onClick={(e) => { e.stopPropagation(); onSelectKey?.(badge.key); }}
      className={cn(
        "z-20 flex size-6 items-center justify-center rounded-full border border-white bg-white shadow-xs dark:border-gray-900 dark:bg-gray-800",
        badge.selected && "ring-2 ring-garden-600 dark:ring-garden-300",
        className,
      )}
      style={badge.leaving ? { backgroundImage: HATCH } : undefined}
    >
      <PlantIconDisplay plantId={badge.plantId} emoji={badge.emoji} size={14} />
    </button>
  );
}

interface CellProps {
  bedId: string;
  x: number;
  y: number;
  plant?: Plant;
  label: string;
  title: string;
  hasNotes: boolean;
  isPath: boolean;
  /** Plants in this cell's station (grid: one cell = one station); shown as ×N from 2 on. */
  perStation: number;
  mode: GridMode;
  hint?: "good" | "bad";
  conflict?: CellConflict;
  selected: boolean;
  /** Move mode: this cell's planting is the one being moved. */
  moving: boolean;
  /** Mouse only: the planting can be dragged to another cell. */
  draggable: boolean;
  cellSize: number;
  iconSize: number;
  onActivate: (x: number, y: number) => void;
  /** Crop sequences: hatching, date tag and badges of the chosen section. */
  seq?: SeqMarks;
  onSelectKey?: (key: string) => void;
  /** Planting date of the shown planting: a drag names it, as one corner may hold several crops of a sequence. */
  planted?: string;
}

const PlannerCell = memo(function PlannerCell({
  bedId, x, y, plant, label, title, hasNotes, isPath, perStation, mode, hint, conflict, selected, moving, draggable, cellSize, iconSize, onActivate, seq, onSelectKey, planted,
}: CellProps) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `cell-${bedId}-${x}-${y}`, data: { bedId, x, y } });
  const canDrag = draggable && !!plant && !isPath;
  const { setNodeRef: setDragRef, listeners } = useDraggable({
    id: `move-${bedId}-${x}-${y}`,
    data: { kind: "cell", bedId, x, y, planted, plantId: plant?.id },
    disabled: !canDrag,
  });
  const setNodeRef = useCallback((el: HTMLElement | null) => { setDropRef(el); setDragRef(el); }, [setDropRef, setDragRef]);
  const empty = !plant && !isPath;
  // Moving a planting targets free cells exactly like placing a new one.
  const targeting = mode === "place" || mode === "move";

  const style: CSSProperties & Record<"--tint", string> = { width: cellSize, height: cellSize, "--tint": familyTint(plant) };
  const shadow = conflictShadow(conflict);
  if (shadow) style.boxShadow = shadow;
  if (seq?.leaving) style.backgroundImage = HATCH;

  const cell = (
    <button
      ref={setNodeRef}
      type="button"
      data-planted={plant ? "true" : undefined}
      data-leaving={seq?.leaving ? "true" : undefined}
      data-x={x}
      data-y={y}
      data-moving={moving ? "true" : undefined}
      data-hint={empty && targeting && hint ? hint : undefined}
      aria-label={label}
      aria-pressed={plant ? selected : undefined}
      title={title}
      onClick={() => onActivate(x, y)}
      // Only the mouse starts a drag: no keyboard listener (Enter/Space keep selecting), no touch (scrolling).
      onMouseDown={canDrag ? (listeners?.onMouseDown as MouseEventHandler<HTMLButtonElement> | undefined) : undefined}
      className={cn(
        "relative flex items-center justify-center rounded-md transition-colors focus-visible:z-10",
        // Dark: an earthy path, not a grey block that reads as "disabled".
        isPath && "bg-gray-200 dark:bg-earth-700/40",
        empty && targeting && hint === "bad" && "cursor-copy bg-warning/10 hover:bg-warning/20",
        empty && targeting && hint === "good" && "cursor-copy bg-positive/15 hover:bg-positive/25",
        // Dark: empty cells sit below the planted ones (dashed, darker), never look raised.
        empty && "dark:border dark:border-dashed dark:border-white/10",
        empty && targeting && !hint && "cursor-copy bg-white/80 hover:bg-garden-100 dark:bg-white/[0.03] dark:hover:bg-garden-500/20",
        empty && mode === "path" && "cursor-pointer bg-white/60 hover:bg-gray-200 dark:bg-white/[0.03] dark:hover:bg-white/10",
        empty && mode === "inspect" && "bg-white/60 dark:bg-white/[0.03]",
        // Dark: one neutral cell surface, the family colour as a bottom bar (side-by-side tints turned muddy).
        plant && "bg-(--tint)/15 dark:bg-white/[0.07] dark:shadow-[inset_0_-3px_0_0_color-mix(in_oklab,var(--tint)_65%,white)]",
        plant && mode !== "path" && "cursor-pointer hover:brightness-95 dark:hover:brightness-125",
        plant && mode === "path" && "cursor-pointer",
        canDrag && "cursor-grab active:cursor-grabbing",
        selected && "ring-2 ring-garden-600 ring-offset-1 ring-offset-gray-100 dark:ring-garden-300 dark:ring-offset-gray-900",
        // The planting being moved: a dashed outline on top of the selection ring, and faded.
        moving && "opacity-60 outline-2 outline-offset-[3px] outline-dashed outline-garden-600 dark:outline-garden-300",
        isOver && !isPath && "ring-2 ring-garden-500",
      )}
      style={style}
    >
      {isPath && <PathMark size={Math.round(iconSize * 0.95)} />}
      {plant && !isPath && <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={iconSize} />}
      {plant && !isPath && perStation > 1 && (
        <span data-multi aria-hidden="true" className="absolute right-0.5 bottom-0 text-[11px] leading-tight font-medium text-gray-700 tabular-nums dark:text-gray-300">
          ×{formatNumber(perStation)}
        </span>
      )}
      {empty && targeting && hint === "good" && <Check size={14} aria-hidden="true" className="text-positive" />}
      {empty && targeting && hint === "bad" && <TriangleAlert size={13} aria-hidden="true" className="text-warning" />}
      {plant && conflict && (
        <span aria-hidden="true" className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-warning text-white shadow-xs dark:text-gray-950">
          <TriangleAlert size={10} strokeWidth={2.5} />
        </span>
      )}
      {plant && hasNotes && (
        <span aria-hidden="true" className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-white text-gray-600 shadow-xs ring-1 ring-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:ring-white/10">
          <NotebookText size={10} />
        </span>
      )}
      {seq?.tagText && <SeqTag text={seq.tagText} leaving={seq.leaving} />}
      {!!seq?.more && seq.badges.length < 2 && <span aria-hidden="true" className="absolute bottom-0 left-0.5 text-overline font-medium text-gray-700 dark:text-gray-300">+{seq.more}</span>}
    </button>
  );
  if (!seq || seq.badges.length === 0) return cell;
  // A badge is a button of its own: next to the cell button, never inside it.
  return (
    <div className="relative" style={{ width: cellSize, height: cellSize }}>
      {cell}
      <SeqBadgeButton badge={seq.badges[0]} onSelectKey={onSelectKey} className="absolute -right-1 -bottom-1" />
      {seq.badges.length > 1 && (
        // The crops without a badge of their own: "+N" opens their list (a grid cell has room for one badge).
        <Menu
          label={t("planner.sequence.moreCrops", { count: seq.badges.length - 1 })}
          trigger={<>+{seq.badges.length - 1}</>}
          triggerClassName="rounded-full bg-white/90 px-1 text-overline font-medium text-gray-700 shadow-xs hover:bg-white dark:bg-gray-800/90 dark:text-gray-300"
          align="start"
          className="!absolute bottom-0 left-0.5 z-20"
          items={seq.badges.slice(1).map((b) => ({ label: b.label, onSelect: () => onSelectKey?.(b.key) }))}
        />
      )}
    </div>
  );
});

const seqTagColors = (leaving: boolean) =>
  leaving ? "border-red-400 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200" : "border-green-500 bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200";

/** "bis 20.07." (red, the crop leaves) / "ab 20.07." (green, it comes). `className` places it. */
function SeqTag({ text, leaving, className = "top-0.5 left-0.5" }: { text: string; leaving: boolean; className?: string }) {
  return (
    <span data-seq-tag className={cn(
      "pointer-events-none absolute z-10 rounded-sm border px-0.5 text-overline leading-tight whitespace-nowrap",
      className,
      seqTagColors(leaving),
    )}>{text}</span>
  );
}

interface EditableGridProps {
  bed: Bed;
  /** The bed fills its column width (divider moved): cell size from the width, the page scrolls. */
  fillWidth?: boolean;
  /**
   * Mouse only: a right click on cell (x, y) at the pointer (clientX, clientY). A block reports its
   * top-left cell. Returning true means the planner shows its own menu (the browser's is suppressed).
   */
  onContextMenuAt?: (x: number, y: number, clientX: number, clientY: number) => boolean;
  plantMap: Map<string, Plant>;
  getPlantName: (id: string) => string;
  mode: GridMode;
  hints?: Map<string, "good" | "bad">;
  conflicts: Map<string, CellConflict>;
  selectedKey: string | null;
  /** Move mode: key ("x-y") of the cell whose planting is being moved. */
  movingKey?: string | null;
  /** Mouse/trackpad: planted cells can be dragged to a free cell. */
  dragCells?: boolean;
  /** Free beds, mouse/trackpad: resize handles on the selected block, path rectangles in path mode. */
  finePointer?: boolean;
  zoom: number;
  onActivate: (x: number, y: number) => void;
  /** Free beds: the block at `at` gets `rect` (already clamped to what fits). */
  onResizeBlock?: (at: CellPos, rect: Rect) => void;
  /** Free beds: path mode, a dragged rectangle sets (on) or clears paths. */
  onPathRect?: (rect: Rect, on: boolean) => void;
  /** Free beds, mouse: the rotate button on the selected planting. */
  onRotate?: (at: CellPos) => void;
  /** Free beds, touch: the first corner of a path rectangle (marked until the second tap). */
  pathCorner?: CellPos | null;
  /**
   * Free beds: what a tap/drop at `tap` would create (placing, moving; with `plantId`: a
   * plant dragged from the palette). Shown under the mouse and on a focused cell.
   */
  preview?: (tap: CellPos, plantId?: string) => PlantingPreview | null;
  /** Free beds, touch: show the preview at this cell (the first of two taps). */
  previewAt?: CellPos | null;
  /** Crop sequences: the plantings of the chosen section (fill or badge); without it every planting is shown. */
  layers?: Layer[];
  /** Free beds, crop rotation: ground (cells) where the placed plant's family stood within its break, hatched. */
  pauseMarks?: Rect[] | null;
  /** Crop rotation: plantings (key "x-y") that stand within their family's break, with the reason (⚠ on them). */
  pauses?: Map<string, string> | null;
  /** Crop sequences: a badge was tapped; `key` as plantingKey. */
  onSelectKey?: (key: string) => void;
}

interface SeqView {
  /** The plantings that fill their ground (drawn as today). */
  shown: CellPlanting[];
  marks: Map<CellPlanting, SeqMarks>;
  /** Badges with the planting they stand for (free beds draw them at its own ground). */
  badges: Array<{ planting: CellPlanting; badge: SeqBadge }>;
}

function useSeqView(bed: Bed, layers: Layer[] | undefined, selectedKey: string | null, getPlantName: (id: string) => string, plantMap: Map<string, Plant>): SeqView | null {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language;
  return useMemo(() => {
    if (!layers) return null;
    const day = new Intl.DateTimeFormat(lang, { day: "2-digit", month: "2-digit" });
    const tagText = (l: Layer) => {
      const date = l.tag === "until" ? l.span.end : l.tag === "from" ? l.span.start : null;
      return date ? t(l.tag === "until" ? "planner.sequence.until" : "planner.sequence.from", { date: day.format(date) }) : null;
    };
    const fills = layers.filter((l) => l.role === "fill");
    const marks = new Map<CellPlanting, SeqMarks>();
    for (const l of fills) marks.set(l.planting, { leaving: l.leaving, tagText: tagText(l), more: l.more, badges: [] });
    const badges: SeqView["badges"] = [];
    for (const l of layers) {
      if (l.role !== "badge") continue;
      const c = l.planting;
      const text = tagText(l);
      const name = getPlantName(c.plantId) + (c.variety ? ` ${c.variety}` : "");
      const key = plantingKey(bed, c);
      const badge: SeqBadge = { key, plantId: c.plantId, emoji: plantMap.get(c.plantId)?.icon ?? "", label: text ? `${name} ${text}` : name, leaving: l.leaving, selected: selectedKey === key };
      badges.push({ planting: c, badge });
      const host = fills.find((f) => rectsOverlap(rectOf(f.planting), rectOf(c)));
      if (host) marks.get(host.planting)!.badges.push(badge);
    }
    return { shown: fills.map((l) => l.planting), marks, badges };
  }, [bed, layers, selectedKey, getPlantName, plantMap, t, lang]);
}

const GAP = 4;
const PAD = 6;
const MIN_CELL = 32;
const MAX_CELL = 72;

/**
 * Cell size at zoom 1: the bed fills the width it gets, and stays short
 * enough to be seen whole below the header and mode bar. Zoom multiplies it.
 */
function fitCell(width: number, maxHeight: number, cols: number, rows: number): number {
  const byWidth = (width - 2 * PAD - (cols - 1) * GAP) / cols;
  const byHeight = (maxHeight - 2 * PAD - (rows - 1) * GAP) / rows;
  return Math.floor(Math.max(MIN_CELL, Math.min(MAX_CELL, byWidth, byHeight)));
}

/** Free beds: 10 cm cells, no gaps; 12 to 40 px at zoom 1. */
const FREE_MIN_CELL = 12;
const FREE_MAX_CELL = 40;
/**
 * Comfortable size of a free bed cell: a long bed does not shrink below it to fit
 * the window height, it grows downwards and the page scrolls. Only a column too
 * narrow for it goes lower (down to FREE_MIN_CELL), so there is no sideways scroll.
 */
const FREE_COMFORT_CELL = 24;

/** Cell size of a free bed at zoom 1 (see FREE_COMFORT_CELL). */
export function freeCellSize(width: number, maxHeight: number, cols: number, rows: number): number {
  const byWidth = (width - 2 * PAD) / cols;
  const byHeight = (maxHeight - 2 * PAD) / rows;
  const wanted = Math.min(byWidth, Math.max(byHeight, FREE_COMFORT_CELL));
  return Math.floor(Math.max(FREE_MIN_CELL, Math.min(FREE_MAX_CELL, wanted)));
}

/** Limits when the bed fills a column the user widened (divider in the bed editor). */
const FILL_MAX_CELL = { free: 80, grid: 144 } as const;

/** Cell size when the bed fills its column width (the page scrolls): free 12–80 px, grid 32–144 px. */
export function fillCellSize(width: number, cols: number, free: boolean): number {
  if (free) return Math.floor(Math.max(FREE_MIN_CELL, Math.min(FILL_MAX_CELL.free, (width - 2 * PAD) / cols)));
  const byWidth = (width - 2 * PAD - (cols - 1) * GAP) / cols;
  return Math.floor(Math.max(MIN_CELL, Math.min(FILL_MAX_CELL.grid, byWidth)));
}

/** Usable bed height in the editor (read once, see EditableBedGrid). */
function editorMaxHeight(): number {
  return typeof window === "undefined" ? 600 : Math.max(260, window.innerHeight - (window.innerWidth >= 768 ? 300 : 320));
}

/**
 * Width of the grid when its height is the limit (tall beds on wide screens),
 * so a side-by-side layout can give the grid exactly that column instead of
 * centring it in empty space.
 */
export function heightBoundBedWidth(cols: number, rows: number, free = false): number {
  if (free) return cols * freeCellSize(Number.POSITIVE_INFINITY, editorMaxHeight(), cols, rows) + 2 * PAD;
  const cell = fitCell(Number.POSITIVE_INFINITY, editorMaxHeight(), cols, rows);
  return cols * cell + (cols - 1) * GAP + 2 * PAD;
}

/** The bed grid in the editor: every cell is a button and a drop target. */
export const EditableBedGrid = memo(function EditableBedGrid({ bed, fillWidth = false, plantMap, getPlantName, mode, hints, conflicts, selectedKey, movingKey = null, dragCells = false, finePointer = false, zoom, onActivate, onResizeBlock, onPathRect, onRotate, pathCorner = null, preview, previewAt = null, layers, onSelectKey, onContextMenuAt, pauseMarks = null, pauses = null }: EditableGridProps) {
  // Right click (mouse only): one listener for every cell and block of the grid.
  const onContextMenu = finePointer && onContextMenuAt ? (e: ReactMouseEvent<HTMLDivElement>) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-x][data-y]");
    if (!hit || !e.currentTarget.contains(hit)) return;
    if (onContextMenuAt(Number(hit.dataset.x), Number(hit.dataset.y), e.clientX, e.clientY)) e.preventDefault();
  } : undefined;
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Read once: a later viewport height change (address bar, keyboard) must not resize the bed under the finger.
  const [maxHeight] = useState(editorMaxHeight);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const free = isFreeBed(bed);
  const fit = free ? freeCellSize : fitCell;
  const base = width > 0
    ? fillWidth ? fillCellSize(width, bed.width, free) : fit(width, maxHeight, bed.width, bed.height)
    : free ? 20 : 48;
  const cellSize = Math.round(base * zoom);
  const iconSize = Math.round(cellSize / 2);

  const seqView = useSeqView(bed, layers, selectedKey, getPlantName, plantMap);
  const shownCells = seqView ? seqView.shown : bed.cells;
  const byKey = useMemo(() => new Map(shownCells.map((c) => [`${c.cellX}-${c.cellY}`, c])), [shownCells]);
  const paths = useMemo(() => new Set(bed.paths ?? []), [bed.paths]);
  const shownBed = useMemo(() => (seqView ? { ...bed, cells: seqView.shown } : bed), [bed, seqView]);

  if (free) {
    return (
      <div ref={wrapRef} data-bed-grid onContextMenu={onContextMenu} className="flex scroll-mt-32 overflow-x-auto overscroll-x-contain pb-1" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
        <FreeBedCells
          bed={shownBed}
          seq={seqView ? { view: seqView, keyOf: (c) => plantingKey(bed, c), onSelectKey } : undefined}
          plantMap={plantMap}
          getPlantName={getPlantName}
          mode={mode}
          hints={hints}
          conflicts={conflicts}
          selectedKey={selectedKey}
          movingKey={movingKey}
          dragCells={dragCells}
          finePointer={finePointer}
          cellSize={cellSize}
          onActivate={onActivate}
          onResizeBlock={onResizeBlock}
          onPathRect={onPathRect}
          onRotate={onRotate}
          pathCorner={pathCorner}
          preview={preview}
          previewAt={previewAt}
          pauseMarks={pauseMarks}
          pauses={pauses}
        />
      </div>
    );
  }

  const cells = [];
  for (let y = 0; y < bed.height; y++) {
    for (let x = 0; x < bed.width; x++) {
      const key = `${x}-${y}`;
      const isPath = paths.has(key);
      const cell = isPath ? undefined : byKey.get(key);
      const plant = cell ? plantMap.get(cell.plantId) : undefined;
      const conflict = conflicts.get(key);
      const pauseText = cell ? pauses?.get(key) ?? "" : "";
      const pos = t("planner.cellPosition", { row: y + 1, col: x + 1 });
      const name = plant ? getPlantName(plant.id) : "";
      const label = isPath
        ? `${t("planner.path")}, ${pos}`
        : plant
          ? [name, cell?.variety, (cell?.perStation ?? 1) > 1 ? t("planner.stationSingle", { count: 1, n: formatNumber(cell?.perStation ?? 1) }) : "", pos, conflict ? t("planner.conflictWith", { plants: conflict.partners.map(getPlantName).join(", ") }) : "", pauseText].filter(Boolean).join(", ")
          : t("planner.emptyCell", { position: pos });
      const title = isPath
        ? t("planner.path")
        : plant
          ? [name + (cell?.variety ? ` (${cell.variety})` : ""), conflict ? t("planner.conflictWith", { plants: conflict.partners.map(getPlantName).join(", ") }) : "", pauseText, cell?.notes ?? ""].filter(Boolean).join("\n")
          : pos;
      cells.push(
        <PlannerCell
          key={key}
          bedId={bed.id}
          x={x}
          y={y}
          plant={plant}
          label={label}
          title={title}
          perStation={cell?.perStation ?? 1}
          hasNotes={!!cell?.notes}
          isPath={isPath}
          mode={mode}
          hint={hints?.get(key)}
          // A break shows the same ⚠ (no edge: it is about the ground, not a neighbour).
          conflict={conflict ?? (pauseText ? { sides: [], diagonal: false, partners: [] } : undefined)}
          selected={selectedKey === (cell && seqView ? plantingKey(bed, cell) : key)}
          moving={movingKey === (cell && seqView ? plantingKey(bed, cell) : key)}
          draggable={dragCells}
          cellSize={cellSize}
          iconSize={iconSize}
          onActivate={onActivate}
          seq={cell ? seqView?.marks.get(cell) : undefined}
          onSelectKey={onSelectKey}
          planted={cell?.plantedDate}
        />,
      );
    }
  }

  return (
    // flex + mx-auto: centred while it fits, scrolls from the left edge once zoomed wider.
    <div ref={wrapRef} data-bed-grid onContextMenu={onContextMenu} className="flex scroll-mt-32 overflow-x-auto overscroll-x-contain pb-1" style={{ touchAction: "pan-x pan-y pinch-zoom" }}>
      <div
        role="group"
        aria-label={t("planner.gridLabel", { name: bed.name, cols: bed.width, rows: bed.height })}
        className="mx-auto inline-grid shrink-0 gap-1 rounded-xl bg-gray-100 p-1.5 dark:bg-white/[0.04]"
        style={{ gridTemplateColumns: `repeat(${bed.width}, ${cellSize}px)` }}
      >
        {cells}
      </div>
    </div>
  );
});

// --- Free bed (blocks on a 10 cm grid) ------------------------------------------

interface FreeCellProps {
  bedId: string;
  x: number;
  y: number;
  label: string;
  title: string;
  isPath: boolean;
  mode: GridMode;
  hint?: "good" | "bad";
  onActivate: (x: number, y: number) => void;
  /** Path mode with a mouse: pressing starts a path rectangle. */
  onPathDown?: (x: number, y: number, isPath: boolean, e: ReactPointerEvent) => void;
  /** Keyboard focus on / off the cell (the placement preview follows it). */
  onFocusCell?: (at: CellPos | null) => void;
}

/** One free 10 cm cell of a free bed (or a path cell): a tap target and a drop target. */
const FreeCell = memo(function FreeCell({ bedId, x, y, label, title, isPath, mode, hint, onActivate, onPathDown, onFocusCell }: FreeCellProps) {
  const { setNodeRef, isOver: over, active } = useDroppable({ id: `cell-${bedId}-${x}-${y}`, data: { bedId, x, y } });
  // A dragged block lands by its grab point, not by dnd-kit's collision: no single-cell highlight for it.
  const isOver = over && active?.data.current?.kind !== "cell";
  const targeting = mode === "place" || mode === "move";
  const shownHint = !isPath && targeting ? hint : undefined;
  // Focus from a press (mouse, finger) is not keyboard focus: no preview for it.
  const pressed = useRef(false);
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-x={x}
      data-y={y}
      data-hint={shownHint}
      aria-label={label}
      title={title}
      onClick={() => onActivate(x, y)}
      onPointerDown={(e) => {
        pressed.current = true;
        onPathDown?.(x, y, isPath, e);
      }}
      onFocus={onFocusCell ? () => {
        if (pressed.current) pressed.current = false;
        else onFocusCell({ x, y });
      } : undefined}
      onBlur={() => {
        pressed.current = false;
        onFocusCell?.(null);
      }}
      className={cn(
        "transition-colors focus-visible:z-10",
        isPath && "bg-gray-300/70 dark:bg-earth-700/50",
        isPath && mode === "path" && "cursor-pointer hover:bg-gray-400/60",
        !isPath && targeting && "cursor-copy",
        !isPath && targeting && !shownHint && "hover:bg-garden-200/60 dark:hover:bg-garden-500/25",
        shownHint === "good" && "bg-positive/20 hover:bg-positive/30",
        shownHint === "bad" && "bg-warning/15 hover:bg-warning/25",
        !isPath && mode === "path" && "cursor-pointer hover:bg-gray-200 dark:hover:bg-white/10",
        isOver && !isPath && "bg-garden-300/60 dark:bg-garden-500/40",
      )}
      style={{ gridColumn: x + 1, gridRow: y + 1 }}
    />
  );
});

interface BlockCardProps {
  bedId: string;
  /** The planting as drawn (the live resize preview while a handle is dragged). */
  cell: CellPlanting;
  plant?: Plant;
  /** A plant group: the plant of every member (by index; undefined when unknown). */
  crops?: Array<Plant | undefined>;
  name: string;
  label: string;
  title: string;
  /** Bed size in cells: the card covers only the part inside it. */
  bedWidth: number;
  bedHeight: number;
  cellCm: number;
  /** Plants of the planting (stations × plants per station). */
  plants: number;
  tooTight: boolean;
  /** All row tags of the bed in the airy form (it fits above the icon in every row). */
  airyRowTags: boolean;
  conflict: boolean;
  selected: boolean;
  moving: boolean;
  /** Mouse only: the planting can be dragged to move it. */
  draggable: boolean;
  cellSize: number;
  onActivate: (x: number, y: number) => void;
  /** Crop sequences: the planting leaves in the chosen section (hatched), its date tag, further crops on its ground. */
  leaving?: boolean;
  tagText?: string | null;
  more?: number;
}

/** Below this many px per plant along a row, the row is drawn as one strip instead of tiles. */
const MIN_TILE_PX = 16;
/** Rows: the name tag needs this much across the row; narrower north–south rows write it upright. */
const ROW_LABEL_MIN_PX = 14;
const ROW_LABEL_UPRIGHT_PX = 56;
/** Airy row tags: the free height they need above the first tile's icon. */
const ROW_TAG_AIRY_PX = 22;
/** A row lower than this has no room for the name tag at the top and the date tag at the bottom. */
const SEQ_TAG_STACK_PX = 40;
/** Small singles: from this width the tag runs across the top, narrower ones write it upright. */
const SINGLE_TAG_ACROSS_PX = 32;
/** The card sits 1 px inside its cells (m-px) and has a 1 px border: its content starts 2 px in. */
const CARD_INSET = 2;

const TILE_FILL = "bg-[color-mix(in_oklab,var(--tint)_22%,white)] dark:bg-[color-mix(in_oklab,var(--tint)_18%,var(--color-gray-900))]";

/**
 * Free height (px) above the centred icon (and ×N) of a tiled row's first tile, where its horizontal name tag
 * sits (Infinity when its tiles show nothing to cover); null for a planting without such a tag (single, strip,
 * upright tag, too thin for text).
 * East–west the tag spans several tiles, so only the row's height counts.
 */
export function rowTagRoom(cell: CellPlanting, plant: Plant, cellCm: number, cellSize: number): number | null {
  if (kindOf(cell) === "single" || isGroup(cell)) return null;
  const full = rectOf(cell);
  const along = (cell.rowDir ?? "length") === "length";
  const acrossPx = (along ? full.w : full.h) * cellSize;
  const stepPx = (blockSpacing(cell, plant).inRowCm / cellCm) * cellSize;
  if (acrossPx < ROW_LABEL_MIN_PX || (along && acrossPx < ROW_LABEL_UPRIGHT_PX) || stepPx < MIN_TILE_PX) return null;
  if (stationCentresCm(cell, plant, cellCm).length === 0) return null;
  const iconPx = Math.min(stepPx, acrossPx) >= 20 ? Math.max(10, Math.min(28, Math.round(Math.min(stepPx, acrossPx) * 0.55))) : 0;
  const multiPx = (cell.perStation ?? 1) > 1 ? 12 : 0;
  // Tiles too small for an icon (and without ×N): the tag hides nothing, any form fits.
  if (iconPx === 0 && multiPx === 0) return Infinity;
  const tileH = along ? stepPx : acrossPx;
  return (tileH - iconPx - multiPx) / 2;
}

/**
 * A planting of a free bed: one card over its rect (which lies wholly in the bed).
 * A single is one tile; a row is a faint frame with one tile per plant (or a strip with
 * the count when the tiles would be too small). A tap activates the
 * planting's top-left cell; while it is being moved, the tapped cell.
 */
export const BlockCard = memo(function BlockCard({
  bedId, cell, plant, crops, name, label, title, bedWidth, bedHeight, cellCm, plants, tooTight, airyRowTags, conflict, selected, moving, draggable, cellSize, onActivate, leaving = false, tagText = null, more = 0,
}: BlockCardProps) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const full = rectOf(cell);
  const { x, y, w, h } = full;
  const single = kindOf(cell) === "single";
  const along = (cell.rowDir ?? "length") === "length";
  const perStation = cell.perStation ?? 1;
  // A palette drop on a planting lands on its top-left cell, which the planner treats as "the planting".
  const { setNodeRef: setDropRef, isOver: over, active } = useDroppable({ id: `cell-${bedId}-${x}-${y}`, data: { bedId, x, y } });
  const isOver = over && active?.data.current?.kind !== "cell";
  // Moving by mouse: the same drag kind as a grid planting; the planner works out the grab offset from the card.
  const { setNodeRef: setDragRef, listeners } = useDraggable({
    id: `move-${bedId}-${x}-${y}`,
    data: { kind: "cell", bedId, x, y, planted: cell.plantedDate, plantId: plant?.id, cellPx: cellSize, w, h, bedW: bedWidth, bedH: bedHeight },
    disabled: !draggable,
  });
  const setNodeRef = useCallback((el: HTMLElement | null) => { setDropRef(el); setDragRef(el); }, [setDropRef, setDragRef]);

  // Screen px of a bed position (cells) inside the card.
  const px = (cells: number, start: number) => (cells - start) * cellSize - CARD_INSET;
  const style: CSSProperties & Record<"--tint", string> = {
    gridColumn: `${full.x + 1} / span ${full.w}`,
    gridRow: `${full.y + 1} / span ${full.h}`,
    "--tint": familyTint(plant),
  };
  const multi = perStation > 1 ? `×${formatNumber(perStation)}` : null;
  const notesShown = !!cell.notes && full.w * cellSize >= 40 && full.h * cellSize >= 40;

  // Small singles (under 3 × 3 cells, or too narrow on screen for a word under the icon) name their variety
  // (else the plant) in a tag on top and move the icon down; narrower than a short word, the tag runs upright.
  // The icon always stays visible below the tag; a tag without room for a couple of letters is left out.
  // Small means on screen: a single drawn large (zoom, bed pulled wider) looks like any large one.
  const small = full.w * cellSize < 64 || full.h * cellSize < 56;
  const singleIconSize = Math.max(14, Math.min(28, Math.round(Math.min(full.w, full.h) * cellSize * 0.45)));
  const [wPx, hPx] = [full.w * cellSize, full.h * cellSize];
  // A too-tight single keeps its content clear of the warning badge at the bottom (16 px + 2 px gap).
  const badgeRoom = single && tooTight ? 18 : 0;
  const singleTag: "across" | "upright" | null = !single || !small || wPx < ROW_LABEL_MIN_PX
    ? null
    : wPx >= SINGLE_TAG_ACROSS_PX && hPx >= singleIconSize + 20
      ? "across"
      : hPx - singleIconSize - 6 - badgeRoom >= 24 ? "upright" : null;

  // The date tag sits bottom right, away from the name tag; a flat row takes it into the name tag's line.
  let dateInName = false;
  let body: ReactNode = null;
  if (isGroup(cell)) {
    // A plant group: its corn (with a bean mark each) and squash where the schema puts them, the name on top.
    const layout = milpaLayout(cell, cellCm);
    const s = milpaSettings(cell.group!);
    const members = cell.group!.members;
    const cropOf = (role: string) => crops?.[members.findIndex((m) => m.role === role)];
    const corn = cropOf("corn"), bean = cropOf("bean");
    const cornPx = Math.max(10, Math.min(24, Math.round((Math.min(s.cornInRowCm, s.cornRowsCm) / cellCm) * cellSize * 0.5)));
    const squashPx = Math.max(14, Math.min(40, Math.round((s.cornRowsCm / cellCm) * cellSize * 0.6)));
    const at = (p: { x: number; y: number }, size: number): CSSProperties => ({
      left: px(p.x / cellCm, full.x) - size / 2, top: px(p.y / cellCm, full.y) - size / 2, width: size, height: size,
    });
    body = (
      <span aria-hidden="true" className="contents">
        {layout.corn.map((p, i) => (
          <span key={`c${i}`} data-corn className="absolute flex items-center justify-center" style={at(p, cornPx)}>
            {corn && <PlantIconDisplay plantId={corn.id} emoji={corn.icon} size={cornPx} />}
            <span data-bean className="absolute -right-1 -bottom-1">
              {bean && <PlantIconDisplay plantId={bean.id} emoji={bean.icon} size={Math.max(8, Math.round(cornPx * 0.55))} />}
            </span>
          </span>
        ))}
        {layout.squash.map(({ at: p, member }, i) => {
          const sq = crops?.[member];
          return (
            <span key={`s${i}`} data-squash className="absolute flex items-center justify-center" style={at(p, squashPx)}>
              {sq && <PlantIconDisplay plantId={sq.id} emoji={sq.icon} size={squashPx} />}
            </span>
          );
        })}
        {full.w * cellSize >= ROW_LABEL_MIN_PX && (
          <span data-name-tag className="pointer-events-none absolute inset-x-0.5 top-0.5 z-10 truncate rounded-[3px] bg-white/85 px-0.5 text-[11px] leading-tight font-medium text-gray-900 dark:bg-gray-900/85 dark:text-gray-100">
            {name}
          </span>
        )}
      </span>
    );
  } else if (single) {
    const iconSize = singleIconSize;
    body = (
      <>
        {/* Across: the name right above the icon, the card centres both. Upright (narrow): pinned to the
            left edge, stopping above the icon at the bottom. */}
        {singleTag === "across" && (
          <span data-name-tag aria-hidden="true" className="relative max-w-full truncate px-0.5 text-[11px] leading-tight font-medium text-gray-900 dark:text-gray-100">
            {cell.variety || name}
          </span>
        )}
        {singleTag === "upright" && (
          <span
            data-name-tag
            aria-hidden="true"
            className="pointer-events-none absolute top-0.5 left-0.5 z-10 truncate rounded-[3px] bg-white/85 px-0.5 py-0.5 text-[11px] leading-tight font-medium text-gray-900 dark:bg-gray-900/85 dark:text-gray-100"
            style={{ writingMode: "vertical-rl", maxHeight: `calc(100% - ${iconSize + 6 + badgeRoom}px)` }}
          >
            {cell.variety || name}
          </span>
        )}
        {plant && <span className="relative"><PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={iconSize} /></span>}
        {!small && <span className="relative max-w-full truncate px-0.5 text-xs font-medium text-gray-900 dark:text-gray-100">{cell.variety || name}</span>}
        {multi && <span className="relative text-[11px] leading-tight font-medium text-gray-700 tabular-nums dark:text-gray-300">{multi}</span>}
      </>
    );
  } else if (plant) {
    const centres = stationCentresCm(cell, plant, cellCm);
    const stepCells = blockSpacing(cell, plant).inRowCm / cellCm;
    const stepPx = stepCells * cellSize;
    // Across the row every tile spans the whole rect; along it, one station each.
    const across = along
      ? { left: px(full.x, full.x), width: full.w * cellSize }
      : { top: px(full.y, full.y), height: full.h * cellSize };
    const alongBox = (fromCells: number, lenCells: number) => along
      ? { top: px(fromCells, full.y), height: lenCells * cellSize }
      : { left: px(fromCells, full.x), width: lenCells * cellSize };
    const acrossPx = (along ? full.w : full.h) * cellSize;
    // A row is rarely a whole number of spacings long: the stations stand centred, and what is left at both ends
    // belongs to the end tiles (or the strip), so the bed grid does not show through a continuous row.
    const [rowStart, rowLen] = along ? [full.y, full.h] : [full.x, full.w];
    const endCells = Math.max(0, (rowLen - centres.length * stepCells) / 2);
    // Text in a north–south row narrower than ~2 tiles runs upright along the row.
    const upright = along && acrossPx < ROW_LABEL_UPRIGHT_PX;
    if (centres.length > 0 && stepPx < MIN_TILE_PX) {
      const iconSize = Math.max(12, Math.min(24, Math.round(acrossPx * 0.4)));
      dateInName = !!tagText && !upright && hPx < SEQ_TAG_STACK_PX;
      body = (
        <span
          data-strip
          aria-hidden="true"
          className={cn("absolute flex items-center justify-center gap-1 overflow-hidden rounded-[3px] border border-(--tint)/40 p-0.5 text-center dark:border-[color-mix(in_oklab,var(--tint)_45%,transparent)]", along ? "flex-col" : "flex-row", TILE_FILL)}
          style={{ ...across, ...alongBox(rowStart, rowLen) }}
        >
          <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={iconSize} />
          {/* Variety (else the plant name) and count, like a single shows its variety. */}
          <span
            className={cn("truncate text-[11px] leading-tight text-gray-800 tabular-nums dark:text-gray-200", upright ? "max-h-full" : "max-w-full")}
            style={upright ? { writingMode: "vertical-rl" } : undefined}
          >{`${cell.variety || name} · ${t("planner.blockPlants", { count: plants })}`}</span>
          {dateInName && <span data-seq-tag className={cn("shrink-0 rounded-sm border px-0.5 text-overline leading-tight whitespace-nowrap", seqTagColors(leaving))}>{tagText}</span>}
        </span>
      );
    } else if (centres.length > 0) {
      const iconSize = Math.max(10, Math.min(28, Math.round(Math.min(stepPx, acrossPx) * 0.55)));
      const showIcon = Math.min(stepPx, acrossPx) >= 20;
      // One form for every row tag of the bed (see rowTagRoom): airy where it fits above the icon in all rows.
      const airy = airyRowTags && !upright;
      dateInName = !!tagText && !upright && hPx < SEQ_TAG_STACK_PX && acrossPx >= ROW_LABEL_MIN_PX;
      body = (
        <span aria-hidden="true" className="contents">
          {centres.map((p, i) => {
            const before = i === 0 ? endCells : 0;
            const after = i === centres.length - 1 ? endCells : 0;
            return (
              <span
                key={i}
                data-tile
                className={cn("absolute flex flex-col items-center justify-center overflow-hidden rounded-[3px] border border-(--tint)/40 dark:border-[color-mix(in_oklab,var(--tint)_45%,transparent)]", TILE_FILL)}
                style={{
                  ...across,
                  ...alongBox((along ? p.y : p.x) / cellCm - stepCells / 2 - before, stepCells + before + after),
                  // Keeps the icon on its plant, not in the middle of the longer tile.
                  [along ? "paddingTop" : "paddingLeft"]: before * cellSize,
                  [along ? "paddingBottom" : "paddingRight"]: after * cellSize,
                }}
              >
                {showIcon && <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={iconSize} />}
                {multi && <span className="text-[11px] leading-none font-medium text-gray-700 tabular-nums dark:text-gray-300">{multi}</span>}
              </span>
            );
          })}
          {/* Name tag at the row's start: variety, else the plant name. A north–south row narrower
              than ~2 tiles writes upright; one too thin for text gets none (tooltip and label still name it). */}
          {acrossPx >= ROW_LABEL_MIN_PX && (
            <span
              data-name-tag
              className={cn(
                "pointer-events-none absolute z-10 bg-white/85 font-medium text-gray-900 dark:bg-gray-900/85 dark:text-gray-100",
                // With room above the first tile's icon the tag gets air: off the edge, padded, regular size.
                airy
                  ? cn("top-1 truncate rounded-md px-1.5 py-px text-xs leading-tight shadow-xs", along ? "inset-x-1 text-center" : "left-1 max-w-[60%]")
                  // Tight: compact. East–west: the top-left corner, one tight line, so the first tile's icon stays visible below it.
                  : cn("truncate rounded-[3px] px-0.5 text-[11px]", !along ? "top-0.5 left-0.5 max-w-[60%] leading-none" : upright ? "top-0.5 left-0.5 py-0.5 leading-tight" : "inset-x-0.5 top-0.5 leading-tight"),
                dateInName && "max-w-[calc(100%-0.25rem)]",
                // Upright: stop short of the too-tight badge at the row's end (bottom).
                upright && (tooTight ? "max-h-[calc(100%-1.5rem)]" : "max-h-[60%]"),
              )}
              style={upright ? { writingMode: "vertical-rl" } : undefined}
            >
              {cell.variety || name}
              {dateInName && <span data-seq-tag className={cn("ml-1 rounded-sm border px-0.5", seqTagColors(leaving))}>{tagText}</span>}
            </span>
          )}
        </span>
      );
    } else {
      // Shorter than one plant spacing: no plant fits, the frame keeps a faint icon.
      body = <span className="relative opacity-50"><PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={16} /></span>;
    }
  }

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-block
      data-planted="true"
      data-kind={single ? "single" : isGroup(cell) ? "group" : "row"}
      data-x={x}
      data-y={y}
      data-too-tight={tooTight ? "true" : undefined}
      data-conflict={conflict ? "true" : undefined}
      data-moving={moving ? "true" : undefined}
      data-leaving={leaving ? "true" : undefined}
      aria-label={label}
      aria-pressed={selected}
      title={title}
      onClick={(e) => {
        // The planting being moved: a tap means the cell under the pointer, where the planner
        // centres it (a row: starts there along its direction), so a short move works by tap.
        if (moving && e.detail > 0) {
          const box = e.currentTarget.getBoundingClientRect();
          // The card sits 1 px inside its cells (m-px).
          const dx = Math.floor((e.clientX - box.left + 1) / cellSize);
          const dy = Math.floor((e.clientY - box.top + 1) / cellSize);
          // Not clamped to the rect: the planner anchors the planting on this cell.
          onActivate(full.x + dx, full.y + dy);
          return;
        }
        // Keyboard click (detail 0) on the planting being moved: the cell it is anchored on
        // itself, so the planner sees "same place" and ends move mode.
        if (moving) {
          onActivate(single || along ? x + Math.floor(w / 2) : x, single || !along ? y + Math.floor(h / 2) : y);
          return;
        }
        onActivate(x, y);
      }}
      // Only the mouse starts a drag (as in grid beds): Enter/Space keep selecting, touch keeps scrolling.
      onMouseDown={draggable ? (listeners?.onMouseDown as MouseEventHandler<HTMLButtonElement> | undefined) : undefined}
      className={cn(
        "relative m-px flex min-w-0 cursor-pointer flex-col items-center gap-0.5 overflow-hidden rounded-md border px-1 text-center transition-[filter] focus-visible:z-10",
        // A narrow single with an upright tag: the icon sits at the bottom, below the tag's end.
        singleTag === "upright" ? "justify-end" : "justify-center",
        badgeRoom ? "pb-[18px]" : singleTag === "upright" && "pb-0.5",
        // A plant group has no tiles of its own: it is filled like a single, so the bed grid does not show through.
        single || isGroup(cell)
          ? cn("border-(--tint)/60 dark:border-[color-mix(in_oklab,var(--tint)_55%,transparent)]", TILE_FILL)
          // A row: a faint frame, the tiles carry the colour.
          : "border-(--tint)/45 bg-(--tint)/5 dark:border-[color-mix(in_oklab,var(--tint)_40%,transparent)] dark:bg-white/[0.02]",
        "hover:brightness-95 dark:hover:brightness-125",
        (conflict || tooTight) && !selected && "ring-2 ring-warning",
        selected && "z-10 ring-2 ring-garden-600 ring-offset-1 ring-offset-gray-100 dark:ring-garden-300 dark:ring-offset-gray-900",
        draggable && "cursor-grab active:cursor-grabbing",
        moving && "opacity-60 outline-2 outline-offset-[3px] outline-dashed outline-garden-600 dark:outline-garden-300",
        isOver && "ring-2 ring-garden-500",
      )}
      style={style}
    >
      {body}
      {selected && kindOf(cell) === "row" && <RowArrow dir={cell.rowDir ?? "length"} />}
      {tooTight && (
        <span
          data-too-tight-badge
          aria-hidden="true"
          // A row's end (bottom, or right for an east–west row) keeps it clear of the name tag at the start;
          // left of the notes mark when that shows.
          className={cn(
            "absolute bottom-0.5 z-10 flex items-center gap-0.5 rounded-sm bg-warning px-1 text-[11px] leading-4 font-medium whitespace-nowrap text-white shadow-xs dark:text-gray-950",
            single || along ? "left-0.5" : notesShown ? "right-5.5" : "right-0.5",
          )}
        >
          <TriangleAlert size={10} strokeWidth={2.5} />
          {full.w * cellSize >= 56 && t("planner.tooTight")}
        </span>
      )}
      {conflict && (
        <span aria-hidden="true" className="absolute top-0.5 right-0.5 z-10 flex size-4 items-center justify-center rounded-full bg-warning text-white shadow-xs dark:text-gray-950">
          <TriangleAlert size={10} strokeWidth={2.5} />
        </span>
      )}
      {notesShown && (
        <span aria-hidden="true" className="absolute right-0.5 bottom-0.5 z-10 flex size-4 items-center justify-center rounded-full bg-white text-gray-600 shadow-xs ring-1 ring-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:ring-white/10">
          <NotebookText size={10} />
        </span>
      )}
      {leaving && <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: HATCH }} />}
      {tagText && !dateInName && (
        <SeqTag
          text={tagText}
          leaving={leaving}
          // Left of the notes mark and of the too-tight badge where those sit at the bottom right.
          className={cn("bottom-0.5", tooTight && !single && !along ? (notesShown ? "right-16" : "right-11") : notesShown ? "right-5.5" : "right-0.5")}
        />
      )}
      {more > 0 && <span aria-hidden="true" className="absolute bottom-0.5 left-0.5 z-10 text-overline font-medium text-gray-700 dark:text-gray-300">+{more}</span>}
    </button>
  );
});

/**
 * The direction of a row: a double-ended arrow over its whole length, near its right (N–S) or lower (E–W) edge.
 * Only in a preview and on the selected row, so the bed stays calm.
 */
function RowArrow({ dir }: { dir: "length" | "width" }) {
  const along = dir === "length";
  const tip = "absolute size-1.5 border-garden-800 dark:border-garden-200";
  return (
    <span
      data-row-arrow={dir}
      aria-hidden="true"
      className={cn("pointer-events-none absolute bg-garden-800 dark:bg-garden-200", along ? "inset-y-1 right-0.5 w-0.5" : "inset-x-1 bottom-0.5 h-0.5")}
    >
      {/* Two sides of a small square turned by 45°, one at each end. */}
      <span className={cn(tip, "border-t-2 border-l-2", along ? "top-0 left-1/2 -translate-x-1/2 rotate-45" : "top-1/2 left-0 -translate-y-1/2 -rotate-45")} />
      <span className={cn(tip, "border-r-2 border-b-2", along ? "bottom-0 left-1/2 -translate-x-1/2 rotate-45" : "top-1/2 right-0 -translate-y-1/2 -rotate-45")} />
    </span>
  );
}

/**
 * The planting's minimum area (advanced features): dashed and centred, the rest of the planting
 * dimmed as what could be saved. Null at or below the minimum. Lies over the planting's own rect.
 */
function MinAreaMark({ c, plant, cellCm }: { c: CellPlanting; plant: Plant; cellCm: number }) {
  const { w, h } = rectOf(c);
  const m = minimumSpans(c, plant, cellCm);
  if (m.w * m.h >= w * h) return null;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <span
      data-min-area
      data-min-w={m.w}
      data-min-h={m.h}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-md"
    >
      <span
        className="absolute rounded-sm border-2 border-dashed border-garden-700 shadow-[0_0_0_9999px_rgb(255_255_255/0.45)] dark:border-garden-300 dark:shadow-[0_0_0_9999px_rgb(0_0_0/0.4)]"
        style={{ left: pct((w - m.w) / 2, w), top: pct((h - m.h) / 2, h), width: pct(m.w, w), height: pct(m.h, h) }}
      />
    </span>
  );
}

interface FreeBedCellsProps {
  bed: Bed;
  plantMap: Map<string, Plant>;
  getPlantName: (id: string) => string;
  mode: GridMode;
  hints?: Map<string, "good" | "bad">;
  conflicts: Map<string, CellConflict>;
  selectedKey: string | null;
  movingKey: string | null;
  dragCells: boolean;
  finePointer: boolean;
  cellSize: number;
  onActivate: (x: number, y: number) => void;
  onResizeBlock?: (at: CellPos, rect: Rect) => void;
  onPathRect?: (rect: Rect, on: boolean) => void;
  onRotate?: (at: CellPos) => void;
  pathCorner: CellPos | null;
  preview?: (tap: CellPos, plantId?: string) => PlantingPreview | null;
  previewAt: CellPos | null;
  pauseMarks?: Rect[] | null;
  pauses?: Map<string, string> | null;
  /** Crop sequences: marks and badges of the chosen section; keys of shown plantings. */
  seq?: { view: SeqView; keyOf: (c: CellPlanting) => string; onSelectKey?: (key: string) => void };
}

/**
 * Free bed: the free and path cells form the grid (a faint 10 cm grid, a little
 * stronger every 50 cm); each planting is one card over its cells inside the bed.
 */
function FreeBedCells({
  bed, plantMap, getPlantName, mode, hints, conflicts, selectedKey, movingKey, dragCells, finePointer, cellSize, onActivate, onResizeBlock, onPathRect, onRotate, pathCorner, preview, previewAt, seq, pauseMarks, pauses,
}: FreeBedCellsProps) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  // Advanced features: every planting may be made smaller (down to the tight limit) or larger again by hand.
  const { sizeHandles } = useStore(useShallow((s) => ({ sizeHandles: s.advancedFeatures })));
  const cellCm = cellSizeOf(bed, FREE_CELL_CM);
  const gridRef = useRef<HTMLDivElement>(null);
  // Live preview of a handle drag: the selected block drawn at this rect until the release.
  const [resizePreview, setResizePreview] = useState<Rect | null>(null);
  // Path rectangle being dragged: start and current cell; `on` = set paths (start not on a path).
  const [pathDrag, setPathDrag] = useState<{ start: CellPos; end: CellPos; on: boolean } | null>(null);
  // The click that follows a dragged rectangle must not toggle its start cell as well.
  const swallowClick = useRef(false);
  const stopPathDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopPathDrag.current?.(), []);

  // Placement preview: the cell under the mouse, the focused cell, the cell under a palette drag.
  const [hoverTap, setHoverTap] = useState<CellPos | null>(null);
  const [focusTap, setFocusTap] = useState<CellPos | null>(null);
  const [dragTap, setDragTap] = useState<CellPos | null>(null);
  const cellAtPoint = useCallback((px: number, py: number): CellPos | null => {
    const box = gridRef.current?.getBoundingClientRect();
    const x = Math.floor((px - (box?.left ?? 0)) / cellSize);
    const y = Math.floor((py - (box?.top ?? 0)) / cellSize);
    return x >= 0 && y >= 0 && x < bed.width && y < bed.height ? { x, y } : null;
  }, [cellSize, bed.width, bed.height]);
  const same = (a: CellPos | null, b: CellPos | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y);
  const { active } = useDndContext();
  const dragPlantId = active && active.data.current?.kind !== "cell" ? (active.data.current?.plantId as string | undefined) : undefined;
  const followOver = (e: DragMoveEvent | DragOverEvent) => {
    if (e.active.data.current?.kind === "cell" || !e.active.data.current?.plantId) return;
    const over = e.over?.data.current;
    const next = over && over.bedId === bed.id && typeof over.x === "number" && typeof over.y === "number"
      ? { x: over.x as number, y: over.y as number }
      : null;
    setDragTap((prev) => (same(prev, next) ? prev : next));
  };
  useDndMonitor({
    // The cell the drop would take: the planner's collision result (the cell under the pointer),
    // so preview and drop always agree, also when the page scrolls during the drag. `over` is
    // updated after the move that changed it: onDragOver brings the fresh one.
    onDragMove: followOver,
    onDragOver: followOver,
    onDragEnd: () => setDragTap(null),
    onDragCancel: () => setDragTap(null),
  });
  const hoverOn = finePointer && !!preview;

  const pathRects = finePointer && mode === "path" && !!onPathRect;
  const onPathDown = useCallback((x: number, y: number, isPath: boolean, e: ReactPointerEvent) => {
    if (e.button !== 0 || !onPathRect) return;
    const start = { x, y };
    const on = !isPath;
    let end = start;
    const cellAt = (ev: PointerEvent): CellPos => {
      const box = gridRef.current?.getBoundingClientRect();
      const clamp = (v: number, max: number) => Math.max(0, Math.min(max - 1, v));
      return {
        x: clamp(Math.floor((ev.clientX - (box?.left ?? 0)) / cellSize), bed.width),
        y: clamp(Math.floor((ev.clientY - (box?.top ?? 0)) / cellSize), bed.height),
      };
    };
    const move = (ev: PointerEvent) => {
      const next = cellAt(ev);
      if (next.x === end.x && next.y === end.y) return;
      end = next;
      setPathDrag({ start, end, on });
    };
    // The rectangle follows the moves only: a click (no move) keeps toggling a single cell.
    const up = () => {
      stop();
      setPathDrag(null);
      // A press without leaving the start cell stays a plain click (toggles that one cell).
      if (end.x === start.x && end.y === start.y) return;
      swallowClick.current = true;
      setTimeout(() => { swallowClick.current = false; }, 0);
      onPathRect(spanRect(start, end), on);
    };
    const cancel = () => {
      stop();
      setPathDrag(null);
    };
    // Escape cancels only the rectangle (capture, stopped): path mode stays on.
    const key = (ev: KeyboardEvent) => {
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
      stopPathDrag.current = null;
    };
    stopPathDrag.current?.();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    stopPathDrag.current = stop;
    setPathDrag({ start, end, on });
  }, [onPathRect, cellSize, bed.width, bed.height]);
  const paths = useMemo(() => new Set(bed.paths ?? []), [bed.paths]);
  const covered = useMemo(() => {
    const set = new Set<string>();
    for (const c of bed.cells) {
      const r = rectOf(c);
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) set.add(`${x}-${y}`);
    }
    return set;
  }, [bed.cells]);

  const children = [];
  for (let y = 0; y < bed.height; y++) {
    for (let x = 0; x < bed.width; x++) {
      const key = `${x}-${y}`;
      if (covered.has(key)) continue;
      const isPath = paths.has(key);
      // Free beds have no rows/fields: the place in cm from the west and north edges.
      const pos = t("planner.cmPosition", { x: formatNumber(x * cellCm), y: formatNumber(y * cellCm) });
      children.push(
        <FreeCell
          key={key}
          bedId={bed.id}
          x={x}
          y={y}
          label={isPath ? `${t("planner.path")}, ${pos}` : t("planner.emptyCell", { position: pos })}
          title={isPath ? t("planner.path") : pos}
          isPath={isPath}
          mode={mode}
          hint={hints?.get(key)}
          onActivate={onActivate}
          onPathDown={pathRects && !covered.has(key) ? onPathDown : undefined}
          onFocusCell={preview ? setFocusTap : undefined}
        />,
      );
    }
  }
  // Handles: mouse only, on the selected planting, while inspecting.
  const handlesOn = finePointer && mode === "inspect" && !!onResizeBlock;
  // One form for all row tags: the airy one only if it fits in every row that shows a horizontal tag.
  const tagRooms = bed.cells.flatMap((c) => {
    if (isGroup(c)) return [];
    const p = plantMap.get(c.plantId);
    const room = p ? rowTagRoom(c, p, cellCm, cellSize) : null;
    return room === null ? [] : [room];
  });
  const airyRowTags = tagRooms.length > 0 && Math.min(...tagRooms) >= ROW_TAG_AIRY_PX;
  for (const stored of bed.cells) {
    const key = `${stored.cellX}-${stored.cellY}`;
    // Selection and move compare the planting's key (with its date for a later crop of a sequence).
    const pk = seq ? seq.keyOf(stored) : key;
    const marks = seq?.view.marks.get(stored);
    const previewing = selectedKey === pk && resizePreview;
    // While its handle is dragged, the planting is drawn (and counted) at the preview rect.
    const c: CellPlanting = previewing
      ? { ...stored, cellX: resizePreview.x, cellY: resizePreview.y, spanX: resizePreview.w, spanY: resizePreview.h, rowDir: stored.rowDir ?? "length" }
      : stored;
    const plant = plantMap.get(c.plantId);
    const group = isGroup(c);
    // A plant group names itself and its crops ("Milpa-Beet · Cinema / Stangenbohne / Kürbis").
    const name = group ? groupLabel(t, c, getPlantName) : getPlantName(c.plantId);
    const single = kindOf(c) === "single";
    const plants = plant ? plantCount(c, plant, bed, cellCm) : 0;
    const tight = !!plant && !!tooTight(c, plant, cellCm);
    // "Gurke, Einzelpflanze" / "Knoblauch, Reihe, 9 Pflanzen" / "Milpa-Beet · …, Mais 24 · Stangenbohne 72 · Kürbis 3".
    const kindText = group ? "" : single ? t("planner.kindSingle") : t("planner.kindRow");
    const countText = group ? groupCountsText(c, cellCm, getPlantName, formatNumber) : !single && plant ? t("planner.blockPlants", { count: plants }) : "";
    const tightText = tight ? t("planner.tooTight") : "";
    const conflict = conflicts.get(key);
    const conflictText = conflict ? t("planner.conflictWith", { plants: conflict.partners.map(getPlantName).join(", ") }) : "";
    const pauseText = pauses?.get(key) ?? "";
    const size = blockSizeText(t, c, cellCm, formatNumber);
    children.push(
      <BlockCard
        key={`block-${key}`}
        bedId={bed.id}
        cell={c}
        plant={plant}
        crops={group ? c.group!.members.map((m) => plantMap.get(m.plantId)) : undefined}
        name={name}
        label={[name, c.variety, kindText, countText, tightText, conflictText, pauseText].filter(Boolean).join(", ")}
        title={[name + (c.variety ? ` (${c.variety})` : ""), [kindText, size, countText].filter(Boolean).join(" · "), tightText, conflictText, pauseText, c.notes ?? ""].filter(Boolean).join("\n")}
        bedWidth={bed.width}
        bedHeight={bed.height}
        cellCm={cellCm}
        plants={plants}
        tooTight={tight}
        airyRowTags={airyRowTags}
        conflict={!!conflict || !!pauseText}
        selected={selectedKey === pk}
        moving={movingKey === pk}
        draggable={dragCells}
        cellSize={cellSize}
        onActivate={onActivate}
        leaving={marks?.leaving}
        tagText={marks?.tagText}
        more={marks?.more}
      />,
    );
    // A plant group has its own minimum size (`groupMinCells`), not one plant's: no mark for it.
    if (sizeHandles && selectedKey === pk && plant && !group) {
      // Over the card (its own grid area), below the handles.
      const r = rectOf(c);
      children.push(
        <div
          key="min-area"
          aria-hidden="true"
          className="pointer-events-none relative z-10 m-px"
          style={{ gridColumn: `${r.x + 1} / span ${r.w}`, gridRow: `${r.y + 1} / span ${r.h}` }}
        >
          <MinAreaMark c={c} plant={plant} cellCm={cellCm} />
        </div>,
      );
    }
    if (handlesOn && selectedKey === pk && plant) {
      const own = rectOf(stored);
      // `bed` shows one section only: the key (made from the whole bed) finds a later crop at the same corner.
      const ref = refOfKey(pk) ?? { x: stored.cellX, y: stored.cellY };
      const row = !single;
      const along = (stored.rowDir ?? "length") === "length";
      children.push(
        <BlockHandles
          // One stable key: a north/west step moves the top-left, and a remount would lose the focus.
          key="handles"
          rect={own}
          shown={own}
          cellSize={cellSize}
          // Advanced: all four sides (within blockSizeLimits). Otherwise only a row's two ends; a single has none.
          handles={sizeHandles ? ["n", "e", "s", "w"] : row ? (along ? ["n", "s"] : ["w", "e"]) : []}
          clamp={(target) => (sizeHandles ? clampBlockResize(bed, stored, target, plant) : row ? clampRowResize(bed, stored, target, plant) : own)}
          onPreview={setResizePreview}
          onCommit={(rect) => onResizeBlock?.(ref, rect)}
          rotateAt={row && along && !sizeHandles ? "w" : "nw"}
          onRotate={onRotate && canRotate(stored, plant, cellCm) ? () => onRotate(ref) : undefined}
        />,
      );
    }
  }
  // Crop sequences: a badge planting keeps a dashed outline on its own ground and a badge at its bottom-right cell.
  for (const { planting, badge } of seq?.view.badges ?? []) {
    const r = rectOf(planting);
    const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y);
    const x1 = Math.min(bed.width, r.x + r.w), y1 = Math.min(bed.height, r.y + r.h);
    if (x1 <= x0 || y1 <= y0) continue;
    children.push(
      <div key={`badge-outline-${badge.key}`} data-badge-outline aria-hidden="true"
        className="pointer-events-none z-10 m-px rounded-md border-2 border-dashed border-gray-500/70 dark:border-gray-300/60"
        style={{ gridColumn: `${x0 + 1} / ${x1 + 1}`, gridRow: `${y0 + 1} / ${y1 + 1}` }} />,
      <div key={`badge-${badge.key}`} className="pointer-events-none z-20 flex items-end justify-end" style={{ gridColumn: x1, gridRow: y1 }}>
        <SeqBadgeButton badge={badge} onSelectKey={seq?.onSelectKey} className="pointer-events-auto" />
      </div>,
    );
  }
  if (pathCorner && mode === "path") {
    children.push(
      <div
        key="path-corner"
        data-path-corner
        aria-hidden="true"
        className="pointer-events-none z-20 rounded-sm bg-gray-500/30 ring-2 ring-gray-700 ring-inset motion-safe:animate-pulse dark:bg-earth-300/30 dark:ring-earth-200"
        style={{ gridColumn: pathCorner.x + 1, gridRow: pathCorner.y + 1 }}
      />,
    );
  }
  if (pathDrag) {
    const r = spanRect(pathDrag.start, pathDrag.end);
    children.push(
      <div
        key="path-rect"
        data-path-rect={pathDrag.on ? "set" : "clear"}
        aria-hidden="true"
        className={cn(
          "pointer-events-none z-20 rounded-sm border-2 border-dashed",
          pathDrag.on ? "border-gray-500 bg-gray-400/30 dark:border-earth-300 dark:bg-earth-700/40" : "border-warning bg-warning/10",
        )}
        style={{ gridColumn: `${r.x + 1} / span ${r.w}`, gridRow: `${r.y + 1} / span ${r.h}` }}
      />,
    );
  }

  // Crop rotation: hatch where the family stood within its break, so a free spot shows before placing.
  for (const [i, r] of (pauseMarks ?? []).entries()) {
    children.push(
      <div
        key={`pause-${i}`}
        data-pause-mark
        aria-hidden="true"
        className="pointer-events-none z-10"
        style={{
          gridColumn: `${r.x + 1} / span ${r.w}`, gridRow: `${r.y + 1} / span ${r.h}`,
          backgroundImage: "repeating-linear-gradient(135deg, rgb(217 119 6 / 0.35) 0 3px, transparent 3px 9px)",
        }}
      />,
    );
  }

  // A palette drag wins over the mouse position, then the first tap (touch), then the keyboard focus.
  const shownPreview = preview
    ? dragTap && dragPlantId
      ? preview(dragTap, dragPlantId)
      : hoverOn && hoverTap
        ? preview(hoverTap)
        : previewAt
          ? preview(previewAt)
          // A focused cell that got planted is gone (no blur came): no preview for it.
          : focusTap && !covered.has(`${focusTap.x}-${focusTap.y}`)
            ? preview(focusTap)
            : null
    : null;
  if (shownPreview) {
    const r = rectOf(shownPreview.planting);
    const previewPlant = plantMap.get(shownPreview.planting.plantId);
    children.push(
      <div
        key="placement-preview"
        data-preview
        data-fits={shownPreview.fits ? "true" : "false"}
        data-tight={shownPreview.fits && shownPreview.tight ? "true" : undefined}
        aria-hidden="true"
        className={cn(
          "pointer-events-none relative z-20 m-px rounded-md border-2",
          !shownPreview.fits ? "border-dashed border-danger bg-danger/10"
            : shownPreview.tight ? "border-warning bg-warning/15" : "border-positive bg-positive/15",
        )}
        style={{ gridColumn: `${r.x + 1} / span ${r.w}`, gridRow: `${r.y + 1} / span ${r.h}` }}
      >
        {sizeHandles && shownPreview.fits && previewPlant && <MinAreaMark c={shownPreview.planting} plant={previewPlant} cellCm={cellCm} />}
        {kindOf(shownPreview.planting) === "row" && <RowArrow dir={shownPreview.planting.rowDir ?? "length"} />}
        {/* Too tight: set smaller than the plant needs (within the limit), marked like a tight planting. */}
        {shownPreview.fits && shownPreview.tight && (
          <span className="absolute top-0.5 left-0.5 flex size-4 items-center justify-center rounded-full bg-warning text-white shadow-xs dark:text-gray-950">
            <TriangleAlert size={10} strokeWidth={2.5} />
          </span>
        )}
      </div>,
    );
  }

  const major = cellSize * 5;
  return (
    <div
      className="mx-auto shrink-0 rounded-xl bg-gray-100 p-1.5 dark:bg-white/[0.04]"
      // The preview follows the mouse (the frame's padding is outside the bed: none there).
      onMouseMove={hoverOn ? (e) => {
        const next = cellAtPoint(e.clientX, e.clientY);
        setHoverTap((prev) => (same(prev, next) ? prev : next));
      } : undefined}
      onMouseLeave={hoverOn ? () => setHoverTap(null) : undefined}
    >
      <div
        ref={gridRef}
        role="group"
        aria-label={t("planner.gridLabel", { name: bed.name, cols: bed.width, rows: bed.height })}
        onClickCapture={(e) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.stopPropagation();
          e.preventDefault();
        }}
        className={cn(pathRects && "select-none", "grid border-r border-b border-(--grid-major) bg-white/70 [--grid-major:rgb(0_0_0/0.16)] [--grid-minor:rgb(0_0_0/0.06)] dark:bg-white/[0.03] dark:[--grid-major:rgb(255_255_255/0.16)] dark:[--grid-minor:rgb(255_255_255/0.05)]")}
        style={{
          gridTemplateColumns: `repeat(${bed.width}, ${cellSize}px)`,
          gridTemplateRows: `repeat(${bed.height}, ${cellSize}px)`,
          backgroundImage: [
            "linear-gradient(to right, var(--grid-major) 1px, transparent 1px)",
            "linear-gradient(to bottom, var(--grid-major) 1px, transparent 1px)",
            "linear-gradient(to right, var(--grid-minor) 1px, transparent 1px)",
            "linear-gradient(to bottom, var(--grid-minor) 1px, transparent 1px)",
          ].join(", "),
          backgroundSize: `${major}px ${major}px, ${major}px ${major}px, ${cellSize}px ${cellSize}px, ${cellSize}px ${cellSize}px`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

// --- Mini grid (overview) ---------------------------------------------------

interface MiniGridProps {
  bed: Bed;
  plantMap: Map<string, Plant>;
  conflicts: Map<string, CellConflict>;
  /** Available width in px; the cell size adapts (12–40 px). */
  maxWidth?: number;
  /** Crop sequences: each main crop with the crops before and after it on its ground (`seasonChains`), and the chain as text. */
  chains?: MiniChain[];
  /** Available height in px; unlimited when omitted. */
  maxHeight?: number;
}

/** A season chain for the mini view, with its text for the tooltip ("Kartoffel 24.04.–15.07. → Feldsalat ab 04.09."). */
export type MiniChain = SeasonChain & { title: string };

const NO_CHAINS: MiniChain[] = [];
/** Room of one following icon in the chain: icon plus the arrow before it. */
const CHAIN_ARROW_PX = 10;
/** Room of one "→ +N" chip. */
const CHAIN_CHIP_PX = 26;

/**
 * The chain on a main crop: icons before → main → after when `room` px hold them, else the main icon with "+N →" / "→ +N".
 * Grid cells (`compactOnly`) show only the counts, their own icon stays.
 */
export function MiniChainView({ chain, plantMap, mainSize, small, room, compactOnly = false }: {
  chain: MiniChain; plantMap: Map<string, Plant>; mainSize: number; small: number; room: number; compactOnly?: boolean;
}) {
  const icon = (c: CellPlanting, size: number) => {
    const plant = plantMap.get(c.plantId);
    return plant ? <span data-chain-crop={c.plantId} className="flex shrink-0"><PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={size} /></span> : null;
  };
  const others = chain.before.length + chain.after.length;
  const fits = !compactOnly && mainSize + others * (small + CHAIN_ARROW_PX) <= room;
  // The "+N" chips only where they leave the main icon whole; else the tooltip alone names the others.
  const chips = (chain.before.length > 0 ? 1 : 0) + (chain.after.length > 0 ? 1 : 0);
  const chipsFit = mainSize + chips * CHAIN_CHIP_PX <= room;
  const arrow = <span aria-hidden="true" className="text-overline leading-none text-gray-600 dark:text-gray-300">→</span>;
  const more = (text: string) => (
    <span data-season-more className="rounded-full bg-white/90 px-0.5 text-overline leading-none font-semibold whitespace-nowrap text-gray-600 tabular-nums dark:bg-gray-800/90 dark:text-gray-300">{text}</span>
  );
  if (compactOnly) {
    return (
      <span data-season-chain title={chain.title} className="absolute bottom-0 left-0 z-10 flex gap-px">
        {chain.before.length > 0 && more(`+${chain.before.length} →`)}
        {chain.after.length > 0 && more(`→ +${chain.after.length}`)}
      </span>
    );
  }
  return (
    <span data-season-chain title={chain.title} className="relative z-10 flex items-center gap-0.5">
      {fits ? chain.before.map((c, i) => <span key={`b${i}`} className="flex items-center gap-0.5">{icon(c, small)}{arrow}</span>) : chipsFit && chain.before.length > 0 && more(`+${chain.before.length} →`)}
      {icon(chain.main, mainSize)}
      {fits ? chain.after.map((c, i) => <span key={`a${i}`} className="flex items-center gap-0.5">{arrow}{icon(c, small)}</span>) : chipsFit && chain.after.length > 0 && more(`→ +${chain.after.length}`)}
    </span>
  );
}

/** Read-only miniature of a bed for the overview: plant icons only. */
/** A plant group in the miniature: its corn (with a bean mark when there is room) and squash where they stand. */
function MiniGroup({ cell, plantMap, cellPx, cellCm }: { cell: CellPlanting; plantMap: Map<string, Plant>; cellPx: number; cellCm: number }) {
  const layout = milpaLayout(cell, cellCm);
  const s = milpaSettings(cell.group!);
  const members = cell.group!.members;
  const plantOf = (i: number) => (i >= 0 ? plantMap.get(members[i].plantId) : undefined);
  const corn = plantOf(members.findIndex((m) => m.role === "corn"));
  const bean = plantOf(members.findIndex((m) => m.role === "bean"));
  const cornPx = Math.max(6, Math.min(18, Math.round((Math.min(s.cornInRowCm, s.cornRowsCm) / cellCm) * cellPx * 0.5)));
  const squashPx = Math.max(8, Math.min(28, Math.round((s.cornRowsCm / cellCm) * cellPx * 0.6)));
  // The block has a 1 px margin: positions count from its own corner.
  const at = (p: Pt, size: number): CSSProperties => ({
    left: (p.x / cellCm - cell.cellX) * cellPx - 1 - size / 2, top: (p.y / cellCm - cell.cellY) * cellPx - 1 - size / 2, width: size, height: size,
  });
  return (
    <>
      {layout.corn.map((p, i) => (
        <span key={`c${i}`} data-corn className="absolute flex items-center justify-center" style={at(p, cornPx)}>
          {corn && <PlantIconDisplay plantId={corn.id} emoji={corn.icon} size={cornPx} />}
          {cornPx >= 10 && bean && (
            <span data-bean className="absolute -right-1 -bottom-1">
              <PlantIconDisplay plantId={bean.id} emoji={bean.icon} size={Math.round(cornPx * 0.55)} />
            </span>
          )}
        </span>
      ))}
      {layout.squash.map(({ at: p, member }, i) => {
        const sq = plantOf(member);
        return (
          <span key={`s${i}`} data-squash className="absolute flex items-center justify-center" style={at(p, squashPx)}>
            {sq && <PlantIconDisplay plantId={sq.id} emoji={sq.icon} size={squashPx} />}
          </span>
        );
      })}
    </>
  );
}

export const MiniBedGrid = memo(function MiniBedGrid({ bed, plantMap, conflicts, maxWidth = 300, maxHeight, chains = NO_CHAINS }: MiniGridProps) {
  const free = isFreeBed(bed);
  // Free beds have many fine cells: they may shrink further than a grid bed's.
  const cell = miniCellPx(bed, maxWidth, maxHeight, free);
  const icon = Math.min(28, Math.round(cell * 0.72));
  const byKey = useMemo(() => new Map(bed.cells.map((c) => [`${c.cellX}-${c.cellY}`, c.plantId])), [bed.cells]);
  const paths = useMemo(() => new Set(bed.paths ?? []), [bed.paths]);
  const chainOf = useMemo(() => new Map(chains.map((ch) => [ch.main, ch])), [chains]);
  const chainIcon = Math.max(8, Math.min(14, icon));

  if (free) {
    return (
      <div
        aria-hidden="true"
        className="inline-grid rounded-lg bg-gray-100 p-1 dark:bg-white/[0.04]"
        style={{ gridTemplateColumns: `repeat(${bed.width}, ${cell}px)`, gridTemplateRows: `repeat(${bed.height}, ${cell}px)` }}
      >
        {[...paths].map((key) => {
          const [px, py] = key.split("-").map(Number);
          return <span key={key} className="bg-gray-300/70 dark:bg-earth-700/40" style={{ gridColumn: px + 1, gridRow: py + 1 }} />;
        })}
        {bed.cells.map((c) => {
          const plant = plantMap.get(c.plantId);
          const { x, y } = rectOf(c);
          const { x: vx, y: vy, w, h } = rectOf(c);
          const conflict = !!plant && !!conflicts.get(`${x}-${y}`)?.partners.length;
          return (
            <span
              key={`${x}-${y}`}
              data-block
              className="relative m-px flex items-center justify-center overflow-hidden rounded-[3px] bg-(--tint)/15 dark:bg-white/[0.08] dark:shadow-[inset_0_-2px_0_0_color-mix(in_oklab,var(--tint)_65%,white)]"
              style={{ gridColumn: `${vx + 1} / span ${w}`, gridRow: `${vy + 1} / span ${h}`, ...(plant ? { "--tint": familyTint(plant) } : {}) } as CSSProperties}
            >
              {isGroup(c) ? (
                <>
                  <MiniGroup cell={c} plantMap={plantMap} cellPx={cell} cellCm={cellSizeOf(bed, 10)} />
                  {/* The group's own picture stays whole; its crops before and after are counted in the corner. */}
                  {chainOf.get(c) && <MiniChainView chain={chainOf.get(c)!} plantMap={plantMap} mainSize={icon} small={chainIcon} room={w * cell} compactOnly />}
                </>
              ) : plant && (() => {
                const size = Math.max(8, Math.min(icon * 2, Math.round(Math.min(w, h) * cell * 0.7)));
                const chain = chainOf.get(c);
                return chain
                  ? <MiniChainView chain={chain} plantMap={plantMap} mainSize={size} small={chainIcon} room={w * cell - 4} />
                  : <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={size} />;
              })()}
              {conflict && <span className="absolute top-0 right-0 size-2 rounded-full bg-warning ring-1 ring-white dark:ring-gray-900" />}
            </span>
          );
        })}
      </div>
    );
  }

  const cellChain = new Map(chains.map((ch) => [`${ch.main.cellX}-${ch.main.cellY}`, ch]));
  const cells = [];
  for (let y = 0; y < bed.height; y++) {
    for (let x = 0; x < bed.width; x++) {
      const key = `${x}-${y}`;
      const plantId = byKey.get(key);
      const plant = plantId ? plantMap.get(plantId) : undefined;
      const isPath = paths.has(key);
      const conflict = !!plant && !!conflicts.get(key)?.partners.length;
      cells.push(
        <span
          key={key}
          className={cn(
            "relative flex items-center justify-center rounded-[3px]",
            isPath ? "bg-gray-300/70 dark:bg-earth-700/40" : plant ? "bg-(--tint)/15 dark:bg-white/[0.08] dark:shadow-[inset_0_-2px_0_0_color-mix(in_oklab,var(--tint)_65%,white)]" : "bg-white/70 dark:bg-white/[0.03]",
          )}
          style={{ width: cell, height: cell, ...(plant ? { "--tint": familyTint(plant) } : {}) } as CSSProperties}
        >
          {plant && <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={icon} />}
          {/* The same ⚠ as in the editor and on the card's "ungünstige Nachbarn" badge — no unexplained edge marks. */}
          {conflict && (
            <span className="absolute -top-1 -right-1 flex size-3 items-center justify-center rounded-full bg-warning text-white ring-1 ring-white dark:text-gray-950 dark:ring-gray-900">
              <TriangleAlert size={8} strokeWidth={3} />
            </span>
          )}
          {isPath && cell >= 20 && <Footprints size={10} aria-hidden="true" className="text-gray-500 dark:text-earth-300" />}
          {cellChain.get(key) && <MiniChainView chain={cellChain.get(key)!} plantMap={plantMap} mainSize={icon} small={chainIcon} room={cell} compactOnly />}
        </span>,
      );
    }
  }

  return (
    <div
      aria-hidden="true"
      className="inline-grid gap-0.5 rounded-lg bg-gray-100 p-1 dark:bg-white/[0.04]"
      style={{ gridTemplateColumns: `repeat(${bed.width}, ${cell}px)` }}
    >
      {cells}
    </div>
  );
});
