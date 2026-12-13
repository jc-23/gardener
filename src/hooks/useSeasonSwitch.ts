import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useStore } from "@/store";
import { pastSeasons } from "@/lib/seasonArchive";

/**
 * The season shown in the planner: `?season=2026` is an archived one, anything else the running one. Switching keeps
 * the open bed when the other season has it, else its overview opens.
 */
export function useSeasonSwitch() {
  const [params, setParams] = useSearchParams();
  const gardens = useStore((s) => s.gardens);
  const activeId = useStore((s) => s.activeGardenId);
  const seasonArchives = useStore((s) => s.seasonArchives);
  const garden = gardens.find((g) => g.id === activeId) ?? gardens[0];
  const archives = useMemo(() => (garden ? pastSeasons(seasonArchives, garden) : []), [seasonArchives, garden]);
  const seasons = useMemo(() => (garden ? [garden.season, ...archives.map((a) => a.season)].sort((a, b) => b.localeCompare(a)) : []), [garden, archives]);
  const archive = archives.find((a) => a.season === params.get("season")) ?? null;
  const bedId = params.get("bed");
  const goTo = useCallback((season: string) => {
    const past = archives.find((a) => a.season === season);
    const beds = past ? past.beds : garden?.beds ?? [];
    const keep = bedId && beds.some((b) => b.id === bedId);
    setParams({ ...(past && { season }), ...(keep && { bed: bedId }) });
  }, [archives, garden, bedId, setParams]);
  const openBed = useCallback((id: string | null) => {
    setParams({ ...(archive && { season: archive.season }), ...(id && { bed: id }) });
  }, [archive, setParams]);
  return { garden, archives, seasons, archive, bedId, goTo, openBed };
}
