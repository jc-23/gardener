import type { Plant } from "@/types/plant";

/** Most vegetable seed keeps 3–4 years: the value when a plant has none. */
export const DEFAULT_VIABILITY_YEARS = 3;
export const MAX_VIABILITY_YEARS = 15;
export const MAX_DEPTH_CM = 50;

/** A whole number of years 1–15 (imported values outside that are ignored). */
export const validYears = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_VIABILITY_YEARS;

/** Typical years the seed germinates well: the plant's own value, then the catalogue's seed-saving data, then 3. */
export function viabilityYearsOf(plant: Plant | undefined): number {
  if (validYears(plant?.seedViabilityYears)) return plant.seedViabilityYears;
  const catalogue = plant?.seedSaving?.seedViabilityYears;
  return typeof catalogue === "number" && catalogue > 0 ? catalogue : DEFAULT_VIABILITY_YEARS;
}

/** A stored depth as a number, or undefined for missing, cleared or foreign values (e.g. from an import). */
export function depthOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_DEPTH_CM ? value : undefined;
}

const NUMBER = /^\d+(?:[.,]\d+)?$/;

/** Form text → depth in cm (comma or point, rounded to 0.5); "" → null. */
export function parseDepthInput(text: string): number | null | "invalid" {
  const s = text.trim();
  if (s === "") return null;
  if (!NUMBER.test(s)) return "invalid";
  const value = Math.round(Number(s.replace(",", ".")) * 2) / 2;
  return value <= MAX_DEPTH_CM ? value : "invalid";
}

/** Form text → whole years 1–15; "" → null. */
export function parseViabilityInput(text: string): number | null | "invalid" {
  const s = text.trim();
  if (s === "") return null;
  if (!/^\d+$/.test(s)) return "invalid";
  const value = Number(s);
  return validYears(value) ? value : "invalid";
}

/**
 * Edits of catalogue plants are full copies made before the depths existed: fill a
 * depth that is missing (undefined) from the catalogue. null was cleared on purpose and stays.
 */
export function withCatalogDepths(plant: Plant, builtin: Plant | undefined): Plant {
  if (!builtin) return plant;
  const fillSow = plant.sowDepthCm === undefined && builtin.sowDepthCm !== undefined;
  const fillPlant = plant.plantDepthCm === undefined && builtin.plantDepthCm !== undefined;
  if (!fillSow && !fillPlant) return plant;
  return {
    ...plant,
    ...(fillSow ? { sowDepthCm: builtin.sowDepthCm } : {}),
    ...(fillPlant ? { plantDepthCm: builtin.plantDepthCm } : {}),
  };
}
