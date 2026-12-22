import type { SortDir } from "@/lib/tableSort";
import type { Plant, PlantCategory, SunRequirement, WaterNeed } from "@/types/plant";

/** Columns of the plant table that sort. */
export type PlantSortKey = "name" | "category" | "sun" | "water" | "spacing" | "rowSpacing" | "harvest";
export type { SortDir } from "@/lib/tableSort";

const SUN_ORDER: Record<SunRequirement, number> = { full: 0, partial: 1, shade: 2 };
const WATER_ORDER: Record<WaterNeed, number> = { low: 0, medium: 1, high: 2 };

/**
 * The plants sorted by `key` (a new array). Names and categories compare in the app language;
 * ties always fall back to the name, ascending, so the order never jumps between columns.
 */
export function sortPlants(
  plants: Plant[],
  key: PlantSortKey,
  dir: SortDir,
  nameOf: (id: string) => string,
  categoryOf: (category: PlantCategory) => string,
): Plant[] {
  const byName = (a: Plant, b: Plant) => nameOf(a.id).localeCompare(nameOf(b.id));
  const byKey = (a: Plant, b: Plant): number => {
    switch (key) {
      case "name": return 0;
      case "category": return categoryOf(a.category).localeCompare(categoryOf(b.category));
      case "sun": return (SUN_ORDER[a.sunRequirement] ?? 9) - (SUN_ORDER[b.sunRequirement] ?? 9);
      case "water": return (WATER_ORDER[a.waterNeed] ?? 9) - (WATER_ORDER[b.waterNeed] ?? 9);
      case "spacing": return (a.spacingCm || 0) - (b.spacingCm || 0);
      case "rowSpacing": return (a.rowSpacingCm || 0) - (b.rowSpacingCm || 0);
      case "harvest": return (a.harvestDaysMin || 0) - (b.harvestDaysMin || 0) || (a.harvestDaysMax || 0) - (b.harvestDaysMax || 0);
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...plants].sort((a, b) => (key === "name" ? sign * byName(a, b) : sign * byKey(a, b) || byName(a, b)));
}
