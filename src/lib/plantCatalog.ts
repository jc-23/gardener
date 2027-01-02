import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const builtinPlants = plantsData as Plant[];
const builtinById = new Map(builtinPlants.map((p) => [p.id, p]));

/** The catalog's own entry, untouched by the user's edits; undefined for a custom plant. */
export function catalogPlant(id: string): Plant | undefined {
  return builtinById.get(id);
}

/** What the dialog for a catalog plant can change; every other field of an override is the catalog's. */
export const CATALOG_EDIT_KEYS = [
  "displayName", "sowIndoorsWeeks", "sowOutdoorsWeeks", "transplantWeeks", "harvestDaysMin", "harvestDaysMax",
  "spacingCm", "rowSpacingCm", "sunRequirement", "waterNeed",
] as const satisfies readonly (keyof Plant)[];

const resolved = new WeakMap<Plant, Plant>();

/**
 * The plant the app uses for a stored custom plant. A custom plant is itself; an
 * override of a catalog plant (same id) is stored whole, for older builds and
 * backups, but only its CATALOG_EDIT_KEYS count: everything else comes from the
 * current catalog, so later catalog corrections and new fields still reach a
 * plant the user once adjusted. One object per stored plant (memoised).
 */
export function resolvePlant(stored: Plant): Plant {
  const base = builtinById.get(stored.id);
  if (!base) return stored;
  const hit = resolved.get(stored);
  if (hit) return hit;
  const out: Plant = { ...base };
  const target = out as unknown as Record<string, unknown>;
  for (const k of CATALOG_EDIT_KEYS) if (k in stored) target[k] = stored[k];
  resolved.set(stored, out);
  return out;
}

/** Built-in plus custom plants (custom ones override, through resolvePlant), as usePlantMap, for code outside React. */
export function plantMapOf(customPlants: readonly Plant[]): Map<string, Plant> {
  const map = new Map<string, Plant>();
  for (const p of builtinPlants) map.set(p.id, p);
  for (const p of customPlants) map.set(p.id, resolvePlant(p));
  return map;
}
