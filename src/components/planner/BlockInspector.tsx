import { useState, type KeyboardEvent } from "react";
import { groupCountsText } from "./groupText";
import { isGroup } from "@/lib/plantGroup";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { MoveHorizontal, MoveVertical, RotateCcw, RotateCw, TriangleAlert } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useFormat } from "@/hooks/useFormat";
import { ClumpField } from "./ClumpField";
import {
  FREE_CELL_CM, atNeedSize, blockSizeLimits, canRotate, minimumSpans, savableM2, cellSizeOf, kindOf, plantCount, rectOf, rowLengthCells, needRect, rowLengthRect, sizedRect, stationCount,
  type PlantingKind, type Rect,
} from "@/lib/blocks";
import { useStore } from "@/store";
import { useShallow } from "zustand/react/shallow";


/** A hint after a clamped or refused size, tied to the planting and the rect it was given for. */
export interface SizeHint {
  text: string;
  rect: string;
  plantId: string;
}

/** "20 Pflanzen" / "1 Horst à 5 Pflanzen" / "4 Horste à 5 = 20 Pflanzen": what a planting of a free bed holds (inspector header). */
export function blockCountText(t: TFunction, cell: CellPlanting, plant: Plant, bed: Bed, cellCm: number, getPlantName?: (id: string) => string): string {
  // A plant group: the plants of every crop ("Mais 24 · Buschbohne 72 · Kürbis 3").
  if (isGroup(cell)) return groupCountsText(cell, cellCm, getPlantName ?? ((id) => t(`plants.catalog.${id}.name`)));
  const perStation = cell.perStation ?? 1;
  const plants = plantCount(cell, plant, bed, cellCm);
  if (perStation <= 1) return t("planner.blockPlants", { count: plants });
  return kindOf(cell) === "single"
    ? t("planner.stationSingle", { count: 1, n: perStation })
    : t("planner.stationRow", { count: stationCount(cell, plant, cellCm), n: perStation, total: plants });
}

/** "30 × 100 cm": a planting's size, width × height as in the inspector's body, instead of the grid's "Reihe/Feld". */
export function blockSizeText(t: TFunction, cell: CellPlanting, cellCm: number, formatNumber: (n: number) => string): string {
  const { w, h } = rectOf(cell);
  return t("planner.sizeCm", { w: formatNumber(w * cellCm), h: formatNumber(h * cellCm) });
}

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max?: number;
  step: number;
  hint?: string;
  onCommit: (value: number) => void;
}

/**
 * A number that is applied on Enter or when the field is left, not on every
 * keystroke: typing "100" must not pass through 1 and 10 (each would be clamped).
 */
export function NumberField({ label, value, min, max, step, hint, onCommit }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  // The stored value changed (commit, handle drag, undo): show it.
  if (shown !== value) {
    setShown(value);
    setDraft(String(value));
  }
  const commit = () => {
    const n = Number(draft.replace(",", "."));
    // Empty or garbage: back to the stored value. Otherwise the caller clamps; the field then shows what was stored.
    if (draft.trim() !== "" && Number.isFinite(n) && n !== value) onCommit(n);
    setDraft(String(value));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    commit();
  };
  return (
    <Input
      label={label}
      type="number"
      min={min}
      max={max}
      step={step}
      hint={hint}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}

interface Props {
  bed: Bed;
  cell: CellPlanting;
  plant: Plant;
  gridCellSizeCm?: number;
  /** The row gets this rect (already clamped to what fits). */
  onResize: (rect: Rect) => void;
  /** Turns the planting (row: other direction; single: sides swapped). */
  onRotate: () => void;
  /** Switches between single plant and row. */
  onKind: (kind: PlantingKind) => void;
  /** Spacing-relevant updates (plants per station, station spacing): the planting is refitted. */
  onSpacing: (updates: Partial<CellPlanting>) => void;
  /** The last size hint (kept by the parent, see SizeHint) and its setter. */
  shownHint: SizeHint | null;
  onSizeHint: (hint: SizeHint | null) => void;
}

/**
 * Inspector part for a planting of a free bed (also edits the draft of the next planting, see PlaceSettings):
 * single plant or row, then a row's direction, then the sizes side by side with the hints below. A row's length
 * moves its south or east end (too much is clamped to what fits, with a hint). Both: the clump field. The
 * plant count and a too-tight warning sit in the inspector header (blockCountText).
 */
export function BlockInspector({ bed, cell, plant, gridCellSizeCm = FREE_CELL_CM, onResize, onRotate, onKind, onSpacing, shownHint, onSizeHint }: Props) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const cellCm = cellSizeOf(bed, gridCellSizeCm);
  const rect = rectOf(cell);
  const kind = kindOf(cell);
  const alongNS = (cell.rowDir ?? "length") === "length";
  const rectKey = (r: Rect) => `${r.x}-${r.y}-${r.w}-${r.h}`;
  // The hint lives in the parent: a resize that moves the top-left remounts this inspector (keyed by the corner).
  // It shows only while the planting still has the rect it was given for (undo, a handle drag drop it).
  const sizeHint = shownHint && shownHint.plantId === cell.plantId && shownHint.rect === rectKey(rect) ? shownHint : null;
  const setSizeHint = (h: { text: string; rect: string } | null) => onSizeHint(h ? { ...h, plantId: cell.plantId } : null);

  // The row ends at the bed edge at the latest (from where it starts).
  const toEdgeCm = (alongNS ? bed.height - rect.y : bed.width - rect.x) * cellCm;
  const resizeLength = (cm: number) => {
    const cells = Math.max(1, Math.round(cm / cellCm));
    const next = rowLengthRect(bed, cell, cells, plant);
    const got = alongNS ? next.h : next.w;
    const text =
      got < cells
        ? t("planner.blockMaxHint", { cm: formatNumber(got * cellCm) })
        : got > cells
          ? t("planner.blockMinHint", { cm: formatNumber(got * cellCm) })
          : null;
    setSizeHint(text ? { text, rect: rectKey(next) } : null);
    if (rectKey(next) !== rectKey(rect)) onResize(next);
  };

  // Advanced features: width and length by hand, down to the tight limit; upwards only the bed limits.
  const { advanced } = useStore(useShallow((s) => ({ advanced: s.advancedFeatures })));
  const lim = blockSizeLimits(cell, plant, cellCm);
  const roomOf = (axis: "w" | "h") => (axis === "w" ? bed.width : bed.height);
  /** A typed width (`w`, east–west) or length (`h`, north–south): rounded to the cells, brought within the limits, about the middle. */
  const resizeSide = (axis: "w" | "h", cm: number) => {
    const cells = Math.max(1, Math.round(cm / cellCm));
    const next = sizedRect(bed, cell, axis === "w" ? cells : rect.w, axis === "h" ? cells : rect.h, plant);
    if (!next) {
      setSizeHint({ text: t("planner.sizeNoFit"), rect: rectKey(rect) });
      return;
    }
    const lo = axis === "w" ? lim.minW : lim.minH;
    const room = roomOf(axis);
    const text = cells < lo
      ? t("planner.blockMinHint", { cm: formatNumber(lo * cellCm) })
      : cells > room ? t("planner.blockMaxHint", { cm: formatNumber(room * cellCm) }) : null;
    setSizeHint(text ? { text, rect: rectKey(next) } : null);
    if (rectKey(next) !== rectKey(rect)) onResize(next);
  };
  const sideField = (axis: "w" | "h", label: string) => {
    const lo = axis === "w" ? lim.minW : lim.minH;
    return (
      <NumberField
        label={label}
        value={(axis === "w" ? rect.w : rect.h) * cellCm}
        min={lo * cellCm}
        max={roomOf(axis) * cellCm}
        step={cellCm}
        hint={t("planner.sizeFrom", { min: formatNumber(lo * cellCm) })}
        onCommit={(cm) => resizeSide(axis, cm)}
      />
    );
  };
  /** Back to the size from the plant's master data (a row: only across), about the middle. */
  const resetSize = () => {
    const next = needRect(bed, cell, plant);
    if (!next) {
      setSizeHint({ text: t("planner.sizeNoFit"), rect: rectKey(rect) });
      return;
    }
    setSizeHint(null);
    if (rectKey(next) !== rectKey(rect)) onResize(next);
  };
  // A link at the end of the minimum-size line: the line already speaks of the size (saves a row of its own).
  const resetLink = advanced && !atNeedSize(cell, plant, cellCm) && (
    <button type="button" onClick={resetSize}
      className="inline-flex items-center gap-0.5 rounded-sm font-medium text-garden-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-garden-600 dark:text-garden-300">
      <RotateCcw size={13} aria-hidden="true" />
      {t("planner.sizeReset")}
    </button>
  );
  // The least the planting may take and what that would save ("einsparbar").
  const minSpans = minimumSpans(cell, plant, cellCm);
  const savable = savableM2(cell, plant, cellCm);
  const minLine = advanced && (
    <p className="text-sm text-gray-600 tabular-nums dark:text-gray-400">
      {savable > 0
        ? t("planner.minSize", {
          w: formatNumber(minSpans.w * cellCm),
          h: formatNumber(minSpans.h * cellCm),
          m2: formatNumber(savable, { maximumFractionDigits: 2 }),
        })
        : t("planner.atMinSize")}
      {resetLink && <> · {resetLink}</>}
    </p>
  );
  const hintLine = sizeHint && (
    <p role="status" className="flex items-center gap-1.5 text-sm text-warning">
      <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
      {sizeHint.text}
    </p>
  );

  const rowLengthCm = rowLengthCells(cell) * cellCm;
  const sizeText = t("planner.sizeCm", { w: formatNumber(rect.w * cellCm), h: formatNumber(rect.h * cellCm) });

  return (
    <div className="space-y-3">
      <SegmentedControl
        label={t("planner.plantingKind")}
        value={kind}
        onChange={(k) => { if (k !== kind) onKind(k); }}
        fullWidth
        options={[
          { value: "single", label: t("planner.kindSingle") },
          { value: "row", label: t("planner.kindRow") },
        ]}
      />

      {kind === "single" ? (
        <>
          {advanced && (
            <div className="grid grid-cols-2 gap-3">
              {sideField("w", t("planner.blockWidth"))}
              {sideField("h", t("planner.blockLength"))}
            </div>
          )}
          {advanced && hintLine}
          {minLine}
          <div className="flex items-center justify-between gap-2">
            {!advanced && <span className="text-sm text-gray-700 tabular-nums dark:text-gray-300">{sizeText}</span>}
            {/* Turning a square single changes nothing. */}
            {canRotate(cell, plant, cellCm) && (
              <Button variant="ghost" size="sm" onClick={onRotate}>
                <RotateCw size={16} aria-hidden="true" />
                {t("planner.rotate")}
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <SegmentedControl
            label={t("planner.rowDirection")}
            value={alongNS ? "length" : "width"}
            onChange={(dir) => { if ((dir === "length") !== alongNS) onRotate(); }}
            fullWidth
            options={[
              { value: "length", label: t("planner.dirLength"), icon: MoveVertical },
              { value: "width", label: t("planner.dirWidth"), icon: MoveHorizontal },
            ]}
          />
          <div className={advanced ? "grid grid-cols-2 gap-3" : undefined}>
            {advanced && sideField(alongNS ? "w" : "h", t("planner.blockWidth"))}
            <NumberField label={t("planner.rowLength")} value={rowLengthCm} min={cellCm} max={toEdgeCm} step={cellCm} onCommit={resizeLength} />
          </div>
          {hintLine}
          {minLine}
        </>
      )}

      <ClumpField cell={cell} plant={plant} free onChange={onSpacing} />
    </div>
  );
}
