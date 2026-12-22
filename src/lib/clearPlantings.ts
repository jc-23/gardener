import type { Bed, CellPlanting } from "@/types/garden";
import { rectOf, rectsOverlap } from "@/lib/blocks";
import { findPlanting, type CellPos } from "@/lib/plantingRef";

export type ClearRefusal = "invalid" | "future" | "order";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function targetsOf(bed: Pick<Bed, "cells">, refs: CellPos[]): CellPlanting[] {
  return refs.flatMap((r) => findPlanting(bed, r) ?? []);
}

/**
 * Why `date` (ISO) cannot be the clearing date of the plantings at `refs`, or null: it must be a date, not after
 * `today`, after each one's planting date and not after the planting date of a later crop on the same ground
 * (the same order the inspector keeps for a crop sequence).
 */
export function clearRefusal(bed: Pick<Bed, "cells">, refs: CellPos[], date: string, today: string): ClearRefusal | null {
  if (!ISO.test(date)) return "invalid";
  if (date > today) return "future";
  for (const t of targetsOf(bed, refs)) {
    if (t.plantedDate && date <= t.plantedDate) return "order";
    const followerTooEarly = bed.cells.some((o) => o !== t && o.plantedDate && t.plantedDate && o.plantedDate > t.plantedDate
      && o.plantedDate < date && rectsOverlap(rectOf(o), rectOf(t)));
    if (followerTooEarly) return "order";
  }
  return null;
}

/** The bed's plantings with `date` as clearing date of those at `refs`; the others stay the same objects. */
export function withCleared(bed: Pick<Bed, "cells">, refs: CellPos[], date: string): CellPlanting[] {
  const targets = new Set(targetsOf(bed, refs));
  return bed.cells.map((c) => (targets.has(c) ? { ...c, clearedDate: date } : c));
}
