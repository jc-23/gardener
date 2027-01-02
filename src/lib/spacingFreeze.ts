import type { Bed, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { plantMapOf } from "@/lib/plantCatalog";
import { freezeBedForSpacing } from "@/lib/plantCounts";

/**
 * Gardens and archives for a change of the custom plant list from `prev` to `next`: for every
 * plant whose resolved spacing or row spacing differs between the two, its cleared plantings
 * first get the number they show under `prev` as a count (freezeBedForSpacing), so history
 * keeps its plant numbers (design plant-counts §3.4, §3.6). Used by the store's custom-plant
 * actions and by the sync and import merges (applied to the local side before the merge).
 * A plant new to the map had no numbers yet, and one that was deleted was frozen then.
 * Returns the same arrays (and objects) when nothing changes; changed gardens get `now`
 * as updatedAt.
 *
 * No planting's `updatedAt` is bumped: the planting merge keeps the local copy on a tie, so
 * a merge on this device keeps the frozen copy, and a device that pulls it freezes its own
 * copy the same way when the plant change reaches it. A bump could let a cleared planting
 * overwrite an edit made meanwhile on another device.
 */
export function freezeForPlantChange(
  prev: readonly Plant[],
  next: readonly Plant[],
  gardens: Garden[],
  archives: SeasonArchive[],
  gridCellSizeCm: number,
  now: string,
): { gardens: Garden[]; archives: SeasonArchive[] } {
  const before = plantMapOf(prev);
  const after = plantMapOf(next);
  const ids = new Set([...prev, ...next].map((p) => p.id));
  const moved = [...ids].filter((id) => {
    const a = before.get(id);
    const b = after.get(id);
    if (!a) return false;
    return a.spacingCm !== b?.spacingCm || a.rowSpacingCm !== b?.rowSpacingCm;
  });
  if (moved.length === 0) return { gardens, archives };
  const freeze = (beds: Bed[]): Bed[] => {
    let changed = false;
    const out = beds.map((bed) => {
      let b = bed;
      for (const id of moved) b = freezeBedForSpacing(b, id, before.get(id), gridCellSizeCm);
      if (b !== bed) changed = true;
      return b;
    });
    return changed ? out : beds;
  };
  const g2 = gardens.map((g) => {
    const beds = freeze(g.beds);
    return beds === g.beds ? g : { ...g, beds, updatedAt: now };
  });
  const a2 = archives.map((a) => {
    const beds = freeze(a.beds);
    return beds === a.beds ? a : { ...a, beds };
  });
  return {
    gardens: g2.some((g, i) => g !== gardens[i]) ? g2 : gardens,
    archives: a2.some((a, i) => a !== archives[i]) ? a2 : archives,
  };
}
