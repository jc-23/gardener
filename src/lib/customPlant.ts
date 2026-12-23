import type { Plant, PlantCategory } from "@/types/plant";
import { familyOf } from "@/data/plantFamilies";
import { hasPlantSvg } from "@/components/ui/PlantIcon";
import { isContinuousCropper } from "@/lib/season";
import { propagationKind } from "@/lib/seedViability";

/** How a custom plant starts: sown straight into the bed, or raised indoors and planted out. */
export type SowMode = "direct" | "indoors";

export interface SowingDraft {
  mode: SowMode;
  /** Direct: weeks relative to the last frost (negative = before). */
  sowWeeks: number;
  /** Indoors: weeks relative to the last frost to start (negative, e.g. -6). */
  indoorsWeeks: number;
  /** Indoors: weeks relative to the last frost to plant out. */
  transplantWeeks: number;
}

export const DEFAULT_SOWING: SowingDraft = { mode: "direct", sowWeeks: 0, indoorsWeeks: -6, transplantWeeks: 2 };

/** The timing fields the calendar, advisor and succession planner read. */
export function sowingFields(s: SowingDraft): Pick<Plant, "sowIndoorsWeeks" | "sowOutdoorsWeeks" | "transplantWeeks"> {
  return s.mode === "direct"
    ? { sowIndoorsWeeks: null, sowOutdoorsWeeks: s.sowWeeks, transplantWeeks: null }
    : { sowIndoorsWeeks: s.indoorsWeeks, sowOutdoorsWeeks: null, transplantWeeks: s.transplantWeeks };
}

/** Back from a stored plant to the form (older custom plants without timing read as direct at the frost date). */
export function sowingDraftOf(p: Pick<Plant, "sowIndoorsWeeks" | "sowOutdoorsWeeks" | "transplantWeeks">): SowingDraft {
  if (p.sowIndoorsWeeks !== null && p.sowIndoorsWeeks !== undefined) {
    // Catalogue plants may have both modes: keep the direct-sowing week for a switch to "direct".
    return { ...DEFAULT_SOWING, mode: "indoors", indoorsWeeks: p.sowIndoorsWeeks, transplantWeeks: p.transplantWeeks ?? 0, sowWeeks: p.sowOutdoorsWeeks ?? 0 };
  }
  return { ...DEFAULT_SOWING, mode: "direct", sowWeeks: p.sowOutdoorsWeeks ?? 0 };
}

/** Row spacing a plant gets unless set on its own: the plant spacing plus this. */
export const ROW_SPACING_EXTRA_CM = 10;

export function defaultRowSpacing(spacingCm: number): number {
  return spacingCm + ROW_SPACING_EXTRA_CM;
}

/** A stored row spacing that is not the default counts as set on purpose (e.g. corn 30 × 75). */
export function isCustomRowSpacing(spacingCm: number, rowSpacingCm: number): boolean {
  return rowSpacingCm !== defaultRowSpacing(spacingCm);
}

/** What the plant form edits: the shown name plus the stored fields it has inputs for. */
export type PlantFormValues = Pick<
  Plant,
  "category" | "icon" | "sunRequirement" | "waterNeed" | "spacingCm" | "rowSpacingCm"
  | "harvestDaysMin" | "harvestDaysMax" | "family" | "sowIndoorsWeeks" | "sowOutdoorsWeeks" | "transplantWeeks"
  | "multisow" | "multisowPerStation" | "multisowInRowCm" | "multisowBetweenRowsCm"
  | "sowDepthCm" | "plantDepthCm" | "seedViabilityYears" | "propagation"
  | "harvestEndsAtFrost" | "harvestContinuous" | "feeder" | "standingYears" | "firstHarvestYear"
> & { name: string };

const SOWING_KEYS = ["sowIndoorsWeeks", "sowOutdoorsWeeks", "transplantWeeks"] as const;
const SINGLE_KEYS = [
  "category", "icon", "sunRequirement", "waterNeed", "spacingCm", "rowSpacingCm", "harvestDaysMin", "harvestDaysMax", "family",
  "multisow", "multisowPerStation", "multisowInRowCm", "multisowBetweenRowsCm",
  "sowDepthCm", "plantDepthCm", "seedViabilityYears", "propagation", "harvestEndsAtFrost", "harvestContinuous", "feeder",
  "standingYears", "firstHarvestYear",
] as const;

type Sowing = Pick<Plant, (typeof SOWING_KEYS)[number]>;

/**
 * The sowing fields to store after editing `plant`: all three once the sowing was changed, none while it is
 * untouched (the form shows one mode, the plant may have both or neither). An old plant without any gets what was shown.
 */
export function sowingEdits(plant: Partial<Sowing>, initial: Sowing, edited: Sowing): Partial<Sowing> {
  const touched = SOWING_KEYS.some((key) => edited[key] !== initial[key]) || SOWING_KEYS.every((key) => plant[key] === undefined);
  return touched ? { sowIndoorsWeeks: edited.sowIndoorsWeeks, sowOutdoorsWeeks: edited.sowOutdoorsWeeks, transplantWeeks: edited.transplantWeeks } : {};
}

/**
 * A catalogue plant after editing: `base` plus only what the form changed. The
 * sowing counts as one group, because the form shows a single sowing mode while
 * many catalogue plants have both (untouched, all three catalogue values stay).
 * The name becomes `displayName` only when changed, so it stays translated otherwise.
 */
export function applyEdits(base: Plant, initial: PlantFormValues, edited: PlantFormValues): Plant {
  const out: Plant = { ...base };
  const target = out as unknown as Record<string, unknown>;
  for (const key of SINGLE_KEYS) {
    if (edited[key] !== initial[key]) target[key] = edited[key];
  }
  Object.assign(out, sowingEdits(base, initial, edited));
  if (edited.name !== initial.name) out.displayName = edited.name;
  return out;
}

/** Symbol a new custom plant starts with, by category, until the user picks one. */
/** Shown until the user picks a symbol: a sprout says "a plant", not "a carrot". */
export const NEUTRAL_ICON = "🌱";

export const CATEGORY_ICON: Record<PlantCategory, string> = {
  vegetable: "carrot",
  fruit: "strawberry",
  berry: "raspberry",
  herb: "basil",
  flower: "sunflower",
};

/**
 * What a copy of a plant takes over: everything except its id and name, with the
 * family made explicit (catalogue plants keep it in data/plantFamilies) and the
 * catalogue picture as symbol (a catalogue plant's own `icon` is an old emoji).
 */
export function copyBase(source: Plant): Omit<Plant, "id" | "displayName"> {
  const { id: _id, displayName: _name, ...rest } = source;
  // The copy is no longer on the built-in lists (propagation, bearing until the frost): it keeps the template's values as its own.
  return { ...rest, family: familyOf(source.id, source), icon: hasPlantSvg(source.id) ? source.id : source.icon, propagation: propagationKind(source), harvestContinuous: isContinuousCropper(source) };
}
