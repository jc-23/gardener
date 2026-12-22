import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Eye } from "lucide-react";
import { TodayContext } from "@/hooks/useToday";
import { usePlantMap } from "@/hooks/usePlants";
import { useSeasonSwitch } from "@/hooks/useSeasonSwitch";
import { useStore } from "@/store";
import { bedPlantTotal } from "@/lib/blocks";
import { wideBeds } from "@/lib/overviewWide";
import { neighbourSeasons, seasonDay } from "@/lib/seasonArchive";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { BedOverviewCard } from "./BedOverviewCard";
import { SeasonBed } from "./SeasonBed";
import { SeasonPicker } from "./SeasonPicker";

/** A past season as it was archived: overview and beds, to look at only. Writes nothing to the store. */
export function SeasonView() {
  const { t } = useTranslation();
  const plantMap = usePlantMap();
  const gridCellSizeCm = useStore((s) => s.gridCellSizeCm);
  const { garden, seasons, archive, bedId, goTo, openBed } = useSeasonSwitch();
  const season = archive?.season ?? "";
  const day = useMemo(() => seasonDay(season), [season]);
  const wide = useMemo(() => wideBeds(archive?.beds ?? []), [archive]);
  if (!archive || !garden) return null;

  const bed = archive.beds.find((b) => b.id === bedId);
  const plants = archive.beds.reduce((s, b) => s + bedPlantTotal(b, plantMap, gridCellSizeCm), 0);
  return (
    <TodayContext value={day}>
      {/* Phones: with a bed open the space goes to the bed, as in the planner (the note and the bed keep the year). */}
      <PageHeader
        className={bed ? "max-md:hidden" : ""}
        title={t("planner.title")}
        description={[garden.name, t("season.current", { year: season }), t("season.beds", { count: archive.beds.length }), t("season.plants", { count: plants })]
          .map((part) => part.replace(/ /g, " ")).join(" · ")}
        actions={<SeasonPicker seasons={seasons} value={season} onChange={goTo} />}
      />
      <div role="note" className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100">
        <Eye size={18} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1 font-medium">{t("season.viewing", { year: season })}</span>
        <Button size="sm" variant="secondary" onClick={() => goTo(garden.season)}>{t("season.back", { year: garden.season })}</Button>
      </div>
      {bed ? (
        <SeasonBed bed={bed} season={season} gardenId={garden.id} {...neighbourSeasons(seasons, season)} onSeason={goTo} onBack={() => openBed(null)} />
      ) : archive.beds.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("season.noBeds")}</p>
      ) : (
        <ul aria-label={t("planner.bedsOverview")} className="grid gap-4 sm:grid-flow-row-dense sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {archive.beds.map((b) => (
            <li key={b.id} className={wide.has(b.id) ? "flex sm:col-span-2" : "flex"}>
              <BedOverviewCard bed={b} plantMap={plantMap} gridCellSizeCm={gridCellSizeCm} year={Number(season)} wide={wide.has(b.id)} onOpen={openBed} />
            </li>
          ))}
        </ul>
      )}
    </TodayContext>
  );
}
