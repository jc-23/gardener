import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { RotateCw, TriangleAlert } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useFormat } from "@/hooks/useFormat";
import { MAX_PER_STATION, sowsInStations } from "@/lib/multisow";
import {
  DEFAULT_STATION_CM, FREE_CELL_CM, canRotate, cellSizeOf, clampRowResize, kindOf, plantCount, rectOf, rowLengthCells, stationCount, tooTight,
  type PlantingKind, type Rect,
} from "@/lib/blocks";


/** "30 × 100 cm": a planting's size, width × height as in the inspector's body, instead of the grid's "Reihe/Feld". */
export function blockSizeText(t: TFunction, cell: CellPlanting, cellCm: number, formatNumber: (n: number) => string): string {
  const { w, h } = rectOf(cell);
  return t("planner.sizeCm", { w: formatNumber(w * cellCm), h: formatNumber(h * cellCm) });
}

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  /** Omitted for the row length: an overhanging row may be longer than the bed (clampRowResize limits it). */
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
}

/**
 * Inspector part for a planting of a free bed: single plant or row; a single shows
 * its size and turns, a row has its length in cm (the south or east end moves, too
 * much is clamped to what fits, with a hint) and its direction. Both: plants per
 * station with the station spacing, and the plants this gives.
 */
export function BlockInspector({ bed, cell, plant, gridCellSizeCm = FREE_CELL_CM, onResize, onRotate, onKind, onSpacing }: Props) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  const cellCm = cellSizeOf(bed, gridCellSizeCm);
  const rect = rectOf(cell);
  const kind = kindOf(cell);
  const alongNS = (cell.rowDir ?? "length") === "length";
  const perStation = cell.perStation ?? 1;
  const stations = stationCount(cell, plant, cellCm);
  const plants = plantCount(cell, plant, bed, cellCm);
  const tight = tooTight(cell, plant, cellCm);
  // Station fields only for a plant sown in stations, or a planting that already is a station.
  const showStations = sowsInStations(plant) || perStation > 1;
  // Hint after a clamped length, tied to the rect it was given for: a change from
  // elsewhere (undo, handle drag) drops it.
  const [sizeHint, setSizeHint] = useState<{ text: string; rect: string } | null>(null);
  const rectKey = (r: Rect) => `${r.x}-${r.y}-${r.w}-${r.h}`;
  if (sizeHint && sizeHint.rect !== rectKey(rect)) setSizeHint(null);

  const resizeLength = (cm: number) => {
    const cells = Math.max(1, Math.round(cm / cellCm));
    const requested: Rect = alongNS ? { ...rect, h: cells } : { ...rect, w: cells };
    const next = clampRowResize(bed, cell, requested, plant);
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

  const setPerStation = (n: number) => {
    onSpacing({ perStation: Math.min(MAX_PER_STATION, Math.max(1, Math.round(n))) });
  };
  const spacing = (n: number) => Math.min(500, Math.max(1, Math.round(n)));

  const rowLengthCm = rowLengthCells(cell) * cellCm;
  const sizeText = t("planner.sizeCm", { w: formatNumber(rect.w * cellCm), h: formatNumber(rect.h * cellCm) });
  const countText =
    perStation > 1
      ? kind === "single"
        ? t("planner.stationSingle", { count: 1, n: perStation })
        : t("planner.stationRow", { count: stations, n: perStation, total: plants })
      : t("planner.blockPlants", { count: plants });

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

      <div className="space-y-1 text-sm font-medium text-gray-900 tabular-nums dark:text-gray-100">
        <p>{countText}</p>
        {/* Too tight still counts normally; the warning comes on top. */}
        {tight && (
          <p className="flex items-center gap-1.5 text-warning">
            <TriangleAlert size={16} aria-hidden="true" className="shrink-0" />
            <span>{t("planner.tooTightNeeds", { w: formatNumber(tight.w * cellCm), h: formatNumber(tight.h * cellCm) })}</span>
          </p>
        )}
      </div>

      {kind === "single" ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-gray-700 tabular-nums dark:text-gray-300">{sizeText}</span>
          {/* Turning a square single changes nothing. */}
          {canRotate(cell, plant, cellCm) && (
            <Button variant="ghost" size="sm" onClick={onRotate}>
              <RotateCw size={16} aria-hidden="true" />
              {t("planner.rotate")}
            </Button>
          )}
        </div>
      ) : (
        <>
          <NumberField label={t("planner.rowLength")} value={rowLengthCm} min={cellCm} step={cellCm} onCommit={resizeLength} />
          {sizeHint && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-warning">
              <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
              {sizeHint.text}
            </p>
          )}
          <SegmentedControl
            label={t("planner.rowDirection")}
            value={alongNS ? "length" : "width"}
            onChange={(dir) => { if ((dir === "length") !== alongNS) onRotate(); }}
            fullWidth
            options={[
              { value: "length", label: t("planner.dirLength") },
              { value: "width", label: t("planner.dirWidth") },
            ]}
          />
        </>
      )}

      {showStations && (
        <>
          <NumberField
            label={t("planner.perStation")}
            value={perStation}
            min={1}
            max={MAX_PER_STATION}
            step={1}
            onCommit={setPerStation}
          />
          {perStation > 1 && (
            <fieldset className="grid grid-cols-2 items-end gap-2">
              <legend className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("planner.stationSpacing")}</legend>
              <NumberField
                label={t("planner.stationInRow")}
                value={cell.stationSpacingCm ?? DEFAULT_STATION_CM}
                min={1}
                max={500}
                step={1}
                onCommit={(n) => onSpacing({ stationSpacingCm: spacing(n) })}
              />
              <NumberField
                label={t("planner.stationBetweenRows")}
                value={cell.stationRowSpacingCm ?? DEFAULT_STATION_CM}
                min={1}
                max={500}
                step={1}
                onCommit={(n) => onSpacing({ stationRowSpacingCm: spacing(n) })}
              />
            </fieldset>
          )}
        </>
      )}
    </div>
  );
}
