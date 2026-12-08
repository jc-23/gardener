import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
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
import type { Plant, PlantCategory, SunRequirement, WaterNeed } from "@/types/plant";
import { DEFAULT_SOWING, NEUTRAL_ICON, sowingDraftOf, sowingFields, type SowingDraft } from "@/lib/customPlant";
import { familyNameKeys, type PlantFamily } from "@/data/plantFamilies";

// The icon of a custom plant is the id of a catalogue SVG, so custom plants look
// like the rest of the catalogue (PlantIconDisplay also still renders old emoji icons).
const ICONS = ["lettuce", "kale", "carrot", "potato", "onion", "garlic", "bean", "corn", "pumpkin", "cucumber", "tomato", "pepper", "strawberry", "basil", "sunflower"];
/** The neutral sprout leads the grid and is the visible default: 16 tiles, 4 × 4 / 8 × 2. */
const ICON_TILES = [NEUTRAL_ICON, ...ICONS];

interface Props {
  open: boolean;
  onClose: () => void;
  /** Set → edit this custom plant; unset → create a new one. */
  plant?: Plant;
  onDeleted?: () => void;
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
  harvestMin: number;
  harvestMax: number;
}

const EMPTY: Draft = {
  name: "", category: "", family: "", sowing: DEFAULT_SOWING, sowModeSet: false, sowTimingSet: { sow: false, indoors: false, transplant: false },
  icon: NEUTRAL_ICON, iconTouched: false, sun: "", water: "", spacingCm: 0, harvestMin: 0, harvestMax: 0,
};

/** Required for crop rotation; "Sonstige" is a deliberate choice for an unknown family, so it comes last. */
const FAMILIES: PlantFamily[] = [...(Object.keys(familyNameKeys) as PlantFamily[]).filter((f) => f !== "other"), "other"];

/** Weeks relative to the last frost, as the timing selects offer them. */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function toDraft(p?: Plant): Draft {
  if (!p) return EMPTY;
  return {
    name: p.displayName ?? "", category: p.category, family: p.family ?? "", sowing: sowingDraftOf(p),
    sowModeSet: true, sowTimingSet: { sow: true, indoors: true, transplant: true }, icon: p.icon, iconTouched: true, sun: p.sunRequirement, water: p.waterNeed,
    spacingCm: p.spacingCm, harvestMin: p.harvestDaysMin, harvestMax: p.harvestDaysMax,
  };
}

/** One dialog for creating and editing a custom plant. Mount with a `key` per plant so the draft resets. */
export function CustomPlantForm({ open, onClose, plant, onDeleted }: Props) {
  const { t, i18n } = useTranslation();
  const { toast, confirm } = useToast();
  const getPlantName = usePlantName();
  const { addCustomPlant, updateCustomPlant, deleteCustomPlant } = useStore(
    useShallow((s) => ({ addCustomPlant: s.addCustomPlant, updateCustomPlant: s.updateCustomPlant, deleteCustomPlant: s.deleteCustomPlant })),
  );
  const [draft, setDraft] = useState<Draft>(() => toDraft(plant));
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
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const relLabel = (w: number) => (w === 0 ? t("plants.form.atFrost") : w < 0 ? t("plants.form.weeksBefore", { count: -w }) : t("plants.form.weeksAfter", { count: w }));
  const relOptions = (from: number, to: number) => range(from, to).map((w) => ({ value: String(w), label: relLabel(w) }));
  const patchSowing = (p: Partial<SowingDraft>) => setDraft((d) => ({ ...d, sowing: { ...d.sowing, ...p } }));

  const name = draft.name.trim();
  // Only once both are filled: typing "ab" before "bis" is not an error yet.
  const harvestError = draft.harvestMin > 0 && draft.harvestMax > 0 && draft.harvestMax < draft.harvestMin ? t("plants.form.harvestError") : undefined;
  const timingSet = draft.sowModeSet && (draft.sowing.mode === "direct" ? draft.sowTimingSet.sow : draft.sowTimingSet.indoors && draft.sowTimingSet.transplant);
  const valid = name.length > 0 && !harvestError && draft.spacingCm > 0 && draft.harvestMin > 0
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
      rowSpacingCm: draft.spacingCm + 10,
      harvestDaysMin: draft.harvestMin,
      harvestDaysMax: draft.harvestMax,
      family: draft.family,
      ...sowingFields(draft.sowing),
    };
    if (plant) {
      updateCustomPlant(plant.id, fields);
      toast(t("plants.saved", { name }), "success");
    } else {
      const id = `custom-${name.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;
      addCustomPlant({
        id, ...fields,
        companions: [], antagonists: [], color: "#6b7280",
      });
      toast(t("plants.added", { name }), "success");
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={plant ? t("plants.editCustom") : t("plants.addCustom")}
      footer={
        <>
          {plant && (
            <Button variant="danger-ghost" className="mr-auto" onClick={() => void handleDelete()}>
              <Trash2 size={16} aria-hidden="true" />
              {t("common.delete")}
            </Button>
          )}
          {!valid && missing.length > 0 && (
            <p className={`min-w-0 basis-full text-xs text-gray-500 sm:basis-0 sm:flex-1 dark:text-gray-400 ${plant ? "" : "mr-auto"}`}>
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
        <Input label={t("plants.customName")} value={draft.name} onChange={(e) => patch({ name: e.target.value })} placeholder={t("plants.form.namePlaceholder")} autoFocus />
        {/* Symbol right after the name: it is identity, not a detail. */}
        <div>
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
        </div>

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
            <Select
              label={t("plants.form.sowWhen")}
              value={draft.sowTimingSet.sow ? String(draft.sowing.sowWeeks) : ""}
              placeholder={t("plants.form.timingChoose")}
              onChange={(e) => { patch({ sowTimingSet: { ...draft.sowTimingSet, sow: true } }); patchSowing({ sowWeeks: Number(e.target.value) }); }}
              options={relOptions(-8, 8)}
            />
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Select
                label={t("plants.form.indoorsWhen")}
                value={draft.sowTimingSet.indoors ? String(draft.sowing.indoorsWeeks) : ""}
                placeholder={t("plants.form.timingChoose")}
                onChange={(e) => { patch({ sowTimingSet: { ...draft.sowTimingSet, indoors: true } }); patchSowing({ indoorsWeeks: Number(e.target.value) }); }}
                options={relOptions(-12, -1)}
              />
              <Select
                label={t("plants.form.transplantWhen")}
                value={draft.sowTimingSet.transplant ? String(draft.sowing.transplantWeeks) : ""}
                placeholder={t("plants.form.timingChoose")}
                onChange={(e) => { patch({ sowTimingSet: { ...draft.sowTimingSet, transplant: true } }); patchSowing({ transplantWeeks: Number(e.target.value) }); }}
                options={relOptions(-4, 6)}
              />
            </div>
          )}
        </div>
        {/* The two harvest days form a pair with their shared hint; the spacing is a
            separate figure on its own full row (a half row left an empty column). */}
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
            {!harvestError && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t("plants.form.daysAfterSowing")}</p>}
          </div>
          <Input
            label={t("plants.form.spacingCm")}
            inputMode="numeric"
            placeholder={t("common.examplePlaceholder", { value: 30 })}
            value={String(draft.spacingCm || "")}
            onChange={(e) => patch({ spacingCm: Number(e.target.value.replace(/\D/g, "")) })}
          />
        </div>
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
