import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";
import { familyOf } from "@/data/plantFamilies";
import { useBuiltinPlants } from "@/hooks/usePlants";
import { changedFields } from "@/lib/plantEdit";

/**
 * Saves fields edited in the detail view. A catalogue plant without override gets
 * one (a full copy, as the plant form makes it), everything else is updated in place.
 * Only fields that really changed are written; nothing changed = nothing saved.
 */
export function usePlantEditor(plant: Plant) {
  const { customPlants, addCustomPlant, updateCustomPlant } = useStore(
    useShallow((s) => ({ customPlants: s.customPlants, addCustomPlant: s.addCustomPlant, updateCustomPlant: s.updateCustomPlant })),
  );
  const catalog = useBuiltinPlants().find((p) => p.id === plant.id);
  const stored = customPlants.some((p) => p.id === plant.id);

  const save = (next: Partial<Plant>): boolean => {
    const changes = changedFields(plant, next);
    if (Object.keys(changes).length === 0) return false;
    if (stored) updateCustomPlant(plant.id, changes);
    else if (catalog) addCustomPlant({ ...catalog, family: familyOf(catalog.id), ...changes });
    else return false;
    return true;
  };

  return { isCatalog: !!catalog, catalog, save };
}
