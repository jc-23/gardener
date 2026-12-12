import { useMemo } from "react";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import { withCatalogDepths } from "@/lib/plantDepth";

const builtinPlants: Plant[] = plantsData as Plant[];
const builtinById = new Map(builtinPlants.map((p) => [p.id, p]));

/**
 * A catalogue override is a full copy of the catalogue plant, so one saved before
 * a field existed lacks it. Fill such gaps from the catalogue: `harvestEndsAtFrost`
 * (whose absence would otherwise read as "yes"), the nutrient demand `feeder` (else the family's group)
 * and the sowing/planting depths.
 */
function withCatalogDefaults(plant: Plant): Plant {
  const builtin = builtinById.get(plant.id);
  if (!builtin) return plant;
  const frost = plant.harvestEndsAtFrost !== undefined || builtin.harvestEndsAtFrost === undefined
    ? plant
    : { ...plant, harvestEndsAtFrost: builtin.harvestEndsAtFrost };
  const feeder = frost.feeder !== undefined || builtin.feeder === undefined ? frost : { ...frost, feeder: builtin.feeder };
  const standing = feeder.standingYears !== undefined || builtin.standingYears === undefined ? feeder : { ...feeder, standingYears: builtin.standingYears };
  const first = standing.firstHarvestYear !== undefined || builtin.firstHarvestYear === undefined ? standing : { ...standing, firstHarvestYear: builtin.firstHarvestYear };
  return withCatalogDepths(first, builtin);
}

export function usePlants(): Plant[] {
  const customPlants = useStore((s) => s.customPlants);
  return useMemo(() => {
    const customIds = new Set(customPlants.map((p) => p.id));
    // Custom plants override built-in ones with the same ID
    const filtered = builtinPlants.filter((p) => !customIds.has(p.id));
    return [...filtered, ...customPlants.map(withCatalogDefaults)];
  }, [customPlants]);
}

export function useBuiltinPlants(): Plant[] {
  return builtinPlants;
}

export function usePlant(id: string) {
  const customPlants = useStore((s) => s.customPlants);
  return useMemo(() => {
    const custom = customPlants.find((p) => p.id === id);
    if (custom) return withCatalogDefaults(custom);
    return builtinPlants.find((p) => p.id === id);
  }, [id, customPlants]);
}

export function usePlantMap() {
  const customPlants = useStore((s) => s.customPlants);
  return useMemo(() => {
    const map = new Map<string, Plant>();
    for (const p of builtinPlants) map.set(p.id, p);
    for (const p of customPlants) map.set(p.id, withCatalogDefaults(p));
    return map;
  }, [customPlants]);
}
