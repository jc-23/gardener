import { addDays } from "date-fns";
import { toDate, toISODate } from "@/lib/format";
import { rectOf, rectsOverlap } from "@/lib/blocks";
import { findPlanting, type CellPos } from "@/lib/plantingRef";
import { HARVEST_GRACE_DAYS, getPhaseWindows, seasonFrost } from "@/lib/season";
import { computedEnd } from "@/lib/sequence";
import { fixedInBed } from "@/lib/standing";
import { pastSeasons } from "@/lib/seasonArchive";
import { useStore } from "@/store";
import { getFrostProtectionWeeks, type Bed, type CellPlanting, type Garden, type SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";

/**
 * The current season is the calendar year. A garden may be ahead of it: once 2026 is archived its beds hold the plan for
 * 2027, while what stands outside until 31 December is in the archive. Everything that says what *is* in the beds
 * (today, calendar, weather, forecasts) asks here; only the planner works on the garden itself.
 */

const YEAR = /^\d{4}$/;
const yearOf = (g: Pick<Garden, "season">) => (YEAR.test(g.season) ? Number(g.season) : null);

/** The archive that counts for `garden` and `year`, if any (several: the latest). */
export function archiveOf(archives: SeasonArchive[], garden: Pick<Garden, "id" | "season">, year: number): SeasonArchive | undefined {
  return pastSeasons(archives, garden).find((a) => a.season === String(year));
}

/**
 * The same planting in the archive and in the plan, moved or not: same crop, same date. Without a date in the archive:
 * on the same ground and in it by `today` – a later or undated one is next season's crop, never this one.
 */
const isTwin = (archived: CellPlanting, planned: CellPlanting, today: string) =>
  archived.plantId === planned.plantId
  && (archived.plantedDate ? archived.plantedDate === planned.plantedDate
    : !!planned.plantedDate && planned.plantedDate <= today && rectsOverlap(rectOf(archived), rectOf(planned)));

/** For each of `cells` its twin in `planned` (one each; the one at the same corner first). */
function twinsOf(cells: CellPlanting[], planned: CellPlanting[], today: string): Map<CellPlanting, CellPlanting> {
  const left = new Set(planned);
  const out = new Map<CellPlanting, CellPlanting>();
  for (const sameCorner of [true, false]) {
    for (const c of cells) {
      if (out.has(c)) continue;
      for (const p of left) {
        if (!isTwin(c, p, today) || (sameCorner && (p.cellX !== c.cellX || p.cellY !== c.cellY))) continue;
        out.set(c, p);
        left.delete(p);
        break;
      }
    }
  }
  return out;
}

/** An archived bed as it is today: cleared in the plan is cleared here, and what the plan already has in the ground joins. */
function withPlanted(archived: Bed, planned: Bed | undefined, today: string): Bed {
  if (!planned) return archived;
  const twins = twinsOf(archived.cells, planned.cells, today);
  const known = new Set(twins.values());
  const cells = archived.cells.map((c) => {
    const cleared = twins.get(c)?.clearedDate;
    return cleared && !c.clearedDate ? { ...c, clearedDate: cleared } : c;
  });
  return { ...archived, cells: [...cells, ...planned.cells.filter((c) => !known.has(c) && c.plantedDate && c.plantedDate <= today)] };
}

/** Every garden with its beds of `year` (the garden's `season` says that year). Changes nothing in the store. */
export function gardensInSeason(gardens: Garden[], archives: SeasonArchive[], year: number, today: Date): Garden[] {
  const current = today.getFullYear();
  const todayISO = toISODate(today);
  const season = String(year);
  return gardens.map((g) => {
    const own = yearOf(g);
    if (own === year) return g;
    const past = archiveOf(archives, g, year);
    if (year === current) {
      // Not archived yet: the beds are still the ones outside.
      if (own === null || own < year) return { ...g, season };
      if (!past) return { ...g, season, beds: g.beds.map((b) => ({ ...b, cells: b.cells.filter((c) => c.plantedDate && c.plantedDate <= todayISO) })) };
      const planned = new Map(g.beds.map((b) => [b.id, b]));
      const known = new Set(past.beds.map((b) => b.id));
      const added = g.beds.filter((b) => !known.has(b.id)).map((b) => withPlanted({ ...b, cells: [] }, b, todayISO)).filter((b) => b.cells.length > 0);
      return { ...g, season, beds: [...past.beds.map((b) => withPlanted(b, planned.get(b.id), todayISO)), ...added] };
    }
    return { ...g, season, beds: past?.beds ?? [] };
  });
}

export interface SeasonYear { year: number; kind: "planned" | "current" | "past" }

/** The seasons there is something to see of, newest first; the current one always. */
export function seasonYears(gardens: Garden[], archives: SeasonArchive[], current: number): SeasonYear[] {
  const years = new Set([current]);
  for (const g of gardens) {
    const own = yearOf(g);
    if (own !== null && own > current) years.add(own);
    for (const a of pastSeasons(archives, g)) years.add(Number(a.season));
  }
  return [...years].sort((a, b) => b - a).map((year) => ({ year, kind: year > current ? "planned" : year === current ? "current" : "past" }));
}

/**
 * Does the planting stand in the bed at some time from `from` to `to` (ISO days)? From its planting date until it is
 * cleared, else until its harvest (and the late grace) is over. Without a planting date from the crop's usual planting
 * time in that year; a perennial without one was planted some time ago.
 */
export function standsBetween(cell: CellPlanting, plant: Plant, bed: Bed, lastFrostDate: string, from: string, to: string): boolean {
  if (cell.clearedDate && cell.clearedDate <= from) return false;
  if (cell.plantedDate && cell.plantedDate > to) return false;
  if (!cell.plantedDate && fixedInBed(plant)) return true;
  const now = toDate(from);
  if (!now) return true;
  const protectionWeeks = getFrostProtectionWeeks(bed);
  let planted = cell.plantedDate;
  if (!planted) {
    const starts = getPhaseWindows(plant, seasonFrost(lastFrostDate, now), { frostProtectionWeeks: protectionWeeks })
      .filter((w) => w.phase === "sowOutdoors" || w.phase === "transplant").map((w) => w.start.getTime());
    // Nothing known about when it goes out: better one hint too many.
    if (starts.length === 0) return true;
    planted = toISODate(new Date(Math.min(...starts)));
    if (planted > to) return false;
  }
  if (cell.clearedDate) return true;
  const end = computedEnd({ ...cell, plantedDate: planted }, plant, { lastFrostDate, now, protectionWeeks });
  return !end || toISODate(addDays(end, HARVEST_GRACE_DAYS)) >= from;
}

/** JSON with sorted keys: the sync may bring a planting back with its keys in another order. */
const content = (v: unknown) => JSON.stringify(v, (_, x: unknown) =>
  (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/**
 * Sets `date` as the clearing date of the plantings at `refs` in the bed as `gardensInSeason` shows it for the current
 * `year`. Archived ones get it in the archive and leave next season's plan, so their ground is free there. Returns the
 * undo (which calls `onStale` and changes nothing when either bed changed since), or null when nothing was found or
 * `year` is not the current one.
 */
export function clearInSeason(gardenId: string, bedId: string, year: number, refs: CellPos[], date: string, onStale: () => void, today = new Date()): (() => void) | null {
  if (year !== today.getFullYear()) return null;
  const state = useStore.getState();
  const garden = state.gardens.find((g) => g.id === gardenId);
  const shown = garden && gardensInSeason([garden], state.seasonArchives, year, today)[0].beds.find((b) => b.id === bedId);
  if (!garden || !shown) return null;
  const targets = refs.flatMap((r) => findPlanting(shown, r) ?? []);
  if (targets.length === 0) return null;

  const live = garden.beds.find((b) => b.id === bedId);
  const archive = yearOf(garden) === null || yearOf(garden)! <= year ? undefined : archiveOf(state.seasonArchives, garden, year);
  const archivedBed = archive?.beds.find((b) => b.id === bedId);
  // A shown planting is the stored object itself, or a copy of the archived one at the same place in the list.
  const inArchive = new Set((archivedBed?.cells ?? []).filter((_, i) => targets.includes(shown.cells[i])));
  const twins = new Set([...twinsOf(archivedBed?.cells ?? [], live?.cells ?? [], toISODate(today))].filter(([a]) => inArchive.has(a)).map(([, p]) => p));
  const cleared = (c: CellPlanting) => ({ ...c, clearedDate: date });

  const liveBefore = live?.cells;
  const archiveBefore = archivedBed?.cells;
  const liveAfter = liveBefore?.filter((c) => !twins.has(c)).map((c) => (targets.includes(c) ? cleared(c) : c));
  const archiveAfter = archiveBefore?.map((c) => (inArchive.has(c) ? cleared(c) : c));

  const isArchive = (a: SeasonArchive) => !!archive && a.gardenId === archive.gardenId && a.season === archive.season && a.archivedAt === archive.archivedAt;
  const write = (liveCells: CellPlanting[] | undefined, archiveCells: CellPlanting[] | undefined) => useStore.setState((s) => ({
    gardens: liveCells === undefined ? s.gardens : s.gardens.map((g) => (g.id !== gardenId ? g
      : { ...g, updatedAt: new Date().toISOString(), beds: g.beds.map((b) => (b.id === bedId ? { ...b, cells: liveCells } : b)) })),
    seasonArchives: archiveCells === undefined ? s.seasonArchives : s.seasonArchives.map((a) => (!isArchive(a) ? a
      : { ...a, beds: a.beds.map((b) => (b.id === bedId ? { ...b, cells: archiveCells } : b)) })),
  }));
  write(liveAfter, archiveAfter);

  return () => {
    const s = useStore.getState();
    const liveNow = s.gardens.find((g) => g.id === gardenId)?.beds.find((b) => b.id === bedId)?.cells;
    const archiveNow = s.seasonArchives.find(isArchive)?.beds.find((b) => b.id === bedId)?.cells;
    if (content(liveNow) !== content(liveAfter) || (archive && content(archiveNow) !== content(archiveAfter))) return onStale();
    write(liveBefore, archiveBefore);
  };
}
