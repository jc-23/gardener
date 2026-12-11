import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Plant } from "@/types/plant";
import { Input } from "@/components/ui/Input";
import { formatNumberInput, parseNumberInput } from "@/lib/numberInput";
import { EditDialog } from "./EditDialog";
import { useSectionSave } from "./useSectionSave";

type NumberKey = "expectedYieldKgPerM2" | "caloriesPer100g" | "proteinPer100g" | "vitaminCPer100g" | "fiberPer100g";

/** Fields in order, with their label key and allowed range. */
const FIELDS: { key: NumberKey; label: string; min: number; max: number }[] = [
  { key: "expectedYieldKgPerM2", label: "plants.edit.yieldKg", min: 0.1, max: 50 },
  { key: "caloriesPer100g", label: "plants.edit.kcal", min: 0, max: 900 },
  { key: "proteinPer100g", label: "plants.edit.protein", min: 0, max: 100 },
  { key: "vitaminCPer100g", label: "plants.edit.vitaminC", min: 0, max: 500 },
  { key: "fiberPer100g", label: "plants.edit.fiber", min: 0, max: 100 },
];

const textsOf = (p: Plant) => Object.fromEntries(FIELDS.map((f) => [f.key, formatNumberInput(p[f.key])])) as Record<NumberKey, string>;

/** Yield per m² and nutrition per 100 g; empty = no value. */
export function YieldDialog({ plant, open, onClose }: { plant: Plant; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { isCatalog, catalog, saveAndClose } = useSectionSave(plant, onClose);
  const [texts, setTexts] = useState(() => textsOf(plant));
  const parsed = FIELDS.map((f) => [f, parseNumberInput(texts[f.key], f.min, f.max)] as const);
  const invalid = parsed.some(([, v]) => v === "invalid");
  return (
    <EditDialog
      open={open}
      onClose={onClose}
      title={t("plants.edit.editSection", { section: t("plants.edit.yield") })}
      onCatalogValues={isCatalog && catalog ? () => setTexts(textsOf(catalog)) : undefined}
      onSave={() => saveAndClose(Object.fromEntries(parsed.map(([f, v]) => [f.key, v === null || v === "invalid" ? undefined : v])))}
      saveDisabled={invalid}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {parsed.map(([f, v]) => (
          <Input
            key={f.key}
            label={t(f.label)}
            optional
            inputMode="decimal"
            value={texts[f.key]}
            error={v === "invalid" ? t("plants.edit.rangeError", { min: formatNumberInput(f.min), max: formatNumberInput(f.max) }) : undefined}
            onChange={(e) => setTexts((x) => ({ ...x, [f.key]: e.target.value }))}
          />
        ))}
      </div>
    </EditDialog>
  );
}
