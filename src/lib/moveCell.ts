import type { Bed } from "@/types/garden";

export interface CellPos {
  x: number;
  y: number;
}

/** Why a planting cannot move from one cell to another (null = it can). */
export type MoveRefusal = "empty" | "same" | "outside" | "path" | "taken";

const at = (bed: Bed, pos: CellPos) => bed.cells.find((c) => c.cellX === pos.x && c.cellY === pos.y);

/**
 * Checks a move within one bed: the source must hold a planting, the target
 * must be a different, free, non-path cell inside the bed.
 */
export function moveRefusal(bed: Bed, from: CellPos, to: CellPos): MoveRefusal | null {
  if (!at(bed, from)) return "empty";
  if (from.x === to.x && from.y === to.y) return "same";
  if (to.x < 0 || to.y < 0 || to.x >= bed.width || to.y >= bed.height) return "outside";
  if ((bed.paths ?? []).includes(`${to.x}-${to.y}`)) return "path";
  if (at(bed, to)) return "taken";
  return null;
}

/** What releasing a dragged planting does: move it, explain why not (path, taken), or nothing. */
export type MoveDropOutcome = "move" | "path" | "taken" | "cancel";

/**
 * Drop of a dragged planting on `to` (null: outside the bed). Paths and planted
 * cells get the same hints as a tap; the source itself, a cell outside the bed or
 * a source that is gone simply cancel.
 */
export function moveDropOutcome(bed: Bed, from: CellPos, to: CellPos | null): MoveDropOutcome {
  if (!to) return "cancel";
  const refusal = moveRefusal(bed, from, to);
  if (!refusal) return "move";
  return refusal === "path" || refusal === "taken" ? refusal : "cancel";
}
