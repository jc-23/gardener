import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/hooks/useFormat";
import { cn } from "@/lib/cn";
import type { Section } from "@/lib/sequence";

interface Props {
  sections: Section[];
  selected: number;
  onSelect: (index: number) => void;
  getPlantName: (plantId: string) => string;
  /** Year of the sections (for the month names). */
  year?: number;
}

/** Sections of a bed's year: quiet stretches with their crops, months with a change (orange), empty ones dashed. */
export const SequenceBar = memo(function SequenceBar({ sections, selected, onSelect, getPlantName, year = 2026 }: Props) {
  const { t } = useTranslation();
  const { formatDate } = useFormat();
  const month = (m: number) => formatDate(new Date(year, m, 1), "month");
  return (
    <div role="group" aria-label={t("planner.sequence.sections")} className="mb-3 flex flex-wrap gap-1">
      {sections.map((s, i) => {
        const months = s.from === s.to ? month(s.from) : `${month(s.from)}–${month(s.to)}`;
        const what = s.empty ? t("planner.sequence.empty")
          : s.kind === "change" ? t("planner.sequence.change")
            : s.plantIds.map(getPlantName).join(", ");
        return (
          <button
            key={`${s.from}-${s.to}`}
            type="button"
            aria-pressed={i === selected}
            onClick={() => onSelect(i)}
            // Selected and unselected colours are exclusive: cn does not merge, and in the CSS bg-white would win.
            className={cn(
              "min-h-11 min-w-0 rounded-md border px-2 py-1 text-center text-xs leading-tight sm:min-h-0",
              s.kind === "change" && "border-2",
              s.empty && "border-dashed",
              i === selected
                ? "border-garden-700 bg-garden-700 text-white dark:border-garden-500"
                : s.kind === "change"
                  ? "border-amber-500 bg-amber-50 text-gray-800 dark:bg-amber-500/10 dark:text-gray-200"
                  : cn("border-gray-300 bg-white dark:border-white/15 dark:bg-white/5", s.empty ? "text-gray-500 dark:text-gray-400" : "text-gray-800 dark:text-gray-200"),
            )}
          >
            <span className="block font-medium">{months}</span>
            <span className={cn("block max-w-40 truncate text-[11px]", i === selected ? "text-garden-100" : "text-gray-500 dark:text-gray-400")}>{what}</span>
          </button>
        );
      })}
    </div>
  );
});
