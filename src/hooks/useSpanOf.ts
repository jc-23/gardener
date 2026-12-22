import { useCallback } from "react";
import { useStore } from "@/store";
import { getFrostProtectionWeeks, type Bed, type CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { standing, type Span } from "@/lib/sequence";
import { useToday } from "@/hooks/useToday";

/** Standing time of the plantings of `bed` (clearing date, else the computed end), with the season's frost. */
export function useSpanOf(bed: Bed | null, plantMap: Map<string, Plant>): (c: CellPlanting) => Span {
  const lastFrostDate = useStore((s) => s.lastFrostDate);
  const today = useToday();
  const protectionWeeks = bed ? getFrostProtectionWeeks(bed) : 0;
  return useCallback(
    (c: CellPlanting) => standing(c, plantMap.get(c.plantId), { lastFrostDate, now: today, protectionWeeks }),
    [plantMap, lastFrostDate, today, protectionWeeks],
  );
}
