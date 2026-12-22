import type { Bed, CellPlanting } from "@/types/garden";
import { DEFAULT_ROW_CM, FREE_CELL_CM, footprint, kindOf, plantingBase, rectOf, rowLengthCells, turnedPlanting, type RowDir } from "./blocks";

/** The shape the next planting of a free bed starts with: kept from plant to plant until the bed is left. */
export interface PlaceForm {
  kind: "single" | "row";
  rowDir: RowDir;
  /** Length of a row; a single keeps it for the next row. */
  lengthCm: number;
}

export const DEFAULT_FORM: PlaceForm = { kind: "single", rowDir: "length", lengthCm: DEFAULT_ROW_CM };

type DraftPlant = Parameters<typeof footprint>[1] & { id: string };
type Clump = Pick<CellPlanting, "perStation" | "stationSpacingCm" | "stationRowSpacingCm">;

/**
 * What a tap will set, before it has a place (top-left 0,0): the plant in the given shape, as large as it
 * needs, with its own clump preset (or `clump`, the values of a draft whose kind is being switched).
 */
export function newDraft(bed: Pick<Bed, "cellSizeCm">, plant: DraftPlant, form: PlaceForm, clump: Clump = plantingBase(plant)): CellPlanting {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const { perStation, stationSpacingCm, stationRowSpacingCm } = clump;
  const base: CellPlanting = {
    cellX: 0, cellY: 0, plantId: plant.id,
    ...(perStation !== undefined && { perStation, stationSpacingCm, stationRowSpacingCm }),
    kind: form.kind, rowDir: form.rowDir,
  };
  const { w, h } = footprint(base, plant, cs);
  if (form.kind === "single") return { ...base, spanX: w, spanY: h };
  const length = Math.round(form.lengthCm / cs);
  return form.rowDir === "length"
    ? { ...base, spanX: w, spanY: Math.max(h, length) }
    : { ...base, spanX: Math.max(w, length), spanY: h };
}

/** The shape of a draft, for the next plant; a single says nothing about the row length. */
export function formOf(bed: Pick<Bed, "cellSizeCm">, draft: CellPlanting, prev: PlaceForm): PlaceForm {
  const row = kindOf(draft) === "row";
  return {
    kind: row ? "row" : "single",
    rowDir: draft.rowDir ?? "length",
    lengthCm: row ? rowLengthCells(draft) * (bed.cellSizeCm ?? FREE_CELL_CM) : prev.lengthCm,
  };
}

/** Turning changes something: a row always, a single unless it is square. */
export function draftTurns(draft: CellPlanting): boolean {
  const { w, h } = rectOf(draft);
  return kindOf(draft) === "row" || w !== h;
}

/** The draft turned by 90 degrees, at 0,0 again. */
export function turnDraft(draft: CellPlanting): CellPlanting {
  return { ...turnedPlanting(draft), cellX: 0, cellY: 0 };
}
