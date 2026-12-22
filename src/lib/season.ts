import { addDays, addWeeks, isAfter, isBefore, startOfDay } from "date-fns";
import { expandGroups } from "@/lib/groupMembers";
import { isMember } from "@/lib/plantGroup";
import { firstHarvestYearOf, fixedInBed, staysOverWinter } from "@/lib/standing";
import type { Plant } from "@/types/plant";
import type { CellPlanting, EnvironmentType, Garden } from "@/types/garden";
import { getFrostProtectionWeeks } from "@/types/garden";
import { toDate } from "@/lib/format";
import { plantCount } from "@/lib/blocks";
import { refOf, type CellPos } from "@/lib/plantingRef";

/**
 * One source of truth for a crop's season: the phase windows (Kalender,
 * Pflanzendetail), "what is harvestable now" (Dashboard) and which crops suit
 * which bed type (Palette "Jetzt"). Everything is relative to the user's last
 * spring frost; protected beds (greenhouse, cold frame …) shift spring dates
 * earlier AND keep the season open longer in autumn.
 */

export type Phase = "sowIndoors" | "sowOutdoors" | "transplant" | "harvest";
export const PHASES: Phase[] = ["sowIndoors", "sowOutdoors", "transplant", "harvest"];

export interface PhaseWindow {
  phase: Phase;
  start: Date;
  end: Date;
}

/** Window lengths in weeks (shared by every view). */
const PHASE_WEEKS = { sowIndoors: 3, sowOutdoors: 4, transplant: 3 } as const;

/** Typical gap between last spring and first autumn frost in Central Europe (~5 months). */
export const FROST_FREE_DAYS = 150;

/** The frost day of the stored date, moved into `now`'s year (a stale year must not shift every window). */
export function seasonFrost(lastFrostDate: string, now: Date = new Date()): Date {
  const stored = toDate(lastFrostDate) ?? new Date(now.getFullYear(), 4, 15);
  return new Date(now.getFullYear(), stored.getMonth(), stored.getDate());
}

/** Estimated first autumn frost for a last spring frost. */
export function estimateFirstFrost(lastFrost: Date): Date {
  return addDays(lastFrost, FROST_FREE_DAYS);
}

/** Catalogue crops that keep bearing until the autumn frost once they have started (default of `harvestContinuous`). */
const CONTINUOUS = new Set([
  "tomato", "pepper", "eggplant", "cucumber", "zucchini", "chard", "kale", "leek",
  "basil", "parsley", "chives", "mint", "thyme", "rosemary", "pumpkin", "squash", "celery", "endive",
  "annual_mallow", "california_poppy", "marigold", "borage",
]);

const WOODY = new Set(["raspberry", "blueberry", "currant", "gooseberry", "rosemary"]);

/** Does the plant bear until the first frost? Its own field, else the catalogue list (custom IDs are never in it). */
export function isContinuousCropper(plant: Pick<Plant, "id" | "harvestContinuous">): boolean {
  return plant.harvestContinuous ?? CONTINUOUS.has(plant.id);
}

/** Does the harvest end with the first frost (frost-tender at harvest)? Missing counts as yes. */
export function endsAtFrost(plant: Pick<Plant, "harvestEndsAtFrost">): boolean {
  return plant.harvestEndsAtFrost !== false;
}

/**
 * End of a harvest window from the plant's frost hardiness at harvest. Hardy
 * (`endsAtFrost` no): its own days (`ownEnd`, planting + max days). Tender: the
 * autumn frost (`seasonEnd`) ends it at the latest, and a continuous cropper
 * bears right until then. The frost date is a rough estimate; when it falls
 * before the window even opens, the crop's own days win, so a window never ends
 * before it starts.
 */
function harvestEnd(plant: Plant, start: Date, ownEnd: Date, seasonEnd: Date): Date {
  if (!endsAtFrost(plant) || seasonEnd < start) return ownEnd;
  if (isContinuousCropper(plant)) return seasonEnd;
  return ownEnd < seasonEnd ? ownEnd : seasonEnd;
}

export function isWoody(plant: Plant): boolean {
  return WOODY.has(plant.id) || (plant.category === "berry" && plant.harvestDaysMax >= 365);
}

const PROTECTED: EnvironmentType[] = ["greenhouse", "polytunnel", "cold_frame"];

/**
 * Does the crop belong in this kind of bed? Protected structures are for
 * annual crops (no shrubs, nothing that blocks the space for 9 months like
 * garlic); windowsills take herbs and small leafy crops; containers nothing
 * that sprawls over 60 cm; raised and vertical beds no shrubs.
 */
export function suitsEnvironment(plant: Plant, env: EnvironmentType = "outdoor_bed"): boolean {
  if (PROTECTED.includes(env)) return !fixedInBed(plant) && plant.harvestDaysMax < 200;
  if (env === "windowsill") return !isWoody(plant) && (plant.category === "herb" || plant.spacingCm <= 20);
  if (env === "container") return plant.spacingCm <= 60;
  // Raised and vertical beds are vegetable beds: shrubs belong in the ground.
  if (env === "raised_bed" || env === "vertical") return !isWoody(plant);
  return true;
}

/**
 * Phase windows for one crop in one season. `frost` is the (this year's) last
 * frost; `frostProtectionWeeks` shifts spring earlier and extends the harvest
 * of continuous croppers past the autumn frost by the same amount.
 */
export function getPhaseWindows(plant: Plant, frost: Date, opts: { frostProtectionWeeks?: number } = {}): PhaseWindow[] {
  const protection = opts.frostProtectionWeeks ?? 0;
  const effective = addWeeks(frost, -protection);
  const at = (weeks: number | null) => (weeks === null ? null : addWeeks(effective, weeks));
  const windows: PhaseWindow[] = [];
  const indoors = at(plant.sowIndoorsWeeks);
  const outdoors = at(plant.sowOutdoorsWeeks);
  const transplant = at(plant.transplantWeeks);
  if (indoors) windows.push({ phase: "sowIndoors", start: indoors, end: addWeeks(indoors, PHASE_WEEKS.sowIndoors) });
  if (outdoors) windows.push({ phase: "sowOutdoors", start: outdoors, end: addWeeks(outdoors, PHASE_WEEKS.sowOutdoors) });
  if (transplant) windows.push({ phase: "transplant", start: transplant, end: addWeeks(transplant, PHASE_WEEKS.transplant) });
  // Harvest counts from planting out (or direct sowing). Long-lived crops get no window.
  const base = transplant ?? outdoors;
  if (base && plant.harvestDaysMax < 200) {
    const start = addDays(base, plant.harvestDaysMin);
    const ownEnd = addDays(addWeeks(base, transplant ? PHASE_WEEKS.transplant : PHASE_WEEKS.sowOutdoors), plant.harvestDaysMax);
    // Tender crops end at the autumn frost at the latest; continuous croppers bear until then.
    const end = harvestEnd(plant, start, ownEnd, addWeeks(estimateFirstFrost(frost), protection));
    windows.push({ phase: "harvest", start, end });
  }
  return windows;
}

// --- Harvest ready -------------------------------------------------------------

export interface HarvestReadyItem {
  key: string;
  plantId: string;
  bedId: string;
  gardenId: string;
  bedName: string;
  cells: number;
  /** Past the expected window: harvest soon or it gets woody. */
  late: boolean;
  /** Earliest end of the window among the cells (sort key: what closes first). */
  end: Date;
  /** Where the counted plantings sit (e.g. to clear exactly these). */
  plantings: CellPos[];
  /** Latest planting date among them (ISO): a clearing date must come after it. */
  latestPlanted: string;
  /** False when a plant group's member is counted: it is no planting of its own, so it cannot be cleared from here. */
  clearable: boolean;
}

/** Days a harvest stays listed after its window closed (then marked late). */
export const HARVEST_GRACE_DAYS = 21;

/**
 * Harvest window from real planting dates: earliest planting + min days to
 * the latest + max days. Continuous croppers (tomato, chard …) stay open
 * until the autumn frost, shifted by the bed's frost protection — the same
 * rule as getHarvestReady, so "Heute", calendar and bed list agree. Null
 * without dates or for perennials — callers then fall back to the season
 * windows from the frost date.
 */
export function plantedHarvestWindow(
  plant: Plant,
  plantedDates: string[],
  season?: { lastFrostDate: string; now: Date; protectionWeeks: number },
): { start: Date; end: Date } | null {
  if (!harvestsFromPlanting(plant)) return null;
  const times = plantedDates.flatMap((d) => toDate(d)?.getTime() ?? []);
  if (times.length === 0) return null;
  const start = addDays(Math.min(...times), plant.harvestDaysMin);
  let end = addDays(Math.max(...times), plant.harvestDaysMax);
  if (season) {
    // A planting dated in a later year (next season's plan) ends with the frost of that year, not of today's.
    const latest = new Date(Math.max(...times));
    const day = latest.getFullYear() > season.now.getFullYear() ? latest : season.now;
    // Same rule as getPhaseWindows.
    end = harvestEnd(plant, start, end, addWeeks(estimateFirstFrost(seasonFrost(season.lastFrostDate, day)), season.protectionWeeks));
  }
  return { start, end };
}

/** A harvest window; `cleared`: it ends because the crop was taken out, so nothing is left to harvest late. */
export interface HarvestWindow { start: Date; end: Date; cleared?: true }

/** A window up to the clearing day (the ground is free on that day); null when it had not opened yet. */
export function cutAtClearing(w: HarvestWindow, clearedDate: string | undefined): HarvestWindow | null {
  const cleared = clearedDate ? toDate(clearedDate) : null;
  if (!cleared || cleared >= w.end) return w;
  return cleared <= w.start ? null : { start: w.start, end: cleared, cleared: true };
}

/** plantedHarvestWindow over several plantings of a crop, each up to its own clearing date. */
export function standingHarvestWindow(
  plant: Plant,
  cells: Pick<CellPlanting, "plantedDate" | "clearedDate">[],
  season: { lastFrostDate: string; now: Date; protectionWeeks: number },
): HarvestWindow | null {
  let all: HarvestWindow | null = null;
  for (const c of cells) {
    const own = c.plantedDate ? plantedHarvestWindow(plant, [c.plantedDate], season) : null;
    const w = own && cutAtClearing(own, c.clearedDate);
    if (!w) continue;
    const last: HarvestWindow = !all || w.end > all.end ? w : all;
    const start: Date = all && all.start < w.start ? all.start : w.start;
    all = last.cleared ? { start, end: last.end, cleared: true } : { start, end: last.end };
  }
  return all;
}

/**
 * The harvest follows from the planting date (+ days to maturity): not for 365 days or more, and not when a plant
 * that stays over the winter is first harvested in a later standing year (rhubarb, strawberry).
 */
export function harvestsFromPlanting(plant: Plant): boolean {
  return plant.harvestDaysMax < 365 && !(staysOverWinter(plant) && firstHarvestYearOf(plant) > 1);
}

/**
 * The harvest window that counts on `day`: in the planting year (or for annuals) planting date + days to maturity,
 * cut at the frost. A plant that stays over the winter, from its first harvest year on, has the season window of
 * that year (strawberries in their 2nd and 3rd year); before it none.
 */
function readyWindow(plant: Plant, planted: Date, day: Date, lastFrostDate: string, protection: number, autumnFrost: Date): { from: Date; ownEnd: Date; to: Date } | null {
  const standingYear = day.getFullYear() - planted.getFullYear() + 1;
  if (staysOverWinter(plant) && standingYear > 1) {
    if (standingYear < firstHarvestYearOf(plant)) return null;
    const season = getPhaseWindows(plant, seasonFrost(lastFrostDate, day), { frostProtectionWeeks: protection }).find((w) => w.phase === "harvest");
    return season ? { from: season.start, ownEnd: season.end, to: season.end } : null;
  }
  if (!harvestsFromPlanting(plant)) return null;
  const from = addDays(planted, plant.harvestDaysMin);
  const ownEnd = addDays(planted, plant.harvestDaysMax);
  return { from, ownEnd, to: harvestEnd(plant, from, ownEnd, addWeeks(autumnFrost, protection)) };
}

/**
 * Plantings whose harvest window (planting date + days to maturity) is open
 * on `now`, grouped per bed and crop. Continuous croppers stay open until the
 * autumn frost, shifted by the bed's frost protection. Only cells with a
 * planting date count.
 */
export function getHarvestReady(
  gardens: Garden[],
  plantMap: Map<string, Plant>,
  now: Date,
  lastFrostDate: string,
  gridCellSizeCm = 30,
): HarvestReadyItem[] {
  const day = startOfDay(now);
  const autumnFrost = estimateFirstFrost(seasonFrost(lastFrostDate, now));
  const byKey = new Map<string, HarvestReadyItem>();
  for (const g of gardens) {
    for (const b of g.beds) {
      const protection = getFrostProtectionWeeks(b);
      for (const c of expandGroups(b, plantMap, gridCellSizeCm).cells) {
        const planted = c.plantedDate ? toDate(c.plantedDate) : null;
        const plant = plantMap.get(c.plantId);
        if (!planted || !plant) continue;
        // Crop sequences: a crop cleared already is gone (its ground has the next one).
        if (c.clearedDate && toDate(c.clearedDate)! <= day) continue;
        const window = readyWindow(plant, planted, day, lastFrostDate, protection, autumnFrost);
        if (!window) continue;
        const { from, ownEnd, to } = window;
        // Cut off at the frost: never past it; otherwise three weeks' grace as late.
        const grace = to.getTime() !== ownEnd.getTime() ? 0 : HARVEST_GRACE_DAYS;
        // Window open, and at most three weeks past its end.
        if (isBefore(day, from) || isAfter(day, addDays(to, grace))) continue;
        // Grid beds: 1 per cell, free beds: the block's plants. A block too small for one plant is no harvest.
        const count = plantCount(c, plant, b, gridCellSizeCm);
        if (count === 0) continue;
        const key = `${b.id}:${c.plantId}`;
        const entry = byKey.get(key) ?? { key, plantId: c.plantId, bedId: b.id, gardenId: g.id, bedName: b.name, cells: 0, late: false, end: to, plantings: [], latestPlanted: c.plantedDate!, clearable: true };
        entry.cells += count;
        // A group's member: its corner would find the whole group, so the row offers no clearing.
        if (isMember(c)) entry.clearable = false;
        else entry.plantings.push(refOf(b, c));
        if (c.plantedDate! > entry.latestPlanted) entry.latestPlanted = c.plantedDate!;
        if (to < entry.end) entry.end = to;
        entry.late = entry.late || isAfter(day, to);
        byKey.set(key, entry);
      }
    }
  }
  // Late first, then what closes first — the same order as the calendar's "Jetzt dran".
  return Array.from(byKey.values()).sort((a, b) => Number(b.late) - Number(a.late) || a.end.getTime() - b.end.getTime() || a.plantId.localeCompare(b.plantId));
}
