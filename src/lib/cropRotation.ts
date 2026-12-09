import type { Bed } from "@/types/garden";
import type { Span } from "@/lib/sequence";
import type { Plant } from "@/types/plant";
import { familyOf, rotationGroups, type PlantFamily } from "@/data/plantFamilies";
import { isPerennial } from "@/lib/season";
import { blockAreaM2, cellSizeOf, isFreeBed } from "@/lib/blocks";
import { expandGroups } from "@/lib/groupMembers";

export interface BedRotation {
  /** Families with their weight (cell count, or m² in free beds), heaviest first. */
  families: Array<[PlantFamily, number]>;
  current: number;
  next: number;
  fixed: "container" | "perennial" | null;
}

/** What a bed holds by family this season and which feeder group follows. */
export function classifyBed(raw: Bed, plantMap: Map<string, Plant>, gridCellSizeCm: number, spanOf?: (c: Bed["cells"][number]) => Span, year?: number): BedRotation {
  // A plant group counts as its crops, weighted by their own area (lib/groupMembers).
  const bed = expandGroups(raw, plantMap, gridCellSizeCm);
  const free = isFreeBed(bed);
  const cellSizeCm = cellSizeOf(bed, gridCellSizeCm);
  const area = (c: Bed["cells"][number]) => (free ? blockAreaM2(c, bed, cellSizeCm) : 1);
  // With standing times: area times the share of the year the planting stands (undated: the whole year).
  const y = year ?? new Date().getFullYear();
  const yStart = new Date(y, 0, 1).getTime(), yEnd = new Date(y + 1, 0, 1).getTime();
  const share = (c: Bed["cells"][number]) => {
    const s = spanOf?.(c);
    if (!s || !s.start) return 1;
    const from = Math.max(s.start.getTime(), yStart), to = Math.min(s.end?.getTime() ?? yEnd, yEnd);
    return Math.max(0, to - from) / (yEnd - yStart);
  };
  // A bed whose plantings all stand outside the year falls back to plain areas.
  const timed = !!spanOf && bed.cells.some((c) => share(c) > 0);
  const weight = (c: Bed["cells"][number]) => (timed ? area(c) * share(c) : area(c));
  const families = new Map<PlantFamily, number>();
  for (const cell of bed.cells) {
    const f = familyOf(cell.plantId, plantMap.get(cell.plantId));
    families.set(f, (families.get(f) ?? 0) + weight(cell));
  }
  const sorted = [...families].sort((a, b) => b[1] - a[1]);
  const dominant = sorted[0]?.[0] ?? "other";
  const current = rotationGroups.findIndex((g) => g.families.includes(dominant));
  const next = current >= 0 ? (current + 1) % rotationGroups.length : 0;
  // Pots and perennial beds do not rotate: the soil is renewed or the crop stays.
  const env = bed.environmentType ?? "outdoor_bed";
  const perennialWeight = bed.cells.reduce((s, c) => { const p = plantMap.get(c.plantId); return p && isPerennial(p) ? s + weight(c) : s; }, 0);
  const totalWeight = bed.cells.reduce((s, c) => s + weight(c), 0);
  const fixed: BedRotation["fixed"] =
    env === "container" || env === "windowsill" ? "container" : perennialWeight * 2 >= totalWeight ? "perennial" : null;
  return { families: sorted, current, next, fixed };
}
