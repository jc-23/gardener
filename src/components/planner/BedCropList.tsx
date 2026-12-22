import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import type { CellPos } from "@/lib/plantingRef";
import { useFormat } from "@/hooks/useFormat";
import { useToday } from "@/hooks/useToday";
import { HARVEST_GRACE_DAYS } from "@/lib/season";
import { addDays } from "date-fns";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { bedTimeline, type Seg } from "@/lib/bedTimeline";
import type { Section } from "@/lib/sequence";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";

interface Props {
  bed: Bed;
  plantMap: Map<string, Plant>;
  getPlantName: (id: string) => string;
  /** Selects the first cell of that crop in the grid. */
  onSelectCell: (at: CellPos) => void;
  /** Season year of the bar (crop sequences: the chosen one); default the current year. */
  year?: number;
  /** Crop sequences: the chosen section, framed over every bar … */
  section?: Section;
  /** … and a click on a month picks that month's section (as in the year strip it replaces here). */
  onSelectMonth?: (month: number) => void;
  /** A season that is over: no today line, nothing is "late"; crops without a planting date say so. */
  past?: boolean;
}

const pct = (v: number) => `${v * 100}%`;
const at = (s: Seg) => ({ left: pct(s.from), width: pct(s.to - s.from) });

/**
 * What stands in the bed, one row per crop and variety: count, this season's harvest window and a bar over the
 * year (raising, standing in the bed, harvest, today) – see `bedTimeline`. Fills the side pane next to a tall bed on
 * wide screens.
 */
export const BedCropList = memo(function BedCropList({ bed, plantMap, getPlantName, onSelectCell, year: yearProp, section, onSelectMonth, past = false }: Props) {
  const { t, i18n } = useTranslation();
  const monthName = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { month: "long" }), [i18n.resolvedLanguage, i18n.language]);
  const { formatDate, formatDateRange } = useFormat();
  const { lastFrostDate, gridCellSizeCm } = useStore(useShallow((s) => ({ lastFrostDate: s.lastFrostDate, gridCellSizeCm: s.gridCellSizeCm })));
  const today = useToday();
  const year = yearProp ?? today.getFullYear();

  const rows = useMemo(
    () => bedTimeline(bed, plantMap, { gridCellSizeCm, lastFrostDate, today, year }),
    [bed, plantMap, lastFrostDate, gridCellSizeCm, today, year],
  );
  // Share of the year at each month's start (real month lengths), for the header and the month lines.
  const monthStarts = useMemo(() => {
    const y0 = new Date(year, 0, 1).getTime(), y1 = new Date(year + 1, 0, 1).getTime();
    return Array.from({ length: 13 }, (_, m) => (new Date(year, m, 1).getTime() - y0) / (y1 - y0));
  }, [year]);
  // Tooltip of a part: its real span; the year only when it is not the one shown.
  const mid = new Date(year, 6, 1);
  const tip = (kind: "raising" | "stand" | "harvest", s: Seg) => s.open
    ? t("planner.cropListTip.standOpen", { date: formatDate(s.start, "short", mid) })
    : t(`planner.cropListTip.${kind}`, { range: formatDateRange(s.start, s.end, { now: mid }) });
  const inSection = (m: number) => !!section && section.from <= m && m <= section.to;
  const todayShare = !past && today.getFullYear() === year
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
      {/* Month initials over the bars (icon 24 px + gap 12 px to the left). With a crop sequence each picks its
          section; the keyboard way is the section bar above the bed, as with the year strip. */}
      <div aria-hidden={onSelectMonth ? undefined : true} className="mb-0.5 flex pl-9 text-overline text-gray-500 dark:text-gray-400">
        {Array.from({ length: 12 }, (_, m) => {
          const initial = formatDate(new Date(year, m, 1), "month").slice(0, 1);
          // As wide as the month really is, so the letters sit between the month lines of the bars.
          const grow = { flexGrow: monthStarts[m + 1] - monthStarts[m], flexBasis: 0 };
          const marked = inSection(m);
          const tone = marked ? "font-semibold text-sky-700 dark:text-sky-500" : "";
          return onSelectMonth ? (
            <button key={m} type="button" tabIndex={-1} data-month data-in-section={marked || undefined} aria-label={monthName.format(new Date(year, m, 1))}
              onClick={() => onSelectMonth(m)} style={grow}
              className={`cursor-pointer rounded-sm text-center hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/10 dark:hover:text-gray-100 ${tone}`}>
              {initial}
            </button>
          ) : <span key={m} data-month data-in-section={marked || undefined} style={grow} className={`text-center ${tone}`}>{initial}</span>;
        })}
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {rows.map(({ key, plant, variety, count, pos, dated, window, raising, stand, harvest, runsOn }) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => onSelectCell(pos)}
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
                    past ? "planner.cropListHarvest"
                      : (window.cleared ? window.end <= today : addDays(window.end, HARVEST_GRACE_DAYS) < today) ? "planner.cropListHarvestOver"
                      // Past its window but still listed on Heute and Kalender: the same "Zügig ernten".
                      : window.end < today ? "planner.cropListHarvestLate"
                      : "planner.cropListHarvest",
                    { range: range(window.start, window.end) },
                  )}</>}
                  {past && !dated && <> · {t("planner.cropListUndated")}</>}
                </span>
                {/* The dates are in the text above: the bar is a picture of them. */}
                <span aria-hidden="true" className="relative mt-1.5 mb-0.5 block h-2.5 rounded-sm bg-gray-100 dark:bg-white/5">
                  {/* Month lines on the grey ground, under the coloured parts. */}
                  {monthStarts.slice(1, 12).map((share) => <span key={share} data-month-line className="absolute inset-y-0 w-px bg-white dark:bg-white/25" style={{ left: pct(share) }} />)}
                  {raising.map((s) => <span key={s.from} data-raising title={tip("raising", s)} className="absolute inset-y-0 rounded-sm border border-dashed border-garden-600 bg-garden-50 dark:bg-garden-900/40" style={at(s)} />)}
                  {stand.map((s) => <span key={s.from} data-stand title={tip("stand", s)} className="absolute inset-y-0 rounded-sm bg-garden-200 dark:bg-garden-700/60" style={at(s)} />)}
                  {harvest.map((s) => <span key={s.from} data-harvest title={tip("harvest", s)} className="absolute inset-y-0 rounded-sm bg-amber-600 dark:bg-amber-500" style={at(s)} />)}
                  {todayShare !== null && <span data-today title={t("planner.cropListTip.today", { date: formatDate(today, "short") })} className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-red-600" style={{ left: pct(todayShare) }} />}
                  {section && (
                    <span data-section className="pointer-events-none absolute -inset-y-1 rounded-sm border-2 border-sky-600 bg-sky-500/10 dark:border-sky-700 dark:bg-sky-400/5"
                      style={{ left: pct(section.from / 12), width: pct((section.to - section.from + 1) / 12) }} />
                  )}
                  {runsOn && <span data-runs-on className="absolute top-1/2 -right-3 -translate-y-1/2 text-[11px] leading-none text-garden-700 dark:text-garden-300">→</span>}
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
        {!past && <li className="inline-flex items-center gap-1"><span className="h-2.5 w-0.5 rounded-full bg-red-600" />{t("planner.cropListLegend.today")}</li>}
      </ul>
    </section>
  );
});
