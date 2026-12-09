import type { Bed, CellPlanting } from "@/types/garden";
import { findPlanting, type CellPos } from "@/lib/plantingRef";
import type { Plant } from "@/types/plant";
import { anchorTopLeft, fitsPlanting, overlapsInTime, kindOf, rectOf, shiftIntoBed, type PlantingPreview } from "@/lib/blocks";

type Spacing = Pick<Plant, "spacingCm" | "rowSpacingCm">;

export type { CellPos } from "@/lib/plantingRef";

/** Why a planting cannot move from one cell to another (null = it can). */
export type MoveRefusal = "empty" | "same" | "outside" | "path" | "taken" | "blocked";

const at = (bed: Bed, pos: CellPos) => findPlanting(bed, pos);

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
  if (bed.cells.some((c) => c !== src && c.cellX === to.x && c.cellY === to.y && overlapsInTime(c, src))) return "taken";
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
 * Top-left for moving the block at `from` to `to`, snapped so its whole rect lies in the
 * bed (at the edge it stops there). Grid cells and a missing source: `to` unchanged.
 */
export function snapMoveTarget(bed: Bed, from: CellPos, to: CellPos): CellPos {
  const src = at(bed, from);
  if (!src || !(src.spanX || src.spanY)) return to;
  const { w, h } = rectOf(src);
  const r = shiftIntoBed(bed, { x: to.x, y: to.y, w, h });
  return { x: r.x, y: r.y };
}

/**
 * Top-left a planting of the source's size lands on when tapped at `tap`: centred
 * on the tap (a row starts there along its direction), snapped into the bed. Without a source, `tap`.
 */
export function anchorMoveTarget(bed: Bed, from: CellPos, tap: CellPos): CellPos {
  const src = at(bed, from);
  if (!src) return tap;
  const { w, h } = rectOf(src);
  return snapMoveTarget(bed, from, anchorTopLeft({ w, h }, kindOf(src), src.rowDir ?? "length", tap));
}

/** Preview for moving the planting at `from` to `tap` (source ignored as obstacle); null without a source. */
export function previewMove(bed: Bed, from: CellPos, tap: CellPos, plant: Spacing | undefined): PlantingPreview | null {
  const src = at(bed, from);
  if (!src) return null;
  const to = anchorMoveTarget(bed, from, tap);
  const planting = { ...src, cellX: to.x, cellY: to.y };
  return { planting, fits: fitsPlanting(bed, planting, plant, src), tight: false };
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

/**
 * Where a dragged block lands (top-left), for the drag preview and the drop alike: by its grab
 * point (see blockDropTarget), snapped into the bed at the edge. Null while the pointer is
 * outside the bed: the drop then cancels, and the preview does not pretend otherwise.
 */
export function blockDragTarget(
  block: { x: number; y: number; w: number; h: number },
  bed: { width: number; height: number },
  origin: { left: number; top: number },
  cellPx: number,
  start: CellPos,
  delta: CellPos,
): CellPos | null {
  const from = { x: block.x, y: block.y };
  const pointer = cellUnderPoint(from, origin, cellPx, { x: start.x + delta.x, y: start.y + delta.y });
  if (pointer.x < 0 || pointer.y < 0 || pointer.x >= bed.width || pointer.y >= bed.height) return null;
  const to = blockDropTarget(from, origin, cellPx, start, delta);
  const r = shiftIntoBed(bed, { x: to.x, y: to.y, w: block.w, h: block.h });
  return { x: r.x, y: r.y };
}

/** Bed cell under a screen point, given a block at `from` drawn from `origin` (may lie outside the bed). */
export function cellUnderPoint(from: CellPos, origin: { left: number; top: number }, cellPx: number, point: CellPos): CellPos {
  return { x: from.x + Math.floor((point.x - origin.left) / cellPx), y: from.y + Math.floor((point.y - origin.top) / cellPx) };
}

/**
 * The tap whose anchor (`anchorTopLeft`) is `to`: a dragged planting dropped with its top-left at `to`
 * lands like a move tapped there (a single's middle, a row's start along it, centred across).
 */
export function dragTap(to: CellPos, c: CellPlanting): CellPos {
  const { w, h } = rectOf(c);
  if (kindOf(c) === "single") return { x: to.x + Math.floor(w / 2), y: to.y + Math.floor(h / 2) };
  return (c.rowDir ?? "length") === "length" ? { x: to.x + Math.floor(w / 2), y: to.y } : { x: to.x, y: to.y + Math.floor(h / 2) };
}
