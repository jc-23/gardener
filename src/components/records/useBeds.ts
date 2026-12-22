import { useMemo } from "react";
import { cropIdsOf } from "@/lib/plantGroup";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/store";
import { useSeasonGardens } from "@/hooks/useSeasonGardens";
import type { EnvironmentType } from "@/types/garden";

export interface BedInfo {
  id: string;
  name: string;
  /** Bed name, prefixed with the garden only when there is more than one garden. */
  label: string;
  gardenId: string;
  gardenName: string;
  environmentType: EnvironmentType;
  /** Plant ids currently planted in this bed. */
  plantIds: Set<string>;
}

/** All beds of all gardens, labelled without repeating a lone garden's name. */
export function useBeds() {
  const gardens = useStore(useShallow((s) => s.gardens));
  // What stands in a bed, and beds that next year's plan no longer has, come from the current season.
  const seasonGardens = useSeasonGardens();
  return useMemo(() => {
    const multi = gardens.length > 1;
    const list: BedInfo[] = [];
    for (const g of gardens) {
      const inSeason = new Map(seasonGardens.find((x) => x.id === g.id)?.beds.map((b) => [b.id, b]));
      const own = new Set(g.beds.map((b) => b.id));
      for (const b of [...g.beds, ...[...inSeason.values()].filter((x) => !own.has(x.id))]) {
        list.push({
          id: b.id,
          name: b.name,
          label: multi ? `${g.name} · ${b.name}` : b.name,
          gardenId: g.id,
          gardenName: g.name,
          environmentType: b.environmentType ?? "outdoor_bed",
          plantIds: new Set((inSeason.get(b.id)?.cells ?? []).flatMap(cropIdsOf)),
        });
      }
    }
    const byId = new Map(list.map((b) => [b.id, b]));
    const options = list.map((b) => ({ value: b.id, label: b.label }));
    return { beds: list, byId, options, label: (id?: string) => (id ? byId.get(id)?.label : undefined) };
  }, [gardens, seasonGardens]);
}
