import type { Plant } from "@/types/plant";
import { catalogPlant } from "@/lib/plantCatalog";

/** Distance between rows of a custom plant without its own value: plant spacing plus this. */
export const ROW_SPACING_EXTRA_CM = 10;

/** What the dialog for a catalog plant can change. */
export type CatalogEdits = Pick<
  Plant,
  | "displayName" | "sowIndoorsWeeks" | "sowOutdoorsWeeks" | "transplantWeeks" | "harvestDaysMin" | "harvestDaysMax"
  | "spacingCm" | "rowSpacingCm" | "sunRequirement" | "waterNeed"
>;

function samePlant(a: Plant, b: Plant): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Plant>;
  return [...keys].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

/**
 * The plant to store for an edited catalog plant: a full plant with the
 * catalog id, which then overrides the catalog (usePlants). Everything the
 * dialog does not show stays as it is. Null when nothing differs from the
 * catalog any more, so no override is needed.
 */
export function editCatalogPlant(current: Plant, edits: CatalogEdits): Plant | null {
  const next = { ...current, ...edits };
  const original = catalogPlant(current.id);
  return original && samePlant(next, original) ? null : next;
}

/** The row spacing a custom plant sets itself; null while it follows the plant spacing. */
export function rowSpacingOverride(plant: Pick<Plant, "spacingCm" | "rowSpacingCm">): number | null {
  return plant.rowSpacingCm > 0 && plant.rowSpacingCm !== plant.spacingCm + ROW_SPACING_EXTRA_CM ? plant.rowSpacingCm : null;
}
