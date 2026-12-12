import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";

/**
 * Standing time (Standzeit): how long a planting stays on its spot. 1 = annual, 2–20 years, or a permanent crop
 * (Dauerkultur). Read from the plant's own field, else from the catalogue entry with the same ID (custom plants are
 * often adjustments of a catalogue plant, and store maps hold them raw), else 365 days or more to harvest count as
 * permanent (old custom plants), else annual.
 */
export type Standing = number | "permanent";

const catalog = new Map((plantsData as Plant[]).map((p) => [p.id, p]));

const validStanding = (v: unknown): v is Standing =>
  v === "permanent" || (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 20);
const validFirstHarvest = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

type StandingPlant = Pick<Plant, "id" | "harvestDaysMax" | "standingYears" | "firstHarvestYear">;

export function standingOf(plant: StandingPlant | undefined): Standing {
  if (!plant) return 1;
  if (validStanding(plant.standingYears)) return plant.standingYears;
  const builtin = catalog.get(plant.id);
  if (builtin && validStanding(builtin.standingYears)) return builtin.standingYears;
  return plant.harvestDaysMax >= 365 ? "permanent" : 1;
}

/** The standing year of the first harvest: 1 = in the planting year already. */
export function firstHarvestYearOf(plant: Pick<Plant, "id" | "firstHarvestYear"> | undefined): number {
  if (!plant) return 1;
  if (validFirstHarvest(plant.firstHarvestYear)) return plant.firstHarvestYear;
  const builtin = catalog.get(plant.id);
  return builtin && validFirstHarvest(builtin.firstHarvestYear) ? builtin.firstHarvestYear : 1;
}

/** Stays in the bed over the winter (archiving keeps it): 2 years or more, or permanent. */
export function staysOverWinter(plant: StandingPlant | undefined): boolean {
  const s = standingOf(plant);
  return s === "permanent" || s >= 2;
}

/** Holds its ground for years: no crop rotation, no family break, not for protected beds. 3 years or more, or permanent. */
export function fixedInBed(plant: StandingPlant | undefined): boolean {
  const s = standingOf(plant);
  return s === "permanent" || s >= 3;
}

/** The standing year in `season` (the planting year is the 1st); null without a planting date. */
export function standingYear(plantedDate: string | undefined, season: number): number | null {
  const year = plantedDate ? Number(plantedDate.slice(0, 4)) : NaN;
  return Number.isFinite(year) ? season - year + 1 : null;
}

/** A plant of N years stands longer than N years in `season` (never for permanent crops or without a date). */
export function standingExpired(plantedDate: string | undefined, plant: StandingPlant | undefined, season: number): boolean {
  const s = standingOf(plant);
  const year = standingYear(plantedDate, season);
  return typeof s === "number" && s >= 2 && year !== null && year > s;
}

/** Plantings of a bed past their standing time in `season`, with their standing time in years. */
export function expiredPlantings(bed: Pick<Bed, "cells">, plantMap: Map<string, Plant>, season: number): { cell: CellPlanting; years: number }[] {
  return bed.cells.flatMap((cell) => {
    const plant = plantMap.get(cell.plantId);
    const years = standingOf(plant);
    return typeof years === "number" && standingExpired(cell.plantedDate, plant, season) ? [{ cell, years }] : [];
  });
}
