import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { editCatalogPlant } from "@/lib/catalogEdit";
import { catalogPlant } from "@/lib/plantCatalog";
import { harvestTiming, isHarvested } from "@/lib/season";
import type { Plant } from "@/types/plant";
import { PlantGrowthFields, harvestOrderWrong, rowSpacingWrong, type GrowthDraft } from "./PlantGrowthFields";

type Timing = "sowIndoorsWeeks" | "sowOutdoorsWeeks" | "transplantWeeks";

/** The three dates with the weeks they offer, as in the dialog for custom plants. */
const TIMINGS: { key: Timing; label: string; from: number; to: number }[] = [
  { key: "sowIndoorsWeeks", label: "plants.form.indoorsWhen", from: -12, to: -1 },
  { key: "sowOutdoorsWeeks", label: "plants.details.sowOutdoors", from: -8, to: 8 },
  { key: "transplantWeeks", label: "plants.form.transplantWhen", from: -4, to: 6 },
];

type Draft = GrowthDraft & Record<Timing, number | null> & { name: string };

interface Props {
  open: boolean;
  onClose: () => void;
  /** A catalog plant as the app uses it now (with the user's edits, if any). */
  plant: Plant;
}

/**
 * Edits a catalog plant. The result is stored as a custom plant with the same
 * id, which overrides the catalog. Symbol, category and family belong to the id
 * and are not offered. Unlike a custom plant it can be sown both ways, or only
 * be planted, so each date has its own select. Mount with a `key` per opening.
 */
export function CatalogPlantForm({ open, onClose, plant }: Props) {
  const { t } = useTranslation();
  const { toast, confirm } = useToast();
  const { customPlants, unitSystem, addCustomPlant, updateCustomPlant, deleteCustomPlant } = useStore(
    useShallow((s) => ({ customPlants: s.customPlants, unitSystem: s.unitSystem, addCustomPlant: s.addCustomPlant, updateCustomPlant: s.updateCustomPlant, deleteCustomPlant: s.deleteCustomPlant })),
  );
  const catalogName = t(`plants.catalog.${plant.id}.name`);
  const [draft, setDraft] = useState<Draft>(() => ({
    name: plant.displayName ?? catalogName,
    sowIndoorsWeeks: plant.sowIndoorsWeeks, sowOutdoorsWeeks: plant.sowOutdoorsWeeks, transplantWeeks: plant.transplantWeeks,
    harvestMin: plant.harvestDaysMin || 0, harvestMax: plant.harvestDaysMax || 0,
    spacingCm: plant.spacingCm, rowSpacingCm: plant.rowSpacingCm, sun: plant.sunRequirement, water: plant.waterNeed,
  }));
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const edited = customPlants.some((p) => p.id === plant.id);
  const harvest = isHarvested(plant);
  // A catalog plant with a harvest window keeps one: clearing the days would drop it everywhere.
  const harvestRequired = harvest && harvestTiming(catalogPlant(plant.id) ?? plant) !== null;

  const weekLabel = (w: number) => (w === 0 ? t("plants.form.atFrost") : w < 0 ? t("plants.form.weeksBefore", { count: -w }) : t("plants.form.weeksAfter", { count: w }));
  const weekOptions = (from: number, to: number, stored: number | null) => {
    const weeks = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    // An imported value outside the usual range stays selectable.
    if (stored !== null && !weeks.includes(stored)) weeks.push(stored);
    return weeks.sort((a, b) => a - b).map((w) => ({ value: String(w), label: weekLabel(w) }));
  };

  const name = draft.name.trim();
  const missing = [
    !name && t("plants.customName"),
    TIMINGS.every(({ key }) => draft[key] === null) && t("plants.form.sowMode"),
    harvestRequired && !(draft.harvestMin > 0) && t("plants.form.harvestMin"),
    harvestRequired && !(draft.harvestMax > 0) && t("plants.form.harvestMax"),
    !(draft.spacingCm > 0) && t("plants.form.spacing"),
    draft.rowSpacingCm === null && t("plants.details.rowSpacing"),
  ].filter((x): x is string => !!x);
  const valid = missing.length === 0 && !harvestOrderWrong(draft) && !rowSpacingWrong(draft);

  /** Also for "Undo": the plant may have been edited again in the meantime. */
  const store = (next: Plant) => {
    if (useStore.getState().customPlants.some((p) => p.id === next.id)) updateCustomPlant(next.id, next);
    else addCustomPlant(next);
  };

  const handleSave = () => {
    if (!valid || draft.rowSpacingCm === null || !draft.sun || !draft.water) return;
    const next = editCatalogPlant(plant, {
      // Only a changed name is stored; otherwise it keeps following the language.
      displayName: name === catalogName ? undefined : name,
      sowIndoorsWeeks: draft.sowIndoorsWeeks, sowOutdoorsWeeks: draft.sowOutdoorsWeeks, transplantWeeks: draft.transplantWeeks,
      harvestDaysMin: draft.harvestMin, harvestDaysMax: draft.harvestMax,
      spacingCm: draft.spacingCm, rowSpacingCm: draft.rowSpacingCm, sunRequirement: draft.sun, waterNeed: draft.water,
    }, unitSystem);
    if (next) store(next);
    else deleteCustomPlant(plant.id);
    toast(t("plants.saved", { name }), "success");
    onClose();
  };

  const handleReset = async () => {
    const label = plant.displayName ?? catalogName;
    if (!(await confirm(t("plants.resetConfirm", { name: label }), { confirmLabel: t("plants.resetAction") }))) return;
    deleteCustomPlant(plant.id);
    onClose();
    toast(t("plants.resetDone", { name: catalogName }), "success", {
      action: { label: t("common.undo"), onClick: () => store(plant) },
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("plants.editCatalog")}
      footer={
        <>
          {edited && (
            <Button variant="danger-ghost" className="mr-auto max-sm:basis-full max-sm:justify-start" onClick={() => void handleReset()}>
              <RotateCcw size={16} aria-hidden="true" />
              {t("plants.resetToCatalog")}
            </Button>
          )}
          {missing.length > 0 && (
            <p className={`min-w-0 basis-full text-xs text-gray-500 sm:basis-0 sm:flex-1 dark:text-gray-400 ${edited ? "" : "mr-auto"}`}>
              {t("common.stillMissing", { fields: missing.join(", ") })}
            </p>
          )}
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button onClick={handleSave} disabled={!valid}>{t("common.save")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input label={t("plants.customName")} value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
        {/* One per row: in half a row the option text is cut off before "last frost". */}
        <div className="space-y-4">
          {TIMINGS.map(({ key, label, from, to }) => (
            <Select
              key={key}
              label={t(label)}
              value={draft[key] === null ? "" : String(draft[key])}
              placeholder={t("plants.form.timingNone")}
              onChange={(e) => patch({ [key]: e.target.value === "" ? null : Number(e.target.value) })}
              options={weekOptions(from, to, plant[key])}
            />
          ))}
        </div>
        <PlantGrowthFields draft={draft} onChange={patch} harvest={harvest} harvestRequired={harvestRequired} squareSpacingCm={plant.squareSpacingCm} />
      </div>
    </Modal>
  );
}
