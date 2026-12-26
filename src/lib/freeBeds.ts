/**
 * Free beds (docs/design/plant-counts-and-free-beds.md §7.3): a bed's rows
 * grouped back into plantings, as shapes to draw. Pure; every view of a free
 * bed (editor, overview, print, map, Heute) draws one shape per planting
 * instead of one element per cell.
 */
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { familyColors, familyOf } from "@/data/plantFamilies";
import { bedLayout } from "./plantCounts";

/** A rectangle in cells. */
export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlantingShape {
  /** The planting's id; rows without one share a shape per crop. */
  id: string;
  plantId: string;
  variety?: string;
  /** The planting's cells as rectangles that do not overlap; one for a rectangular planting. */
  rects: CellRect[];
  /** The largest of them: the icon and the name go here. */
  main: CellRect;
  /** Smallest rectangle around the whole planting. */
  bounds: CellRect;
  cells: number;
}

export function isFreeBed(bed: Pick<Bed, "layout" | "cellSizeCm">): boolean {
  return bedLayout(bed) === "free";
}

/** Family colour of a planting's ground; grey for a family this build does not know (SVG would fill black). */
export function tintOf(plantId: string, plant: Plant | undefined): string {
  return familyColors[familyOf(plantId, plant)] ?? "#9ca3af";
}

/** Cells as rectangles: runs per row, joined with the row above when they span the same columns. */
export function cellRects(cells: readonly { x: number; y: number }[]): CellRect[] {
  const rows = new Map<number, Set<number>>();
  for (const { x, y } of cells) {
    const row = rows.get(y);
    if (row) row.add(x);
    else rows.set(y, new Set([x]));
  }
  const out: CellRect[] = [];
  let open = new Map<string, CellRect>();
  let lastY = Number.NaN;
  for (const y of [...rows.keys()].sort((a, b) => a - b)) {
    const xs = [...rows.get(y)!].sort((a, b) => a - b);
    const next = new Map<string, CellRect>();
    for (let i = 0; i < xs.length;) {
      let end = i + 1;
      while (end < xs.length && xs[end] === xs[end - 1] + 1) end++;
      const w = end - i;
      const key = `${xs[i]}-${w}`;
      const above = y === lastY + 1 ? open.get(key) : undefined;
      if (above) {
        above.h++;
        next.set(key, above);
      } else {
        const rect = { x: xs[i], y, w, h: 1 };
        out.push(rect);
        next.set(key, rect);
      }
      i = end;
    }
    open = next;
    lastY = y;
  }
  return out;
}

/**
 * One shape per planting on rows of a bed (`bed.cells`, or a month view of
 * them), in the order the plantings first appear.
 */
export function plantingShapes(rows: readonly CellPlanting[]): PlantingShape[] {
  const groups = new Map<string, CellPlanting[]>();
  for (const row of rows) {
    const id = row.plantingId ?? `crop:${row.plantId}`;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return [...groups].map(([id, group]) => {
    const rects = cellRects(group.map((c) => ({ x: c.cellX, y: c.cellY })));
    const main = rects.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    const x = Math.min(...rects.map((r) => r.x));
    const y = Math.min(...rects.map((r) => r.y));
    const bounds = { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
    const { plantId, variety } = group[0];
    return { id, plantId, ...(variety && { variety }), rects, main, bounds, cells: rects.reduce((n, r) => n + r.w * r.h, 0) };
  });
}

/**
 * The outline of a shape as an SVG path in cm: the edges its rectangles do not
 * share. A single rectangle is drawn `inset` cm inside its cells, so the
 * outlines of touching plantings stay two lines (two dashed ones on top of
 * each other read as a solid one).
 */
export function outlinePath(rects: readonly CellRect[], cellCm: number, inset = 0): string {
  if (rects.length === 1) {
    const r = rects[0];
    const [w, h] = [r.w * cellCm - 2 * inset, r.h * cellCm - 2 * inset];
    return `M${r.x * cellCm + inset} ${r.y * cellCm + inset}h${w}v${h}h${-w}Z`;
  }
  const taken = new Set<string>();
  for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) taken.add(`${x}-${y}`);
  let d = "";
  for (const key of taken) {
    const [x, y] = key.split("-").map(Number);
    const [px, py] = [x * cellCm, y * cellCm];
    if (!taken.has(`${x}-${y - 1}`)) d += `M${px} ${py}h${cellCm}`;
    if (!taken.has(`${x}-${y + 1}`)) d += `M${px} ${py + cellCm}h${cellCm}`;
    if (!taken.has(`${x - 1}-${y}`)) d += `M${px} ${py}v${cellCm}`;
    if (!taken.has(`${x + 1}-${y}`)) d += `M${px + cellCm} ${py}v${cellCm}`;
  }
  return d;
}

// --- room for another crop --------------------------------------------------------

/** Room left in a bed as the sowing agenda needs it (lib/advisor.ts AgendaBedContext). */
export function bedRoom(bed: Bed): { freeCells: number; freeAreaCm2?: number } {
  const freeCells = bed.width * bed.height - new Set(bed.paths ?? []).size - bed.cells.length;
  return isFreeBed(bed) ? { freeCells, freeAreaCm2: freeCells * bed.cellSizeCm! ** 2 } : { freeCells };
}

/**
 * Whether one plant at the crop's spacing still fits by area. Only free beds
 * carry an area: in the others a free cell is a free place. Whether the area
 * is in one piece is not checked.
 */
export function hasRoomFor(room: { freeCells?: number; freeAreaCm2?: number }, plant: Pick<Plant, "spacingCm" | "rowSpacingCm"> | undefined): boolean {
  if (room.freeCells !== undefined && room.freeCells <= 0) return false;
  if (room.freeAreaCm2 === undefined || !plant) return true;
  return room.freeAreaCm2 >= plant.spacingCm * (plant.rowSpacingCm || plant.spacingCm);
}
