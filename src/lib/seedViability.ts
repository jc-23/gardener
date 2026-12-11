/**
 * Horticultural facts about seed: how a crop is propagated, whether it is a
 * perennial, and how long its seed typically stays viable. Used by the seed
 * inventory ("Keimprobe empfohlen") and the "Saatgut benötigt" list.
 */
import type { Plant, PropagationKind } from "@/types/plant";
import { viabilityYearsOf } from "@/lib/plantDepth";

/** Built-in: grown from tubers, cloves, crowns, runners or cuttings — not from seed. A plant's own `propagation` wins. */
const VEGETATIVE: Record<string, Exclude<PropagationKind, "seed">> = {
  potato: "tubers", garlic: "cloves",
  strawberry: "other", raspberry: "other", blueberry: "other", currant: "other", gooseberry: "other", asparagus: "other", mint: "other", rosemary: "other",
  rhubarb: "other", nettle: "other",
};

const KINDS: readonly PropagationKind[] = ["seed", "tubers", "cloves", "other"];

/** Fruit that is sown every year (all other fruit stays for years). */
const ANNUAL_FRUIT = new Set(["melon"]);

/** Plants that stay in the bed for years once established. */
const PERENNIAL = new Set([
  "strawberry", "raspberry", "blueberry", "currant", "gooseberry", "asparagus", "rosemary", "thyme", "mint", "chives", "sage", "herb_fennel", "nettle", "rhubarb",
]);

export type Propagation = "seed" | "vegetative";

/** The plant's own propagation if valid, else the built-in list (seed for anything not on it). */
export function propagationKind(plant: Pick<Plant, "id" | "propagation"> | undefined): PropagationKind {
  if (!plant) return "seed";
  if (plant.propagation && KINDS.includes(plant.propagation)) return plant.propagation;
  return VEGETATIVE[plant.id] ?? "seed";
}

export function propagation(plant: Pick<Plant, "id" | "propagation"> | undefined): Propagation {
  return propagationKind(plant) === "seed" ? "seed" : "vegetative";
}

export function isPerennial(plant: Pick<Plant, "id" | "category"> | undefined): boolean {
  if (!plant) return false;
  return (plant.category === "fruit" && !ANNUAL_FRUIT.has(plant.id)) || plant.category === "berry" || PERENNIAL.has(plant.id);
}

/**
 * Whether a planted crop needs new seed or planting stock next season.
 * Perennials are already in the ground; they are not on the shopping list.
 */
export function needsNewStock(plant: Pick<Plant, "id" | "category"> | undefined): boolean {
  return Boolean(plant) && !isPerennial(plant);
}

export type ViabilityStatus = "good" | "lastYear" | "testRecommended" | "notApplicable";

export interface Viability {
  status: ViabilityStatus;
  /** Typical years the seed germinates well. */
  viabilityYears: number;
  /** Years of typical viability left from `year` (may be ≤ 0). */
  yearsLeft: number;
}

/**
 * Seed is not "expired" after its typical viability — germination rate just
 * drops. Past that point we recommend a germination test instead of a ban.
 */
export function seedViability(plant: Plant | undefined, yearAcquired: number, year = new Date().getFullYear()): Viability {
  const viabilityYears = viabilityYearsOf(plant);
  const yearsLeft = yearAcquired + viabilityYears - year;
  if (propagation(plant) === "vegetative") return { status: "notApplicable", viabilityYears, yearsLeft };
  const status: ViabilityStatus = yearsLeft <= 0 ? "testRecommended" : yearsLeft === 1 ? "lastYear" : "good";
  return { status, viabilityYears, yearsLeft };
}
