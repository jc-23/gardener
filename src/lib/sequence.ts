import { addDays, differenceInCalendarDays } from "date-fns";
import { getFrostProtectionWeeks, type Bed, type CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { toDate } from "@/lib/format";
import { estimateFirstFrost, plantedHarvestWindow, seasonFrost } from "@/lib/season";
import { clashes, FREE_CELL_CM, occupiedCellCount, rectOf, rectsOverlap } from "@/lib/blocks";
import { cropIdsOf, isGroup } from "@/lib/plantGroup";
import { memberPlantings } from "@/lib/groupMembers";
import { standingOf } from "@/lib/standing";

/** Crop sequences (Vor-, Haupt-, Nachkultur): standing time of a planting, sections of a bed's year. */

export type SeasonCtx = { lastFrostDate: string; now: Date; protectionWeeks: number };

/**
 * When a planting stands in the bed, half open [start, end): on the clearing day the ground is free.
 * start null = no planting date (stands all year); end null = no end (perennial, or nothing to compute from).
 */
export type Span = { start: Date | null; end: Date | null };
export type Window = { start: Date; end: Date };

/**
 * The end the plant gives: with a standing time of N years the last day of its N-th standing year, none for a
 * permanent crop, else the end of the culture time (same rule as the harvest window). Null without a date.
 */
export function computedEnd(c: CellPlanting, plant: Plant | undefined, season: SeasonCtx): Date | null {
  if (!plant || !c.plantedDate) return null;
  const years = standingOf(plant);
  if (years === "permanent") return null;
  const planted = toDate(c.plantedDate);
  if (years >= 2) return planted ? new Date(planted.getFullYear() + years - 1, 11, 31) : null;
  return plantedHarvestWindow(plant, [c.plantedDate], season)?.end ?? null;
}

/**
 * Standing time of a plant group: from its date until it is cleared, else until its last member ends
 * (no end if one member has none).
 */
export function groupStanding(c: CellPlanting, plantMap: Map<string, Plant>, season: SeasonCtx): Span {
  const start = c.plantedDate ? toDate(c.plantedDate) : null;
  if (!start) return { start: null, end: null };
  if (c.clearedDate) return { start, end: toDate(c.clearedDate) };
  let end: Date | null = null;
  // The members' dates do not depend on the size, any cell size will do.
  for (const m of memberPlantings(c, plantMap, FREE_CELL_CM)) {
    const e = computedEnd(m, plantMap.get(m.plantId), season);
    if (!e) return { start, end: null };
    if (!end || e > end) end = e;
  }
  return { start, end };
}

/** Standing time of any planting: a plant group as a whole (see groupStanding), else by its plant. */
export function plantingSpan(c: CellPlanting, plantMap: Map<string, Plant>, season: SeasonCtx): Span {
  return isGroup(c) ? groupStanding(c, plantMap, season) : standing(c, plantMap.get(c.plantId), season);
}

export function standing(c: CellPlanting, plant: Plant | undefined, season: SeasonCtx): Span {
  const start = c.plantedDate ? toDate(c.plantedDate) : null;
  if (!start) return { start: null, end: null };
  const cleared = c.clearedDate ? toDate(c.clearedDate) : null;
  return { start, end: cleared ?? computedEnd(c, plant, season) };
}

const startMs = (s: Span) => s.start?.getTime() ?? -Infinity;
const endMs = (s: Span) => s.end?.getTime() ?? Infinity;

/** Days both stand (0 when they follow each other; Infinity when neither has bounds on that side). */
export function overlapDays(a: Span, b: Span): number {
  const from = Math.max(startMs(a), startMs(b));
  const to = Math.min(endMs(a), endMs(b));
  if (to <= from) return 0;
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Infinity;
  return differenceInCalendarDays(to, from);
}

/** The span stands at some time in the window. */
export function touches(s: Span, w: Window): boolean {
  return startMs(s) < w.end.getTime() && endMs(s) > w.start.getTime();
}

/** One planting follows another on the same ground: a change of crops. */
export interface Handover { before: CellPlanting; after: CellPlanting }

export function handovers(bed: Pick<Bed, "cells">): Handover[] {
  const cells = bed.cells, result: Handover[] = [];
  for (let i = 0; i < cells.length; i++)
    for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i], b = cells[j];
      if (!rectsOverlap(rectOf(a), rectOf(b)) || clashes(a, b)) continue;
      // Without a clash both are dated and the dates differ.
      result.push(a.plantedDate! < b.plantedDate! ? { before: a, after: b } : { before: b, after: a });
    }
  return result;
}

/** Two plantings on overlapping ground that may follow each other (no clash in time). */
export function hasSuccession(bed: Pick<Bed, "cells">): boolean {
  return handovers(bed).length > 0;
}

/** A section of the bed's year: months without a change of crops, or the month(s) of a change. Months 0–11. */
export interface Section {
  kind: "quiet" | "change";
  from: number;
  to: number;
  plantIds: string[];
  empty: boolean;
}

export function sectionWindow(s: Pick<Section, "from" | "to">, year: number): Window {
  return { start: new Date(year, s.from, 1), end: new Date(year, s.to + 1, 1) };
}

/**
 * Only a handover splits the year: the month in which the follower is planted, up to the clearing of the
 * earlier crop where both still stand. Plantings that only fill up the bed or leave it change nothing.
 */
export function bedSections(bed: Pick<Bed, "cells">, spanOf: (c: CellPlanting) => Span, year: number): Section[] {
  const spans = bed.cells.map((c) => ({ c, s: spanOf(c) }));
  const yearStart = new Date(year, 0, 1).getTime(), yearEnd = new Date(year + 1, 0, 1).getTime();
  const monthOf = (t: number) => (t < yearStart ? 0 : t >= yearEnd ? 11 : new Date(t).getMonth());
  const changes = handovers(bed)
    .flatMap(({ before, after }) => {
      const from = startMs(spanOf(after));
      const to = Math.max(from, endMs(spanOf(before)) - 1);
      return to < yearStart || from >= yearEnd ? [] : [{ from: monthOf(from), to: monthOf(to) }];
    })
    .sort((a, b) => a.from - b.from)
    // Overlapping changes are one step; neighbouring months stay two.
    .reduce<Array<{ from: number; to: number }>>((merged, c) => {
      const last = merged.at(-1);
      if (last && c.from <= last.to) last.to = Math.max(last.to, c.to);
      else merged.push({ ...c });
      return merged;
    }, []);
  const section = (kind: Section["kind"], from: number, to: number): Section => {
    const w = sectionWindow({ from, to }, year);
    const here = spans.filter(({ s }) => touches(s, w));
    return { kind, from, to, plantIds: [...new Set(here.flatMap(({ c }) => cropIdsOf(c)))].sort(), empty: here.length === 0 };
  };
  const sections: Section[] = [];
  let next = 0;
  for (const c of changes) {
    if (c.from > next) sections.push(section("quiet", next, c.from - 1));
    sections.push(section("change", c.from, c.to));
    next = c.to + 1;
  }
  if (next <= 11) sections.push(section("quiet", next, 11));
  return sections;
}

/** Index of the section holding `month` (0–11), -1 when none does. */
export function sectionAtMonth(sections: Pick<Section, "from" | "to">[], month: number): number {
  return sections.findIndex((s) => s.from <= month && month <= s.to);
}

/** Index of the section with today; outside the year the first section with plantings. */
export function defaultSection(sections: Section[], today: Date, year: number): number {
  if (today.getFullYear() === year) {
    const i = sections.findIndex((s) => s.from <= today.getMonth() && today.getMonth() <= s.to);
    if (i >= 0) return i;
  }
  return Math.max(0, sections.findIndex((s) => !s.empty));
}

/** How a planting is drawn in a window: filling its ground or as a badge, leaving, with a date tag. */
export interface Layer {
  planting: CellPlanting;
  span: Span;
  role: "fill" | "badge";
  leaving: boolean;
  tag: "until" | "from" | null;
  /** Further plantings on this ground beyond the one badge (fill only). */
  more: number;
}

/**
 * The plantings standing in `window`. Where two share ground, the one with more days in the window fills
 * (a tie: the later one), the other is a badge. Hatching and date tags only in a change step (`change`)
 * and only for plantings that hand over; one tag per crop and variety at its top-left planting.
 */
export function layersIn(
  bed: Pick<Bed, "cells">,
  window: Window,
  spanOf: (c: CellPlanting) => Span,
  change = false,
  /** On a tie in days the earlier planting fills (the season view); otherwise the later one. */
  earlierWins = false,
  /** Ranked first by the days in this window (the garden season), then by the days in `window`. */
  rank?: Window,
): Layer[] {
  const w0 = window.start.getTime(), w1 = window.end.getTime();
  const visible = bed.cells.map((c) => ({ c, s: spanOf(c) })).filter(({ s }) => touches(s, window));
  // Whole days, so a change to summer time (a 23-hour day) does not break a tie.
  const daysIn = (s: Span, a: number, b: number) => Math.max(0, Math.round((Math.min(endMs(s), b) - Math.max(startMs(s), a)) / 86_400_000));
  const days = (s: Span) => daysIn(s, w0, w1);
  const ranked = (s: Span) => (rank ? daysIn(s, rank.start.getTime(), rank.end.getTime()) : 0);
  const beats = (a: (typeof visible)[number], b: (typeof visible)[number]) =>
    ranked(a.s) > ranked(b.s) || (ranked(a.s) === ranked(b.s) && (
      days(a.s) > days(b.s) || (days(a.s) === days(b.s) && (earlierWins ? startMs(a.s) < startMs(b.s) : startMs(a.s) > startMs(b.s)))));
  const pairs = change ? handovers(bed) : [];
  const followed = new Set(pairs.map((p) => p.before));
  const following = new Set(pairs.map((p) => p.after));
  const layers = visible.map((v): Layer => {
    const partners = visible.filter((o) => o !== v && rectsOverlap(rectOf(o.c), rectOf(v.c)));
    const badge = partners.some((o) => beats(o, v));
    const end = endMs(v.s), start = startMs(v.s);
    const leaving = followed.has(v.c) && end > w0 && end < w1;
    const comes = following.has(v.c) && start >= w0 && start < w1;
    const tag = leaving ? "until" : comes ? "from" : null;
    return { planting: v.c, span: v.s, role: badge ? "badge" : "fill", leaving, tag, more: badge ? 0 : Math.max(0, partners.length - 1) };
  });
  // One tag per crop and variety: at the planting with the smallest (y, x).
  const firstOf = new Map<string, Layer>();
  for (const l of layers) {
    if (!l.tag) continue;
    const k = `${l.tag}|${l.planting.plantId}|${l.planting.variety ?? ""}`;
    const f = firstOf.get(k);
    if (!f || l.planting.cellY < f.planting.cellY || (l.planting.cellY === f.planting.cellY && l.planting.cellX < f.planting.cellX)) firstOf.set(k, l);
  }
  for (const l of layers) if (l.tag && !Array.from(firstOf.values()).includes(l)) l.tag = null;
  return layers;
}

/** Weeks of raising before planting out (sowing indoors to transplanting); null when not raised. */
export function raisingWeeks(plant: Pick<Plant, "sowIndoorsWeeks" | "transplantWeeks">): number | null {
  const { sowIndoorsWeeks: sow, transplantWeeks: out } = plant;
  if (sow == null || out == null || out <= sow) return null;
  return out - sow;
}

export function raisingStart(c: CellPlanting, plant: Plant): Date | null {
  const weeks = raisingWeeks(plant);
  const planted = c.plantedDate ? toDate(c.plantedDate) : null;
  return weeks && planted ? addDays(planted, -7 * weeks) : null;
}

/**
 * Whether a bed shows its section bar and year strip: with advanced features as soon as a planting has a
 * date; always when it holds a crop sequence (what exists stays visible).
 */
/**
 * Section bar and year strip: only for a bed with a crop sequence (two crops after each other on the same
 * ground). A dated bed without one looks as before, with or without advanced features.
 */
export function showSequence(bed: Pick<Bed, "cells">): boolean {
  return hasSuccession(bed);
}

/** Standing time of the plantings of `bed` outside a hook (clearing date, else the computed end). */
export function seasonSpanOf(bed: Bed, plantMap: Map<string, Plant>, lastFrostDate: string, now: Date): (c: CellPlanting) => Span {
  const protectionWeeks = getFrostProtectionWeeks(bed);
  return (c) => plantingSpan(c, plantMap, { lastFrostDate, now, protectionWeeks });
}

/**
 * The plantings shown in a section: what stands in its window, and plantings that stand at no time of the
 * season's year (old data, a later year), which stay in every section as before.
 */
export function sectionLayers(bed: Pick<Bed, "cells">, section: Section, year: number, spanOf: (c: CellPlanting) => Span): Layer[] {
  return withOutsideYear(bed, year, spanOf, (inYear) => layersIn(inYear, sectionWindow(section, year), spanOf, section.kind === "change"));
}

/** Runs `layers` on the plantings of the season's year; plantings standing at no time of it are added as fill. */
function withOutsideYear(bed: Pick<Bed, "cells">, year: number, spanOf: (c: CellPlanting) => Span, layers: (inYear: Pick<Bed, "cells">) => Layer[]): Layer[] {
  const yearWindow = { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) };
  const outside = new Set(bed.cells.filter((c) => !touches(spanOf(c), yearWindow)));
  const inYear = outside.size > 0 ? { cells: bed.cells.filter((c) => !outside.has(c)) } : bed;
  const always: Layer[] = [...outside].map((c) => ({ planting: c, span: spanOf(c), role: "fill", leaving: false, tag: null, more: 0 }));
  return [...layers(inYear), ...always];
}

/** The garden season of `year`: from the last frost (the setting, moved into the year) to the estimated first frost. */
export function seasonWindow(year: number, lastFrostDate: string): Window {
  const start = seasonFrost(lastFrostDate, new Date(year, 0, 1));
  return { start, end: estimateFirstFrost(start) };
}

/**
 * The whole season's year: on shared ground the main crop fills – the one standing longest in the garden season
 * (`seasonWindow`), then the one standing longest in the year, then the earlier – the others are badges. No date
 * tags or hatching.
 */
export function seasonLayers(bed: Pick<Bed, "cells">, spanOf: (c: CellPlanting) => Span, year: number, lastFrostDate: string): Layer[] {
  const window = sectionWindow({ from: 0, to: 11 }, year);
  const rank = seasonWindow(year, lastFrostDate);
  return withOutsideYear(bed, year, spanOf, (inYear) => layersIn(inYear, window, spanOf, false, true, rank));
}

/** A main crop of the season with the crops on its ground before and after it, each in time order. */
export interface SeasonChain {
  main: CellPlanting;
  before: CellPlanting[];
  after: CellPlanting[];
}

function chainsOf(layers: Layer[]): SeasonChain[] {
  const badges = layers.filter((l) => l.role === "badge");
  const byStart = (a: Layer, b: Layer) => startMs(a.span) - startMs(b.span);
  // A badge belongs to the main crops on its ground; one on no main crop's ground (garlic only on the row the
  // lettuce shares with the potato) goes to the main crops its overlapping badges belong to.
  const reach = new Map<Layer, Set<Layer>>();
  const fills = layers.filter((l) => l.role === "fill");
  // Only a badge on no main crop's ground is taken over other badges, so chains stay with their own ground.
  const orphan = new Set(badges.filter((b) => !fills.some((f) => rectsOverlap(rectOf(b.planting), rectOf(f.planting)))));
  for (const fill of layers) {
    if (fill.role !== "fill") continue;
    const seen = new Set(badges.filter((b) => rectsOverlap(rectOf(b.planting), rectOf(fill.planting))));
    for (let grew = true; grew; ) {
      grew = false;
      for (const b of badges) {
        if (seen.has(b) || !orphan.has(b) || ![...seen].some((o) => rectsOverlap(rectOf(o.planting), rectOf(b.planting)))) continue;
        seen.add(b);
        grew = true;
      }
    }
    reach.set(fill, seen);
  }
  const chains: SeasonChain[] = [];
  for (const fill of layers) {
    if (fill.role !== "fill") continue;
    const here = [...reach.get(fill)!].sort(byStart);
    if (here.length === 0) continue;
    const s = startMs(fill.span);
    chains.push({
      main: fill.planting,
      before: here.filter((b) => startMs(b.span) < s).map((b) => b.planting),
      after: here.filter((b) => startMs(b.span) >= s).map((b) => b.planting),
    });
  }
  return chains;
}

/**
 * Each main crop of the season (`seasonLayers`) with the other crops on its ground: before it if they start
 * earlier, else after it. A crop over two main crops is in both chains. Main crops alone are left out.
 */
export function seasonChains(bed: Pick<Bed, "cells">, spanOf: (c: CellPlanting) => Span, year: number, lastFrostDate: string): SeasonChain[] {
  return chainsOf(seasonLayers(bed, spanOf, year, lastFrostDate));
}

/** The bed as the overview and the print show it: the season's fills, the badges and their chains. A bed without a sequence: unchanged. */
export function bedInSeason<B extends Pick<Bed, "cells">>(bed: B, spanOf: (c: CellPlanting) => Span, year: number, lastFrostDate: string): { bed: B; badges: CellPlanting[]; chains: SeasonChain[] } {
  if (!hasSuccession(bed)) return { bed, badges: [], chains: [] };
  const layers = seasonLayers(bed, spanOf, year, lastFrostDate);
  const badge = new Set(layers.filter((l) => l.role === "badge").map((l) => l.planting));
  return { bed: { ...bed, cells: bed.cells.filter((c) => !badge.has(c)) }, badges: bed.cells.filter((c) => badge.has(c)), chains: chainsOf(layers) };
}

/** The plantings standing on `at` (start <= at < end); undated ones always. A bed without a sequence: all cells, unchanged. */
/** The crops standing in the bed at `at` (a plant group: all its members), each once. */
export function cropIdsAt(bed: Pick<Bed, "cells">, spanOf: (c: CellPlanting) => Span, at: Date): string[] {
  return [...new Set(bedCellsAt(bed, spanOf, at).flatMap(cropIdsOf))];
}

export function bedCellsAt(bed: Pick<Bed, "cells">, spanOf: (c: CellPlanting) => Span, at: Date): CellPlanting[] {
  if (!hasSuccession(bed)) return bed.cells;
  const t = at.getTime();
  return bed.cells.filter((c) => { const s = spanOf(c); return startMs(s) <= t && t < endMs(s); });
}

/** Free cells of the bed on `at` (paths and plantings standing then do not count). */
export function freeCellsAt(bed: Pick<Bed, "cells" | "width" | "height" | "paths">, spanOf: (c: CellPlanting) => Span, at: Date): number {
  return bed.width * bed.height - new Set(bed.paths ?? []).size - occupiedCellCount({ cells: bedCellsAt(bed, spanOf, at) });
}
