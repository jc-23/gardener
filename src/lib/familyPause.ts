import type { Bed, CellPlanting, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { familyOf, pauseYearsOf, type PlantFamily } from "@/data/plantFamilies";
import { isPerennial } from "@/lib/season";
import { cellSizeOf, rectOf } from "@/lib/blocks";
import { archiveOf } from "@/lib/rotationYear";
import { expandGroups, memberPlantings } from "@/lib/groupMembers";
import { isGroup } from "@/lib/plantGroup";

/** Share of a new planting that must lie on last years' ground of its family before the break warns. */
export const PAUSE_OVERLAP_SHARE = 0.1;

export interface RectCm { x: number; y: number; w: number; h: number }

export interface PauseHit {
  family: PlantFamily;
  /** The newest year the family stood there. */
  year: number;
  /** Fine again from this year. */
  until: number;
  /** The plants of that year on the spot. */
  plantIds: string[];
  /** In a plant group: the crop that clashes (else the planting's own plant). */
  crop?: string;
}

/** A planting's rect in cm from the bed's top left corner. */
export function plantingRectCm(c: CellPlanting, bed: Pick<Bed, "cellSizeCm">, gridCellSizeCm: number): RectCm {
  const size = cellSizeOf(bed, gridCellSizeCm);
  const r = rectOf(c);
  return { x: r.x * size, y: r.y * size, w: r.w * size, h: r.h * size };
}

function intersect(a: RectCm, b: RectCm): RectCm | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** Area covered by the union of rects (plantings on the same ground count once). */
function unionArea(rects: RectCm[]): number {
  const xs = [...new Set(rects.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]];
    const spans = rects.filter((r) => r.x <= x0 && r.x + r.w >= x1).map((r) => [r.y, r.y + r.h] as const).sort((a, b) => a[0] - b[0]);
    let covered = 0, end = -Infinity;
    for (const [y0, y1] of spans) {
      if (y1 <= end) continue;
      covered += y1 - Math.max(y0, end);
      end = y1;
    }
    area += covered * (x1 - x0);
  }
  return area;
}

/** Counts for the break on the archived side: no perennials, no plants without a break (companion flowers). */
function countsArchived(c: CellPlanting, plantMap: Map<string, Plant>): boolean {
  const plant = plantMap.get(c.plantId);
  return !(plant && isPerennial(plant)) && pauseYearsOf(c.plantId, plant) > 0;
}

/**
 * Did the new planting's family stand on (≥ 10 % of) this spot within its break? Looks at the archives of the
 * years `season − N + 1 … season − 1` (N = the new plant's break), the bed found by id, in cm from the top left
 * corner, clipped to today's bed. Returns the newest such year.
 */
export function pauseHitAt(
  bed: Pick<Bed, "id" | "width" | "height" | "cellSizeCm"> & { cells?: CellPlanting[] },
  rectCm: RectCm,
  plantId: string,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): PauseHit | null {
  const seasonText = String(garden.season ?? "").trim();
  const season = Number(seasonText);
  if (seasonText === "" || !Number.isInteger(season)) return null;
  const plant = plantMap.get(plantId);
  if (plant && isPerennial(plant)) return null;
  const years = pauseYearsOf(plantId, plant);
  if (years <= 1) return null;
  const family = familyOf(plantId, plant);
  const size = cellSizeOf(bed, gridCellSizeCm);
  const target = intersect(rectCm, { x: 0, y: 0, w: bed.width * size, h: bed.height * size });
  if (!target) return null;
  const todayCells = bed.cells && expandGroups({ cells: bed.cells, cellSizeCm: bed.cellSizeCm }, plantMap, gridCellSizeCm).cells;
  for (let year = season - 1; year > season - years; year--) {
    const before = archiveOf(archives, garden.id, year)?.beds.find((b) => b.id === bed.id);
    if (!before) continue;
    // Plant groups count as their crops, on both sides (lib/groupMembers).
    const same = expandGroups(before, plantMap, gridCellSizeCm).cells.filter((c) => countsArchived(c, plantMap) && !carriedOver(c, todayCells)
      && familyOf(c.plantId, plantMap.get(c.plantId)) === family);
    const pieces: RectCm[] = [];
    const ids = new Set<string>();
    for (const c of same) {
      const piece = intersect(plantingRectCm(c, before, gridCellSizeCm), target);
      if (piece) { pieces.push(piece); ids.add(c.plantId); }
    }
    if (pieces.length > 0 && unionArea(pieces) >= PAUSE_OVERLAP_SHARE * rectCm.w * rectCm.h - 1e-9) {
      return { family, year, until: year + years, plantIds: [...ids] };
    }
  }
  return null;
}

/**
 * Archiving keeps dated plantings that stand into the new year (garlic, overwintering kale) in today's bed too: the
 * same planting is this year's, never last year's predecessor of itself.
 */
function carriedOver(archived: CellPlanting, today: CellPlanting[] | undefined): boolean {
  if (!archived.plantedDate || !today) return false;
  return today.some((c) => c.plantId === archived.plantId && c.plantedDate === archived.plantedDate
    && c.cellX === archived.cellX && c.cellY === archived.cellY);
}

/** The break of a planting of today's bed; a plant group answers for the first of its crops that clashes. */
export function plantingPauseHit(
  bed: Pick<Bed, "id" | "width" | "height" | "cellSizeCm"> & { cells?: CellPlanting[] },
  c: CellPlanting,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): PauseHit | null {
  const rect = plantingRectCm(c, bed, gridCellSizeCm);
  if (!isGroup(c)) return pauseHitAt(bed, rect, c.plantId, garden, archives, plantMap, gridCellSizeCm);
  for (const m of memberPlantings(c, plantMap, cellSizeOf(bed, gridCellSizeCm))) {
    const hit = pauseHitAt(bed, rect, m.plantId, garden, archives, plantMap, gridCellSizeCm);
    if (hit) return { ...hit, crop: m.plantId };
  }
  return null;
}

/** The plantings of today's bed that stand where their family stood within its break. */
export function bedPauseHits(
  bed: Bed,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): Map<CellPlanting, PauseHit> {
  const hits = new Map<CellPlanting, PauseHit>();
  for (const c of bed.cells) {
    const hit = plantingPauseHit(bed, c, garden, archives, plantMap, gridCellSizeCm);
    if (hit) hits.set(c, hit);
  }
  return hits;
}
