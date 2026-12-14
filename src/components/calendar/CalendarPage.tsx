import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import { useSeasonChoice } from "@/hooks/useSeasonChoice";
import { useToday } from "@/hooks/useToday";
import { seasonYears } from "@/lib/currentSeason";
import { PageHeader } from "@/components/ui/PageHeader";
import { SeasonSelect } from "@/components/ui/SeasonSelect";
import { SeasonTimeline } from "./SeasonTimeline";
import { PlannedRaisingList } from "./PlannedRaisingList";
import { SuccessionPlanner } from "./SuccessionPlanner";

/** Opens with the current season (calendar year); the planned one shows what to do when, a past one what was. */
export function CalendarPage() {
  const { t } = useTranslation();
  const { gardens, seasonArchives } = useStore(useShallow((s) => ({ gardens: s.gardens, seasonArchives: s.seasonArchives })));
  // Without beds the page is only the sow-now list, so the subtitle says that.
  const hasBeds = gardens.some((g) => g.beds.length > 0);
  const year = useToday().getFullYear();
  const seasons = useMemo(() => seasonYears(gardens, seasonArchives, year), [gardens, seasonArchives, year]);
  const { shown, choose } = useSeasonChoice(seasons);
  const subtitle = shown.kind === "planned" ? t("calendar.plannedSubtitle", { year: shown.year })
    : shown.kind === "past" ? t("calendar.pastSubtitle", { year: shown.year })
      : t(hasBeds ? "calendar.pageSubtitle" : "calendar.pageSubtitleNoBeds");

  return (
    <div>
      <PageHeader title={t("calendar.title")} description={subtitle} actions={<SeasonSelect seasons={seasons} value={shown.year} onChange={choose} />} />
      <div className="space-y-6">
        {/* A key per season: filter and opened lists belong to the beds shown. */}
        <SeasonTimeline key={shown.year} season={shown} hasPlan={seasons.some((s) => s.kind === "planned")} />
        {shown.kind !== "past" && <PlannedRaisingList year={shown.year} />}
        {shown.kind !== "past" && <SuccessionPlanner />}
      </div>
    </div>
  );
}
