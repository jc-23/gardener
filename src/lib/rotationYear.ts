import type { Bed, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import type { PlantFamily } from "@/data/plantFamilies";
import { classifyBed } from "@/lib/cropRotation";
import { nextFeeder, type RotationFeeder } from "@/lib/feeder";
import { hasSuccession, seasonSpanOf } from "@/lib/sequence";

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

export interface YearAdvice {
  year: number;
  previousYear: number;
  state: "advice" | "free" | "perennial" | "container" | "noArchive" | "notInArchive";
  /** Last year's nutrient demand by weight, heaviest first (no perennials, no plants without a feeder). */
  previous: Array<[RotationFeeder, number]>;
  previousFamilies: Array<[PlantFamily, number]>;
  recommended: RotationFeeder | null;
  /** The demand of what already stands in the bed this year (heaviest), null when nothing counts yet. */
  planned: RotationFeeder | null;
  /** Planned against recommended; null when either is missing. */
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
  const empty: YearAdvice = { year, previousYear: year - 1, state: "noArchive", previous: [], previousFamilies: [], recommended: null, planned: null, matches: null };
  const env = bed.environmentType ?? "outdoor_bed";
  const archive = valid ? archiveOf(archives, garden.id, year - 1) : undefined;
  // Without last year's archive everything stays as before, pots included.
  if (!archive) return empty;
  if (env === "container" || env === "windowsill") return { ...empty, state: "container" };
  const before = archive.beds.find((b) => b.id === bed.id);
  if (!before) return { ...empty, state: "notInArchive" };

  // Frost-dependent ends use the frost of the year being weighed, not of today's calendar year.
  const spans = (b: Bed, y: number) => (hasSuccession(b) ? seasonSpanOf(b, plantMap, lastFrostDate, new Date(y, 6, 1)) : undefined);
  const prev = classifyBed(before, plantMap, gridCellSizeCm, spans(before, year - 1), year - 1);
  const cur = classifyBed(bed, plantMap, gridCellSizeCm, spans(bed, year), year);
  const base = { ...empty, previous: prev.feeders, previousFamilies: prev.families };
  // Judged on last year only: right after archiving the bed holds just its perennials (rhubarb), not its plan.
  if (prev.fixed === "perennial") return { ...base, state: "perennial" };
  if (prev.feeders.length === 0) return { ...base, state: "free" };
  const recommended = nextFeeder(prev.feeders[0][0]);
  const planned = cur.feeders[0]?.[0] ?? null;
  return { ...base, state: "advice", recommended, planned, matches: planned ? planned === recommended : null };
}
