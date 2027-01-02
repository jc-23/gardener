import type { Plant } from "@/types/plant";
import { CATALOG_EDIT_KEYS, catalogPlant } from "@/lib/plantCatalog";
import { toDisplay, type UnitSystem } from "@/lib/units";

/** Distance between rows of a custom plant without its own value: plant spacing plus this. */
export const ROW_SPACING_EXTRA_CM = 10;

/** What the dialog for a catalog plant can change. */
export type CatalogEdits = Pick<Plant, (typeof CATALOG_EDIT_KEYS)[number]>;

/** A spacing as its field shows it (UnitInput: 0.1 cm or 0.1 in). */
function shownLength(cm: number, unitSystem: UnitSystem): number {
  return Math.round(toDisplay("cm", cm, unitSystem) * 10);
}

/**
 * The same values in the dialog's keys (only those count for an override, resolvePlant).
 * Spacings compare as their fields show them: retyping the shown 11.8 in (29.97 cm)
 * for a stored 30 cm is no change.
 */
function sameEdits(a: Plant, b: Plant, unitSystem: UnitSystem): boolean {
  return CATALOG_EDIT_KEYS.every((k) => {
    if (k === "spacingCm" || k === "rowSpacingCm") return shownLength(a[k], unitSystem) === shownLength(b[k], unitSystem);
    return JSON.stringify(a[k]) === JSON.stringify(b[k]);
  });
}

/**
 * The plant to store for an edited catalog plant: a full plant with the
 * catalog id, which then overrides the catalog (usePlants). It is stored whole,
 * but only the dialog's keys count; the rest is read from the catalog
 * (resolvePlant). Null when none of those keys differs from the catalog any
 * more, so no override is needed.
 */
export function editCatalogPlant(current: Plant, edits: CatalogEdits, unitSystem: UnitSystem = "metric"): Plant | null {
  const next = { ...current, ...edits };
  // A spacing retyped as shown keeps its exact stored value.
  for (const k of ["spacingCm", "rowSpacingCm"] as const) {
    if (shownLength(next[k], unitSystem) === shownLength(current[k], unitSystem)) next[k] = current[k];
  }
  const original = catalogPlant(current.id);
  return original && sameEdits(next, original, unitSystem) ? null : next;
}

/** The row spacing a custom plant sets itself; null while it follows the plant spacing. */
export function rowSpacingOverride(plant: Pick<Plant, "spacingCm" | "rowSpacingCm">): number | null {
  return plant.rowSpacingCm > 0 && plant.rowSpacingCm !== plant.spacingCm + ROW_SPACING_EXTRA_CM ? plant.rowSpacingCm : null;
}
