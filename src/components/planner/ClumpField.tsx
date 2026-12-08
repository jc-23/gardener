import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RotateCcw, Settings } from "lucide-react";
import type { CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { useFormat } from "@/hooks/useFormat";
import { blockSpacing } from "@/lib/blocks";
import { MAX_PER_STATION, clumpAdjusted, clumpOffered, clumpUpdates, isClump } from "@/lib/multisow";
import { NumberField } from "./BlockInspector";

interface Props {
  cell: CellPlanting;
  plant: Plant;
  /** Free bed: plants per clump and both spacings; grid bed: only plants per clump. */
  free: boolean;
  onChange: (updates: Partial<CellPlanting>) => void;
}

/**
 * "Plant as a clump": the switch copies the plant's preset onto the planting (or clears it);
 * the values stay collapsed behind the gear ("Adjust clump"). Not offered for a plant that is not sown in
 * clumps, unless the planting already is one.
 */
export function ClumpField({ cell, plant, free, onChange }: Props) {
  const { t } = useTranslation();
  const { formatNumber } = useFormat();
  // Collapsed by default; the inspector keys this field per planting, so another planting starts closed.
  const [open, setOpen] = useState(false);
  if (!clumpOffered(plant, cell)) return null;

  const on = isClump(cell);
  const perStation = cell.perStation ?? 1;
  const spacing = (n: number) => Math.min(500, Math.max(1, Math.round(n)));
  const { inRowCm, betweenRowsCm } = blockSpacing(cell, plant);
  const summary = free
    ? t("planner.clumpSummary", { n: perStation, w: formatNumber(inRowCm), h: formatNumber(betweenRowsCm) })
    : t("planner.clumpSummaryGrid", { n: perStation });

  return (
    <div className="space-y-2">
      <Checkbox label={t("planner.clump")} checked={on} onChange={(e) => onChange(clumpUpdates(plant, e.target.checked, free))} />
      {on && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-gray-700 tabular-nums dark:text-gray-300">
              {summary}
              {clumpAdjusted(cell, plant, free) && <span> ({t("planner.clumpAdjusted")})</span>}
            </p>
            <IconButton icon={Settings} label={t("planner.clumpAdjust")} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="-my-1" />
          </div>
          {open && (
            <div className="space-y-3 text-sm">
              <NumberField
                label={t("planner.perStation")}
                value={perStation}
                min={1}
                max={MAX_PER_STATION}
                step={1}
                onCommit={(n) => {
                  const value = Math.min(MAX_PER_STATION, Math.max(1, Math.round(n)));
                  onChange({ perStation: free ? value : value > 1 ? value : undefined });
                }}
              />
              {free && (
                <fieldset className="grid grid-cols-2 items-end gap-2">
                  <legend className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{t("planner.stationSpacing")}</legend>
                  <NumberField
                    label={t("planner.stationInRow")}
                    value={inRowCm}
                    min={1}
                    max={500}
                    step={1}
                    onCommit={(n) => onChange({ stationSpacingCm: spacing(n) })}
                  />
                  <NumberField
                    label={t("planner.stationBetweenRows")}
                    value={betweenRowsCm}
                    min={1}
                    max={500}
                    step={1}
                    onCommit={(n) => onChange({ stationRowSpacingCm: spacing(n) })}
                  />
                </fieldset>
              )}
              <Button variant="ghost" size="sm" onClick={() => onChange(clumpUpdates(plant, true, free))}>
                <RotateCcw size={16} aria-hidden="true" />
                {t("planner.clumpReset")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
