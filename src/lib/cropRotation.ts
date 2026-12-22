import type { Bed } from "@/types/garden";
import type { Span } from "@/lib/sequence";
import type { Plant } from "@/types/plant";
import { familyOf, type PlantFamily } from "@/data/plantFamilies";
import { FEEDER_ORDER, feederOf, type RotationFeeder } from "@/lib/feeder";
import { estimateFirstFrost, seasonFrost } from "@/lib/season";
import { fixedInBed } from "@/lib/standing";
import { blockAreaM2, cellSizeOf, isFreeBed, rectOf, rectsOverlap } from "@/lib/blocks";
import { expandGroups } from "@/lib/groupMembers";

export interface PlantShare { plantId: string; weight: number; size: number; feeder: RotationFeeder | null }
export interface FamilyDetail { size: number; feeders: RotationFeeder[]; plants: PlantShare[] }

export interface BedRotation {
  /** Families with their weight (cell count, or m² in free beds), heaviest first. */
  families: Array<[PlantFamily, number]>;
  /** For display: each family's ground (m² in free beds, else cells; crops after each other both count), demands and plants, largest first. */
  details: Map<PlantFamily, FamilyDetail>;
  /** Nutrient demand with its weight, heaviest first; perennials and plants without a feeder left out. */
  feeders: Array<[RotationFeeder, number]>;
  /** Index in FEEDER_ORDER of the bed's demand and of the one that follows; -1 when nothing counts. */
  current: number;
  next: number;
  fixed: "container" | "perennial" | null;
}

/**
 * Weight of a planting for the rotation: one per cell in grid beds, its area in m² in free beds. With standing
 * times (`spanOf`, crop sequences): area times the share of the window the planting stands (undated: all of it).
 * The window is the garden season of `year` (last frost to estimated first frost) when `lastFrostDate` is given, for
 * each ground where some planting stands in it; elsewhere the calendar year. A bed whose plantings all stand outside
 * it falls back to plain areas.
 */
export function plantingWeights(bed: Bed, gridCellSizeCm: number, spanOf?: (c: Bed["cells"][number]) => Span, year?: number, lastFrostDate?: string): (c: Bed["cells"][number]) => number {
  const free = isFreeBed(bed);
  const cellSizeCm = cellSizeOf(bed, gridCellSizeCm);
  const area = (c: Bed["cells"][number]) => (free ? blockAreaM2(c, bed, cellSizeCm) : 1);
  const y = year ?? new Date().getFullYear();
  const shareIn = (from0: number, to0: number) => (c: Bed["cells"][number]) => {
    const s = spanOf?.(c);
    if (!s || !s.start) return 1;
    const from = Math.max(s.start.getTime(), from0), to = Math.min(s.end?.getTime() ?? to0, to0);
    return Math.max(0, to - from) / (to0 - from0);
  };
  const yearShare = shareIn(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime());
  const frost = lastFrostDate ? seasonFrost(lastFrostDate, new Date(y, 0, 1)) : null;
  const seasonShare = frost ? shareIn(frost.getTime(), estimateFirstFrost(frost).getTime()) : null;
  // Per ground: a planting counts its share of the season where it or a planting on its ground stands in the
  // season; ground with nothing in the season (an autumn crop on its own) keeps its share of the calendar year.
  const seasonal = seasonShare ? bed.cells.filter((c) => seasonShare(c) > 0) : [];
  const share = (c: Bed["cells"][number]) =>
    seasonShare && (seasonShare(c) > 0 || seasonal.some((o) => rectsOverlap(rectOf(o), rectOf(c)))) ? seasonShare(c) : yearShare(c);
  const timed = !!spanOf && bed.cells.some((c) => share(c) > 0);
  return (c) => (timed ? area(c) * share(c) : area(c));
}

/** What a bed holds by family and by nutrient demand this season, and which demand follows. */
export function classifyBed(raw: Bed, plantMap: Map<string, Plant>, gridCellSizeCm: number, spanOf?: (c: Bed["cells"][number]) => Span, year?: number, lastFrostDate?: string): BedRotation {
  // A plant group counts as its crops, weighted by their own area (lib/groupMembers).
  const bed = expandGroups(raw, plantMap, gridCellSizeCm);
  const weight = plantingWeights(bed, gridCellSizeCm, spanOf, year, lastFrostDate);
  const groundOf = plantingWeights(bed, gridCellSizeCm);
  const families = new Map<PlantFamily, number>();
  const ground = new Map<PlantFamily, { size: number; by: Map<RotationFeeder, number>; plants: Map<string, PlantShare> }>();
  const feeders = new Map<RotationFeeder, number>();
  for (const cell of bed.cells) {
    const plant = plantMap.get(cell.plantId);
    const f = familyOf(cell.plantId, plant);
    families.set(f, (families.get(f) ?? 0) + weight(cell));
    const detail = ground.get(f) ?? { size: 0, by: new Map<RotationFeeder, number>(), plants: new Map<string, PlantShare>() };
    ground.set(f, detail);
    detail.size += groundOf(cell);
    const demand = feederOf(cell.plantId, plant);
    if (demand) detail.by.set(demand, (detail.by.get(demand) ?? 0) + groundOf(cell));
    const own = detail.plants.get(cell.plantId) ?? { plantId: cell.plantId, weight: 0, size: 0, feeder: demand };
    detail.plants.set(cell.plantId, { ...own, weight: own.weight + weight(cell), size: own.size + groundOf(cell) });
    // Perennials stay; plants without a feeder (companion flowers) do not steer the advice.
    const feeder = fixedInBed(plant) ? null : feederOf(cell.plantId, plant);
    if (feeder) feeders.set(feeder, (feeders.get(feeder) ?? 0) + weight(cell));
  }
  const sorted = [...families].sort((a, b) => b[1] - a[1]);
  const details = new Map([...ground].map(([f, d]) => [f, { size: d.size, feeders: [...d.by].sort((a, b) => b[1] - a[1]).map(([x]) => x), plants: [...d.plants.values()].sort((a, b) => b.weight - a.weight) }]));
  const byFeeder = [...feeders].sort((a, b) => b[1] - a[1]);
  const current = byFeeder.length > 0 ? FEEDER_ORDER.indexOf(byFeeder[0][0]) : -1;
  const next = current >= 0 ? (current + 1) % FEEDER_ORDER.length : -1;
  // Pots and perennial beds do not rotate: the soil is renewed or the crop stays.
  const env = bed.environmentType ?? "outdoor_bed";
  const perennialWeight = bed.cells.reduce((s, c) => { const p = plantMap.get(c.plantId); return fixedInBed(p) ? s + weight(c) : s; }, 0);
  const totalWeight = bed.cells.reduce((s, c) => s + weight(c), 0);
  const fixed: BedRotation["fixed"] =
    env === "container" || env === "windowsill" ? "container" : totalWeight > 0 && perennialWeight * 2 >= totalWeight ? "perennial" : null;
  return { families: sorted, details, feeders: byFeeder, current, next, fixed };
}
