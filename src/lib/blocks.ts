import type { Bed, CellPlanting, Garden } from "@/types/garden";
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

/** The rect lies wholly in the bed (its area ends at the edge at the latest). */
export function rectInBed(bed: Pick<Bed, "width" | "height">, r: Rect): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= bed.width && r.y + r.h <= bed.height;
}

/** `r` moved (not resized) as little as possible into the bed; wider than the bed: at 0. */
export function shiftIntoBed(bed: Pick<Bed, "width" | "height">, r: Rect): Rect {
  const clamp = (v: number, size: number, max: number) => Math.max(0, Math.min(v, max - size));
  return { ...r, x: clamp(r.x, r.w, bed.width), y: clamp(r.y, r.h, bed.height) };
}

/** `c` placed at the rect `r`. */
function atRect(c: CellPlanting, r: Rect): CellPlanting {
  return { ...c, cellX: r.x, cellY: r.y, spanX: r.w, spanY: r.h };
}

/** `c` moved into the bed (see shiftIntoBed). */
function snapped(bed: Pick<Bed, "width" | "height">, c: CellPlanting): CellPlanting {
  return atRect(c, shiftIntoBed(bed, rectOf(c)));
}

/** The planting's area in m² (it lies wholly in the bed). */
// `_bed` stays for the callers (the area no longer depends on the bed: plantings lie wholly in it).
export function blockAreaM2(c: CellPlanting, _bed: Pick<Bed, "width" | "height">, cellSizeCm: number): number {
  const r = rectOf(c);
  return ((r.w * cellSizeCm) / 100) * ((r.h * cellSizeCm) / 100);
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * The planting may stand here: its whole rect in the bed, no overlap with other
 * plantings, no path cell of the bed under it.
 */
// `_plant` stays for the callers (the rule used to look at the plant centres; now only the rect counts).
export function fitsPlanting(bed: Bed, c: CellPlanting, _plant: Spacing | undefined, ignore?: CellPlanting): boolean {
  const rect = rectOf(c);
  if (rect.w < 1 || rect.h < 1) return false;
  if (!rectInBed(bed, rect)) return false;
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
    const c = snapped(bed, { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: fp.h });
    return fitsPlanting(bed, c, plant) ? c : null;
  }
  const len = Math.max(fp.h, Math.round(DEFAULT_ROW_CM / cs));
  const at = anchorTopLeft({ w: fp.w, h: len }, kind, rowDir, tap);
  const c: CellPlanting = { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: len };
  return rowFit(bed, c, len, plant, fp.h);
}

/**
 * A row moved into the bed: longer than the bed it is cut to the bed's length first, then the
 * whole rect moves in (at the edge it ends there) and is shortened at its far end, down to `min`,
 * until it fits; if even that does not fit, the shortest row moved wholly in.
 */
function rowFit(bed: Bed, c: CellPlanting, len: number, plant: Spacing, min: number, ignore?: CellPlanting): CellPlanting | null {
  const room = dirOf(c) === "length" ? bed.height : bed.width;
  const full = Math.min(len, room);
  const moved = snapped(bed, withLength(c, full));
  const fit = longestFit(bed, moved, full, plant, Math.min(min, full), ignore);
  if (fit) return fit;
  const shortest = snapped(bed, withLength(moved, Math.max(1, Math.min(min, full))));
  return fitsPlanting(bed, shortest, plant, ignore) ? shortest : null;
}

/**
 * A copy of `template` placed at `tap`, all but the position kept: same kind, direction and spans.
 * Snapped into the bed; a row longer than the bed is cut to it. Never shortened to dodge a
 * neighbour: on an occupied spot or a path the result says it does not fit.
 */
function pasteAt(bed: Bed, tap: { x: number; y: number }, template: CellPlanting): CellPlanting {
  const kind = kindOf(template);
  const rowDir = dirOf(template);
  const { w, h } = rectOf(template);
  const sized = kind === "row" && rowDir === "length" ? { w, h: Math.min(h, bed.height) }
    : kind === "row" ? { w: Math.min(w, bed.width), h } : { w, h };
  const at = anchorTopLeft(sized, kind, rowDir, tap);
  return snapped(bed, { ...template, cellX: at.x, cellY: at.y, spanX: sized.w, spanY: sized.h });
}

/** The pasted copy of `template` at `tap` (see `pasteAt`), or null if it does not fit there. */
export function pastedPlanting(bed: Bed, tap: { x: number; y: number }, template: CellPlanting, plant: Spacing): CellPlanting | null {
  const c = pasteAt(bed, tap, template);
  return fitsPlanting(bed, c, plant) ? c : null;
}

/** Preview for pasting at `tap`: the copy where it would land, and whether it fits there. */
export function previewPaste(bed: Bed, tap: { x: number; y: number }, template: CellPlanting, plant: Spacing): PlantingPreview {
  const c = pasteAt(bed, tap, template);
  return { planting: c, fits: fitsPlanting(bed, c, plant) };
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
  // A red row starts at the tap (like one placed there) and ends at the bed edge at the latest.
  const start = Math.max(fp.h, Math.round(DEFAULT_ROW_CM / cs));
  const h = kind === "single" ? fp.h : Math.max(1, Math.min(start, bed.height - tap.y));
  const at = anchorTopLeft({ w: fp.w, h }, kind, rowDir, tap);
  return { planting: snapped(bed, { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: h }), fits: false };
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
  if (kindOf(c) === "single") {
    const moved = snapped(bed, turned);
    return fitsPlanting(bed, moved, plant, c) ? moved : null;
  }
  const len = rowLengthCells(turned);
  return rowFit(bed, turned, len, plant, Math.min(len, minLength(turned, plant, cs)), c);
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
  next = snapped(bed, next);
  return fitsPlanting(bed, next, plant, c) ? next : null;
}

/**
 * Applies spacing-relevant updates (per station, station spacing, plant) and resizes
 * the planting to its rule (row: width across; single: tile size) when that fits,
 * moved into the bed if it grows over the edge. Otherwise the rect stays (the
 * planting may then be "zu eng").
 */
export function refitSpacing(bed: Bed, c: CellPlanting, updates: Partial<CellPlanting>, plant: Spacing): CellPlanting {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const next: CellPlanting = { ...c, ...updates };
  const fp = footprint(next, plant, cs);
  let sized: CellPlanting;
  if (kindOf(next) === "single") sized = { ...next, spanX: fp.w, spanY: fp.h };
  else if (dirOf(next) === "length") sized = { ...next, spanX: fp.w };
  else sized = { ...next, spanY: fp.h };
  // A grown planting at the edge moves into the bed.
  const moved = snapped(bed, sized);
  if (fitsPlanting(bed, moved, plant, c)) return moved;
  // Nothing better: the rect stays (marked too tight).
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
 * The rect for a row length typed in the inspector (`cells` along the row): the start
 * stays, the far end moves; too long stops at the edge or the next planting.
 */
export function rowLengthRect(bed: Bed, c: CellPlanting, cells: number, plant: Spacing): Rect {
  const own = rectOf(c);
  const target = dirOf(c) === "length" ? { ...own, h: cells } : { ...own, w: cells };
  return clampRowResize(bed, c, target, plant);
}

export function rectGapCm(a: Rect, b: Rect, cellSizeCm: number): number {
  const gx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
  const gy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.max(gx, gy) * cellSizeCm;
}

/**
 * The bed resized to `width` × `height`. Singles that no longer lie in the bed move in
 * where that is free, else they are removed. Rows are shortened along their direction
 * (start fixed) until they lie in the bed; rows sticking out across, or that would fall
 * below their minimum length (unknown plants: 1 cell), are removed. Paths outside go.
 */
export function clipBed(
  bed: Bed,
  width: number,
  height: number,
  plantMap: Map<string, Plant>,
): { bed: Bed; clipped: number; removed: CellPlanting[] } {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const paths = bed.paths?.filter((key) => {
    const [x, y] = key.split("-").map(Number);
    return x < width && y < height;
  });
  const sized: Bed = { ...bed, width, height, ...(paths ? { paths } : {}) };
  const cells: CellPlanting[] = [];
  const removed: CellPlanting[] = [];
  let clipped = 0;
  bed.cells.forEach((c, i) => {
    const plant = plantMap.get(c.plantId);
    const r = rectOf(c);
    if (rectInBed(sized, r)) {
      cells.push(c);
      return;
    }
    // Free ground: no planting kept so far, none still to come, no path.
    const others = [...cells, ...bed.cells.slice(i + 1)];
    const free = (n: CellPlanting) => fitsPlanting({ ...sized, cells: others }, n, plant);
    if (kindOf(c) === "single") {
      const moved = snapped(sized, c);
      if (free(moved)) {
        clipped++;
        cells.push(moved);
      } else removed.push(c);
      return;
    }
    // A row: across it moves in (as a single does), along it is cut back at its far end.
    const length = dirOf(c) === "length";
    const across = shiftIntoBed(sized, r);
    const inAcross = length ? { ...c, cellX: across.x } : { ...c, cellY: across.y };
    const room = length ? height - r.y : width - r.x;
    const next = withLength(inAcross, Math.min(rowLengthCells(c), room));
    if (room < (plant ? minLength(c, plant, cs) : 1) || !rectInBed(sized, rectOf(next)) || !free(next)) {
      removed.push(c);
      return;
    }
    clipped++;
    cells.push(next);
  });
  return { bed: { ...sized, cells }, clipped, removed };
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

/** The part of `r` inside the bed (w/h 0 when it lies wholly outside). */
function cutToBed(bed: Pick<Bed, "width" | "height">, r: Rect): Rect {
  const x = Math.max(0, r.x), y = Math.max(0, r.y);
  return { x, y, w: Math.max(0, Math.min(r.x + r.w, bed.width) - x), h: Math.max(0, Math.min(r.y + r.h, bed.height) - y) };
}

/** One free bed with every planting wholly inside (see normalizeFreeBedEdges); the same object when nothing sticks out. */
function bedWithoutOverhang(bed: Bed): Bed {
  if (!isFreeBed(bed) || bed.cells.every((c) => rectInBed(bed, rectOf(c)))) return bed;
  const cells = [...bed.cells];
  const pathCells = (bed.paths ?? []).map((key) => key.split("-").map(Number));
  const free = (r: Rect, i: number) =>
    cells.every((o, j) => j === i || !overlaps(rectOf(o), r)) && !pathCells.some(([px, py]) => contains(r, px, py));
  cells.forEach((c, i) => {
    const r = rectOf(c);
    if (rectInBed(bed, r)) return;
    const moved = shiftIntoBed(bed, r);
    if (rectInBed(bed, moved) && free(moved, i)) return void (cells[i] = atRect(c, moved));
    const cut = cutToBed(bed, r);
    if (cut.w > 0 && cut.h > 0) return void (cells[i] = atRect(c, cut));
    // Wholly outside: at the nearest edge, at most bed-sized (kept, even if it now overlaps).
    cells[i] = atRect(c, shiftIntoBed(bed, { ...r, w: Math.min(r.w, bed.width), h: Math.min(r.h, bed.height) }));
  });
  return { ...bed, cells };
}

/**
 * Free beds of `gardens` with no planting over the bed edge (data from before the rule):
 * a planting that sticks out moves into the bed when it is free there (no other planting,
 * no path); otherwise it is cut to the part inside. Nothing is removed. Unchanged data
 * keeps its identity (the same array, gardens and beds), so applying it twice changes nothing.
 */
export function normalizeFreeBedEdges(gardens: Garden[]): Garden[] {
  let changed = false;
  const out = gardens.map((g) => {
    const beds = g.beds.map(bedWithoutOverhang);
    if (beds.every((b, i) => b === g.beds[i])) return g;
    changed = true;
    return { ...g, beds };
  });
  return changed ? out : gardens;
}
