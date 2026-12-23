import type { CellPlanting } from "@/types/garden";
import { rectOf, rectsOverlap } from "@/lib/blocks";

/** A planting date corrected later moves by days or weeks; another sowing of the crop on that ground is further off. */
const CORRECTED_DAYS = 60;

const sameCorner = (a: CellPlanting, b: CellPlanting) => a.cellX === b.cellX && a.cellY === b.cellY;
const sameDate = (a: CellPlanting, b: CellPlanting) => !!a.plantedDate && a.plantedDate === b.plantedDate;
const correctedDate = (a: CellPlanting, b: CellPlanting) => !!a.plantedDate && !!b.plantedDate
  && Math.abs(Date.parse(a.plantedDate) - Date.parse(b.plantedDate)) <= CORRECTED_DAYS * 86_400_000
  && rectsOverlap(rectOf(a), rectOf(b));

/**
 * Archiving copies what stands into the new year: the same planting is then in the archive and in today's bed. For each
 * archived planting its twin of the same crop (one each): the same date at the same corner first, then moved, then on
 * the same ground with its date corrected since. `extra` accepts further pairs, before the corrected ones.
 */
export function matchPlantings(
  archived: CellPlanting[],
  today: CellPlanting[],
  extra: (archived: CellPlanting, today: CellPlanting) => boolean = () => false,
): Map<CellPlanting, CellPlanting> {
  const same = (a: CellPlanting, b: CellPlanting) => sameDate(a, b) || extra(a, b);
  const passes = [(a: CellPlanting, b: CellPlanting) => sameCorner(a, b) && same(a, b), same, correctedDate];
  const left = new Set(today);
  const out = new Map<CellPlanting, CellPlanting>();
  for (const fits of passes) {
    for (const a of archived) {
      if (out.has(a)) continue;
      for (const b of left) {
        if (a.plantId !== b.plantId || !fits(a, b)) continue;
        out.set(a, b);
        left.delete(b);
        break;
      }
    }
  }
  return out;
}
