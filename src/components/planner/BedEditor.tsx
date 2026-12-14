import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Trans, useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Copy, Eraser, Footprints, Pencil, Trash2, Wand2, ZoomIn, ZoomOut, Check, MousePointerClick, Move, RotateCw, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Layer, Section, Span } from "@/lib/sequence";
import { getFrostProtectionWeeks } from "@/types/garden";
import type { Plant } from "@/types/plant";
import type { CellConflict, ConflictPair } from "@/lib/placementValidation";
import { bedPlantTotal, cellSizeOf, isFreeBed } from "@/lib/blocks";
import { useFormat } from "@/hooks/useFormat";
import { usePlantName } from "@/hooks/usePlantName";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Menu } from "@/components/ui/Menu";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { EnvironmentChip } from "./environment";
import type { PlantingPreview, Rect } from "@/lib/blocks";
import type { CellPos } from "@/lib/moveCell";
import { EditableBedGrid, heightBoundBedWidth, type GridMode } from "./BedGrid";
import { BedStats } from "./BedStats";
import { SequenceBar } from "./SequenceBar";
import { YearStrip } from "./YearStrip";
import { BedCropList } from "./BedCropList";
import { GuildPicker } from "./GuildPicker";
import { usePointerFine } from "./usePointerFine";
import { BedSplitHandle } from "./BedSplitHandle";
import { BED_SPLIT_MIN, clampBedSplit, splitIsWide, useBedSplit } from "@/lib/bedSplit";

const SM_QUERY = "(min-width: 640px)";
const subscribeSm = (cb: () => void) => {
  const mq = window.matchMedia(SM_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

interface Props {
  gardenId: string;
  bed: Bed;
  /** The garden's season, shown in the crop list; default the current year. */
  year?: number;
  plantMap: Map<string, Plant>;
  gridCellSizeCm: number;
  mode: GridMode;
  placingPlant: Plant | null;
  /** Place mode pastes a copy (Ctrl+V / "Kopieren"). */
  pasting?: boolean;
  /** Move mode: key ("x-y") of the source cell and the plant standing there. */
  movingKey: string | null;
  movingPlant: Plant | null;
  hints?: Map<string, "good" | "bad">;
  conflicts: ConflictPair[];
  conflictMap: Map<string, CellConflict>;
  companionPairs: number;
  selectedKey: string | null;
  /** Crop sequences: the plantings of the chosen section (see EditableBedGrid) and a tapped badge. */
  layers?: Layer[];
  onSelectKey?: (key: string) => void;
  /** Crop sequences: the sections of the bed's year, the chosen one and the standing time of a planting. */
  sequence?: { sections: Section[]; selected: number; year: number; spanOf: (c: CellPlanting) => Span; onSelect: (index: number) => void };
  zoom: number;
  feedback: string | null;
  onZoom: (zoom: number) => void;
  onActivate: (x: number, y: number) => void;
  /** Mouse right click on a cell (see EditableBedGrid). */
  onContextMenuAt?: (x: number, y: number, clientX: number, clientY: number) => boolean;
  /** Free beds, mouse: a handle drag gave the block at `at` a new rect. */
  onResizeBlock?: (at: CellPos, rect: Rect) => void;
  /** Free beds, mouse: a path rectangle in path mode. */
  onPathRect?: (rect: Rect, on: boolean) => void;
  /** Free beds, mouse: the row button on the selected block. */
  onRotate?: (at: CellPos) => void;
  /** Free beds, touch: the first corner of a path rectangle. */
  pathCorner?: CellPos | null;
  /** Free beds: the placement preview (see EditableBedGrid). */
  preview?: (tap: CellPos, plantId?: string) => PlantingPreview | null;
  /** Free beds, touch: the first tap's cell, shown as the preview until the second tap. */
  previewAt?: CellPos | null;
  /** Free beds, touch: what the shown preview means ("tap again" / "does not fit here"). */
  previewHint?: "again" | "tight" | "noFit" | null;
  /** Crop rotation: the previewed planting stands where its family stood within its break (text). */
  pauseHint?: string | null;
  /** Crop rotation, free beds: cells where the placed plant's family stood within its break (hatched). */
  pauseMarks?: Rect[] | null;
  /** Crop rotation: plantings (key "x-y") within their family's break, with the reason; ⚠ on them always. */
  pauseCells?: Map<string, string> | null;
  /** Crop rotation line for the summary ("Fruchtfolge 2027: …"), advanced features only. */
  rotationLine?: string | null;
  /** Free beds, placing / pasting / moving: turn the planting by 90 degrees (R); `turned` = it is turned. */
  onTurn?: () => void;
  turned?: boolean;
  /** Nothing to turn (a square single). */
  turnDisabled?: boolean;
  onBack: () => void;
  onStopMode: () => void;
  /** "Danach …" / "Davor …": a plant is being chosen for the ground of this one (the bar asks for it). */
  sequencePick?: { dir: "after" | "before"; plant: Plant | null } | null;
  onSelectCell: (x: number, y: number) => void;
  onEdit: () => void;
  onAutoFill: () => void;
  onPathMode: () => void;
  onClear: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/**
 * The single-bed editor: header with actions, an explicit mode bar
 * (placing / paths), the grid, conflict explanations and key figures.
 */
/** Icon + label inside the placing hint (Trans component): the same marks as the grid and the legend. */
function HintMark({ kind, children }: { kind: "good" | "bad"; children?: ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      {kind === "good"
        ? <Check size={12} strokeWidth={3} aria-hidden="true" className="mr-0.5 inline-block align-[-1px] text-positive" />
        : <TriangleAlert size={12} aria-hidden="true" className="mr-0.5 inline-block align-[-1px] text-warning" />}
      {children}
    </span>
  );
}

/**
 * Where the side pane sticks: right below the sticky mode bar, at most as tall as the scroll area under it (a taller
 * pane scrolls on its own). Follows the bar's height (it wraps) and the window.
 */
function useStickyPane(barRef: RefObject<HTMLElement | null>, on: boolean): CSSProperties | undefined {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!on || !bar) return;
    const scroller = bar.closest("main") ?? document.documentElement;
    // From md the whole head block (title + mode bar) sticks, a bit above the top (`md:-top-6`); below md
    // only the mode bar. The pane starts where the sticking one ends.
    const head = bar.parentElement?.closest<HTMLElement>("[data-bed-top]") ?? null;
    const measure = () => setBox((b) => {
      const stuck = [head, bar].find((el) => el && getComputedStyle(el).position === "sticky") ?? bar;
      const top = Math.max(0, Math.round(stuck.offsetHeight + (parseFloat(getComputedStyle(stuck).top) || 0)));
      const height = Math.max(0, scroller.clientHeight - top);
      return b && b.top === top && b.height === height ? b : { top, height };
    });
    measure();
    // jsdom and old browsers: the window's size is enough.
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    if (head) ro.observe(head);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [barRef, on]);
  return on && box ? ({ "--pane-top": `${box.top}px`, "--pane-h": `${box.height}px` } as CSSProperties) : undefined;
}

/** Hint text without the <good>/<bad> markup, for the tooltip of a shortened hint. */
const plainText = (s: string) => s.replace(/<\/?\w+>/g, "");

/** Feedback in the mode bar ("Kein Platz hier"): replaces the hint for a few seconds, the buttons stay. */
function FeedbackText({ text }: { text: string }) {
  return (
    <span data-feedback data-mode-text role="status" title={text} className="line-clamp-2 min-w-0 flex-1 font-medium text-warning">
      <TriangleAlert size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-3px]" />
      {text}
    </span>
  );
}

/**
 * Name and hint of a mode in the bar. Phones: the name on one line, the hint (with its neighbour marks) on up to two
 * below; from sm one flowing text of two lines. The full text is the title. Feedback takes the hint's place, the name
 * stays, so it is still clear which mode is on.
 */
function ModeText({ title, name, hint, feedback }: { title: string; name: ReactNode; hint: ReactNode; feedback: string | null }) {
  return (
    <span data-mode-text className="min-w-0 flex-1 max-sm:flex max-sm:flex-col sm:line-clamp-2" title={feedback ?? title}>
      <span className="font-semibold max-sm:truncate">{name}</span>{" "}
      {feedback ? (
        <span data-feedback role="status" className="text-xs font-medium text-warning max-sm:line-clamp-2 sm:pl-1">
          <TriangleAlert size={14} aria-hidden="true" className="mr-1 inline-block align-[-2px]" />
          {feedback}
        </span>
      ) : (
        <span className="text-xs text-garden-800 max-sm:line-clamp-2 sm:pl-1 dark:text-garden-200">{hint}</span>
      )}
    </span>
  );
}

export const BedEditor = memo(function BedEditor(props: Props) {
  const {
    gardenId, bed, year, plantMap, gridCellSizeCm, mode, placingPlant, pasting = false, movingKey, movingPlant, hints, conflicts, conflictMap, companionPairs,
    selectedKey, layers, onSelectKey, sequence, zoom, feedback, onZoom, onActivate, onContextMenuAt, onResizeBlock, onPathRect, onRotate, pathCorner = null, preview, previewAt = null, previewHint = null, pauseHint = null, pauseMarks = null, pauseCells = null, rotationLine = null, onTurn, turned = false, turnDisabled = false, onBack, onStopMode, sequencePick = null, onSelectCell, onEdit, onAutoFill, onPathMode, onClear, onDuplicate, onDelete,
  } = props;
  const { t } = useTranslation();
  const fine = usePointerFine();
  // From sm on the zoom buttons sit in the header; on phones they move into the bed menu.
  const wide = useSyncExternalStore(subscribeSm, () => window.matchMedia(SM_QUERY).matches, () => true);
  const { formatNumber, formatPercent } = useFormat();
  const getPlantName = usePlantName();
  const envType = bed.environmentType ?? "outdoor_bed";
  const frostWeeks = getFrostProtectionWeeks(bed);
  // From @2xl every bed gets the side pane (crop list, figures) beside it, also square and wide ones (Tobi
  // 10.12.2026): the grid fits the remaining width, zoom makes it larger.
  const sideBySide = true;
  // The divider between bed and pane stays with long beds (free-bed-cell-size), as before.
  const long = bed.height > bed.width;
  // Divider between bed and figures (long beds on a card from @2xl = 42rem): the share
  // is stored per browser; without one the bed column is the height-bound width (≤ 60 %).
  const [stored, setShare] = useBedSplit();
  // While dragging the divider shows its share live; it is stored when the drag ends.
  const [splitPreview, setSplitPreview] = useState<number | null>(null);
  const share = splitPreview ?? stored;
  const splitRef = useRef<HTMLDivElement>(null);
  const [splitPx, setSplitPx] = useState(0);
  const [splitWide, setSplitWide] = useState(false);
  // Layout effect: measured before the first paint, so a stored share does not jump.
  useLayoutEffect(() => {
    const el = splitRef.current;
    if (!el || !long) return;
    const measure = () => {
      const width = el.getBoundingClientRect().width;
      setSplitPx(width);
      setSplitWide(splitIsWide(width, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [long]);
  const splitActive = long && splitWide;
  // Crop sequences: a month (year strip or crop list) picks the section that holds it.
  const selectMonth = (m: number) => sequence?.onSelect(Math.max(0, sequence.sections.findIndex((s) => s.from <= m && m <= s.to)));
  const modeBarRef = useRef<HTMLDivElement>(null);
  const paneStyle = useStickyPane(modeBarRef, sideBySide);
  // Auto-fill and guilds set one plant per cell: not for free beds (blocks).
  const free = isFreeBed(bed);
  const bedColPx = heightBoundBedWidth(bed.width, bed.height, free) + 32;
  const splitMax = clampBedSplit(100, splitPx);
  const splitShare = share !== null ? clampBedSplit(share, splitPx) : null;
  const splitValue = splitShare ?? (splitPx > 0 ? clampBedSplit(Math.min(60, (bedColPx / splitPx) * 100), splitPx) : 60);
  const baseHint = previewHint === "again" ? t("planner.tapAgain")
    : previewHint === "tight" ? `${t("planner.previewTight")} ${t("planner.tapAgain")}`
      : previewHint === "noFit" ? t("planner.previewNoFit") : null;
  const hintText = pauseHint && baseHint ? `⚠ ${pauseHint} · ${baseHint}` : baseHint;
  // Free beds: ↻ turns what is placed, pasted or moved (the R key does the same).
  const turnButton = onTurn && isFreeBed(bed) ? (
    <IconButton icon={RotateCw} label={t("planner.rotatePreview")} aria-pressed={turned} aria-keyshortcuts="R" disabled={turnDisabled} onClick={onTurn}
      className={turned ? "bg-garden-200 dark:bg-garden-500/30" : undefined} />
  ) : null;
  const size = `${formatNumber((bed.width * cellSizeOf(bed, gridCellSizeCm)) / 100)} × ${formatNumber((bed.height * cellSizeOf(bed, gridCellSizeCm)) / 100)} m`;

  // Crop sequences: occupancy counts every planting standing in the chosen section (fill or badge), each cell once.
  const sectionVisible = useMemo(() => {
    if (!layers) return undefined;
    const standing = new Set(layers.map((l) => l.planting));
    return (c: CellPlanting) => standing.has(c);
  }, [layers]);

  // Group conflict pairs by plant combination: "Tomate ↔ Gurke · 2 Stellen".
  const conflictGroups = useMemo(() => {
    const groups = new Map<string, { a: string; b: string; pairs: ConflictPair[] }>();
    for (const pair of conflicts) {
      const [a, b] = [pair.a.plantId, pair.b.plantId].sort();
      const key = `${a}|${b}`;
      const g = groups.get(key) ?? { a, b, pairs: [] };
      g.pairs.push(pair);
      groups.set(key, g);
    }
    return [...groups.values()];
  }, [conflicts]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-xs dark:border-white/10 dark:bg-gray-900">
      {/* From md up, header and mode bar stay at the top while the grid scrolls below them; the negative top cancels
          <main>'s top padding (md:p-6), which would leave a gap the grid shows through. Phones need the height for the
          grid next to the plant sheet, so there only the mode bar sticks (below; `contents` lets it stick within the whole card). */}
      <div data-bed-top className="rounded-t-xl bg-white max-md:contents md:sticky md:-top-6 md:z-20 dark:bg-gray-900">
      {/* Header */}
      <div data-bed-header className="flex items-center gap-x-2 border-b border-gray-100 px-3 py-3 sm:gap-x-3 sm:px-4 dark:border-white/5">
        <IconButton icon={ArrowLeft} label={t("planner.allBeds")} onClick={onBack} className="-ml-1" />
        {/* Mobile: the bed type is in the meta line; the chip would push the zoom controls into a second row. */}
        <span className="hidden sm:contents"><EnvironmentChip type={envType} /></span>
        {/* w-0: the title must not widen the card to its full text width. */}
        <div className="w-0 min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-gray-900 dark:text-gray-100">{bed.name}</h2>
          {/* Wraps instead of truncating; each part stays whole ("1,2 × 2,4 m", "32 Pflanzen"). */}
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {[size, free ? t("planner.bedLayoutFree") : null, t(`planner.environmentTypes.${envType}`), bed.cells.length > 0 ? t("season.plants", { count: bedPlantTotal(bed, plantMap, gridCellSizeCm) }) : null]
              .filter((part): part is string => !!part)
              .map((part) => part.replace(/ /g, " "))
              .join(" · ")}
          </p>
        </div>
        {frostWeeks > 0 && <span className="hidden sm:contents"><Badge tone="info" icon={ShieldCheck}>{t("planner.frostProtectionBadge", { count: frostWeeks })}</Badge></span>}
        {/* Phones: zoom lives in the menu, so the bed name and its meta line get the width. */}
        <div className="-mr-1 flex shrink-0 items-center sm:mr-0 sm:gap-0.5">
          <IconButton className="max-sm:hidden" icon={ZoomOut} label={t("planner.zoomOut")} onClick={() => onZoom(Math.max(0.6, Math.round((zoom - 0.2) * 10) / 10))} disabled={zoom <= 0.6} />
          <span className="hidden w-11 text-center text-xs text-gray-500 tabular-nums sm:inline dark:text-gray-400">{formatPercent(zoom, 0)}</span>
          <IconButton className="max-sm:hidden" icon={ZoomIn} label={t("planner.zoomIn")} onClick={() => onZoom(Math.min(1.6, Math.round((zoom + 0.2) * 10) / 10))} disabled={zoom >= 1.6} />
          <Menu
            label={t("planner.bedActions", { name: bed.name })}
            items={[
              ...(wide ? [] : [
                { label: t("planner.zoomIn"), icon: ZoomIn, disabled: zoom >= 1.6, onSelect: () => onZoom(Math.min(1.6, Math.round((zoom + 0.2) * 10) / 10)) },
                { label: t("planner.zoomOut"), icon: ZoomOut, disabled: zoom <= 0.6, onSelect: () => onZoom(Math.max(0.6, Math.round((zoom - 0.2) * 10) / 10)) },
                "separator" as const,
              ]),
              { label: t("planner.editBed"), icon: Pencil, onSelect: onEdit },
              ...(free ? [] : [{ label: t("planner.autoFill"), icon: Wand2, onSelect: onAutoFill }]),
              { label: mode === "path" ? t("planner.pathModeDone") : t("planner.pathMode"), icon: Footprints, onSelect: onPathMode },
              { label: t("common.duplicate"), icon: Copy, onSelect: onDuplicate },
              "separator",
              { label: t("planner.clearBed"), icon: Eraser, danger: true, disabled: bed.cells.length === 0, onSelect: onClear },
              { label: t("planner.deleteBed"), icon: Trash2, danger: true, onSelect: onDelete },
            ]}
          />
        </div>
      </div>

      {/* Mode bar: always says what a tap on the grid will do. Fixed height in every mode, and feedback
          ("no room here") replaces the hint inside it: nothing above the bed changes height, so the bed never jumps. */}
      <div
        ref={modeBarRef}
        data-mode-bar
        aria-live="polite"
        className={`flex h-[4.5rem] items-center gap-x-3 overflow-hidden border-b px-3 py-2 text-sm max-md:sticky max-md:-top-4 max-md:z-20 sm:h-16 sm:px-4 ${mode === "inspect" && selectedKey ? "max-md:invisible " : ""}${
          mode === "place" || mode === "move"
            ? "border-garden-200 bg-garden-50/95 text-garden-900 backdrop-blur dark:border-garden-500/30 dark:bg-garden-950/90 dark:text-garden-100"
            : mode === "path"
              ? "border-gray-200 bg-gray-100/95 text-gray-900 backdrop-blur dark:border-white/10 dark:bg-gray-800/95 dark:text-gray-100"
              : "border-gray-100 bg-white/95 text-gray-600 backdrop-blur dark:border-white/5 dark:bg-gray-900/95 dark:text-gray-400"
        }`}
      >
        {sequencePick?.plant ? (
          <>
            {sequencePick.dir === "after" ? <ArrowRight size={18} aria-hidden="true" className="shrink-0" /> : <ArrowLeft size={18} aria-hidden="true" className="shrink-0" />}
            <ModeText
              title={`${t(`planner.sequence.${sequencePick.dir}Of`, { plant: getPlantName(sequencePick.plant.id) })} ${t(`planner.sequence.${sequencePick.dir}Pick`)}`}
              name={t(`planner.sequence.${sequencePick.dir}Of`, { plant: getPlantName(sequencePick.plant.id) })}
              hint={t(`planner.sequence.${sequencePick.dir}Pick`)}
              feedback={feedback}
            />
            <Button size="sm" variant="secondary" onClick={onStopMode} className="shrink-0">{t("common.cancel")}</Button>
          </>
        ) : mode === "place" && placingPlant ? (
          <>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-white dark:bg-white/10">
              <PlantIconDisplay plantId={placingPlant.id} emoji={placingPlant.icon} size={20} />
            </span>
            <ModeText
              title={`${t(pasting ? "planner.pasting" : "planner.placing", { plant: getPlantName(placingPlant.id) })} ${previewHint ? hintText : pauseHint ? `⚠ ${pauseHint}` : plainText(t(fine ? "planner.placingHintClick" : "planner.placingHint"))}`}
              name={t(pasting ? "planner.pasting" : "planner.placing", { plant: getPlantName(placingPlant.id) })}
              hint={previewHint ? hintText : pauseHint ? `⚠ ${pauseHint}` : <Trans
                i18nKey={fine ? "planner.placingHintClick" : "planner.placingHint"}
                components={{ good: <HintMark kind="good" />, bad: <HintMark kind="bad" /> }}
              />}
              feedback={feedback}
            />
            {turnButton}
            {/* Phones: only ✓, so the hint keeps two lines beside it. */}
            <Button size="sm" onClick={onStopMode} className="shrink-0 max-sm:min-w-11 max-sm:px-0" title={t("planner.done")}>
              <Check size={16} aria-hidden="true" />
              <span className="max-sm:sr-only">{t("planner.done")}</span>
            </Button>
          </>
        ) : mode === "move" && movingPlant ? (
          <>
            <Move size={18} aria-hidden="true" className="shrink-0" />
            <ModeText
              title={`${t("planner.moving", { plant: getPlantName(movingPlant.id) })} ${previewHint ? hintText : pauseHint ? `⚠ ${pauseHint}` : plainText(t(fine ? "planner.moveHintClick" : "planner.moveHint"))}`}
              name={t("planner.moving", { plant: getPlantName(movingPlant.id) })}
              hint={previewHint ? hintText : pauseHint ? `⚠ ${pauseHint}` : <Trans
                i18nKey={fine ? "planner.moveHintClick" : "planner.moveHint"}
                components={{ good: <HintMark kind="good" />, bad: <HintMark kind="bad" /> }}
              />}
              feedback={feedback}
            />
            {turnButton}
            <Button size="sm" variant="secondary" onClick={onStopMode} className="shrink-0">
              {t("common.cancel")}
            </Button>
          </>
        ) : mode === "path" ? (
          <>
            <Footprints size={18} aria-hidden="true" className="shrink-0" />
            {feedback ? <FeedbackText text={feedback} /> : (() => {
              // Free beds on touch span a rectangle by two taps (the mouse drags it).
              const text = free && !fine ? t(pathCorner ? "planner.pathCornerSecond" : "planner.pathCornerHint") : t("planner.pathModeHint");
              return <span data-mode-text className="line-clamp-2 min-w-0 flex-1" title={text}>{text}</span>;
            })()}
            <Button size="sm" onClick={onStopMode} className="shrink-0">
              <Check size={16} aria-hidden="true" />
              {t("planner.pathModeDone")}
            </Button>
          </>
        ) : (
          <>
            {/* A message brings its own warning sign; the click icon belongs to the hint only. */}
            {!feedback && <MousePointerClick size={16} aria-hidden="true" className="shrink-0" />}
            {feedback ? <FeedbackText text={feedback} /> : (
              <>
                {/* Phones: "how to place" is the sheet's job ("Antippen, dann Felder im Beet tippen"), so only the inspect half here. */}
                <span data-mode-text className="line-clamp-2 min-w-0 flex-1 text-xs md:hidden">{fine ? t("planner.inspectHintShortClick") : t("planner.inspectHintShort")}</span>
                <span data-mode-text className="line-clamp-2 min-w-0 flex-1 text-sm max-md:hidden" title={fine ? t("planner.inspectHintClick") : t("planner.inspectHint")}>{fine ? t("planner.inspectHintClick") : t("planner.inspectHint")}</span>
              </>
            )}
          </>
        )}
      </div>
      </div>

      {/* Tall beds on a wide card: grid left, figures right, instead of a narrow grid above empty space. */}
      <div className="@container">
      {/* Default: the grid column is as wide as the height-bound grid (+ its padding), so the side pane gets the rest
          instead of empty space around the bed. With a share from the divider the bed column takes that share. */}
      <div
        ref={splitRef}
        className={!sideBySide ? undefined : long && share !== null
          // The figures keep 16rem even when the window shrinks after a wide split.
          ? "@2xl:grid @2xl:grid-cols-[minmax(0,min(var(--bed-share),calc(100%-16rem)))_minmax(16rem,1fr)] @2xl:items-start"
          : "@2xl:grid @2xl:grid-cols-[minmax(0,min(var(--bed-col),60%))_minmax(16rem,1fr)] @2xl:items-start"}
        style={sideBySide ? ({ "--bed-col": `${bedColPx}px`, "--bed-share": `${splitShare ?? 0}%` } as CSSProperties) : undefined}
      >
      {/* Cells scrolled into view (focus, tests) keep clear of the sticky header block above. */}
      <div className="px-3 py-4 sm:px-4 [&_[data-x]]:scroll-mt-16 md:[&_[data-x]]:scroll-mt-40">
        {sequence && (
          <SequenceBar sections={sequence.sections} selected={sequence.selected} onSelect={sequence.onSelect} getPlantName={getPlantName} year={sequence.year} />
        )}
        <EditableBedGrid
          bed={bed}
          plantMap={plantMap}
          getPlantName={getPlantName}
          mode={mode}
          hints={hints}
          conflicts={conflictMap}
          selectedKey={selectedKey}
          movingKey={movingKey}
          dragCells={fine && mode !== "path"}
          finePointer={fine}
          zoom={zoom}
          fillWidth={splitActive && share !== null}
          onActivate={onActivate}
          onContextMenuAt={onContextMenuAt}
          onResizeBlock={onResizeBlock}
          onPathRect={onPathRect}
          onRotate={onRotate}
          pathCorner={pathCorner}
          preview={preview}
          previewAt={previewAt}
          layers={layers}
          onSelectKey={onSelectKey}
          pauseMarks={mode === "place" || mode === "move" ? pauseMarks : null}
          pauses={pauseCells}
        />

        {(mode === "place" || mode === "move" || conflicts.length > 0) && (
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400" aria-label={t("planner.legend")}>
            {(mode === "place" || mode === "move") && (
              <>
                <li className="inline-flex items-center gap-1.5"><span className="flex size-4 items-center justify-center rounded bg-positive/15"><Check size={12} aria-hidden="true" className="text-positive" /></span>{t("planner.legendGood")}</li>
                <li className="inline-flex items-center gap-1.5"><span className="flex size-4 items-center justify-center rounded bg-warning/10"><TriangleAlert size={11} aria-hidden="true" className="text-warning" /></span>{t("planner.legendBad")}</li>
                {pauseMarks && pauseMarks.length > 0 && (
                  <li className="inline-flex items-center gap-1.5"><span className="size-4 rounded" style={{ backgroundImage: "repeating-linear-gradient(135deg, rgb(217 119 6 / 0.45) 0 2px, transparent 2px 5px)" }} aria-hidden="true" />{t("planner.legendPause")}</li>
                )}
              </>
            )}
            {conflicts.length > 0 && (
              <li className="inline-flex items-center gap-1.5">
                <span className="relative size-4 rounded bg-white shadow-[inset_-3px_0_0_0_var(--color-warning)] dark:bg-white/10">
                  <span className="absolute -top-1 -right-1 flex size-3 items-center justify-center rounded-full bg-warning text-white ring-1 ring-white dark:text-gray-950 dark:ring-gray-900">
                    <TriangleAlert size={8} strokeWidth={3} aria-hidden="true" />
                  </span>
                </span>
                {t("planner.legendConflict")}
              </li>
            )}
          </ul>
        )}
        {/* Next to the side pane its crop list shows the year (and picks the section): the strip only without it. */}
        {sequence && (
          <div className={sideBySide && bed.cells.length > 0 ? "@2xl:hidden" : undefined}>
            <YearStrip bed={bed} plantMap={plantMap} spanOf={sequence.spanOf} year={sequence.year}
              section={sequence.sections[sequence.selected]} getPlantName={getPlantName} onSelectMonth={selectMonth} />
          </div>
        )}
      </div>

      <div className={sideBySide ? "@2xl:relative @2xl:self-stretch @2xl:border-l @2xl:border-gray-100 @2xl:dark:border-white/5" : undefined}>
      {/* Wide screens: the pane stays in view under the mode bar while a long bed scrolls past. */}
      <div data-side-pane className={sideBySide ? "@2xl:sticky @2xl:top-[var(--pane-top,0px)] @2xl:max-h-[var(--pane-h,none)] @2xl:overflow-y-auto @2xl:overscroll-contain @2xl:[&>*:first-child]:border-t-0" : undefined} style={paneStyle}>
      {conflictGroups.length > 0 && (
        <section className="border-t border-gray-100 px-3 py-4 sm:px-4 dark:border-white/5" aria-labelledby={`conflicts-${bed.id}`}>
          <h3 id={`conflicts-${bed.id}`} className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {t("planner.conflictsTitle", { count: conflicts.length })}
          </h3>
          <p className="mt-0.5 mb-2 text-xs text-gray-500 dark:text-gray-400">{t("planner.conflictWhy")}</p>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-white/5 dark:border-white/10">
            {conflictGroups.map((g) => {
              const pa = plantMap.get(g.a);
              const pb = plantMap.get(g.b);
              const first = g.pairs[0].a;
              return (
                <li key={`${g.a}|${g.b}`}>
                  <button
                    type="button"
                    onClick={() => onSelectCell(first.x, first.y)}
                    className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    {pa && <PlantIconDisplay plantId={pa.id} emoji={pa.icon} size={20} />}
                    <span aria-hidden="true" className="text-warning"><TriangleAlert size={14} /></span>
                    {pb && <PlantIconDisplay plantId={pb.id} emoji={pb.icon} size={20} />}
                    <span className="min-w-0 flex-1 font-medium text-gray-900 dark:text-gray-100">
                      {getPlantName(g.a)} ↔ {getPlantName(g.b)}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t("planner.spots", { count: g.pairs.length })}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {rotationLine && (
        <p data-testid="bed-rotation" className="border-t border-gray-100 px-3 pt-3 text-sm text-gray-700 sm:px-4 dark:border-white/5 dark:text-gray-300">{rotationLine}</p>
      )}
      {bed.cells.length > 0 ? (
        <div className="border-t border-gray-100 px-3 py-4 sm:px-4 dark:border-white/5">
          <BedStats bed={bed} plantMap={plantMap} gridCellSizeCm={gridCellSizeCm} companionPairs={companionPairs} conflictPairs={conflicts.length} visible={sectionVisible} />
        </div>
      ) : free ? null : (
        <div className="border-t border-gray-100 px-3 py-4 sm:px-4 dark:border-white/5">
          <GuildPicker gardenId={gardenId} bedId={bed.id} bedWidth={bed.width} bedHeight={bed.height} />
        </div>
      )}
      {/* In the side pane, or under the key figures when the bed is as wide as long or wider (no side pane). Not on
          phones: there the same crops are one tap away in the grid. */}
      {bed.cells.length > 0 && (
        <div className="hidden @2xl:block">
          <BedCropList bed={bed} plantMap={plantMap} getPlantName={getPlantName} onSelectCell={onSelectCell} year={year}
            section={sequence?.sections[sequence.selected]} onSelectMonth={sequence ? selectMonth : undefined} />
        </div>
      )}
      </div>
      {/* The divider stays outside the sticky wrapper: it spans the whole column. */}
      {long && (
        <BedSplitHandle
          value={splitValue}
          min={BED_SPLIT_MIN}
          max={splitMax}
          onChange={(pct) => { setSplitPreview(null); setShare(clampBedSplit(pct, splitPx)); }}
          onPreview={(pct) => setSplitPreview(clampBedSplit(pct, splitPx))}
          onReset={() => { setSplitPreview(null); setShare(null); }}
          containerRef={splitRef}
        />
      )}
      </div>
      </div>
      </div>
    </div>
  );
});
