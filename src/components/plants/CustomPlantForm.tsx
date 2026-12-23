import { useRef, useState } from "react";
import { parseISO } from "date-fns";
import { useTranslation } from "react-i18next";
import { RotateCcw, Trash2 } from "lucide-react";
import { useStore } from "@/store";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useToast } from "@/components/ui/Toast";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { PLANT_SVG_IDS, hasPlantSvg } from "@/components/ui/PlantIcon";
import { useScrollFade } from "@/components/ui/useScrollFade";
import { usePlantName } from "@/hooks/usePlantName";
import { useBuiltinPlants, usePlants } from "@/hooks/usePlants";
import type { Feeder, Plant, PlantCategory, PropagationKind, SunRequirement, WaterNeed } from "@/types/plant";
import { copiedPartners } from "@/lib/partners";
import { DEFAULT_SOWING, NEUTRAL_ICON, applyEdits, copyBase, defaultRowSpacing, isCustomRowSpacing, sowingDraftOf, sowingEdits, sowingFields, type PlantFormValues, type SowingDraft } from "@/lib/customPlant";
import { familyNameKeys, familyOf, plantFamilyMap, type PlantFamily } from "@/data/plantFamilies";
import { feederOf } from "@/lib/feeder";
import { firstHarvestYearOf, standingOf, type Standing } from "@/lib/standing";
import { MAX_PER_STATION, MULTISOW_FALLBACK, multisowPreset, sowsInStations } from "@/lib/multisow";
import { Checkbox } from "@/components/ui/Checkbox";
import { endsAtFrost, isContinuousCropper } from "@/lib/season";
import { propagationKind } from "@/lib/seedViability";
import { plantDescription } from "@/lib/plantEdit";
import { useFormat } from "@/hooks/useFormat";
import { DEFAULT_VIABILITY_YEARS, depthOf, parseDepthInput, parseViabilityInput, validYears, viabilityYearsOf } from "@/lib/plantDepth";
import { dateFromWeeks, formatDayMonth, parseDayMonth, weeksFromDate } from "@/lib/sowDate";

// The icon of a custom plant is the id of a catalogue SVG, so custom plants look
// like the rest of the catalogue (PlantIconDisplay also still renders old emoji icons).
const ICONS = ["lettuce", "kale", "carrot", "potato", "onion", "garlic", "bean", "corn", "pumpkin", "cucumber", "tomato", "pepper", "strawberry", "basil", "sunflower"];
/** The neutral sprout leads the grid and is the visible default: 16 tiles, 4 × 4 / 8 × 2. */
const ICON_TILES = [NEUTRAL_ICON, ...ICONS];

interface Props {
  open: boolean;
  onClose: () => void;
  /** Set → edit this plant (custom, catalogue or edited catalogue plant); unset → create a new one. */
  plant?: Plant;
  /** Set → create a new plant as a copy of this one (never together with `plant`). */
  template?: Plant;
  onDeleted?: () => void;
  /** Called with the id of a newly created plant. */
  onCreated?: (id: string) => void;
}

/**
 * Category, sun, water and the sowing timing start unset (DESIGN_SYSTEM rule 9:
 * a wrong guess there is a silent data error); Save waits until they are chosen.
 */
interface Draft {
  name: string;
  category: PlantCategory | "";
  /** "" = not set: crop rotation treats the plant as "Sonstige". */
  family: PlantFamily | "";
  sowing: SowingDraft;
  /** Unset for a new plant: mode and its week selects have no default. */
  sowModeSet: boolean;
  sowTimingSet: { sow: boolean; indoors: boolean; transplant: boolean };
  icon: string;
  /** The user picked a symbol: changing the category no longer changes it. */
  iconTouched: boolean;
  sun: SunRequirement | "";
  water: WaterNeed | "";
  spacingCm: number;
  rowSpacingCm: number;
  /** Set by hand: no longer follows spacing + 10 cm. */
  rowSpacingCustom: boolean;
  harvestMin: number;
  harvestMax: number;
  /** Master data "sown in stations" and its preset (shown while on, kept while off). */
  multisow: boolean;
  multisowPerStation: number;
  multisowInRowCm: number;
  multisowBetweenRowsCm: number;
  /** Depths and viability as typed (decimal comma allowed); "" = no value. */
  sowDepth: string;
  plantDepth: string;
  viability: string;
  /** Viability that counts while the field is empty (catalogue/template value, else 3): its placeholder. */
  viabilityDefault: number;
  /** Nutrient demand; "" = follows the family. */
  feeder: Feeder | "";
  /** Standing time: "1" annual, "2"…"20" years, "permanent"; first harvest year as typed (only when not annual). */
  standing: string;
  firstHarvest: string;
  /** Harvest end: own days (winter-hardy), own days but the first frost at the latest, or bears until the frost. */
  harvestEnd: HarvestEnd;
  /** The plant's own continuous value: winter-hardy keeps it, so an unchanged form stores nothing. */
  continuousBase: boolean;
  propagation: PropagationKind;
  /** Per timing list: the typed date while "Eigenes Datum …" is chosen, else null. */
  customDates: Record<TimingKey, string | null>;
}

type HarvestEnd = "hardy" | "frost" | "continuous";
const HARVEST_END_KEYS: Record<HarvestEnd, string> = { hardy: "harvestEndHardy", frost: "harvestEndFrost", continuous: "harvestEndContinuous" };

function harvestEndOf(p: Plant): HarvestEnd {
  if (!endsAtFrost(p)) return "hardy";
  return isContinuousCropper(p) ? "continuous" : "frost";
}

function harvestEndFields(end: HarvestEnd, continuousBase: boolean): Pick<Plant, "harvestEndsAtFrost" | "harvestContinuous"> {
  return { harvestEndsAtFrost: end !== "hardy", harvestContinuous: end === "hardy" ? continuousBase : end === "continuous" };
}

type TimingKey = "sow" | "indoors" | "transplant";
/** Which sowing week each timing list edits, and the weeks it offers. */
const TIMING: Record<TimingKey, { field: "sowWeeks" | "indoorsWeeks" | "transplantWeeks"; from: number; to: number }> = {
  sow: { field: "sowWeeks", from: -8, to: 8 },
  indoors: { field: "indoorsWeeks", from: -12, to: -1 },
  transplant: { field: "transplantWeeks", from: -4, to: 6 },
};
const NO_CUSTOM_DATES: Record<TimingKey, string | null> = { sow: null, indoors: null, transplant: null };
const CUSTOM = "custom";

const EMPTY: Draft = {
  name: "", category: "", family: "", sowing: DEFAULT_SOWING, sowModeSet: false, sowTimingSet: { sow: false, indoors: false, transplant: false },
  icon: NEUTRAL_ICON, iconTouched: false, sun: "", water: "", spacingCm: 0, rowSpacingCm: 0, rowSpacingCustom: false, harvestMin: 0, harvestMax: 0, harvestEnd: "frost", continuousBase: false, standing: "1", firstHarvest: "1",
  multisow: false, multisowPerStation: MULTISOW_FALLBACK.perStation, multisowInRowCm: MULTISOW_FALLBACK.inRowCm, multisowBetweenRowsCm: MULTISOW_FALLBACK.betweenRowsCm,
  sowDepth: "", plantDepth: "", viability: "", viabilityDefault: DEFAULT_VIABILITY_YEARS, propagation: "seed", feeder: "",
  customDates: NO_CUSTOM_DATES,
};

const PROPAGATION_KINDS: readonly PropagationKind[] = ["seed", "tubers", "cloves", "other"];
const FEEDERS: readonly Feeder[] = ["heavy", "medium", "light", "improver", "none"];

/** Required for crop rotation; "Sonstige" is a deliberate choice for an unknown family, so it comes last. */
const FAMILIES: PlantFamily[] = [...(Object.keys(familyNameKeys) as PlantFamily[]).filter((f) => f !== "other"), "other"];

/** Weeks relative to the last frost, as the timing selects offer them. */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** A stored week outside its list opens as a typed date (frost + weeks). */
function customDatesOf(sowing: SowingDraft, frost: string): Record<TimingKey, string | null> {
  const out = { ...NO_CUSTOM_DATES };
  for (const key of Object.keys(TIMING) as TimingKey[]) {
    const { field, from, to } = TIMING[key];
    const weeks = sowing[field];
    if (weeks < from || weeks > to) out[key] = formatDayMonth(dateFromWeeks(weeks, frost));
  }
  return out;
}

function toDraft(p: Plant | undefined, num: (n: number) => string, frost: string): Draft {
  if (!p) return EMPTY;
  const text = (n: number | undefined) => (n === undefined ? "" : num(n));
  const sowing = sowingDraftOf(p);
  return {
    customDates: customDatesOf(sowing, frost),
    name: p.displayName ?? "", category: p.category, family: p.family ?? "", sowing: sowingDraftOf(p),
    sowModeSet: true, sowTimingSet: { sow: true, indoors: true, transplant: true }, icon: p.icon, iconTouched: true, sun: p.sunRequirement, water: p.waterNeed,
    spacingCm: p.spacingCm, rowSpacingCm: p.rowSpacingCm, rowSpacingCustom: isCustomRowSpacing(p.spacingCm, p.rowSpacingCm),
    harvestMin: p.harvestDaysMin, harvestMax: p.harvestDaysMax, harvestEnd: harvestEndOf(p), continuousBase: isContinuousCropper(p),
    ...multisowDraft(p),
    sowDepth: text(depthOf(p.sowDepthCm)), plantDepth: text(depthOf(p.plantDepthCm)),
    viability: validYears(p.seedViabilityYears) ? String(p.seedViabilityYears) : "",
    viabilityDefault: viabilityYearsOf({ ...p, seedViabilityYears: null }),
    propagation: propagationKind(p),
    feeder: p.feeder ?? "",
    standing: String(standingOf(p)), firstHarvest: String(firstHarvestYearOf(p)),
  };
}

/** The switch and the preset as the form shows them (missing values: the fallback). */
function multisowDraft(p: Plant): Pick<Draft, "multisow" | "multisowPerStation" | "multisowInRowCm" | "multisowBetweenRowsCm"> {
  const preset = multisowPreset(p);
  return { multisow: sowsInStations(p), multisowPerStation: preset.perStation, multisowInRowCm: preset.inRowCm, multisowBetweenRowsCm: preset.betweenRowsCm };
}

/** Plants per station as stored: 2 to 20 (1 would be a single plant). */
const clampPerStation = (n: number) => Math.min(MAX_PER_STATION, Math.max(2, Math.round(n) || 2));
/** A station spacing as stored: 1 to 500 cm, empty falls back. */
const clampStationCm = (n: number, fallback: number) => (n > 0 ? Math.min(500, Math.round(n)) : fallback);

/** The multisow fields as stored. */
function multisowFields(d: Draft): Pick<Plant, "multisow" | "multisowPerStation" | "multisowInRowCm" | "multisowBetweenRowsCm"> {
  return {
    multisow: d.multisow,
    multisowPerStation: clampPerStation(d.multisowPerStation),
    multisowInRowCm: clampStationCm(d.multisowInRowCm, MULTISOW_FALLBACK.inRowCm),
    multisowBetweenRowsCm: clampStationCm(d.multisowBetweenRowsCm, MULTISOW_FALLBACK.betweenRowsCm),
  };
}

/**
 * Viability as stored: what was typed for seed; for planting stock the field is hidden,
 * so the value the plant had (`initial`) stays and counts again when switched back to seed.
 */
function viabilityOf(d: Draft, initial: Draft): number | null {
  return parsed(parseViabilityInput(d.propagation === "seed" ? d.viability : initial.viability));
}

/** The draft as the stored fields it edits, for comparing what changed. */
function valuesOf(d: Draft, initial: Draft): PlantFormValues {
  return {
    name: d.name.trim(), category: d.category as Plant["category"], icon: d.icon,
    sunRequirement: d.sun as SunRequirement, waterNeed: d.water as WaterNeed,
    spacingCm: d.spacingCm, rowSpacingCm: d.rowSpacingCm, harvestDaysMin: d.harvestMin, harvestDaysMax: d.harvestMax,
    ...harvestEndFields(d.harvestEnd, d.continuousBase),
    family: d.family || undefined, ...sowingFields(d.sowing), ...multisowFields(d),
    sowDepthCm: parsed(parseDepthInput(d.sowDepth)), plantDepthCm: parsed(parseDepthInput(d.plantDepth)),
    seedViabilityYears: viabilityOf(d, initial), propagation: d.propagation, feeder: d.feeder || undefined,
    ...standingFields(d),
  };
}

/** The standing time as stored; the first harvest year (1–5) only for plants that stay over the winter. */
function standingFields(d: Draft): Pick<Plant, "standingYears" | "firstHarvestYear"> {
  const standingYears: Standing = d.standing === "permanent" ? "permanent" : Math.min(20, Math.max(1, Number(d.standing) || 1));
  // Never after the standing time (2 years, first harvest in year 5 would never be harvested).
  const latest = standingYears === "permanent" ? 5 : Math.min(5, standingYears);
  const firstHarvestYear = standingYears === 1 ? undefined : Math.min(latest, Math.max(1, Number(d.firstHarvest) || 1));
  return { standingYears, firstHarvestYear };
}

/** Standing times offered: annual, 2–10 years, a stored longer one, permanent. */
function standingChoices(current: string): string[] {
  const years = range(1, 10).map(String);
  const extra = current !== "permanent" && !years.includes(current) ? [current] : [];
  return [...years, ...extra, "permanent"];
}

/** Empty and invalid both store nothing ("invalid" blocks saving before it gets here). */
const parsed = (v: number | null | "invalid"): number | null => (v === "invalid" ? null : v);

/**
 * One dialog for creating and editing custom plants and for editing catalogue
 * plants. A catalogue plant is saved as a custom plant with the catalogue id
 * (usePlants prefers it), holding only what was changed on top of the catalogue.
 * Mount with a `key` per plant so the draft resets.
 */
export function CustomPlantForm({ open, onClose, plant, template, onDeleted, onCreated }: Props) {
  const { t, i18n } = useTranslation();
  const { toast, confirm } = useToast();
  const getPlantName = usePlantName();
  const { formatNumber } = useFormat();
  const num = (n: number) => formatNumber(n, { maximumFractionDigits: 1 });
  const { customPlants, addCustomPlant, updateCustomPlant, deleteCustomPlant, lastFrostDate } = useStore(
    useShallow((s) => ({ customPlants: s.customPlants, addCustomPlant: s.addCustomPlant, updateCustomPlant: s.updateCustomPlant, deleteCustomPlant: s.deleteCustomPlant, lastFrostDate: s.lastFrostDate })),
  );
  const allPlants = usePlants();
  const builtin = useBuiltinPlants().find((p) => p.id === plant?.id);
  // The stored edit of a catalogue plant, if there is one (what "reset" removes).
  const override = builtin ? customPlants.find((p) => p.id === builtin.id) : undefined;
  // A catalogue plant shows its translated name and its catalogue family.
  // A copy starts from the template under "<name> (copy)", with its family and picture; a custom
  // template without a family leaves the field empty (required, so the choice is made on purpose).
  const [initial] = useState<Draft>(() => {
    if (template) {
      return { ...toDraft(template, num, lastFrostDate), name: t("plants.copyName", { name: getPlantName(template.id) }), family: template.family ?? plantFamilyMap[template.id] ?? "", icon: copyBase(template).icon };
    }
    return builtin && plant ? { ...toDraft(plant, num, lastFrostDate), name: getPlantName(plant.id), family: familyOf(plant.id, plant) } : toDraft(plant, num, lastFrostDate);
  });
  const [draft, setDraft] = useState<Draft>(initial);
  // Multisowing is an advanced feature; a plant already sown in clumps shows it anyway.
  const advanced = useStore((s) => s.advancedFeatures);
  const showMultisow = advanced || initial.multisow;
  // All catalogue symbols, after a click; open from the start when the chosen one is not among the 16.
  const [allIcons, setAllIcons] = useState(() => hasPlantSvg(draft.icon) && !ICON_TILES.includes(draft.icon));
  // Sorted in the app language, like the plant list (47 names: cheap enough for every render).
  const collator = new Intl.Collator(i18n.resolvedLanguage ?? i18n.language);
  const allIconTiles = [NEUTRAL_ICON, ...[...PLANT_SVG_IDS].sort((a, b) => collator.compare(getPlantName(a), getPlantName(b)))];
  // An old emoji symbol (no SVG) stays the first tile. Collapsed, a chosen symbol outside the
  // 16 (old emoji or one from the full list) takes the sprout's place, so the choice stays visible.
  const oldEmoji = draft.icon !== NEUTRAL_ICON && !hasPlantSvg(draft.icon) ? draft.icon : undefined;
  const iconTiles = allIcons
    ? (oldEmoji ? [oldEmoji, ...allIconTiles] : allIconTiles)
    : (ICON_TILES.includes(draft.icon) ? ICON_TILES : [draft.icon, ...ICONS]);
  /** A catalogue symbol is named after its plant, an old emoji by itself; only the sprout is "Neutral". */
  const iconName = (ic: string) => (hasPlantSvg(ic) ? getPlantName(ic) : ic === NEUTRAL_ICON ? t("plants.form.iconNeutral") : ic);
  // Edge fade on the phone's scrolling symbol row (same as tab rows), so the cut tile reads as "more";
  // keyed on the toggle too, so collapsing scrolls the row back to the chosen symbol.
  const { ref: iconRowRef, fadeClass: iconFadeClass } = useScrollFade<HTMLDivElement>('[aria-checked="true"]', `${draft.icon}|${allIcons}`);
  // The copy's name is selected on the first focus only (the form is remounted per open).
  const nameSelected = useRef(false);
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const relLabel = (w: number) => (w === 0 ? t("plants.form.atFrost") : w < 0 ? t("plants.form.weeksBefore", { count: -w }) : t("plants.form.weeksAfter", { count: w }));
  const relOptions = (from: number, to: number) => range(from, to).map((w) => ({ value: String(w), label: relLabel(w) }));
  const patchSowing = (p: Partial<SowingDraft>) => setDraft((d) => ({ ...d, sowing: { ...d.sowing, ...p } }));

  const frostYear = parseISO(lastFrostDate).getFullYear();
  const customDateError = (key: TimingKey) => {
    const text = draft.customDates[key];
    return text !== null && text.trim() !== "" && !parseDayMonth(text, frostYear) ? t("plants.form.customDateError") : undefined;
  };
  const visibleTimings: TimingKey[] = !draft.sowModeSet ? [] : draft.sowing.mode === "direct" ? ["sow"] : ["indoors", "transplant"];
  const dateError = visibleTimings.some((k) => customDateError(k));

  /** One timing list with its "Eigenes Datum …" option and the date field under it. */
  const timingSelect = (key: TimingKey, label: string) => {
    const { field, from, to } = TIMING[key];
    const text = draft.customDates[key];
    const isSet = draft.sowTimingSet[key];
    const weeks = draft.sowing[field];
    const setTiming = (set: boolean, p: Partial<Draft> = {}) =>
      setDraft((d) => ({ ...d, ...p, sowTimingSet: { ...d.sowTimingSet, [key]: set } }));
    const setText = (value: string | null) => setDraft((d) => ({ ...d, customDates: { ...d.customDates, [key]: value } }));
    const error = customDateError(key);
    return (
      <div className="space-y-2">
        <Select
          label={label}
          value={text !== null ? CUSTOM : isSet ? String(weeks) : ""}
          placeholder={t("plants.form.timingChoose")}
          onChange={(e) => {
            if (e.target.value === CUSTOM) {
              setText(isSet ? formatDayMonth(dateFromWeeks(weeks, lastFrostDate)) : "");
              return;
            }
            setText(null);
            setTiming(true);
            patchSowing({ [field]: Number(e.target.value) });
          }}
          options={[...relOptions(from, to), { value: CUSTOM, label: t("plants.form.customDate") }]}
        />
        {text !== null && (
          <Input
            label={t("plants.form.customDateLabel")}
            inputMode="numeric"
            placeholder={t("common.examplePlaceholder", { value: "10.03." })}
            value={text}
            error={error}
            hint={!error && isSet ? t("plants.form.customDateHint", { weeks: relLabel(weeks), frost: formatDayMonth(parseISO(lastFrostDate)) }) : undefined}
            onChange={(e) => {
              const value = e.target.value;
              setText(value);
              const date = parseDayMonth(value, frostYear);
              setTiming(!!date);
              if (date) patchSowing({ [field]: weeksFromDate(date, lastFrostDate) });
            }}
          />
        )}
      </div>
    );
  };

  const name = draft.name.trim();
  // Only once both are filled: typing "ab" before "bis" is not an error yet.
  const harvestError = draft.harvestMin > 0 && draft.harvestMax > 0 && draft.harvestMax < draft.harvestMin ? t("plants.form.harvestError") : undefined;
  const timingSet = draft.sowModeSet && (draft.sowing.mode === "direct" ? draft.sowTimingSet.sow : draft.sowTimingSet.indoors && draft.sowTimingSet.transplant);
  const sowDepthError = parseDepthInput(draft.sowDepth) === "invalid" ? t("plants.form.depthError") : undefined;
  const plantDepthError = parseDepthInput(draft.plantDepth) === "invalid" ? t("plants.form.depthError") : undefined;
  // What "follows the family" means right now, shown in the empty choice.
  const familyFeeder = feederOf("", { family: draft.family || "other" });
  const familyFeederLabel = familyFeeder ? t(`planner.rotation.groups.${familyFeeder}`) : t("plants.form.feeders.none");
  const viabilityError = draft.propagation === "seed" && parseViabilityInput(draft.viability) === "invalid" ? t("plants.form.viabilityError") : undefined;
  const valid = name.length > 0 && !harvestError && !sowDepthError && !plantDepthError && !viabilityError && !dateError && draft.spacingCm > 0 && draft.rowSpacingCm > 0 && draft.harvestMin > 0
    && draft.category !== "" && draft.family !== "" && draft.sun !== "" && draft.water !== "" && timingSet;

  // Save stays disabled until every required field is set: name what is still open.
  const plain = (label: string) => label.replace(/\s*\(.*?\)/g, "");
  const missing = [
    !name && t("plants.customName"),
    !draft.category && t("plants.form.category"),
    !draft.family && t("plants.form.family"),
    !timingSet && t("plants.form.sowMode"),
    !(draft.harvestMin > 0) && t("plants.form.harvestMin"),
    !(draft.spacingCm > 0) && t("plants.form.spacingCm"),
    !(draft.rowSpacingCm > 0) && t("plants.form.rowSpacingCm"),
    !draft.sun && t("plants.details.sun"),
    !draft.water && t("plants.details.water"),
  ].filter((x): x is string => !!x).map(plain);

  const handleSave = () => {
    if (!valid || !draft.category || !draft.family || !draft.sun || !draft.water) return;
    const fields = {
      displayName: name,
      category: draft.category,
      icon: draft.icon,
      sunRequirement: draft.sun,
      waterNeed: draft.water,
      spacingCm: draft.spacingCm,
      rowSpacingCm: draft.rowSpacingCm,
      harvestDaysMin: draft.harvestMin,
      harvestDaysMax: draft.harvestMax,
      ...harvestEndFields(draft.harvestEnd, draft.continuousBase),
      family: draft.family,
      ...sowingFields(draft.sowing),
      // Hidden section: the plant's multisowing fields stay as they are (none added).
      ...(showMultisow ? multisowFields(draft) : {}),
      sowDepthCm: parsed(parseDepthInput(draft.sowDepth)),
      plantDepthCm: parsed(parseDepthInput(draft.plantDepth)),
      seedViabilityYears: viabilityOf(draft, initial),
      propagation: draft.propagation,
      feeder: draft.feeder || undefined,
      ...standingFields(draft),
    };
    if (builtin) {
      const base = override ?? { ...builtin, family: familyOf(builtin.id) };
      const edited = applyEdits(base, valuesOf(initial, initial), valuesOf(draft, initial));
      if (override) updateCustomPlant(builtin.id, edited);
      else addCustomPlant(edited);
      toast(t("plants.saved", { name }), "success");
    } else if (plant) {
      const { sowIndoorsWeeks: _i, sowOutdoorsWeeks: _o, transplantWeeks: _t, ...rest } = fields;
      updateCustomPlant(plant.id, { ...rest, ...sowingEdits(plant, sowingFields(initial.sowing), sowingFields(draft.sowing)) });
      toast(t("plants.saved", { name }), "success");
    } else {
      const id = `custom-${name.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;
      // A copy keeps what the form does not show (neighbours, nutrition, yield, storage,
      // seed saving) and, like a catalogue edit, every sowing value while the sowing is
      // untouched (the form shows one mode; many plants have both, berries neither).
      addCustomPlant(template
        ? { ...applyEdits({ ...copyBase(template), ...copiedPartners(template, allPlants), id, description: plantDescription(template, t) || undefined } as Plant, valuesOf(initial, initial), valuesOf(draft, initial)), displayName: name }
        : { id, ...fields, companions: [], antagonists: [], color: "#6b7280" });
      toast(t("plants.added", { name }), "success");
      onCreated?.(id);
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!plant) return;
    const label = plant.displayName ?? plant.id;
    if (!(await confirm(t("plants.deleteConfirm", { name: label }), { confirmLabel: t("common.delete") }))) return;
    deleteCustomPlant(plant.id);
    onClose();
    onDeleted?.();
    toast(t("plants.deleted", { name: label }), "success", {
      action: { label: t("common.undo"), onClick: () => addCustomPlant(plant) },
    });
  };

  const handleReset = async () => {
    if (!override) return;
    const label = getPlantName(override.id);
    if (!(await confirm(t("plants.resetConfirm", { name: label }), { confirmLabel: t("plants.resetCatalog") }))) return;
    deleteCustomPlant(override.id);
    // The plant stays in the catalogue: the detail view stays open (no onDeleted).
    onClose();
    toast(t("plants.resetDone", { name: label }), "success", {
      // Saved again in the meantime: replace that edit instead of adding a second entry with the same id.
      action: {
        label: t("common.undo"),
        onClick: () => {
          deleteCustomPlant(override.id);
          addCustomPlant(override);
        },
      },
    });
  };

  const hasLeftAction = builtin ? !!override : !!plant;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={builtin ? t("plants.editPlant") : plant ? t("plants.editCustom") : template ? t("plants.copyPlant") : t("plants.addCustom")}
      footer={
        <>
          {override && (
            <Button variant="danger-ghost" className="mr-auto" onClick={() => void handleReset()}>
              <RotateCcw size={16} aria-hidden="true" />
              {t("plants.resetCatalog")}
            </Button>
          )}
          {plant && !builtin && (
            <Button variant="danger-ghost" className="mr-auto" onClick={() => void handleDelete()}>
              <Trash2 size={16} aria-hidden="true" />
              {t("common.delete")}
            </Button>
          )}
          {!valid && missing.length > 0 && (
            <p className={`min-w-0 basis-full text-xs text-gray-500 sm:basis-0 sm:flex-1 dark:text-gray-400 ${hasLeftAction ? "" : "mr-auto"}`}>
              {/* Names only when few are left; a fresh form gets a count, so the line stays short. */}
              {missing.length > 3 ? t("common.stillMissingCount", { count: missing.length }) : t("common.stillMissing", { fields: missing.join(", ") })}
            </p>
          )}
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSave} disabled={!valid}>{t("common.save")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input label={t("plants.customName")} value={draft.name} onChange={(e) => patch({ name: e.target.value })} placeholder={t("plants.form.namePlaceholder")} autoFocus
          onFocus={template ? (e) => {
            // Select the copied name once; later focuses keep the caret where the user put it.
            if (nameSelected.current) return;
            nameSelected.current = true;
            e.currentTarget.select();
          } : undefined} />
        {/* Symbol right after the name: it is identity, not a detail. Catalogue
            plants always show their own picture (PlantIconDisplay), so they get no choice. */}
        {!builtin && <div>
          {/* The chosen symbol is named next to the label; the neutral sprout is the visible default. */}
          <span id="custom-plant-icon-label" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("plants.customIcon")}
            <span className="font-normal text-gray-600 dark:text-gray-400">: {iconName(draft.icon)}</span>
          </span>
          {/* Phones: one scrolling row, so the required fields stay above the fold; wider: 8 × 2.
              Opened to all symbols, a wrapping grid (6 / 8 columns). */}
          <div
            ref={iconRowRef}
            className={allIcons
              ? "grid grid-cols-6 gap-1.5 sm:grid-cols-8 sm:gap-2"
              : `-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-8 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0 ${iconFadeClass}`}
            id="custom-plant-icons"
            role="radiogroup"
            aria-labelledby="custom-plant-icon-label"
          >
            {iconTiles.map((ic) => (
              <button
                key={ic}
                type="button"
                role="radio"
                onClick={() => patch({ icon: ic, iconTouched: true })}
                aria-label={iconName(ic)}
                title={iconName(ic)}
                aria-checked={draft.icon === ic}
                className={`flex h-11 shrink-0 items-center justify-center rounded-lg border sm:w-auto ${allIcons ? "w-auto" : "w-11"} ${
                  draft.icon === ic
                    ? "border-garden-500 bg-garden-50 ring-1 ring-garden-500 dark:bg-garden-500/15"
                    : "border-gray-200 hover:bg-gray-100 dark:border-white/10 dark:hover:bg-white/10"
                }`}
              >
                <PlantIconDisplay plantId={ic} emoji={ic} size={28} />
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="mt-1" aria-expanded={allIcons} aria-controls="custom-plant-icons" onClick={() => setAllIcons((v) => !v)}>
            {allIcons ? t("plants.form.iconsFewer") : t("plants.form.iconsAll")}
          </Button>
        </div>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("plants.form.category")}
            value={draft.category}
            placeholder={t("plants.form.categoryChoose")}
            onChange={(e) => {
              const category = e.target.value as PlantCategory;
              patch({ category });
            }}
            options={(["vegetable", "fruit", "berry", "herb", "flower"] as const).map((c) => ({ value: c, label: t(`plants.category.${c}`) }))}
          />
          <Select
            label={t("plants.form.family")}
            value={draft.family}
            placeholder={t("plants.form.familyUnknown")}
            onChange={(e) => patch({ family: e.target.value as PlantFamily | "" })}
            options={FAMILIES.map((f) => ({ value: f, label: t(`planner.families.${f}`) }))}
          />
          <Select
            label={t("plants.form.feeder")}
            value={draft.feeder}
            placeholder={t("plants.form.feederFromFamily", { feeder: familyFeederLabel })}
            onChange={(e) => patch({ feeder: e.target.value as Feeder | "" })}
            options={FEEDERS.map((f) => ({ value: f, label: t(`plants.form.feeders.${f}`) }))}
          />
        </div>
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.form.sowMode")}</p>
            <SegmentedControl
              fullWidth
              label={t("plants.form.sowMode")}
              value={draft.sowModeSet ? draft.sowing.mode : ""}
              onChange={(mode) => { if (mode) { patch({ sowModeSet: true }); patchSowing({ mode }); } }}
              options={[{ value: "direct", label: t("plants.form.sowDirect") }, { value: "indoors", label: t("plants.form.sowIndoors") }]}
            />
          </div>
          {!draft.sowModeSet ? null : draft.sowing.mode === "direct" ? (
            timingSelect("sow", t("plants.form.sowWhen"))
          ) : (
            <div className="grid grid-cols-2 items-start gap-4">
              {timingSelect("indoors", t("plants.form.indoorsWhen"))}
              {timingSelect("transplant", t("plants.form.transplantWhen"))}
            </div>
          )}
        </div>
        {/* Depths, propagation and seed viability: an empty viability falls back to the catalogue (or 3 years); planting stock has none. */}
        <div className="grid gap-4">
          <div className="grid grid-cols-2 items-start gap-4">
            <Input
              label={t("plants.form.sowDepthCm")}
              optional
              inputMode="decimal"
              placeholder={t("common.examplePlaceholder", { value: num(1) })}
              value={draft.sowDepth}
              error={sowDepthError}
              hint={sowDepthError ? undefined : t("plants.form.sowDepthHint")}
              onChange={(e) => patch({ sowDepth: e.target.value })}
            />
            <Input
              label={t("plants.form.plantDepthCm")}
              optional
              inputMode="decimal"
              placeholder={t("common.examplePlaceholder", { value: num(5) })}
              value={draft.plantDepth}
              error={plantDepthError}
              onChange={(e) => patch({ plantDepth: e.target.value })}
            />
          </div>
          <Select
            label={t("plants.form.propagation")}
            value={draft.propagation}
            onChange={(e) => patch({ propagation: e.target.value as PropagationKind })}
            options={PROPAGATION_KINDS.map((k) => ({ value: k, label: t(`plants.form.propagationKinds.${k}`) }))}
          />
          {draft.propagation === "seed" && <Input
            label={t("plants.form.viabilityYears")}
            optional
            inputMode="numeric"
            placeholder={String(draft.viabilityDefault)}
            value={draft.viability}
            error={viabilityError}
            hint={viabilityError ? undefined : t("plants.form.viabilityHint")}
            onChange={(e) => patch({ viability: e.target.value.replace(/\s/g, "") })}
          />}
        </div>
        {/* The two harvest days form a pair with their shared hint; spacing and row
            spacing are the second pair. */}
        <div className="grid gap-4">
          <div>
            <div className="grid grid-cols-2 items-end gap-4">
              <Input
                label={t("plants.form.harvestMin")}
                inputMode="numeric"
                placeholder={t("common.examplePlaceholder", { value: 60 })}
                value={String(draft.harvestMin || "")}
                onChange={(e) => patch({ harvestMin: Number(e.target.value.replace(/\D/g, "")) })}
              />
              <Input
                label={t("plants.form.harvestMax")}
                inputMode="numeric"
                placeholder={t("common.examplePlaceholder", { value: 90 })}
                value={String(draft.harvestMax || "")}
                error={harvestError}
                onChange={(e) => patch({ harvestMax: Number(e.target.value.replace(/\D/g, "")) })}
              />
            </div>
            {!harvestError && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t(draft.sowing.mode === "indoors" ? "plants.form.daysAfterTransplant" : "plants.form.daysAfterSowing")}</p>}
            {/* Harvest end: frost hardiness at harvest, and whether it bears until the first frost. */}
            <Select
              wrapperClassName="mt-3"
              label={t("plants.form.harvestEnd")}
              value={draft.harvestEnd}
              onChange={(e) => patch({ harvestEnd: e.target.value as HarvestEnd })}
              options={(Object.keys(HARVEST_END_KEYS) as HarvestEnd[]).map((end) => ({ value: end, label: t(`plants.form.${HARVEST_END_KEYS[end]}`) }))}
            />
            {/* Standing time: how long a planting stays on its spot (Standzeit), and when it is first harvested. */}
            <div className="mt-3 grid grid-cols-2 items-start gap-4">
              <Select
                label={t("plants.form.standing")}
                value={draft.standing}
                onChange={(e) => patch({ standing: e.target.value })}
                options={standingChoices(draft.standing).map((v) => ({
                  value: v,
                  label: v === "permanent" ? t("plants.form.standingPermanent") : v === "1" ? t("plants.form.standingAnnual") : t("plants.form.standingYears", { count: Number(v) }),
                }))}
              />
              {draft.standing !== "1" && (
                <Input
                  label={t("plants.form.firstHarvestYear")}
                  inputMode="numeric"
                  hint={t("plants.form.firstHarvestYearHint")}
                  value={draft.firstHarvest}
                  onChange={(e) => patch({ firstHarvest: e.target.value.replace(/\D/g, "").slice(0, 1) })}
                />
              )}
            </div>
          </div>
          {/* Row spacing follows spacing + 10 cm until set by hand; the link couples it again. */}
          <div className="grid grid-cols-2 items-start gap-4">
            <Input
              label={t("plants.form.spacingCm")}
              inputMode="numeric"
              placeholder={t("common.examplePlaceholder", { value: 30 })}
              value={String(draft.spacingCm || "")}
              onChange={(e) => {
                const spacingCm = Number(e.target.value.replace(/\D/g, ""));
                patch(draft.rowSpacingCustom ? { spacingCm } : { spacingCm, rowSpacingCm: spacingCm > 0 ? defaultRowSpacing(spacingCm) : 0 });
              }}
            />
            <div>
              <Input
                label={t("plants.form.rowSpacingCm")}
                inputMode="numeric"
                placeholder={t("common.examplePlaceholder", { value: 40 })}
                value={String(draft.rowSpacingCm || "")}
                onChange={(e) => patch({ rowSpacingCm: Number(e.target.value.replace(/\D/g, "")), rowSpacingCustom: true })}
              />
              {draft.rowSpacingCustom && draft.spacingCm > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 -ml-3"
                  aria-label={t("plants.form.rowSpacingDefaultAria")}
                  onClick={() => patch({ rowSpacingCm: defaultRowSpacing(draft.spacingCm), rowSpacingCustom: false })}
                >
                  {t("plants.form.rowSpacingDefault")}
                </Button>
              )}
            </div>
          </div>
        </div>
        {/* Multisowing (master data): off by default; on, the plant is placed as a station with this preset. */}
        {showMultisow && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.form.multisow")}</legend>
            <Checkbox
              label={t("plants.form.multisowOn")}
              checked={draft.multisow}
              onChange={(e) => patch({ multisow: e.target.checked })}
            />
            {draft.multisow && (
              <div className="mt-2 grid grid-cols-3 items-end gap-3">
                <Input
                  label={t("plants.form.multisowPerStation")}
                  inputMode="numeric"
                  value={String(draft.multisowPerStation || "")}
                  onChange={(e) => patch({ multisowPerStation: Number(e.target.value.replace(/\D/g, "")) })}
                  onBlur={() => patch({ multisowPerStation: clampPerStation(draft.multisowPerStation) })}
                />
                <Input
                  label={t("plants.form.multisowInRowCm")}
                  inputMode="numeric"
                  value={String(draft.multisowInRowCm || "")}
                  onChange={(e) => patch({ multisowInRowCm: Number(e.target.value.replace(/\D/g, "")) })}
                  onBlur={() => patch({ multisowInRowCm: clampStationCm(draft.multisowInRowCm, initial.multisowInRowCm) })}
                />
                <Input
                  label={t("plants.form.multisowBetweenRowsCm")}
                  inputMode="numeric"
                  value={String(draft.multisowBetweenRowsCm || "")}
                  onChange={(e) => patch({ multisowBetweenRowsCm: Number(e.target.value.replace(/\D/g, "")) })}
                  onBlur={() => patch({ multisowBetweenRowsCm: clampStationCm(draft.multisowBetweenRowsCm, initial.multisowBetweenRowsCm) })}
                />
              </div>
            )}
          </fieldset>
        )}

        <div>
          <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.details.sun")}</p>
          <SegmentedControl
            fullWidth
            label={t("plants.details.sun")}
            value={draft.sun}
            onChange={(sun) => patch({ sun })}
            options={(["full", "partial", "shade"] as const).map((s) => ({ value: s, label: t(`plants.sun.${s}`) }))}
          />
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.details.water")}</p>
          <SegmentedControl
            fullWidth
            label={t("plants.details.water")}
            value={draft.water}
            onChange={(water) => patch({ water })}
            options={(["low", "medium", "high"] as const).map((w) => ({ value: w, label: t(`plants.water.${w}`) }))}
          />
        </div>


      </div>
    </Modal>
  );
}
