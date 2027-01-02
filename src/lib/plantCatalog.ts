import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const builtinPlants = plantsData as Plant[];
const builtinById = new Map(builtinPlants.map((p) => [p.id, p]));

/** The catalog's own entry, untouched by the user's edits; undefined for a custom plant. */
export function catalogPlant(id: string): Plant | undefined {
  return builtinById.get(id);
}

/** Built-in plus custom plants (custom ones override), as usePlantMap, for code outside React. */
export function plantMapOf(customPlants: readonly Plant[]): Map<string, Plant> {
  const map = new Map<string, Plant>();
  for (const p of builtinPlants) map.set(p.id, p);
  for (const p of customPlants) map.set(p.id, p);
  return map;
}
