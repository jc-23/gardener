import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { safeLocalStorage } from "@/lib/persistStorage";
import { withNativeRestore } from "@/lib/nativeStorage";
import { createSettingsSlice, type SettingsSlice } from "./settingsSlice";
import { createGardenSlice, type GardenSlice } from "./gardenSlice";
import { createTaskSlice, type TaskSlice } from "./taskSlice";
import { createHarvestSlice, type HarvestSlice } from "./harvestSlice";
import { createJournalSlice, type JournalSlice } from "./journalSlice";
import { createWeatherSlice, type WeatherSlice } from "./weatherSlice";
import { createCustomPlantsSlice, type CustomPlantsSlice } from "./customPlantsSlice";
import { createExpenseSlice, type ExpenseSlice } from "./expenseSlice";
import { createSeedSlice, type SeedSlice } from "./seedSlice";
import { createSoilSlice, type SoilSlice } from "./soilSlice";
import { createPestSlice, type PestSlice } from "./pestSlice";
import { createWaterSlice, type WaterSlice } from "./waterSlice";
import { createLivestockSlice, type LivestockSlice } from "./livestockSlice";
import { createPantrySlice, type PantrySlice } from "./pantrySlice";
import { getFrostProtectionWeeks, type Bed, type CellPlanting, type Garden, type SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { staysOverWinter } from "@/lib/standing";
import { toDate } from "@/lib/format";
import plantsData from "@/data/plants.json";
import { plantingSpan } from "@/lib/sequence";
import { normalizeFreeBedEdges } from "@/lib/blocks";
import { migrateCatalogIds } from "@/lib/catalogMigration";

export type AppStore = SettingsSlice & GardenSlice & TaskSlice & HarvestSlice & JournalSlice & WeatherSlice & CustomPlantsSlice & ExpenseSlice & SeedSlice & SoilSlice & PestSlice & WaterSlice & LivestockSlice & PantrySlice & {
  seasonArchives: SeasonArchive[];
  archiveSeason: (gardenId: string) => void;
};

interface PersistedState {
  gardens?: Garden[];
  seasonArchives?: SeasonArchive[];
}

const PERSISTED_KEYS = [
  // Sammlungen
  "gardens", "tasks", "harvests", "journalEntries", "expenses", "seeds",
  "soilTests", "amendments", "pests", "waterEntries", "animals",
  "animalProducts", "feedEntries", "healthEvents", "pantryItems",
  "customPlants", "seasonArchives", "weatherHistory", "activeGardenId",
  // Einstellungen
  "locale", "weatherApiKey", "locationLat", "locationLon", "locationName", "locationRegion",
  "lastFrostDate", "gridCellSizeCm", "backendUrl", "theme", "alerts",
  "lastBackupDate", "lastSyncedAt", "syncBase", "advancedFeatures",
] as const satisfies ReadonlyArray<keyof AppStore>;

/**
 * Crop sequences: a dated planting that stands past the season's end (its clearing date, else the end of its
 * culture time) stays in the bed. Plants with a standing time of 2 years or more stay unless cleared within the season,
 * dated or not (`staysOverWinter`; a standing time run out only brings a hint). Everything is archived as well. Other undated
 * plantings go, as before.
 */
function standsIntoNextYear(season: string, bed: Bed, plants: Map<string, Plant>, lastFrostDate: string) {
  const yearEnd = new Date(Number(season) + 1, 0, 1).getTime();
  // Seen from the season itself, whenever it is archived: its autumn frost ended the tender crops.
  const ctx = { lastFrostDate, now: new Date(Number(season), 11, 31), protectionWeeks: getFrostProtectionWeeks(bed) };
  return (c: CellPlanting) => {
    const plant = plants.get(c.plantId);
    if (staysOverWinter(plant)) return !c.clearedDate || (toDate(c.clearedDate)?.getTime() ?? Infinity) >= yearEnd;
    if (!c.plantedDate) return false;
    const end = plantingSpan(c, plants, ctx).end;
    return !end || end.getTime() > yearEnd;
  };
}

export const useStore = create<AppStore>()(
  persist(
    (...a) => ({
      ...createSettingsSlice(...a),
      ...createGardenSlice(...a),
      ...createTaskSlice(...a),
      ...createHarvestSlice(...a),
      ...createJournalSlice(...a),
      ...createWeatherSlice(...a),
      ...createCustomPlantsSlice(...a),
      ...createExpenseSlice(...a),
      ...createSeedSlice(...a),
      ...createSoilSlice(...a),
      ...createPestSlice(...a),
      ...createWaterSlice(...a),
      ...createLivestockSlice(...a),
      ...createPantrySlice(...a),
      seasonArchives: [],
      archiveSeason: (gardenId: string) => {
        const [set, get] = [a[0], a[1]];
        const garden = get().gardens.find((g) => g.id === gardenId);
        if (!garden) return;
        const archive: SeasonArchive = {
          season: garden.season,
          gardenId: garden.id,
          gardenName: garden.name,
          beds: JSON.parse(JSON.stringify(garden.beds)),
          archivedAt: new Date().toISOString(),
        };
        const nextYear = String(Number(garden.season) + 1);
        const plants = new Map<string, Plant>((plantsData as Plant[]).map((p) => [p.id, p]));
        for (const p of get().customPlants) plants.set(p.id, p);
        const stays = (b: Bed) => standsIntoNextYear(garden.season, b, plants, get().lastFrostDate);
        set((state) => ({
          seasonArchives: [...state.seasonArchives, archive],
          gardens: state.gardens.map((g) =>
            g.id === gardenId
              ? { ...g, season: nextYear, beds: g.beds.map((b) => ({ ...b, cells: b.cells.filter(stays(b)) })), updatedAt: new Date().toISOString() }
              : g
          ),
        }));
      },
    }),
    {
      name: "gardener-storage",
      version: 6,
      // Synchronous in the browser; on native the first read may come from the file mirror.
      storage: createJSONStorage(() => withNativeRestore(safeLocalStorage)),
      // Only data is persisted — actions are functions and would be dropped by
      // JSON anyway, but listing the fields keeps derived/transient state out.
      partialize: (state) =>
        Object.fromEntries(
          PERSISTED_KEYS.map((key) => [key, state[key]]),
        ) as unknown as AppStore,
      migrate: (persisted, version) => {
        const state = persisted as PersistedState;
        if (version < 2 && state.gardens) {
          state.gardens = state.gardens.map((g) => ({
            ...g,
            beds: g.beds.map((b) => ({
              ...b,
              environmentType: b.environmentType ?? "outdoor_bed",
            })),
          }));
        }
        if (version < 3 && state.gardens) {
          const currentYear = String(new Date().getFullYear());
          state.gardens = state.gardens.map((g) => ({
            ...g,
            season: g.season ?? currentYear,
          }));
          if (!state.seasonArchives) {
            state.seasonArchives = [];
          }
        }
        // v4 moved journal photos to IndexedDB. The entries keep whatever they
        // hold; migrateLegacyPhotos() rewrites them in the background, so a
        // half-finished migration still renders.
        // v5: plantings of free beds lie wholly in the bed; older ones over the edge come in.
        if (version < 5 && state.gardens) state.gardens = normalizeFreeBedEdges(state.gardens);
        // v6: Tobi's own plants that became catalogue plants move to the catalogue ids (idempotent).
        return migrateCatalogIds(state as AppStore);
      },
    }
  )
);
