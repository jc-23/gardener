import { toDate } from "@/lib/format";
import { raisingStart } from "@/lib/sequence";
import { expandGroups } from "@/lib/groupMembers";
import type { Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";

export interface PlannedRaising {
  plantId: string;
  variety?: string;
  bedId: string;
  bedName: string;
  /** Sow indoors from here (planting out minus the raising time). */
  sowBy: Date;
  plantOn: Date;
}

/**
 * Raising dates computed from planting dates in the future ("Grünkohl für Beet 4 vorziehen"): not stored,
 * so they move with the planting date. One entry per crop, variety and planting date in a bed.
 */
export function plannedRaisings(gardens: Garden[], plantMap: Map<string, Plant>, now: Date): PlannedRaising[] {
  const out: PlannedRaising[] = [];
  for (const g of gardens) for (const bed of g.beds) {
    const seen = new Set<string>();
    for (const c of expandGroups(bed, plantMap).cells) {
      const plant = plantMap.get(c.plantId);
      const plantOn = c.plantedDate ? toDate(c.plantedDate) : null;
      if (!plant || !plantOn || plantOn.getTime() <= now.getTime()) continue;
      const sowBy = raisingStart(c, plant);
      if (!sowBy) continue;
      const key = `${c.plantId}|${c.variety ?? ""}|${c.plantedDate}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ plantId: c.plantId, ...(c.variety && { variety: c.variety }), bedId: bed.id, bedName: bed.name, sowBy, plantOn });
    }
  }
  return out.sort((a, b) => a.sowBy.getTime() - b.sowBy.getTime());
}
