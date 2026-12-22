import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useToday } from "@/hooks/useToday";
import type { SeasonYear } from "@/lib/currentSeason";

/**
 * The season a page shows out of `seasons`: the calendar year unless the address names another one (`?season=2027`).
 * Choosing the current season clears the address, so it moves on with the year.
 */
export function useSeasonChoice(seasons: SeasonYear[]): { shown: SeasonYear; choose: (year: number) => void } {
  const [params, setParams] = useSearchParams();
  const current = useToday().getFullYear();
  const wanted = params.get("season");
  const shown = useMemo<SeasonYear>(
    () => seasons.find((s) => String(s.year) === wanted) ?? { year: current, kind: "current" },
    [seasons, wanted, current],
  );
  const choose = useCallback((year: number) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (year === current) next.delete("season");
    else next.set("season", String(year));
    return next;
  }), [setParams, current]);
  return { shown, choose };
}
