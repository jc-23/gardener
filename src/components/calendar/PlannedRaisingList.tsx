import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { addWeeks } from "date-fns";
import { useStore } from "@/store";
import { useShallow } from "zustand/react/shallow";
import { usePlantMap } from "@/hooks/usePlants";
import { usePlantName } from "@/hooks/usePlantName";
import { useFormat } from "@/hooks/useFormat";
import { useToday } from "@/hooks/useToday";
import { plannedRaisings } from "@/lib/plannedRaising";
import { ListRow } from "@/components/ui/List";
import { PlantIconDisplay } from "@/components/ui/PlantIconDisplay";
import { Card, CardHeader } from "@/components/ui/Card";

/**
 * Raising dates of following crops (computed from their planting dates). With `horizonWeeks` only the
 * ones coming up, with `year` the ones planted out in that season; without, all. Only with advanced features; renders nothing without entries.
 */
export function PlannedRaisingRows({ horizonWeeks, year }: { horizonWeeks?: number; year?: number }) {
  const { t } = useTranslation();
  const { formatDate } = useFormat();
  const plantMap = usePlantMap();
  const getPlantName = usePlantName();
  const today = useToday();
  const { gardens, advancedFeatures } = useStore(useShallow((s) => ({ gardens: s.gardens, advancedFeatures: s.advancedFeatures })));
  const rows = useMemo(() => {
    if (!advancedFeatures) return [];
    const limit = horizonWeeks ? addWeeks(today, horizonWeeks) : null;
    return plannedRaisings(gardens, plantMap, today).filter((r) => (!limit || r.sowBy <= limit) && (!year || r.plantOn.getFullYear() === year));
  }, [advancedFeatures, gardens, plantMap, today, horizonWeeks, year]);
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y divide-gray-100 dark:divide-white/5" aria-label={t("raising.title")}>
      {rows.map((r) => (
        <ListRow
          key={`${r.bedId}|${r.plantId}|${r.variety ?? ""}|${r.plantOn.getTime()}`}
          leading={<PlantIconDisplay plantId={r.plantId} emoji={plantMap.get(r.plantId)?.icon ?? ""} size={28} />}
          title={t("raising.item", {
            plant: r.variety ? `${getPlantName(r.plantId)} ${r.variety}` : getPlantName(r.plantId),
            bed: r.bedName,
            sow: formatDate(r.sowBy, "dayMonth"),
            plantOn: formatDate(r.plantOn, "dayMonth"),
          })}
        />
      ))}
    </ul>
  );
}

/** The raising dates as a card (calendar). */
export function PlannedRaisingList({ year }: { year: number }) {
  const { t } = useTranslation();
  const { advancedFeatures, gardens } = useStore(useShallow((s) => ({ advancedFeatures: s.advancedFeatures, gardens: s.gardens })));
  const plantMap = usePlantMap();
  const today = useToday();
  const any = useMemo(() => advancedFeatures && plannedRaisings(gardens, plantMap, today).some((r) => r.plantOn.getFullYear() === year), [advancedFeatures, gardens, plantMap, today, year]);
  if (!any) return null;
  return (
    <Card>
      <CardHeader title={t("raising.title")} description={t("raising.description")} />
      <PlannedRaisingRows year={year} />
    </Card>
  );
}
