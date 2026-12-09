import type { Bed, CellPlanting } from "@/types/garden";
import { toISODate } from "@/lib/format";
import { rectOf, rectsOverlap, type Rect } from "@/lib/blocks";
import type { Span, Window } from "@/lib/sequence";

/** Placing a following crop in a later section of a crop sequence. */

/** Dated plantings that have ended by the end of `window` (they may give way to a following crop). */
function endedBy(c: CellPlanting, s: Span, window: Window): boolean {
  return !!c.plantedDate && !!s.end && s.end.getTime() <= window.end.getTime();
}

/**
 * The planting date of a new crop on `rect` in `window`: the latest end of the plantings that stood on that
 * ground before (they get that end as their clearing date where it is only computed), else the window's first day.
 */
export function successorDates(
  bed: Pick<Bed, "cells">, rect: Rect, window: Window, spanOf: (c: CellPlanting) => Span,
): { plantedDate: string; fixEnds: Array<{ planting: CellPlanting; clearedDate: string }> } {
  let latest: Date | null = null;
  const fixEnds: Array<{ planting: CellPlanting; clearedDate: string }> = [];
  for (const c of bed.cells) {
    const s = spanOf(c);
    if (!endedBy(c, s, window) || !rectsOverlap(rectOf(c), rect)) continue;
    if (!latest || s.end!.getTime() > latest.getTime()) latest = s.end;
    if (!c.clearedDate) fixEnds.push({ planting: c, clearedDate: toISODate(s.end!) });
  }
  return { plantedDate: toISODate(latest ?? window.start), fixEnds };
}

/** The bed with the computed end of every planting that ended by `window`'s end written as its clearing date. */
export function withEndsFixed(bed: Bed, window: Window, spanOf: (c: CellPlanting) => Span): Bed {
  return {
    ...bed,
    cells: bed.cells.map((c) => {
      const s = spanOf(c);
      return !c.clearedDate && endedBy(c, s, window) ? { ...c, clearedDate: toISODate(s.end!) } : c;
    }),
  };
}

/** `cells` with the given clearing dates written (by planting reference). */
export function applyEnds(cells: CellPlanting[], fixEnds: Array<{ planting: CellPlanting; clearedDate: string }>): CellPlanting[] {
  return cells.map((c) => {
    const fix = fixEnds.find((f) => f.planting === c);
    return fix ? { ...c, clearedDate: fix.clearedDate } : c;
  });
}
