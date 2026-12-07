import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { anchorTopLeft, fitsPlanting, kindOf, rectOf, type PlantingPreview } from "@/lib/blocks";

type Spacing = Pick<Plant, "spacingCm" | "rowSpacingCm">;

export interface CellPos {
  x: number;
  y: number;
}

/** Why a planting cannot move from one cell to another (null = it can). */
export type MoveRefusal = "empty" | "same" | "outside" | "path" | "taken" | "blocked";

const at = (bed: Bed, pos: CellPos) => bed.cells.find((c) => c.cellX === pos.x && c.cellY === pos.y);

/**
 * Checks a move within one bed: the source must hold a planting, the target
 * must be a different, free, non-path cell inside the bed.
 */
export function moveRefusal(bed: Bed, from: CellPos, to: CellPos, plant?: Spacing): MoveRefusal | null {
  const src = at(bed, from);
  if (!src) return "empty";
  if (src.spanX || src.spanY) {
    if (from.x === to.x && from.y === to.y) return "same";
    return fitsPlanting(bed, { ...src, cellX: to.x, cellY: to.y }, plant, src) ? null : "blocked";
  }
  if (from.x === to.x && from.y === to.y) return "same";
  if (to.x < 0 || to.y < 0 || to.x >= bed.width || to.y >= bed.height) return "outside";
  if ((bed.paths ?? []).includes(`${to.x}-${to.y}`)) return "path";
  if (at(bed, to)) return "taken";
  return null;
}

/** What releasing a dragged planting does: move it, explain why not (path, taken, a block that does not fit), or nothing. */
export type MoveDropOutcome = "move" | "path" | "taken" | "noFit" | "cancel";

/**
 * Drop of a dragged planting on `to` (null: outside the bed). Paths and planted
 * cells get the same hints as a tap; the source itself, a cell outside the bed or
 * a source that is gone simply cancel. A block (spans) whose target is not free
 * as a whole – another block, a path, over the bed edge – gets "noFit".
 */
export function moveDropOutcome(bed: Bed, from: CellPos, to: CellPos | null, plant?: Spacing): MoveDropOutcome {
  if (!to) return "cancel";
  const refusal = moveRefusal(bed, from, to, plant);
  if (!refusal) return "move";
  if (refusal === "blocked" || (refusal === "outside" && isSpanned(bed, from))) return "noFit";
  return refusal === "path" || refusal === "taken" ? refusal : "cancel";
}

/**
 * Top-left a planting of the source's size lands on when tapped at `tap`: centred
 * on the tap (a row starts there along its direction). Without a source, `tap`.
 */
export function anchorMoveTarget(bed: Bed, from: CellPos, tap: CellPos): CellPos {
  const src = at(bed, from);
  if (!src) return tap;
  const { w, h } = rectOf(src);
  return anchorTopLeft({ w, h }, kindOf(src), src.rowDir ?? "length", tap);
}

/** Preview for moving the planting at `from` to `tap` (source ignored as obstacle); null without a source. */
export function previewMove(bed: Bed, from: CellPos, tap: CellPos, plant: Spacing | undefined): PlantingPreview | null {
  const src = at(bed, from);
  if (!src) return null;
  const to = anchorMoveTarget(bed, from, tap);
  const planting = { ...src, cellX: to.x, cellY: to.y };
  return { planting, fits: fitsPlanting(bed, planting, plant, src) };
}

/** The planting at `from` is a block of a free bed (has spans). */
export function isSpanned(bed: Bed, from: CellPos): boolean {
  const src = at(bed, from);
  return !!src && !!(src.spanX || src.spanY);
}

/**
 * Top-left a dragged block lands on: the cell under the pointer at the drop minus
 * the cell inside the block where it was grabbed. `origin` = the block's top-left
 * on screen, `start` = the pointer at the start, `delta` = how far it moved (px).
 */
export function blockDropTarget(
  from: CellPos,
  origin: { left: number; top: number },
  cellPx: number,
  start: CellPos,
  delta: CellPos,
): CellPos {
  const crossed = (s: number, d: number, o: number) => Math.floor((s + d - o) / cellPx) - Math.floor((s - o) / cellPx);
  return { x: from.x + crossed(start.x, delta.x, origin.left), y: from.y + crossed(start.y, delta.y, origin.top) };
}

/** Bed cell under a screen point, given a block at `from` drawn from `origin` (may lie outside the bed). */
export function cellUnderPoint(from: CellPos, origin: { left: number; top: number }, cellPx: number, point: CellPos): CellPos {
  return { x: from.x + Math.floor((point.x - origin.left) / cellPx), y: from.y + Math.floor((point.y - origin.top) / cellPx) };
}
