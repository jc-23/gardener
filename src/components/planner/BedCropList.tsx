import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import { useFormat } from "@/hooks/useFormat";
import { useToday } from "@/hooks/useToday";
import { HARVEST_GRACE_DAYS } from "@/lib/season";
import { addDays } from "date-fns";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { bedTimeline, type Seg } from "@/lib/bedTimeline";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";

interface Props {
  bed: Bed;
  plantMap: Map<string, Plant>;
  getPlantName: (id: string) => string;
  /** Selects the first cell of that crop in the grid. */
  onSelectCell: (x: number, y: number) => void;
  /** Season year of the bar (crop sequences: the chosen one); default the current year. */
  year?: number;
}

const pct = (v: number) => `${v * 100}%`;
const at = (s: Seg) => ({ left: pct(s.from), width: pct(s.to - s.from) });

/**
 * What stands in the bed, one row per crop and variety: count, this season's harvest window and a bar over the
 * year (raising, standing in the bed, harvest, today) – see `bedTimeline`. Fills the side pane next to a tall bed on
 * wide screens.
 */
export const BedCropList = memo(function BedCropList({ bed, plantMap, getPlantName, onSelectCell, year: yearProp }: Props) {
  const { t } = useTranslation();
  const { formatDate } = useFormat();
  const { lastFrostDate, gridCellSizeCm } = useStore(useShallow((s) => ({ lastFrostDate: s.lastFrostDate, gridCellSizeCm: s.gridCellSizeCm })));
  const today = useToday();
  const year = yearProp ?? today.getFullYear();

  const rows = useMemo(
    () => bedTimeline(bed, plantMap, { gridCellSizeCm, lastFrostDate, today, year }),
    [bed, plantMap, lastFrostDate, gridCellSizeCm, today, year],
  );
  const todayShare = today.getFullYear() === year
    ? (today.getTime() - new Date(year, 0, 1).getTime()) / (new Date(year + 1, 0, 1).getTime() - new Date(year, 0, 1).getTime())
    : null;

  // "Mai" for a single month, "Jun–Nov" otherwise (unspaced en dash, DESIGN_SYSTEM §13).
  const range = (start: Date, end: Date) => {
    const a = formatDate(start, "month");
    const b = formatDate(end, "month");
    return a === b ? a : `${a}–${b}`;
  };

  if (rows.length === 0) return null;

  return (
    <section className="border-t border-gray-100 px-3 py-4 sm:px-4 dark:border-white/5" aria-labelledby={`crops-${bed.id}`}>
      <h3 id={`crops-${bed.id}`} className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">{t("planner.cropListTitle")}</h3>
      {/* Month initials over the bars (icon 24 px + gap 12 px to the left). */}
      <div aria-hidden="true" className="mb-0.5 flex pl-9 text-overline text-gray-500 dark:text-gray-400">
        {Array.from({ length: 12 }, (_, m) => <span key={m} data-month className="flex-1 text-center">{formatDate(new Date(year, m, 1), "month").slice(0, 1)}</span>)}
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {rows.map(({ key, plant, variety, count, x, y, window, raising, stand, harvest, runsOn }) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => onSelectCell(x, y)}
              className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-gray-50 dark:hover:bg-white/5"
            >
              <PlantIconDisplay plantId={plant.id} emoji={plant.icon} size={24} />
              <span className="min-w-0 flex-1">
                <span data-crop-name className="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">
                  {getPlantName(plant.id)}{variety && <span className="font-normal text-gray-700 dark:text-gray-300"> {variety}</span>}
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  {t("planner.cropListCount", { count })}
                  {/* A window (plus the late grace) that is over says so: the cells are free to clear. */}
                  {window && <> · {t(
                    addDays(window.end, HARVEST_GRACE_DAYS) < today ? "planner.cropListHarvestOver"
                      // Past its window but still listed on Heute and Kalender: the same "Zügig ernten".
                      : window.end < today ? "planner.cropListHarvestLate"
                      : "planner.cropListHarvest",
                    { range: range(window.start, window.end) },
                  )}</>}
                </span>
                {/* The dates are in the text above: the bar is a picture of them. */}
                <span aria-hidden="true" className="relative mt-1.5 mb-0.5 block h-2.5 rounded-sm bg-gray-100 dark:bg-white/5">
                  {raising.map((s) => <span key={s.from} data-raising className="absolute inset-y-0 rounded-sm border border-dashed border-garden-600 bg-garden-50 dark:bg-garden-900/40" style={at(s)} />)}
                  {stand.map((s) => <span key={s.from} data-stand className="absolute inset-y-0 rounded-sm bg-garden-200 dark:bg-garden-700/60" style={at(s)} />)}
                  {harvest.map((s) => <span key={s.from} data-harvest className="absolute inset-y-0 rounded-sm bg-amber-600 dark:bg-amber-500" style={at(s)} />)}
                  {todayShare !== null && <span data-today className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-red-600" style={{ left: pct(todayShare) }} />}
                  {runsOn && <span data-runs-on className="absolute -top-1 -right-3 text-[11px] leading-none text-garden-700 dark:text-garden-300">→</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ul aria-hidden="true" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 pl-9 text-overline text-gray-500 dark:text-gray-400">
        <li className="inline-flex items-center gap-1"><span className="h-2 w-4 rounded-sm border border-dashed border-garden-600 bg-garden-50 dark:bg-garden-900/40" />{t("planner.cropListLegend.raising")}</li>
        <li className="inline-flex items-center gap-1"><span className="h-2 w-4 rounded-sm bg-garden-200 dark:bg-garden-700/60" />{t("planner.cropListLegend.stand")}</li>
        <li className="inline-flex items-center gap-1"><span className="h-2 w-4 rounded-sm bg-amber-600 dark:bg-amber-500" />{t("planner.cropListLegend.harvest")}</li>
        <li className="inline-flex items-center gap-1"><span className="h-2.5 w-0.5 rounded-full bg-red-600" />{t("planner.cropListLegend.today")}</li>
      </ul>
    </section>
  );
});
