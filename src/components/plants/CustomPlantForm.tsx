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
import { useScrollFade } from "@/components/ui/useScrollFade";
import { usePlantName } from "@/hooks/usePlantName";
import type { Plant, PlantCategory } from "@/types/plant";
import { DEFAULT_SOWING, NEUTRAL_ICON, sowingDraftOf, sowingFields, type SowingDraft } from "@/lib/customPlant";
import { ROW_SPACING_EXTRA_CM, rowSpacingOverride } from "@/lib/catalogEdit";
import { familiesForCategory, type PlantFamily } from "@/data/plantFamilies";
import { PlantGrowthFields, harvestOrderWrong, rowSpacingWrong, type GrowthDraft } from "./PlantGrowthFields";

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
interface Draft extends GrowthDraft {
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
}

const EMPTY: Draft = {
  name: "", category: "", family: "", sowing: DEFAULT_SOWING, sowModeSet: false, sowTimingSet: { sow: false, indoors: false, transplant: false },
  icon: NEUTRAL_ICON, iconTouched: false, sun: "", water: "", spacingCm: 0, rowSpacingCm: null, harvestMin: 0, harvestMax: 0,
};

/** Weeks relative to the last frost, as the timing selects offer them. */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function toDraft(p?: Plant): Draft {
  if (!p) return EMPTY;
  return {
    name: p.displayName ?? "", category: p.category, family: p.family ?? "", sowing: sowingDraftOf(p),
    sowModeSet: true, sowTimingSet: { sow: true, indoors: true, transplant: true }, icon: p.icon, iconTouched: true, sun: p.sunRequirement, water: p.waterNeed,
    spacingCm: p.spacingCm, rowSpacingCm: rowSpacingOverride(p), harvestMin: p.harvestDaysMin || 0, harvestMax: p.harvestDaysMax || 0,
  };
}

/** One dialog for creating and editing a custom plant. Mount with a `key` per plant so the draft resets. */
export function CustomPlantForm({ open, onClose, plant, onDeleted }: Props) {
  const { t } = useTranslation();
  const { toast, confirm } = useToast();
  const getPlantName = usePlantName();
  const { addCustomPlant, updateCustomPlant, deleteCustomPlant } = useStore(
    useShallow((s) => ({ addCustomPlant: s.addCustomPlant, updateCustomPlant: s.updateCustomPlant, deleteCustomPlant: s.deleteCustomPlant })),
  );
  const [draft, setDraft] = useState<Draft>(() => toDraft(plant));
  // Edge fade on the phone's scrolling symbol row (same as tab rows), so the cut tile reads as "more".
  const { ref: iconRowRef, fadeClass: iconFadeClass } = useScrollFade<HTMLDivElement>('[aria-checked="true"]', draft.icon);
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const relLabel = (w: number) => (w === 0 ? t("plants.form.atFrost") : w < 0 ? t("plants.form.weeksBefore", { count: -w }) : t("plants.form.weeksAfter", { count: w }));
  const relOptions = (from: number, to: number) => range(from, to).map((w) => ({ value: String(w), label: relLabel(w) }));
  const patchSowing = (p: Partial<SowingDraft>) => setDraft((d) => ({ ...d, sowing: { ...d.sowing, ...p } }));

  const name = draft.name.trim();
  const families = familiesForCategory(draft.category);
  const timingSet = draft.sowModeSet && (draft.sowing.mode === "direct" ? draft.sowTimingSet.sow : draft.sowTimingSet.indoors && draft.sowTimingSet.transplant);
  const valid = name.length > 0 && !harvestOrderWrong(draft) && !rowSpacingWrong(draft) && draft.spacingCm > 0
    && draft.category !== "" && draft.sun !== "" && draft.water !== "" && timingSet;

  // Save stays disabled until every required field is set: name what is still open.
  const plain = (label: string) => label.replace(/\s*\(.*?\)/g, "");
  const missing = [
    !name && t("plants.customName"),
    !draft.category && t("plants.form.category"),
    !timingSet && t("plants.form.sowMode"),
    !(draft.spacingCm > 0) && t("plants.form.spacing"),
    !draft.sun && t("plants.details.sun"),
    !draft.water && t("plants.details.water"),
  ].filter((x): x is string => !!x).map(plain);

  const handleSave = () => {
    if (!valid || !draft.category || !draft.sun || !draft.water) return;
    const fields = {
      displayName: name,
      category: draft.category,
      icon: draft.icon,
      sunRequirement: draft.sun,
      waterNeed: draft.water,
      spacingCm: draft.spacingCm,
      rowSpacingCm: draft.rowSpacingCm ?? draft.spacingCm + ROW_SPACING_EXTRA_CM,
      harvestDaysMin: draft.harvestMin,
      harvestDaysMax: draft.harvestMax,
      family: draft.family || undefined,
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
            <span className="font-normal text-gray-600 dark:text-gray-400">: {ICONS.includes(draft.icon) ? getPlantName(draft.icon) : t("plants.form.iconNeutral")}</span>
          </span>
          {/* Phones: one scrolling row, so the required fields stay above the fold; wider: 8 × 2. An old emoji icon of an edited plant replaces the sprout tile. */}
          <div ref={iconRowRef} className={`-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-8 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0 ${iconFadeClass}`} role="radiogroup" aria-labelledby="custom-plant-icon-label">
            {(ICON_TILES.includes(draft.icon) ? ICON_TILES : [draft.icon, ...ICONS]).map((ic) => (
              <button
                key={ic}
                type="button"
                role="radio"
                onClick={() => patch({ icon: ic, iconTouched: true })}
                aria-label={ICONS.includes(ic) ? getPlantName(ic) : t("plants.form.iconNeutral")}
                title={ICONS.includes(ic) ? getPlantName(ic) : t("plants.form.iconNeutral")}
                aria-checked={draft.icon === ic}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border sm:w-auto ${
                  draft.icon === ic
                    ? "border-garden-500 bg-garden-50 ring-1 ring-garden-500 dark:bg-garden-500/15"
                    : "border-gray-200 hover:bg-gray-100 dark:border-white/10 dark:hover:bg-white/10"
                }`}
              >
                <PlantIconDisplay plantId={ic} emoji={ic} size={28} />
              </button>
            ))}
          </div>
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
            optional
            value={draft.family}
            placeholder={t("plants.form.familyUnknown")}
            onChange={(e) => patch({ family: e.target.value as PlantFamily | "" })}
          >
            {families.typical.length > 0 ? (
              <>
                <optgroup label={t("plants.form.familyTypical")}>
                  {families.typical.map((f) => <option key={f} value={f}>{t(`planner.families.${f}`)}</option>)}
                </optgroup>
                <optgroup label={t("plants.form.familyOther")}>
                  {families.other.map((f) => <option key={f} value={f}>{t(`planner.families.${f}`)}</option>)}
                </optgroup>
              </>
            ) : (
              families.other.map((f) => <option key={f} value={f}>{t(`planner.families.${f}`)}</option>)
            )}
          </Select>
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
        <PlantGrowthFields draft={draft} onChange={patch} rowSpacingOptional />
      </div>
    </Modal>
  );
}
