/**
 * Editing single plant fields from the detail view (advanced mode): what
 * changed, and the description a plant shows.
 */
import type { Plant } from "@/types/plant";

/** Stable text of a value for comparing: lists as sets, objects with sorted keys. */
function canonical(value: unknown): string {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return JSON.stringify(value.map(canonical).sort());
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(entries.map(([k, v]) => [k, canonical(v)]));
  }
  return JSON.stringify(value);
}

/** The keys of `next` whose value differs from `current` (undefined = missing). */
export function changedFields(current: Plant, next: Partial<Plant>): Partial<Plant> {
  const out: Partial<Plant> = {};
  for (const key of Object.keys(next) as (keyof Plant)[]) {
    if (canonical(current[key]) !== canonical(next[key])) (out as Record<string, unknown>)[key] = next[key];
  }
  return out;
}

/** The plant's own description, else the catalogue text ("" = none). */
export function plantDescription(plant: Plant, t: (key: string, opts?: { defaultValue: string }) => string): string {
  return plant.description ?? t(`plants.catalog.${plant.id}.description`, { defaultValue: "" });
}
