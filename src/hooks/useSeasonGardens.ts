import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import { useToday } from "@/hooks/useToday";
import { gardensInSeason } from "@/lib/currentSeason";
import type { Garden } from "@/types/garden";

/** All gardens with their beds of one season, the current one (calendar year) by default. See lib/currentSeason. */
export function useSeasonGardens(year?: number): Garden[] {
  const { gardens, seasonArchives } = useStore(useShallow((s) => ({ gardens: s.gardens, seasonArchives: s.seasonArchives })));
  const today = useToday();
  return useMemo(() => gardensInSeason(gardens, seasonArchives, year ?? today.getFullYear(), today), [gardens, seasonArchives, year, today]);
}
