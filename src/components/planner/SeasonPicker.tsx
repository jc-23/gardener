import { useTranslation } from "react-i18next";
import { Select } from "@/components/ui/Select";

interface Props {
  /** Every season there is, newest first. */
  seasons: string[];
  value: string;
  onChange: (season: string) => void;
}

/** Season of the planner: the running one or an archived one. Nothing to choose, nothing shown. */
export function SeasonPicker({ seasons, value, onChange }: Props) {
  const { t } = useTranslation();
  if (seasons.length < 2) return null;
  return (
    <Select
      aria-label={t("season.pick")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={seasons.map((s) => ({ value: s, label: t("season.current", { year: s }) }))}
      wrapperClassName="w-40"
    />
  );
}
