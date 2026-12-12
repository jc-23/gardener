import type { Bed, CellPlanting, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { familyOf, pauseYearsOf, type PlantFamily } from "@/data/plantFamilies";
import { fixedInBed } from "@/lib/standing";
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
  return !(fixedInBed(plant)) && pauseYearsOf(c.plantId, plant) > 0;
}

/**
 * Breaks this long hold for the whole bed (Tobi 12.12.2026): brassicas (clubroot) and peas (fusarium wilt) leave
 * spores in the soil that spread through the bed, so their family anywhere in it counts, not only on the spot.
 */
export const WHOLE_BED_PAUSE_YEARS = 4;

export function wholeBedPause(plantId: string, plant?: Plant): boolean {
  return pauseYearsOf(plantId, plant) >= WHOLE_BED_PAUSE_YEARS;
}

interface PauseYear { year: number; pieces: Array<{ rect: RectCm; plantId: string }> }

/**
 * Where the family of `plantId` stood within its break, by year (newest first): the archived plantings of the bed
 * (found by id) in cm, clipped to today's bed. Null when the plant has no break to check.
 */
function pauseYears(
  bed: Pick<Bed, "id" | "width" | "height" | "cellSizeCm"> & { cells?: CellPlanting[] },
  plantId: string,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): { family: PlantFamily; years: number; found: PauseYear[] } | null {
  const seasonText = String(garden.season ?? "").trim();
  const season = Number(seasonText);
  if (seasonText === "" || !Number.isInteger(season)) return null;
  const plant = plantMap.get(plantId);
  if (fixedInBed(plant)) return null;
  const years = pauseYearsOf(plantId, plant);
  if (years <= 1) return null;
  const family = familyOf(plantId, plant);
  const size = cellSizeOf(bed, gridCellSizeCm);
  const bedRect = { x: 0, y: 0, w: bed.width * size, h: bed.height * size };
  const found: PauseYear[] = [];
  const todayCells = bed.cells && expandGroups({ cells: bed.cells, cellSizeCm: bed.cellSizeCm }, plantMap, gridCellSizeCm).cells;
  for (let year = season - 1; year > season - years; year--) {
    const before = archiveOf(archives, garden.id, year)?.beds.find((b) => b.id === bed.id);
    if (!before) continue;
    const pieces: PauseYear["pieces"] = [];
    // Plant groups count as their crops, on both sides (lib/groupMembers).
    for (const c of expandGroups(before, plantMap, gridCellSizeCm).cells) {
      if (!countsArchived(c, plantMap) || carriedOver(c, todayCells) || familyOf(c.plantId, plantMap.get(c.plantId)) !== family) continue;
      const rect = intersect(plantingRectCm(c, before, gridCellSizeCm), bedRect);
      if (rect) pieces.push({ rect, plantId: c.plantId });
    }
    if (pieces.length > 0) found.push({ year, pieces });
  }
  return { family, years, found };
}

/**
 * Did the new planting's family stand within its break where it would go? Looks at the archives of the years
 * `season − N + 1 … season − 1` (N = the new plant's break), the bed found by id, in cm from the top left corner,
 * clipped to today's bed. A whole-bed break (`wholeBedPause`) counts any trace in the bed; otherwise the family
 * must have covered ≥ 10 % of `rectCm`. Returns the newest such year.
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
  const got = pauseYears(bed, plantId, garden, archives, plantMap, gridCellSizeCm);
  if (!got) return null;
  const size = cellSizeOf(bed, gridCellSizeCm);
  const target = intersect(rectCm, { x: 0, y: 0, w: bed.width * size, h: bed.height * size });
  if (!target) return null;
  const whole = wholeBedPause(plantId, plantMap.get(plantId));
  for (const { year, pieces } of got.found) {
    const hit = (ps: PauseYear["pieces"]) => ({ family: got.family, year, until: year + got.years, plantIds: [...new Set(ps.map((p) => p.plantId))] });
    if (whole) return hit(pieces);
    const onSpot = pieces.flatMap((p) => { const rect = intersect(p.rect, target); return rect ? [{ rect, plantId: p.plantId }] : []; });
    if (onSpot.length > 0 && unionArea(onSpot.map((p) => p.rect)) >= PAUSE_OVERLAP_SHARE * rectCm.w * rectCm.h - 1e-9) return hit(onSpot);
  }
  return null;
}

/** The break of `plantId` on the bed as a whole (palette): any trace for a whole-bed break, else 10 % of the bed. */
export function bedPauseFor(
  bed: Pick<Bed, "id" | "width" | "height" | "cellSizeCm"> & { cells?: CellPlanting[] },
  plantId: string,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): PauseHit | null {
  const size = cellSizeOf(bed, gridCellSizeCm);
  return pauseHitAt(bed, { x: 0, y: 0, w: bed.width * size, h: bed.height * size }, plantId, garden, archives, plantMap, gridCellSizeCm);
}

/**
 * What to mark while placing `plantId`: the whole bed (a whole-bed break that holds), else the ground in cm where
 * its family stood within the break (all those years).
 */
export function pauseAreas(
  bed: Pick<Bed, "id" | "width" | "height" | "cellSizeCm"> & { cells?: CellPlanting[] },
  plantId: string,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): { wholeBed: PauseHit | null; rects: RectCm[] } {
  if (wholeBedPause(plantId, plantMap.get(plantId))) {
    return { wholeBed: bedPauseFor(bed, plantId, garden, archives, plantMap, gridCellSizeCm), rects: [] };
  }
  const got = pauseYears(bed, plantId, garden, archives, plantMap, gridCellSizeCm);
  return { wholeBed: null, rects: got ? got.found.flatMap((f) => f.pieces.map((p) => p.rect)) : [] };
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
/**
 * Planted in an earlier year and still standing (palm kale over the winter): not planted again, so no family break
 * applies to it (Tobi 12.12.2026). Other plants of its family in last year's bed would otherwise warn against it.
 */
export function standsSinceEarlierYear(c: Pick<CellPlanting, "plantedDate">, garden: Pick<Garden, "season">): boolean {
  const year = c.plantedDate ? Number(c.plantedDate.slice(0, 4)) : NaN;
  return Number.isFinite(year) && year < Number(garden.season);
}

export function bedPauseHits(
  bed: Bed,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
): Map<CellPlanting, PauseHit> {
  const hits = new Map<CellPlanting, PauseHit>();
  for (const c of bed.cells) {
    if (standsSinceEarlierYear(c, garden)) continue;
    const hit = plantingPauseHit(bed, c, garden, archives, plantMap, gridCellSizeCm);
    if (hit) hits.set(c, hit);
  }
  return hits;
}
