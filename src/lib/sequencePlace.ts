import type { Bed, CellPlanting } from "@/types/garden";
import { addDays } from "date-fns";
import { toDate, toISODate } from "@/lib/format";
import { overlapsInTime, rectOf, rectsOverlap, type Rect } from "@/lib/blocks";
import type { Span, Window } from "@/lib/sequence";

/** Placing a following or a preceding crop in a crop sequence. */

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

/**
 * The bed as a new crop in `window` meets it: without the plantings that have ended by the window's end
 * (the new crop follows them: successorDates gives it their end as planting date).
 */
export function withoutEnded(bed: Bed, window: Window, spanOf: (c: CellPlanting) => Span): Bed {
  return { ...bed, cells: bed.cells.filter((c) => !endedBy(c, spanOf(c), window)) };
}

/**
 * Grid: the bed's cells after setting `placed` on its cell. Plantings of that cell standing at the same time
 * are replaced only where `isShown` (the chosen section shows them); a later crop stays and the new one ends
 * when it comes; an earlier one gets its computed end as clearing date when that lies by the new planting
 * date. null: no room (an earlier crop stands on, or a later one starts no later than the new one).
 */
export function gridPlacement(
  cells: CellPlanting[], placed: CellPlanting, isShown: (c: CellPlanting) => boolean, spanOf: (c: CellPlanting) => Span,
): { cells: CellPlanting[]; placed: CellPlanting; replaced: CellPlanting[] } | null {
  const here = cells.filter((c) => c.cellX === placed.cellX && c.cellY === placed.cellY && overlapsInTime(c, placed));
  const replaced = here.filter(isShown);
  const kept = here.filter((c) => !replaced.includes(c));
  const later = kept.filter((c) => !!c.plantedDate && !!placed.plantedDate && c.plantedDate > placed.plantedDate);
  const fixes: Array<{ planting: CellPlanting; clearedDate: string }> = [];
  for (const c of kept) {
    if (later.includes(c)) continue;
    const end = spanOf(c).end;
    const iso = end ? toISODate(end) : null;
    if (!c.plantedDate || !placed.plantedDate || !iso || iso > placed.plantedDate) return null;
    fixes.push({ planting: c, clearedDate: iso });
  }
  let next = placed;
  const comes = later.map((c) => c.plantedDate!).sort()[0];
  if (comes && (!next.clearedDate || next.clearedDate > comes)) next = { ...next, clearedDate: comes };
  if (later.some((c) => overlapsInTime(c, next))) return null;
  return { cells: [...applyEnds(cells.filter((c) => !replaced.includes(c)), fixes), next], placed: next, replaced };
}

/** `cells` with the given clearing dates written (by planting reference). */
export function applyEnds(cells: CellPlanting[], fixEnds: Array<{ planting: CellPlanting; clearedDate: string }>): CellPlanting[] {
  return cells.map((c) => {
    const fix = fixEnds.find((f) => f.planting === c);
    return fix ? { ...c, clearedDate: fix.clearedDate } : c;
  });
}

/**
 * A crop before the planting that starts on `until`: cleared that day, planted its culture time (`days`)
 * earlier, but not before `earliest` nor before an earlier crop of its ground ends (which gets that end as
 * its clearing date where it is only computed). `land` puts it on the bed as it stands the day before
 * `until`. Returns the bed's cells with the new planting last, or null: no room.
 */
export function predecessorPlacement(
  bed: Bed, until: string, planting: CellPlanting, days: number, earliest: Date, spanOf: (c: CellPlanting) => Span,
  land: (bed: Bed, desired: CellPlanting) => CellPlanting | null,
): CellPlanting[] | null {
  const end = toDate(until);
  if (!end) return null;
  const window = { start: earliest, end };
  const ended = bed.cells.flatMap((c) => {
    const s = spanOf(c);
    return !c.clearedDate && endedBy(c, s, window) ? [{ planting: c, clearedDate: toISODate(s.end!) }] : [];
  });
  const closed = applyEnds(bed.cells, ended);
  const landed = land({ ...bed, cells: closed }, { ...planting, plantedDate: toISODate(addDays(end, -1)), clearedDate: until });
  if (!landed) return null;
  const rect = rectOf(landed);
  let from = Math.max(addDays(end, -days).getTime(), earliest.getTime());
  const fixEnds: typeof ended = [];
  for (const c of bed.cells) {
    const s = spanOf(c);
    if (!endedBy(c, s, window) || !rectsOverlap(rectOf(c), rect)) continue;
    from = Math.max(from, s.end!.getTime());
    if (!c.clearedDate) fixEnds.push({ planting: c, clearedDate: toISODate(s.end!) });
  }
  if (from >= end.getTime()) return null;
  return [...applyEnds(bed.cells, fixEnds), { ...landed, plantedDate: toISODate(new Date(from)) }];
}
