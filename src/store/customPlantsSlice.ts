import type { StateCreator } from "zustand";
import type { Bed, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { plantMapOf } from "@/lib/plantCatalog";
import { DEFAULT_METRIC_GRID_CM, freezeBedForSpacing } from "@/lib/plantCounts";

export interface CustomPlantsSlice {
  customPlants: Plant[];
  addCustomPlant: (plant: Plant) => void;
  updateCustomPlant: (id: string, updates: Partial<Plant>) => void;
  deleteCustomPlant: (id: string) => void;
}

type SliceState = CustomPlantsSlice & { gardens?: Garden[]; seasonArchives?: SeasonArchive[]; gridCellSizeCm?: number };

/**
 * The state for a new custom plant list. When a plant's spacing or row spacing changes with
 * it (an edit, a catalog override saved or reset, an undo, a delete), the cleared plantings
 * of that plant in every garden and season archive first get the number they show now as a
 * count (freezeBedForSpacing), so history keeps its plant numbers (design §3.6).
 */
function withCustomPlants(state: SliceState, customPlants: Plant[]): Partial<SliceState> {
  const before = plantMapOf(state.customPlants);
  const after = plantMapOf(customPlants);
  const ids = new Set([...state.customPlants, ...customPlants].map((p) => p.id));
  const moved = [...ids].filter((id) => {
    const a = before.get(id);
    const b = after.get(id);
    // A plant new to the map had no numbers yet (and a deleted one was frozen when it went).
    if (!a) return false;
    return a.spacingCm !== b?.spacingCm || a.rowSpacingCm !== b?.rowSpacingCm;
  });
  if (moved.length === 0) return { customPlants };
  const grid = state.gridCellSizeCm ?? DEFAULT_METRIC_GRID_CM;
  const freeze = (beds: Bed[]): Bed[] => {
    let changed = false;
    const out = beds.map((bed) => {
      let next = bed;
      for (const id of moved) next = freezeBedForSpacing(next, id, before.get(id), grid);
      if (next !== bed) changed = true;
      return next;
    });
    return changed ? out : beds;
  };
  const now = new Date().toISOString();
  const update: Partial<SliceState> = { customPlants };
  const gardens = state.gardens?.map((g) => {
    const beds = freeze(g.beds);
    return beds === g.beds ? g : { ...g, beds, updatedAt: now };
  });
  if (gardens?.some((g, i) => g !== state.gardens![i])) update.gardens = gardens;
  const archives = state.seasonArchives?.map((a) => {
    const beds = freeze(a.beds);
    return beds === a.beds ? a : { ...a, beds };
  });
  if (archives?.some((a, i) => a !== state.seasonArchives![i])) update.seasonArchives = archives;
  return update;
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
