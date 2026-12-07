import type { Plant } from "@/types/plant";
import type { CellPlanting } from "@/types/garden";

/** What a station gets when a plant sown in stations is placed. */
export interface MultisowPreset {
  perStation: number;
  inRowCm: number;
  betweenRowsCm: number;
}

/** Station spacing shown for a planting without its own values. */
export const DEFAULT_STATION_CM = 30;

/** Without values on the plant: 2 per station, 30 × 30 cm. */
export const MULTISOW_FALLBACK: MultisowPreset = { perStation: 2, inRowCm: DEFAULT_STATION_CM, betweenRowsCm: DEFAULT_STATION_CM };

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

/** A planting with more than one plant per station is a clump. */
export function isClump(cell: Pick<CellPlanting, "perStation">): boolean {
  return (cell.perStation ?? 1) > 1;
}

/** The "plant as a clump" switch is offered if the plant is sown in stations or the planting already is a clump. */
export function clumpOffered(plant: Pick<Plant, "multisow">, cell: Pick<CellPlanting, "perStation">): boolean {
  return sowsInStations(plant) || isClump(cell);
}

/**
 * Planting fields for switching the clump on (the plant's preset) or off (all `undefined`, keys
 * present so callers can spread it over a planting). Grid beds only have plants per station.
 */
export function clumpUpdates(plant: PresetFields & Pick<Plant, "multisow">, on: boolean, free: boolean): Partial<CellPlanting> {
  const p = on ? multisowPreset(plant) : undefined;
  if (!free) return { perStation: p?.perStation };
  return { perStation: p?.perStation, stationSpacingCm: p?.inRowCm, stationRowSpacingCm: p?.betweenRowsCm };
}

/** The planting's clump values differ from the plant's preset (grid beds: only plants per station). */
export function clumpAdjusted(cell: CellPlanting, plant: PresetFields, free: boolean): boolean {
  const p = multisowPreset(plant);
  if (cell.perStation !== p.perStation) return true;
  return free && ((cell.stationSpacingCm ?? DEFAULT_STATION_CM) !== p.inRowCm ||
      (cell.stationRowSpacingCm ?? DEFAULT_STATION_CM) !== p.betweenRowsCm);
}
