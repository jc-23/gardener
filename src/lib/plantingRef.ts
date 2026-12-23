import type { Bed, CellPlanting } from "@/types/garden";

/**
 * Where a planting sits: its top-left cell, plus its planting date when another planting of a crop
 * sequence shares that corner. Without `planted` the earliest planting at the corner is meant.
 */
export interface CellPos {
  x: number;
  y: number;
  planted?: string;
}

/** The plantings with their top-left at (x, y): without a date first, then by planting date. */
export function plantingsAtCorner(bed: Pick<Bed, "cells">, x: number, y: number): CellPlanting[] {
  return bed.cells
    .filter((c) => c.cellX === x && c.cellY === y)
    .sort((a, b) => (a.plantedDate ?? "").localeCompare(b.plantedDate ?? ""));
}

export function findPlanting(bed: Pick<Bed, "cells">, pos: CellPos): CellPlanting | undefined {
  const here = plantingsAtCorner(bed, pos.x, pos.y);
  return pos.planted === undefined ? here[0] : here.find((c) => c.plantedDate === pos.planted);
}

/** The position that finds `c` again: plain for the first planting at its corner, else with its date. */
export function refOf(bed: Pick<Bed, "cells">, c: CellPlanting): CellPos {
  const first = plantingsAtCorner(bed, c.cellX, c.cellY)[0];
  return first === c || !c.plantedDate ? { x: c.cellX, y: c.cellY } : { x: c.cellX, y: c.cellY, planted: c.plantedDate };
}

/** UI key of a planting: "x-y", or "x-y-YYYY-MM-DD" for a later planting at the same corner. */
export function plantingKey(bed: Pick<Bed, "cells">, c: CellPlanting): string {
  return posKey(refOf(bed, c));
}

/** The UI key of a position (see plantingKey). */
export function posKey(r: CellPos): string {
  return r.planted ? `${r.x}-${r.y}-${r.planted}` : `${r.x}-${r.y}`;
}

export function refOfKey(key: string): CellPos | null {
  const m = /^(-?\d+)-(-?\d+)(?:-(\d{4}-\d{2}-\d{2}))?$/.exec(key);
  if (!m) return null;
  return m[3] ? { x: Number(m[1]), y: Number(m[2]), planted: m[3] } : { x: Number(m[1]), y: Number(m[2]) };
}
