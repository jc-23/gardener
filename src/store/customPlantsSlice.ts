import type { StateCreator } from "zustand";
import type { Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { DEFAULT_METRIC_GRID_CM } from "@/lib/plantCounts";
import { freezeForPlantChange } from "@/lib/spacingFreeze";

export interface CustomPlantsSlice {
  customPlants: Plant[];
  addCustomPlant: (plant: Plant) => void;
  updateCustomPlant: (id: string, updates: Partial<Plant>) => void;
  deleteCustomPlant: (id: string) => void;
}

type SliceState = CustomPlantsSlice & { gardens?: Garden[]; seasonArchives?: SeasonArchive[]; gridCellSizeCm?: number };

/**
 * The state for a new custom plant list. When a plant's spacing changes with it (an edit,
 * a catalog override saved or reset, an undo, a delete), its cleared plantings keep their
 * numbers first (freezeForPlantChange).
 */
function withCustomPlants(state: SliceState, customPlants: Plant[]): Partial<SliceState> {
  const gardens = state.gardens ?? [];
  const archives = state.seasonArchives ?? [];
  const frozen = freezeForPlantChange(state.customPlants, customPlants, gardens, archives, state.gridCellSizeCm ?? DEFAULT_METRIC_GRID_CM, new Date().toISOString());
  return {
    customPlants,
    ...(frozen.gardens !== gardens ? { gardens: frozen.gardens } : {}),
    ...(frozen.archives !== archives ? { seasonArchives: frozen.archives } : {}),
  };
}

export const createCustomPlantsSlice: StateCreator<SliceState, [], [], CustomPlantsSlice> = (set) => ({
  customPlants: [],

  addCustomPlant: (plant) =>
    set((state) => withCustomPlants(state, [...state.customPlants, plant])),

  updateCustomPlant: (id, updates) =>
    set((state) => withCustomPlants(state, state.customPlants.map((p) => (p.id === id ? { ...p, ...updates } : p)))),

  deleteCustomPlant: (id) =>
    set((state) => withCustomPlants(state, state.customPlants.filter((p) => p.id !== id))),
});
