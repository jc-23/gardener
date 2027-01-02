import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/Input";
import { UnitInput } from "@/components/ui/UnitInput";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useFormat } from "@/hooks/useFormat";
import { ROW_SPACING_EXTRA_CM } from "@/lib/catalogEdit";
import type { SunRequirement, WaterNeed } from "@/types/plant";

export interface GrowthDraft {
  harvestMin: number;
  harvestMax: number;
  spacingCm: number;
  /** Null for an empty field, NaN for text that is no number. */
  rowSpacingCm: number | null;
  sun: SunRequirement | "";
  water: WaterNeed | "";
}

/** Only once both are filled: typing "ab" before "bis" is not an error yet. */
export function harvestOrderWrong(d: Pick<GrowthDraft, "harvestMin" | "harvestMax">): boolean {
  return d.harvestMin > 0 && d.harvestMax > 0 && d.harvestMax < d.harvestMin;
}

export function rowSpacingWrong(d: Pick<GrowthDraft, "rowSpacingCm">): boolean {
  return d.rowSpacingCm !== null && !(d.rowSpacingCm > 0);
}

interface Props {
  draft: GrowthDraft;
  onChange: (patch: Partial<GrowthDraft>) => void;
  /** False for bedding flowers, which are never harvested. */
  harvest?: boolean;
  /** An empty row spacing follows the plant spacing (custom plants). */
  rowSpacingOptional?: boolean;
  /** Both harvest days must be filled (a catalog plant that has a harvest window). */
  harvestRequired?: boolean;
  /** The crop's square-foot spacing: square beds use it instead of the plant spacing. */
  squareSpacingCm?: number;
}

/** Harvest days, spacing, sun and water: the same in the dialogs for custom and catalog plants. */
export function PlantGrowthFields({ draft, onChange, harvest = true, rowSpacingOptional = false, harvestRequired = false, squareSpacingCm }: Props) {
  const { t } = useTranslation();
  const { formatLength } = useFormat();
  const harvestError = harvestOrderWrong(draft) ? t("plants.form.harvestError") : undefined;

  return (
    <>
      {/* Two pairs: the harvest days with their shared hint, then the two spacings. */}
      <div className="grid gap-4">
        {harvest && (
          <div>
            <div className="grid grid-cols-2 items-end gap-4">
              <Input
                label={t("plants.form.harvestMin")}
                optional={!harvestRequired}
                inputMode="numeric"
                placeholder={t("common.examplePlaceholder", { value: 60 })}
                value={String(draft.harvestMin || "")}
                onChange={(e) => onChange({ harvestMin: Number(e.target.value.replace(/\D/g, "")) })}
              />
              <Input
                label={t("plants.form.harvestMax")}
                optional={!harvestRequired}
                inputMode="numeric"
                placeholder={t("common.examplePlaceholder", { value: 90 })}
                value={String(draft.harvestMax || "")}
                error={harvestError}
                onChange={(e) => onChange({ harvestMax: Number(e.target.value.replace(/\D/g, "")) })}
              />
            </div>
            {!harvestError && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t("plants.form.daysAfterSowing")}</p>}
          </div>
        )}
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <UnitInput
            label={t("plants.form.spacing")}
            unit="cm"
            example={{ metric: 30, imperial: 12 }}
            value={draft.spacingCm || null}
            onValueChange={(v) => onChange({ spacingCm: v !== null && Number.isFinite(v) && v > 0 ? v : 0 })}
            hint={typeof squareSpacingCm === "number" && squareSpacingCm > 0 ? t("plants.form.squareSpacingHint", { value: formatLength(squareSpacingCm) }) : undefined}
          />
          <UnitInput
            label={t("plants.details.rowSpacing")}
            optional={rowSpacingOptional}
            unit="cm"
            example={{ metric: 40, imperial: 16 }}
            value={draft.rowSpacingCm}
            onValueChange={(rowSpacingCm) => onChange({ rowSpacingCm })}
            error={rowSpacingWrong(draft) ? t("plants.form.rowSpacingError") : undefined}
            hint={rowSpacingOptional ? t("plants.form.rowSpacingHint", { value: formatLength(ROW_SPACING_EXTRA_CM) }) : undefined}
          />
        </div>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.details.sun")}</p>
        <SegmentedControl
          fullWidth
          label={t("plants.details.sun")}
          value={draft.sun}
          onChange={(sun) => onChange({ sun })}
          options={(["full", "partial", "shade"] as const).map((s) => ({ value: s, label: t(`plants.sun.${s}`) }))}
        />
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("plants.details.water")}</p>
        <SegmentedControl
          fullWidth
          label={t("plants.details.water")}
          value={draft.water}
          onChange={(water) => onChange({ water })}
          options={(["low", "medium", "high"] as const).map((w) => ({ value: w, label: t(`plants.water.${w}`) }))}
        />
      </div>
    </>
  );
}
