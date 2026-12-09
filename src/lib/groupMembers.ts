import { addDays } from "date-fns";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { toDate, toISODate } from "@/lib/format";
import { blockSpacing, cellSizeOf } from "@/lib/blocks";
import { sowsInStations, multisowPreset } from "@/lib/multisow";
import { DEFAULT_DELAY, isGroup, memberCounts, type MemberPlanting } from "@/lib/plantGroup";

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
export function expandGroups<B extends Pick<Bed, "cells" | "cellSizeCm">>(bed: B, plantMap: Map<string, Plant>, gridCellSizeCm: number): B {
  if (!bed.cells.some(isGroup)) return bed;
  const cs = cellSizeOf(bed, gridCellSizeCm);
  return { ...bed, cells: bed.cells.flatMap((c) => (isGroup(c) ? memberPlantings(c, plantMap, cs) : [c])) };
}
