import type { Bed, CellPlanting, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import type { PlantFamily } from "@/data/plantFamilies";
import { classifyBed, type FamilyDetail } from "@/lib/cropRotation";
import { isFreeBed } from "@/lib/blocks";
import { feederFits, nextFeeder, type RotationFeeder } from "@/lib/feeder";
import { hasSuccession, seasonSpanOf } from "@/lib/sequence";
import { matchPlantings } from "@/lib/samePlanting";

/** The archive of a garden's year; with several (restored backups) the newest. */
export function archiveOf(archives: SeasonArchive[], gardenId: string, year: number): SeasonArchive | undefined {
  let best: SeasonArchive | undefined;
  for (const a of archives) {
    if (a.gardenId !== gardenId || a.season !== String(year)) continue;
    // Compared as times: backups may carry other formats (milliseconds, UTC offsets).
    if (!best || Date.parse(a.archivedAt) > Date.parse(best.archivedAt)) best = a;
  }
  return best;
}

/** Planted from September on is for the coming season (garlic, winter onions): this ISO day starts `season`'s crops. */
const freshFrom = (season: number) => `${season - 1}-09-01`;

/**
 * Planted for an earlier season and still standing (palm kale over the winter): not planted again, so no family break
 * applies to it. Garlic of last autumn is this season's crop and does count. Other plants of its family in last year's bed would otherwise warn against it.
 */
export function standsSinceEarlierYear(c: Pick<CellPlanting, "plantedDate">, garden: Pick<Garden, "season">): boolean {
  const season = Number(garden.season);
  return !!c.plantedDate && Number.isInteger(season) && c.plantedDate < freshFrom(season);
}

export interface YearAdvice {
  year: number;
  previousYear: number;
  state: "advice" | "free" | "perennial" | "container" | "noArchive" | "notInArchive";
  /** Last year's nutrient demand by weight, heaviest first (no perennials, no plants without a feeder). */
  previous: Array<[RotationFeeder, number]>;
  previousFamilies: Array<[PlantFamily, number]>;
  previousDetails: Map<PlantFamily, FamilyDetail>;
  /** Last year's bed was a free one: its sizes are m². */
  previousFree: boolean;
  recommended: RotationFeeder | null;
  /** The demand of this year's crops (heaviest), null when nothing counts yet. What still stands from last season is none of them. */
  planned: RotationFeeder | null;
  /** Does the plan ask less of the soil than last year (feederFits)? Null when either year is missing. */
  matches: boolean | null;
}

/**
 * What belongs on the bed this year: last year's archived bed (same id) by nutrient demand, the next step of the
 * rotation, compared with what is planned. Crop sequences weigh by standing time in their own year.
 */
export function adviseThisYear(
  bed: Bed,
  garden: Pick<Garden, "id" | "season">,
  archives: SeasonArchive[],
  plantMap: Map<string, Plant>,
  gridCellSizeCm: number,
  lastFrostDate: string,
  now: Date,
): YearAdvice {
  // Old or hand-made data may lack the season: never throw in render.
  const seasonText = String(garden.season ?? "").trim();
  const parsed = Number(seasonText);
  const valid = seasonText !== "" && Number.isInteger(parsed);
  const year = valid ? parsed : now.getFullYear();
  const empty: YearAdvice = { year, previousYear: year - 1, state: "noArchive", previous: [], previousFamilies: [], previousDetails: new Map(), previousFree: false, recommended: null, planned: null, matches: null };
  const env = bed.environmentType ?? "outdoor_bed";
  const archive = valid ? archiveOf(archives, garden.id, year - 1) : undefined;
  // Without last year's archive everything stays as before, pots included.
  if (!archive) return empty;
  if (env === "container" || env === "windowsill") return { ...empty, state: "container" };
  const before = archive.beds.find((b) => b.id === bed.id);
  if (!before) return { ...empty, state: "notInArchive" };

  // Frost-dependent ends use the frost of the year being weighed, not of today's calendar year.
  const spans = (b: Bed, y: number) => (hasSuccession(b) ? seasonSpanOf(b, plantMap, lastFrostDate, new Date(y, 6, 1)) : undefined);
  // What was planted last autumn for this season and still stands is no crop of last year.
  const twins = matchPlantings(before.cells, bed.cells);
  const past = { ...before, cells: before.cells.filter((c) => !(twins.has(c) && c.plantedDate! >= freshFrom(year))) };
  const prev = classifyBed(past, plantMap, gridCellSizeCm, spans(before, year - 1), year - 1, lastFrostDate);
  const fresh = { ...bed, cells: bed.cells.filter((c) => !c.plantedDate || c.plantedDate >= freshFrom(year)) };
  const cur = classifyBed(fresh, plantMap, gridCellSizeCm, spans(bed, year), year, lastFrostDate);
  const base = { ...empty, previous: prev.feeders, previousFamilies: prev.families, previousDetails: prev.details, previousFree: isFreeBed(before) };
  // Judged on last year only: right after archiving the bed holds just its perennials (rhubarb), not its plan.
  if (prev.fixed === "perennial") return { ...base, state: "perennial" };
  if (prev.feeders.length === 0) return { ...base, state: "free" };
  const recommended = nextFeeder(prev.feeders[0][0]);
  const planned = cur.feeders[0]?.[0] ?? null;
  return { ...base, state: "advice", recommended, planned, matches: planned ? feederFits(prev.feeders[0][0], planned) : null };
}
