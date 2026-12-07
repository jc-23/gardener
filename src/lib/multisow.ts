import type { Plant } from "@/types/plant";
import type { CellPlanting } from "@/types/garden";

/** What a station gets when a plant sown in stations is placed. */
export interface MultisowPreset {
  perStation: number;
  inRowCm: number;
  betweenRowsCm: number;
}

/** Without values on the plant: 2 per station, 30 × 30 cm. */
export const MULTISOW_FALLBACK: MultisowPreset = { perStation: 2, inRowCm: 30, betweenRowsCm: 30 };

/** Most plants per station. */
export const MAX_PER_STATION = 20;

type PresetFields = Pick<Plant, "multisowPerStation" | "multisowInRowCm" | "multisowBetweenRowsCm">;

/** The plant's station preset; missing values from the fallback. A station has 2 to 20 plants (1 is a single plant). */
export function multisowPreset(plant: PresetFields): MultisowPreset {
  const perStation = Math.round(plant.multisowPerStation ?? MULTISOW_FALLBACK.perStation);
  return {
    perStation: Math.min(MAX_PER_STATION, Math.max(2, perStation)),
    inRowCm: plant.multisowInRowCm ?? MULTISOW_FALLBACK.inRowCm,
    betweenRowsCm: plant.multisowBetweenRowsCm ?? MULTISOW_FALLBACK.betweenRowsCm,
  };
}

/** The plant's switch "sown in stations" (master data). Off unless set. */
export function sowsInStations(plant: Pick<Plant, "multisow">): boolean {
  return plant.multisow === true;
}

/** Grid beds: a cell is one station; a plant sown in stations brings its plants per station. */
export function gridStation(plant: Pick<Plant, "multisow" | "multisowPerStation"> | undefined): Pick<CellPlanting, "perStation"> {
  return plant && sowsInStations(plant) ? { perStation: multisowPreset(plant).perStation } : {};
}
