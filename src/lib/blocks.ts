import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { DEFAULT_STATION_CM, multisowPreset, sowsInStations } from "@/lib/multisow";

export const FREE_CELL_CM = 10;
export const NEIGHBOUR_GAP_CM = 30;
export { DEFAULT_STATION_CM };

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Spacing = Pick<Plant, "spacingCm" | "rowSpacingCm" | "multisow" | "multisowPerStation" | "multisowInRowCm" | "multisowBetweenRowsCm">;
type RowDir = "length" | "width";

export function isFreeBed(bed: Pick<Bed, "layout">): boolean {
  return bed.layout === "free";
}

export function cellSizeOf(bed: Pick<Bed, "cellSizeCm">, gridCellSizeCm: number): number {
  return bed.cellSizeCm ?? gridCellSizeCm;
}

export function rectOf(c: CellPlanting): Rect {
  return { x: c.cellX, y: c.cellY, w: c.spanX ?? 1, h: c.spanY ?? 1 };
}

/** The rect spanned by two corner cells (in any order). */
export function spanRect(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
}

function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/** Cell of a planting key "x-y" (also with a suffix, e.g. "x-y-stamp"); x and y may be negative. */
export function parseCellKey(key: string): { x: number; y: number } | null {
  const m = /^(-?\d+)-(-?\d+)(?:-|$)/.exec(key);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

export function plantingAt(bed: Pick<Bed, "cells">, x: number, y: number): CellPlanting | undefined {
  return bed.cells.find((c) => contains(rectOf(c), x, y));
}

/** Kind of a free-bed planting: missing means "row". */
export type PlantingKind = "single" | "row";
/** Length of a newly placed row. */
export const DEFAULT_ROW_CM = 100;

const EPS = 1e-6;

export function kindOf(c: Pick<CellPlanting, "kind">): PlantingKind {
  return c.kind ?? "row";
}

/** A new planting in a free bed is always a single first; a row is pulled up from it (inspector, handles). */
export const NEW_PLANTING_KIND: PlantingKind = "single";

function dirOf(c: Pick<CellPlanting, "rowDir">): RowDir {
  return c.rowDir ?? "length";
}

export function blockSpacing(
  c: Pick<CellPlanting, "perStation" | "stationSpacingCm" | "stationRowSpacingCm">,
  plant: Spacing,
): { inRowCm: number; betweenRowsCm: number } {
  if ((c.perStation ?? 1) > 1) {
    return {
      inRowCm: c.stationSpacingCm ?? DEFAULT_STATION_CM,
      betweenRowsCm: c.stationRowSpacingCm ?? DEFAULT_STATION_CM,
    };
  }
  return { inRowCm: plant.spacingCm, betweenRowsCm: plant.rowSpacingCm || plant.spacingCm };
}

const cellsFor = (cm: number, cellSizeCm: number) => Math.max(1, Math.ceil(cm / cellSizeCm - EPS));

/**
 * The size a planting needs. Single: fixed tile, the shorter side E-W for "length"
 * (swapped for "width"). Row: fixed width across the row × minimum length along it.
 */
export function footprint(
  c: Pick<CellPlanting, "kind" | "rowDir" | "perStation" | "stationSpacingCm" | "stationRowSpacingCm">,
  plant: Spacing,
  cellSizeCm: number,
): { w: number; h: number } {
  const { inRowCm, betweenRowsCm } = blockSpacing(c, plant);
  const along = cellsFor(inRowCm, cellSizeCm);
  const across = cellsFor(betweenRowsCm, cellSizeCm);
  const length = dirOf(c) === "length";
  if (kindOf(c) === "single") {
    const short = Math.min(along, across), long = Math.max(along, across);
    return length ? { w: short, h: long } : { w: long, h: short };
  }
  return length ? { w: across, h: along } : { w: along, h: across };
}

/** Extent along `rowDir` in cells (for a single: its extent in that direction). */
export function rowLengthCells(c: CellPlanting): number {
  const { w, h } = rectOf(c);
  return dirOf(c) === "length" ? h : w;
}

/** Stations of a planting: 1 for a single, floor(length ÷ a) for a row. */
export function stationCount(c: CellPlanting, plant: Spacing, cellSizeCm: number): number {
  if (kindOf(c) === "single") return 1;
  const { inRowCm } = blockSpacing(c, plant);
  return Math.floor((rowLengthCells(c) * cellSizeCm) / inRowCm + EPS);
}

export function plantCount(c: CellPlanting, plant: Spacing, bed: Bed, gridCellSizeCm: number): number {
  // A grid cell is one station: its plants per station (1 without multisowing).
  if (!isFreeBed(bed)) return c.perStation ?? 1;
  return stationCount(c, plant, cellSizeOf(bed, gridCellSizeCm)) * (c.perStation ?? 1);
}

/**
 * Centres of every station in bed coordinates (cm). Single: the rect centre. Row: on
 * the centre line across, centred along the row (the remainder split on both ends).
 */
export function stationCentresCm(c: CellPlanting, plant: Spacing, cellSizeCm: number): { x: number; y: number }[] {
  const r = rectOf(c);
  const cx = (r.x + r.w / 2) * cellSizeCm;
  const cy = (r.y + r.h / 2) * cellSizeCm;
  if (kindOf(c) === "single") return [{ x: cx, y: cy }];
  const { inRowCm } = blockSpacing(c, plant);
  const n = stationCount(c, plant, cellSizeCm);
  const length = dirOf(c) === "length";
  const startCm = (length ? r.y : r.x) * cellSizeCm;
  const lenCm = rowLengthCells(c) * cellSizeCm;
  const first = startCm + (lenCm - n * inRowCm) / 2 + inRowCm / 2;
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < n; k++) {
    const along = first + k * inRowCm;
    out.push(length ? { x: cx, y: along } : { x: along, y: cy });
  }
  return out;
}

/** Plants in a bed: grid beds count each cell's station (1 without multisowing), free beds the stations of every block (0 for unknown plants). */
export function bedPlantTotal(bed: Bed, plantMap: Map<string, Plant> | null, gridCellSizeCm: number): number {
  if (!isFreeBed(bed)) return bed.cells.reduce((n, c) => n + (c.perStation ?? 1), 0);
  let total = 0;
  for (const c of bed.cells) {
    const plant = plantMap?.get(c.plantId);
    if (plant) total += plantCount(c, plant, bed, gridCellSizeCm);
  }
  return total;
}

/** Grid cells covered by plantings (sum of the span areas; one per cell in a grid bed). */
export function occupiedCellCount(bed: Pick<Bed, "cells">): number {
  return bed.cells.reduce((s, c) => {
    const { w, h } = rectOf(c);
    return s + w * h;
  }, 0);
}

const inRange = (v: number, max: number) => v >= -EPS && v <= max + EPS;

/**
 * Every plant centre lies in the bed (on the edge allowed). A row's line across is
 * always checked; along the row its station centres, or, without a plant or without
 * a single station, the whole rect. A single: its centre.
 */
export function centresInBed(bed: Bed, c: CellPlanting, plant: Spacing | undefined): boolean {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const W = bed.width * cs, H = bed.height * cs;
  const r = rectOf(c);
  const cx = (r.x + r.w / 2) * cs, cy = (r.y + r.h / 2) * cs;
  if (kindOf(c) === "single") return inRange(cx, W) && inRange(cy, H);
  const length = dirOf(c) === "length";
  if (!(length ? inRange(cx, W) : inRange(cy, H))) return false;
  const centres = plant ? stationCentresCm(c, plant, cs) : [];
  if (centres.length > 0) return centres.every((p) => inRange(p.x, W) && inRange(p.y, H));
  return length ? r.y >= 0 && r.y + r.h <= bed.height : r.x >= 0 && r.x + r.w <= bed.width;
}

/** The part of the planting inside the bed, in m². */
export function blockAreaM2(c: CellPlanting, bed: Pick<Bed, "width" | "height">, cellSizeCm: number): number {
  const r = rectOf(c);
  const w = Math.max(0, Math.min(r.x + r.w, bed.width) - Math.max(r.x, 0));
  const h = Math.max(0, Math.min(r.y + r.h, bed.height) - Math.max(r.y, 0));
  return ((w * cellSizeCm) / 100) * ((h * cellSizeCm) / 100);
}

export type Side = "n" | "e" | "s" | "w";

/** The part of `r` inside a bed of `width` × `height` cells, and the sides where `r` sticks out. */
export function visiblePart(r: Rect, width: number, height: number): { rect: Rect; overhang: Side[] } {
  const x = Math.max(r.x, 0);
  const y = Math.max(r.y, 0);
  const rect = { x, y, w: Math.max(1, Math.min(r.x + r.w, width) - x), h: Math.max(1, Math.min(r.y + r.h, height) - y) };
  const overhang: Side[] = [];
  if (r.y < 0) overhang.push("n");
  if (r.x + r.w > width) overhang.push("e");
  if (r.y + r.h > height) overhang.push("s");
  if (r.x < 0) overhang.push("w");
  return { rect, overhang };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * The planting may stand here: all centres in the bed, no overlap with other
 * plantings (whole rects, also outside the bed), no path cell of the bed under it.
 */
export function fitsPlanting(bed: Bed, c: CellPlanting, plant: Spacing | undefined, ignore?: CellPlanting): boolean {
  const rect = rectOf(c);
  if (rect.w < 1 || rect.h < 1) return false;
  if (!centresInBed(bed, c, plant)) return false;
  if (bed.cells.some((o) => o !== ignore && o !== c && overlaps(rectOf(o), rect))) return false;
  for (const key of bed.paths ?? []) {
    const [px, py] = key.split("-").map(Number);
    if (contains(rect, px, py)) return false;
  }
  return true;
}

/** Spans the planting needs when it is narrower across (row) or smaller (single) than its rule; else null. */
export function tooTight(c: CellPlanting, plant: Spacing, cellSizeCm: number): { w: number; h: number } | null {
  const need = footprint(c, plant, cellSizeCm);
  const { w, h } = rectOf(c);
  if (kindOf(c) === "single") return w < need.w || h < need.h ? need : null;
  if (dirOf(c) === "length") return w < need.w ? { w: need.w, h } : null;
  return h < need.h ? { w, h: need.h } : null;
}

/** Top-left cell for a planting of `spans` placed at `tap`: centred on it, a row starts there along its direction. */
export function anchorTopLeft(
  spans: { w: number; h: number },
  kind: PlantingKind,
  rowDir: RowDir,
  tap: { x: number; y: number },
): { x: number; y: number } {
  const x = tap.x - Math.floor(spans.w / 2);
  const y = tap.y - Math.floor(spans.h / 2);
  if (kind === "single") return { x, y };
  return rowDir === "length" ? { x, y: tap.y } : { x: tap.x, y };
}

function withLength(c: CellPlanting, len: number): CellPlanting {
  return dirOf(c) === "length" ? { ...c, spanY: len } : { ...c, spanX: len };
}

/** `c` with its length along the row, shortened from `len` down to the minimum until it fits; else null. */
function longestFit(
  bed: Bed, c: CellPlanting, len: number, plant: Spacing, min: number, ignore?: CellPlanting,
): CellPlanting | null {
  for (let l = len; l >= Math.max(1, min); l--) {
    const next = withLength(c, l);
    if (fitsPlanting(bed, next, plant, ignore)) return next;
  }
  return null;
}

function minLength(c: CellPlanting, plant: Spacing, cellSizeCm: number): number {
  const fp = footprint({ ...c, kind: "row" }, plant, cellSizeCm);
  return dirOf(c) === "length" ? fp.h : fp.w;
}

/**
 * What a new planting of `plant` starts with from its master data: a plant sown in
 * stations gets its station preset (plants per station, station spacing); others nothing.
 */
export function plantingBase(plant: Spacing): Partial<CellPlanting> {
  if (!sowsInStations(plant)) return {};
  const p = multisowPreset(plant);
  return { perStation: p.perStation, stationSpacingCm: p.inRowCm, stationRowSpacingCm: p.betweenRowsCm };
}

/** `base` with the plant's station preset, unless it already says how many per station. */
function withPlantingBase(base: CellPlanting, plant: Spacing): CellPlanting {
  return base.perStation === undefined ? { ...plantingBase(plant), ...base } : base;
}

/**
 * A new planting tapped at `tap`: kind from the base, else a single; rows along the length. A row
 * is 1 m long, shortened down to its minimum length until it fits; null if nothing fits.
 */
export function newPlanting(bed: Bed, tap: { x: number; y: number }, given: CellPlanting, plant: Spacing): CellPlanting | null {
  const base = withPlantingBase(given, plant);
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const kind = base.kind ?? NEW_PLANTING_KIND;
  const rowDir: RowDir = "length";
  const fp = footprint({ ...base, kind, rowDir }, plant, cs);
  if (kind === "single") {
    const at = anchorTopLeft(fp, kind, rowDir, tap);
    const c: CellPlanting = { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: fp.h };
    return fitsPlanting(bed, c, plant) ? c : null;
  }
  const len = Math.max(fp.h, Math.round(DEFAULT_ROW_CM / cs));
  const at = anchorTopLeft({ w: fp.w, h: len }, kind, rowDir, tap);
  const c: CellPlanting = { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: len };
  return longestFit(bed, c, len, plant, fp.h);
}

/** A planting as it would look before placing it at `tap`, and whether it fits there. */
export interface PlantingPreview {
  planting: CellPlanting;
  fits: boolean;
}

/**
 * Preview for placing at `tap`: exactly what `newPlanting` creates; when nothing fits,
 * the planting in full size (row: start length) at the same anchor, marked as not fitting.
 */
export function previewPlace(bed: Bed, tap: { x: number; y: number }, given: CellPlanting, plant: Spacing): PlantingPreview {
  const made = newPlanting(bed, tap, given, plant);
  const base = withPlantingBase(given, plant);
  if (made) return { planting: made, fits: true };
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const kind = base.kind ?? NEW_PLANTING_KIND;
  const rowDir: RowDir = "length";
  const fp = footprint({ ...base, kind, rowDir }, plant, cs);
  const h = kind === "single" ? fp.h : Math.max(fp.h, Math.round(DEFAULT_ROW_CM / cs));
  const at = anchorTopLeft({ w: fp.w, h }, kind, rowDir, tap);
  return { planting: { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: h }, fits: false };
}

/** Turning changes something: always for a row (its direction), for a single only if its footprint is not square. */
export function canRotate(
  c: Pick<CellPlanting, "kind" | "rowDir" | "perStation" | "stationSpacingCm" | "stationRowSpacingCm">,
  plant: Spacing,
  cellSizeCm: number,
): boolean {
  if (kindOf(c) === "row") return true;
  const { w, h } = footprint(c, plant, cellSizeCm);
  return w !== h;
}

/**
 * Turns the planting, top-left corner fixed. Row: same length (shortened down to
 * the minimum until it fits), same width. Single: spans swapped. Null if nothing fits.
 */
export function rotatePlanting(bed: Bed, c: CellPlanting, plant: Spacing): CellPlanting | null {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const rowDir: RowDir = dirOf(c) === "length" ? "width" : "length";
  const { w, h } = rectOf(c);
  const turned: CellPlanting = { ...c, rowDir, spanX: h, spanY: w };
  if (kindOf(c) === "single") return fitsPlanting(bed, turned, plant, c) ? turned : null;
  const len = rowLengthCells(turned);
  return longestFit(bed, turned, len, plant, Math.min(len, minLength(turned, plant, cs)), c);
}

/**
 * Switches between single and row at the top-left corner. Row → single: the
 * single's size, oriented like the row. Single → row: N-S, length = the N-S extent
 * (at least the minimum length). Null if the result does not fit.
 */
export function switchKind(bed: Bed, c: CellPlanting, plant: Spacing, kind: PlantingKind): CellPlanting | null {
  if (kindOf(c) === kind) return { ...c, kind };
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  let next: CellPlanting;
  if (kind === "single") {
    const fp = footprint({ ...c, kind }, plant, cs);
    next = { ...c, kind, rowDir: dirOf(c), spanX: fp.w, spanY: fp.h };
  } else {
    const fp = footprint({ ...c, kind, rowDir: "length" }, plant, cs);
    next = { ...c, kind, rowDir: "length", spanX: fp.w, spanY: Math.max(rectOf(c).h, fp.h) };
  }
  return fitsPlanting(bed, next, plant, c) ? next : null;
}

/**
 * Applies spacing-relevant updates (per station, station spacing, plant) and resizes
 * the planting to its rule (row: width across; single: tile size) when that fits.
 * Otherwise the rect stays (the planting may then be "zu eng"); a row whose station
 * centres would then leave the bed is shortened at its end until they are inside.
 */
export function refitSpacing(bed: Bed, c: CellPlanting, updates: Partial<CellPlanting>, plant: Spacing): CellPlanting {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const next: CellPlanting = { ...c, ...updates };
  const fp = footprint(next, plant, cs);
  let sized: CellPlanting;
  if (kindOf(next) === "single") sized = { ...next, spanX: fp.w, spanY: fp.h };
  else if (dirOf(next) === "length") sized = { ...next, spanX: fp.w };
  else sized = { ...next, spanY: fp.h };
  if (fitsPlanting(bed, sized, plant, c)) return sized;
  // The new spacing may move a row's end stations over the bed edge: shorten it
  // (start kept, not below the minimum) until every centre is in the bed.
  if (kindOf(next) === "row" && !centresInBed(bed, next, plant)) {
    const len = rowLengthCells(next);
    const min = Math.max(1, Math.min(len, minLength(next, plant, cs)));
    for (let l = len - 1; l >= min; l--) {
      const shorter = withLength(next, l);
      if (centresInBed(bed, shorter, plant)) return shorter;
    }
  }
  // Nothing better: the rect stays (marked too tight or outside).
  return next;
}

/** Values from `to` back to `from` (inclusive), nearest to `to` first. */
function walkBack(to: number, from: number): number[] {
  const step = to <= from ? 1 : -1;
  const out: number[] = [];
  for (let v = to; v !== from + step; v += step) out.push(v);
  return out;
}

/**
 * The resize a drag towards `target` may really do for a row: only the two ends
 * along `rowDir` move, as close to the target as possible, not below the minimum
 * length (or the row's own length if already shorter) and only where
 * `fitsPlanting` holds. When nothing fits, the row's own rect.
 */
export function clampRowResize(bed: Bed, c: CellPlanting, target: Rect, plant: Spacing): Rect {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const own = rectOf(c);
  const length = dirOf(c) === "length";
  const min = Math.min(rowLengthCells(c), minLength(c, plant, cs));
  const ownStart = length ? own.y : own.x;
  const ownEnd = ownStart + rowLengthCells(c);
  const tStart = length ? target.y : target.x;
  const tEnd = tStart + (length ? target.h : target.w);
  let best: Rect | null = null;
  let bestScore = Infinity;
  for (const s of walkBack(tStart, ownStart)) for (const e of walkBack(tEnd, ownEnd)) {
    if (e - s < min) continue;
    // Distance to the target's ends; ties go to the longer row.
    const score = (Math.abs(s - tStart) + Math.abs(e - tEnd)) * 1e6 - (e - s);
    if (score >= bestScore) continue;
    const rect = length ? { ...own, y: s, h: e - s } : { ...own, x: s, w: e - s };
    if (!fitsPlanting(bed, { ...c, cellX: rect.x, cellY: rect.y, spanX: rect.w, spanY: rect.h }, plant, c)) continue;
    best = rect;
    bestScore = score;
  }
  return best ?? own;
}

/**
 * The rect for a row length typed in the inspector (`cells` along the row). The
 * start stays and the far end moves; if the row hangs over the start edge and that
 * keeps the length from fitting (its first plants would leave the bed), the start
 * moves into the bed instead of the length growing. Too long is clamped as usual.
 */
export function rowLengthRect(bed: Bed, c: CellPlanting, cells: number, plant: Spacing): Rect {
  const own = rectOf(c);
  const length = dirOf(c) === "length";
  const at = (start: number): Rect => (length ? { ...own, y: start, h: cells } : { ...own, x: start, w: cells });
  const got = (r: Rect) => (length ? r.h : r.w);
  const start = length ? own.y : own.x;
  const kept = clampRowResize(bed, c, at(start), plant);
  if (got(kept) === cells) return kept;
  const inside = Math.max(0, Math.min(start, (length ? bed.height : bed.width) - cells));
  if (inside === start) return kept;
  const moved = clampRowResize(bed, c, at(inside), plant);
  return Math.abs(got(moved) - cells) < Math.abs(got(kept) - cells) ? moved : kept;
}

export function rectGapCm(a: Rect, b: Rect, cellSizeCm: number): number {
  const gx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
  const gy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.max(gx, gy) * cellSizeCm;
}

/**
 * The bed resized to `width` × `height`. Singles whose centre leaves the bed are
 * removed. Rows are shortened along their direction (start fixed) until all centres
 * are in the bed; rows whose line is outside, or that fall below their minimum
 * length, are removed. Unknown plants: only the rect end is cut to the bed edge.
 * Paths outside go.
 */
export function clipBed(
  bed: Bed,
  width: number,
  height: number,
  plantMap: Map<string, Plant>,
): { bed: Bed; clipped: number; removed: CellPlanting[] } {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const sized: Bed = { ...bed, width, height };
  const cells: CellPlanting[] = [];
  const removed: CellPlanting[] = [];
  let clipped = 0;
  for (const c of bed.cells) {
    const plant = plantMap.get(c.plantId);
    if (kindOf(c) === "single") {
      if (centresInBed(sized, c, plant)) cells.push(c);
      else removed.push(c);
      continue;
    }
    // Rows: the line across must stay in the bed.
    const r = rectOf(c);
    const length = dirOf(c) === "length";
    const lineCm = (length ? r.x + r.w / 2 : r.y + r.h / 2) * cs;
    if (!inRange(lineCm, (length ? width : height) * cs)) {
      removed.push(c);
      continue;
    }
    const len = rowLengthCells(c);
    if (plant ? centresInBed(sized, c, plant) : (length ? r.y + r.h : r.x + r.w) <= (length ? height : width)) {
      cells.push(c);
      continue;
    }
    let next: CellPlanting | null = null;
    if (plant) {
      const min = minLength(c, plant, cs);
      for (let l = len - 1; l >= min; l--) {
        const cand = withLength(c, l);
        if (centresInBed(sized, cand, plant)) {
          next = cand;
          break;
        }
      }
    } else {
      const l = length ? height - r.y : width - r.x;
      if (l >= 1) next = withLength(c, l);
    }
    if (next) {
      clipped++;
      cells.push(next);
    } else removed.push(c);
  }
  const paths = bed.paths?.filter((key) => {
    const [x, y] = key.split("-").map(Number);
    return x < width && y < height;
  });
  return { bed: { ...sized, cells, ...(paths ? { paths } : {}) }, clipped, removed };
}

export type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const RESIZE_HANDLES: ResizeHandle[] = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];

/**
 * The rect after dragging `handle` by whole cells: only that handle's edges move.
 * Dragged past the opposite edge, the span stays 1 at that edge (no mirroring).
 */
export function resizeTarget(rect: Rect, handle: ResizeHandle, dxCells: number, dyCells: number): Rect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.w;
  let bottom = rect.y + rect.h;
  if (handle.includes("w")) left = Math.min(left + dxCells, right - 1);
  if (handle.includes("e")) right = Math.max(right + dxCells, left + 1);
  if (handle.includes("n")) top = Math.min(top + dyCells, bottom - 1);
  if (handle.includes("s")) bottom = Math.max(bottom + dyCells, top + 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}
