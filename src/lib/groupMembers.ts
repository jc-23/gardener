import { addDays } from "date-fns";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { toDate, toISODate } from "@/lib/format";
import { blockSpacing, cellSizeOf, FREE_CELL_CM, plantCount } from "@/lib/blocks";
import { sowsInStations, multisowPreset } from "@/lib/multisow";
import { DEFAULT_DELAY, isGroup, isMember, memberCounts, type MemberPlanting } from "@/lib/plantGroup";

/** Area one plant of `plant` takes in m²: its spacing, shared by the plants of a station when it is sown in stations. */
function areaPerPlantM2(plant: Plant): number {
  if (sowsInStations(plant)) {
    const p = multisowPreset(plant);
    return (p.inRowCm * p.betweenRowsCm) / 10000 / p.perStation;
  }
  const { inRowCm, betweenRowsCm } = blockSpacing({}, plant);
  return (inRowCm * betweenRowsCm) / 10000;
}

/**
 * The crops of a plant group as plantings of their own (see MemberPlanting): planted with the group plus their
 * offset (none without a group date), cleared with it. Members whose plant is unknown are left out.
 */
export function memberPlantings(c: CellPlanting, plantMap: Map<string, Plant>, cellSizeCm: number): MemberPlanting[] {
  if (!isGroup(c)) return [];
  const start = c.plantedDate ? toDate(c.plantedDate) : null;
  const out: MemberPlanting[] = [];
  for (const { member, count } of memberCounts(c, cellSizeCm)) {
    const plant = plantMap.get(member.plantId);
    if (!plant) continue;
    const { group: _group, variety: _variety, ...rest } = c;
    const delay = member.delayDays ?? DEFAULT_DELAY[member.role];
    out.push({
      ...rest,
      plantId: member.plantId,
      ...(member.variety && { variety: member.variety }),
      kind: "single",
      plantedDate: start ? toISODate(addDays(start, delay)) : undefined,
      memberOf: c,
      memberCount: count,
      memberAreaM2: count * areaPerPlantM2(plant),
    });
  }
  return out;
}

/**
 * `bed` with every plant group replaced by its members, for evaluations (yield, dates, rotation, lists).
 * Placing and drawing keep reading `bed.cells`. A bed without groups comes back as it is.
 */
// Groups only stand in free beds, which carry their own cell size: `gridCellSizeCm` is a fallback.
export function expandGroups<B extends Pick<Bed, "cells" | "cellSizeCm">>(bed: B, plantMap: Map<string, Plant>, gridCellSizeCm = FREE_CELL_CM): B {
  if (!bed.cells.some(isGroup)) return bed;
  const cs = cellSizeOf(bed, gridCellSizeCm);
  return { ...bed, cells: bed.cells.flatMap((c) => (isGroup(c) ? memberPlantings(c, plantMap, cs) : [c])) };
}

/** Two members of the same plant group: their crops share the ground on purpose and are not judged as neighbours. */
export function sameGroup(a: CellPlanting, b: CellPlanting): boolean {
  return isMember(a) && isMember(b) && a.memberOf === b.memberOf;
}

/** Plants of crop `plantId` in a planting: a group's members of that crop, else the planting's own plants. */
export function cropCount(c: CellPlanting, plantId: string, plant: Plant, bed: Bed, gridCellSizeCm: number): number {
  if (isGroup(c)) return memberCounts(c, cellSizeOf(bed, gridCellSizeCm)).reduce((n, m) => n + (m.member.plantId === plantId ? m.count : 0), 0);
  return c.plantId === plantId ? plantCount(c, plant, bed, gridCellSizeCm) : 0;
}
