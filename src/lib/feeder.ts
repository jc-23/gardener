import type { Feeder, Plant } from "@/types/plant";
import { familyOf, rotationGroups } from "@/data/plantFamilies";

/** A feeder that takes part in the rotation. */
export type RotationFeeder = Exclude<Feeder, "none">;

/** Rotation order: heavy feeders, medium, light, soil improvers, then heavy again. Same order as `rotationGroups`. */
export const FEEDER_ORDER = ["heavy", "medium", "light", "improver"] as const satisfies readonly RotationFeeder[];

/**
 * Nutrient demand of a plant for the rotation: its own field, else the group of its family,
 * else null (companion flowers with "none", families without a group: they do not steer the advice).
 */
export function feederOf(plantId: string, plant?: Pick<Plant, "feeder" | "family">): RotationFeeder | null {
  if (plant?.feeder) return plant.feeder === "none" ? null : plant.feeder;
  const family = familyOf(plantId, plant);
  const group = rotationGroups.findIndex((g) => g.families.includes(family));
  return group >= 0 ? FEEDER_ORDER[group] : null;
}

/**
 * Does `now` suit a bed that grew `before`? It must ask less of the soil than last year's crops; the same or a higher
 * demand does not. After soil improvers everything fits.
 */
export function feederFits(before: RotationFeeder, now: RotationFeeder): boolean {
  return before === "improver" || FEEDER_ORDER.indexOf(now) > FEEDER_ORDER.indexOf(before);
}

/** The feeder that follows in the rotation. */
export function nextFeeder(f: RotationFeeder): RotationFeeder {
  return FEEDER_ORDER[(FEEDER_ORDER.indexOf(f) + 1) % FEEDER_ORDER.length];
}
