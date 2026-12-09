import { memo, useMemo } from "react";
import { isGroup } from "@/lib/plantGroup";
import { memberPlantings } from "@/lib/groupMembers";
import { FREE_CELL_CM } from "@/lib/blocks";
import { groupLabel } from "./groupText";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { useFormat } from "@/hooks/useFormat";
import { raisingStart, type Section, type Span } from "@/lib/sequence";

interface Props {
  bed: Bed;
  plantMap: Map<string, Plant>;
  spanOf: (c: CellPlanting) => Span;
  year: number;
  /** The selected section, framed in the strip. */
  section?: Section;
  onSelectMonth: (month: number) => void;
  getPlantName: (plantId: string) => string;
}

interface Row {
  key: string;
  label: string;
  /** Share of the year (0–1): standing from/to, raising from (before standing). */
  from: number;
  to: number;
  raising: number | null;
  runsOn: boolean;
}

/** One row per crop and variety over the year: standing time in the bed, raising dashed before it. */
export const YearStrip = memo(function YearStrip({ bed, plantMap, spanOf, year, section, onSelectMonth, getPlantName }: Props) {
  const { t, i18n } = useTranslation();
  const { formatDate } = useFormat();
  const monthName = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { month: "long" }), [i18n.resolvedLanguage, i18n.language]);
  const rows = useMemo(() => {
    const y0 = new Date(year, 0, 1).getTime(), y1 = new Date(year + 1, 0, 1).getTime();
    const share = (ms: number) => Math.min(1, Math.max(0, (ms - y0) / (y1 - y0)));
    const byKey = new Map<string, Row>();
    for (const c of bed.cells) {
      const s = spanOf(c);
      const start = s.start?.getTime() ?? -Infinity, end = s.end?.getTime() ?? Infinity;
      if (end <= y0 || start >= y1) continue;
      const group = isGroup(c);
      const label = group ? groupLabel(t, c, getPlantName) : c.variety ? `${getPlantName(c.plantId)} ${c.variety}` : getPlantName(c.plantId);
      const key = `${label}|${start}|${end}`;
      if (byKey.has(key)) continue;
      const plant = plantMap.get(c.plantId);
      // A plant group: one bar; its raising starts with the first member raised indoors.
      const raisings = group
        ? memberPlantings(c, plantMap, FREE_CELL_CM).flatMap((m) => { const p = plantMap.get(m.plantId); const r = p ? raisingStart(m, p) : null; return r ? [r] : []; })
        : [plant ? raisingStart(c, plant) : null].filter((r): r is Date => !!r);
      const raised = raisings.length > 0 ? new Date(Math.min(...raisings.map((r) => r.getTime()))) : null;
      byKey.set(key, {
        key,
        label,
        from: share(start),
        to: share(end),
        raising: raised && raised.getTime() < y1 ? share(raised.getTime()) : null,
        runsOn: end > y1,
      });
    }
    return [...byKey.values()].sort((a, b) => a.from - b.from || a.label.localeCompare(b.label));
  }, [bed.cells, plantMap, spanOf, year, getPlantName, t]);

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div role="group" aria-label={t("planner.sequence.strip")} className="relative mt-4 text-xs text-gray-700 dark:text-gray-300">
      <div className="ml-30 flex text-overline text-gray-500 dark:text-gray-400" aria-hidden="true">
        {Array.from({ length: 12 }, (_, m) => <span key={m} className="flex-1 text-center">{formatDate(new Date(year, m, 1), "month").slice(0, 1)}</span>)}
      </div>
      {/* A click anywhere in a month's column selects that month's section. */}
      <div className="absolute inset-y-0 right-0 left-30 flex">
        {Array.from({ length: 12 }, (_, m) => (
          <button key={m} type="button" tabIndex={-1} className="h-full flex-1 cursor-pointer"
            aria-label={monthName.format(new Date(year, m, 1))} onClick={() => onSelectMonth(m)} />
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.key} className="my-1 flex items-center gap-2">
          <span className="w-28 shrink-0 truncate" title={r.label}>{r.label}</span>
          <div className="relative h-3.5 flex-1 rounded-sm bg-gray-100 dark:bg-white/5">
            {r.raising !== null && r.raising < r.from && (
              <div data-raising className="absolute inset-y-0 rounded-sm border border-dashed border-garden-600 bg-garden-50 dark:bg-garden-900/40"
                style={{ left: pct(r.raising), width: pct(r.from - r.raising) }} />
            )}
            <div className="absolute inset-y-0 rounded-sm bg-garden-500/70" style={{ left: pct(r.from), width: pct(Math.max(0.004, r.to - r.from)) }} />
            {r.runsOn && <ArrowRight data-runs-on size={12} aria-hidden="true" className="absolute -right-3 top-0.5 text-garden-700 dark:text-garden-300" />}
            {section && (
              <div aria-hidden="true" className="pointer-events-none absolute -inset-y-1 rounded-sm border-2 border-garden-700 bg-garden-700/10"
                style={{ left: pct(section.from / 12), width: pct((section.to - section.from + 1) / 12) }} />
            )}
          </div>
        </div>
      ))}
    </div>
  );
});
