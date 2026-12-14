import { useTranslation } from "react-i18next";
import { Select } from "@/components/ui/Select";
import type { SeasonYear } from "@/lib/currentSeason";

/** Season of a page that opens with the current one. Nothing to choose, nothing shown. */
export function SeasonSelect({ seasons, value, onChange }: { seasons: SeasonYear[]; value: number; onChange: (year: number) => void }) {
  const { t } = useTranslation();
  if (seasons.length < 2) return null;
  return (
    <Select
      aria-label={t("season.pick")}
      value={String(value)}
      onChange={(e) => onChange(Number(e.target.value))}
      options={seasons.map((s) => ({ value: String(s.year), label: t(`season.${s.kind === "past" ? "current" : `option_${s.kind}`}`, { year: s.year }) }))}
      wrapperClassName="w-52"
    />
  );
}
