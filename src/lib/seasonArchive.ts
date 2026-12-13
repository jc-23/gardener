import { toDate } from "@/lib/format";
import type { Garden, SeasonArchive } from "@/types/garden";
import type { HarvestEntry } from "@/types/harvest";

/**
 * The garden's archived seasons, newest first; several archives of one year (backups): the latest counts.
 * One without a year as its season (a hand-edited backup) has no calendar to show.
 */
export function pastSeasons(archives: SeasonArchive[], garden: Pick<Garden, "id" | "season">): SeasonArchive[] {
  const bySeason = new Map<string, SeasonArchive>();
  for (const a of archives) {
    if (a.gardenId !== garden.id || a.season === garden.season || !/^\d{4}$/.test(a.season)) continue;
    const best = bySeason.get(a.season);
    if (!best || Date.parse(a.archivedAt) > Date.parse(best.archivedAt)) bySeason.set(a.season, a);
  }
  return [...bySeason.values()].sort((a, b) => b.season.localeCompare(a.season));
}

/** The day a past season is looked at from: its last one. Frost and harvest windows then belong to that year. */
export function seasonDay(season: string): Date {
  return new Date(Number(season), 11, 31, 12);
}

/** The seasons next to `season` in `all` (newest first). */
export function neighbourSeasons(all: string[], season: string): { older: string | null; newer: string | null } {
  const i = all.indexOf(season);
  return { older: (i >= 0 && all[i + 1]) || null, newer: all[i - 1] ?? null };
}

export interface BedHarvest { plantId: string; weightGrams: number; count: number }

/** What the harvest log holds for this bed in that year, per crop, heaviest first. */
export function bedHarvests(harvests: HarvestEntry[], gardenId: string, bedId: string, season: string): BedHarvest[] {
  const sums = new Map<string, BedHarvest>();
  for (const h of harvests) {
    if (h.gardenId !== gardenId || h.bedId !== bedId || String(toDate(h.date)?.getFullYear()) !== season) continue;
    const s = sums.get(h.plantId) ?? { plantId: h.plantId, weightGrams: 0, count: 0 };
    s.weightGrams += h.weightGrams ?? 0;
    s.count += h.count ?? 0;
    sums.set(h.plantId, s);
  }
  return [...sums.values()].sort((a, b) => b.weightGrams - a.weightGrams || b.count - a.count);
}
