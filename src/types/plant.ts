export type PlantCategory = "vegetable" | "fruit" | "berry" | "herb" | "flower";
export type SunRequirement = "full" | "partial" | "shade";
export type WaterNeed = "low" | "medium" | "high";
/** Nutrient demand for crop rotation; "none" = does not count (companion flowers). Read through `feederOf`. */
export type Feeder = "heavy" | "medium" | "light" | "improver" | "none";
export type PreservationMethod = "canning" | "freezing" | "fermenting" | "drying" | "root_cellar";

export interface SeedSavingInfo {
  difficulty: "easy" | "moderate" | "advanced";
  isolationDistanceM?: number;
  seedViabilityYears: number;
}

export interface Plant {
  id: string;
  displayName?: string; // for custom plants (built-in use i18n)
  /** Botanical family of a custom plant (built-in plants: data/plantFamilies). Feeds crop rotation. */
  family?: import("@/data/plantFamilies").PlantFamily;
  category: PlantCategory;
  sowIndoorsWeeks: number | null;
  sowOutdoorsWeeks: number | null;
  transplantWeeks: number | null;
  harvestDaysMin: number;
  harvestDaysMax: number;
  /**
   * Frost hardiness at harvest: true = the harvest ends with the first frost at the
   * latest (frost-tender), false = winter-hardy, harvest runs for its own days.
   * Missing counts as true (read through `endsAtFrost`).
   */
  harvestEndsAtFrost?: boolean;
  /**
   * Continuous cropper: once ripe it bears until the first frost (only for frost-tender
   * plants). Missing: the catalogue default (`isContinuousCropper`), for custom plants no.
   */
  harvestContinuous?: boolean;
  /** Nutrient demand (Stark-/Mittel-/Schwachzehrer, Bodenverbesserer). Missing: the family's group. Perennials have none. */
  feeder?: Feeder;
  /**
   * Standing time (Standzeit): 1 = annual, 2–20 years (then a hint to move it), "permanent" = a permanent crop.
   * Missing: the catalogue value, else 365 days or more to harvest = permanent. Read through `standingOf`.
   */
  standingYears?: number | "permanent";
  /** Standing year of the first harvest (1–5, 1 = in the planting year). Missing: the catalogue value, else 1. */
  firstHarvestYear?: number;
  spacingCm: number;
  rowSpacingCm: number;
  sunRequirement: SunRequirement;
  waterNeed: WaterNeed;
  companions: string[];
  antagonists: string[];
  color: string;
  icon: string;
  caloriesPer100g?: number;
  proteinPer100g?: number;
  vitaminCPer100g?: number;
  fiberPer100g?: number;
  expectedYieldKgPerM2?: number;
  preservationMethods?: PreservationMethod[];
  seedSaving?: SeedSavingInfo;
  /** Own description; shown instead of the catalogue text, "" = none. Read through `plantDescription`. */
  description?: string;
  /** Sown in stations (multisowing, Charles Dowding): placed as a station with the preset below. Missing = off. */
  multisow?: boolean;
  /** Preset plants per station (2–20). */
  multisowPerStation?: number;
  /** Preset station spacing along the row, cm. */
  multisowInRowCm?: number;
  /** Preset spacing between station rows, cm. */
  multisowBetweenRowsCm?: number;
  /** Own seed viability in years (1–15); overrides `seedSaving.seedViabilityYears`. Read through `viabilityYearsOf`. */
  seedViabilityYears?: number | null;
  /** How the plant is propagated; missing = built-in list. Read through `propagationKind` (lib/seedViability). */
  propagation?: PropagationKind;
  /** Sowing depth in cm, steps of 0.5; 0 = light germinator (do not cover). null = cleared on purpose. */
  sowDepthCm?: number | null;
  /** Planting depth in cm for sets, cloves, tubers, crowns and deep-set seedlings. null = cleared on purpose. */
  plantDepthCm?: number | null;
}

/** Seed, or planting stock: tubers, cloves, or other stock (runners, division, cuttings, crowns). */
export type PropagationKind = "seed" | "tubers" | "cloves" | "other";
