import type { Bed, CellPlanting, Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { DEFAULT_STATION_CM, multisowPreset, sowsInStations } from "@/lib/multisow";
import { groupMinCm, isGroup, isMember, memberCounts, milpaLayout } from "@/lib/plantGroup";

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
export type RowDir = "length" | "width";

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

/** The planting covering (x, y); with `visible` only among those (crop sequences: the chosen section's). */
export function plantingAt(bed: Pick<Bed, "cells">, x: number, y: number, visible?: (c: CellPlanting) => boolean): CellPlanting | undefined {
  return bed.cells.find((c) => contains(rectOf(c), x, y) && (!visible || visible(c)));
}

/** Kind of a free-bed planting: missing means "row". A group (lib/plantGroup) behaves like a row in placing. */
export type PlantingKind = "single" | "row" | "group";
/** Length of a newly placed row. */
export const DEFAULT_ROW_CM = 100;
/** Length of a newly placed plant group (one squash of a milpa). */
export const DEFAULT_GROUP_CM = 150;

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

/** The least spans of a plant group in cells, across and along its rows. */
function groupMinCells(c: Pick<CellPlanting, "group">, cellSizeCm: number): { across: number; along: number } {
  const min = groupMinCm(c.group ?? {});
  return { across: cellsFor(min.across, cellSizeCm), along: cellsFor(min.along, cellSizeCm) };
}

/** A group at least as large as its schema needs (anything else always is). */
function groupBigEnough(c: CellPlanting, cellSizeCm: number): boolean {
  if (!isGroup(c)) return true;
  const min = groupMinCells(c, cellSizeCm);
  const { w, h } = rectOf(c);
  return dirOf(c) === "length" ? w >= min.across && h >= min.along : h >= min.across && w >= min.along;
}

/**
 * The size a planting needs. Single: fixed tile, the shorter side E-W for "length"
 * (swapped for "width"). Row: fixed width across the row × minimum length along it.
 */
export function footprint(
  c: Pick<CellPlanting, "kind" | "rowDir" | "perStation" | "stationSpacingCm" | "stationRowSpacingCm" | "group">,
  plant: Spacing,
  cellSizeCm: number,
): { w: number; h: number } {
  if (isGroup(c)) {
    const min = groupMinCells(c, cellSizeCm);
    return dirOf(c) === "length" ? { w: min.across, h: min.along } : { w: min.along, h: min.across };
  }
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
  if (isMember(c)) return 1;
  if (isGroup(c)) return milpaLayout(c, cellSizeCm).corn.length;
  if (kindOf(c) === "single") return 1;
  const { inRowCm } = blockSpacing(c, plant);
  return Math.floor((rowLengthCells(c) * cellSizeCm) / inRowCm + EPS);
}

export function plantCount(c: CellPlanting, plant: Spacing, bed: Bed, gridCellSizeCm: number): number {
  // A grid cell is one station: its plants per station (1 without multisowing).
  if (isMember(c)) return c.memberCount;
  if (!isFreeBed(bed)) return c.perStation ?? 1;
  if (isGroup(c)) return memberCounts(c, cellSizeOf(bed, gridCellSizeCm)).reduce((n, m) => n + m.count, 0);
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
    if (isGroup(c)) {
      // A group counts the members whose plant still exists, also when its main plant is gone.
      for (const m of memberCounts(c, bed.cellSizeCm ?? FREE_CELL_CM)) if (plantMap?.has(m.member.plantId)) total += m.count;
      continue;
    }
    const plant = plantMap?.get(c.plantId);
    if (plant) total += plantCount(c, plant, bed, gridCellSizeCm);
  }
  return total;
}

/** Grid cells covered by plantings (sum of the span areas; one per cell in a grid bed). */
export function occupiedCellCount(bed: Pick<Bed, "cells">, visible?: (c: CellPlanting) => boolean): number {
  // Each cell once: plantings that follow each other (or overlap) on the same ground do not add up.
  const taken = new Set<string>();
  for (const c of bed.cells) {
    if (visible && !visible(c)) continue;
    const { x, y, w, h } = rectOf(c);
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) taken.add(`${x + dx},${y + dy}`);
  }
  return taken.size;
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
  // A member of a plant group credits its own plants' area (the group's ground is shared).
  if (isMember(c)) return c.memberAreaM2;
  const r = rectOf(c);
  return ((r.w * cellSizeCm) / 100) * ((r.h * cellSizeCm) / 100);
}

/**
 * Two plantings on the same ground clash in time unless both have a planting date, the dates differ
 * and the earlier one has an explicit clearing date (a crop sequence; an overlap of the two is wanted).
 */
export function clashes(a: CellPlanting, b: CellPlanting): boolean {
  if (!a.plantedDate || !b.plantedDate || a.plantedDate === b.plantedDate) return true;
  const earlier = a.plantedDate < b.plantedDate ? a : b;
  return !earlier.clearedDate;
}

/**
 * Two plantings on the same ground stand at the same time: unless both have a planting date, the dates
 * differ and the earlier one is cleared by the day the later one is planted. Setting, moving and pasting
 * use this strict rule (they never make an overlap); `clashes` accepts an overlap that already stands.
 */
export function overlapsInTime(a: CellPlanting, b: CellPlanting): boolean {
  if (!a.plantedDate || !b.plantedDate || a.plantedDate === b.plantedDate) return true;
  const [earlier, later] = a.plantedDate < b.plantedDate ? [a, b] : [b, a];
  return !earlier.clearedDate || earlier.clearedDate > later.plantedDate!;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return overlaps(a, b);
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
  if (!groupBigEnough(c, bed.cellSizeCm ?? FREE_CELL_CM)) return false;
  if (bed.cells.some((o) => o !== ignore && o !== c && overlaps(rectOf(o), rect) && overlapsInTime(o, c))) return false;
  for (const key of bed.paths ?? []) {
    const [px, py] = key.split("-").map(Number);
    if (contains(rect, px, py)) return false;
  }
  return true;
}

/** Spans the planting needs when it is narrower across (row) or smaller (single) than its rule; else null. */
export function tooTight(c: CellPlanting, plant: Spacing, cellSizeCm: number): { w: number; h: number } | null {
  // A group has no full size to fall short of, only a minimum (see groupBigEnough).
  if (isGroup(c)) return null;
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
  if (isGroup(c)) return groupMinCells(c, cellSizeCm).along;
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

/** Share of a side a planting may lose when placed too tight, and the least it may always lose. */
export const TIGHT_SHARE = 0.2;
export const TIGHT_MIN_CM = 10;

/** Smallest span (cells) a side that needs `need` cells may shrink to: 20 % less, at least 10 cm less, never below 1. */
export function minTightSpan(need: number, cellSizeCm: number): number {
  const loss = Math.max(Math.ceil(TIGHT_MIN_CM / cellSizeCm - EPS), Math.floor(need * TIGHT_SHARE + EPS));
  return Math.max(1, need - loss);
}

/** The planting turned by 90 degrees: the other direction, spans swapped (as `rotatePlanting`, without a position). */
export function turnedPlanting(c: CellPlanting): CellPlanting {
  const { w, h } = rectOf(c);
  return { ...c, rowDir: dirOf(c) === "length" ? "width" : "length", spanX: h, spanY: w };
}

/** A row (or group) cut to the bed along its direction; a single unchanged. */
export function rowCutToBed(bed: Pick<Bed, "width" | "height">, c: CellPlanting): CellPlanting {
  if (kindOf(c) === "single") return c;
  const { w, h } = rectOf(c);
  return dirOf(c) === "length" ? { ...c, spanX: w, spanY: Math.min(h, bed.height) } : { ...c, spanX: Math.min(w, bed.width), spanY: h };
}

/** Free cells of a bed (paths and plantings but `ignore` taken) as a summed-area table, cached per bed. */
const freeTables = new WeakMap<Bed, WeakMap<object, Int32Array>>();
const NO_IGNORE = {};
function freeCheck(bed: Bed, ignore?: CellPlanting, subject?: CellPlanting): (r: Rect) => boolean {
  const W = bed.width, H = bed.height;
  // A following crop does not see the plantings it does not clash with; such a table is not cached.
  const passable = subject ? bed.cells.filter((c) => c !== ignore && !overlapsInTime(c, subject)) : [];
  let perBed = freeTables.get(bed);
  if (!perBed) freeTables.set(bed, (perBed = new WeakMap()));
  const key = ignore ?? NO_IGNORE;
  let sum = passable.length > 0 ? undefined : perBed.get(key);
  if (!sum) {
    const taken = new Uint8Array(W * H);
    const mark = (r: Rect) => {
      for (let y = Math.max(0, r.y); y < Math.min(H, r.y + r.h); y++)
        for (let x = Math.max(0, r.x); x < Math.min(W, r.x + r.w); x++) taken[y * W + x] = 1;
    };
    for (const c of bed.cells) if (c !== ignore && !passable.includes(c)) mark(rectOf(c));
    for (const k of bed.paths ?? []) {
      const [px, py] = k.split("-").map(Number);
      mark({ x: px, y: py, w: 1, h: 1 });
    }
    sum = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        sum[(y + 1) * (W + 1) + x + 1] = taken[y * W + x] + sum[y * (W + 1) + x + 1] + sum[(y + 1) * (W + 1) + x] - sum[y * (W + 1) + x];
    if (passable.length === 0) perBed.set(key, sum);
  }
  const t = sum;
  return (r) => {
    if (r.w < 1 || r.h < 1 || r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H) return false;
    const a = r.y * (W + 1) + r.x, b = r.y * (W + 1) + r.x + r.w;
    const c = (r.y + r.h) * (W + 1) + r.x, d = (r.y + r.h) * (W + 1) + r.x + r.w;
    return t[d] - t[b] - t[c] + t[a] === 0;
  };
}

/**
 * Where `desired` (kind, direction and spans) lands when placed at `tap` (`ignore`: the planting
 * itself when it moves). Full size, anchored at the tap and snapped into the bed, if it fits there.
 * Else as large as it may be placed too tight: each side of a single, the width across a row,
 * down to `minTightSpan` of what it needs, within the full rect; the largest area wins, then the
 * one closest to the full rect's middle. Else the full rect, marked as not fitting.
 */
export function fitAt(
  bed: Bed, tap: { x: number; y: number }, desired: CellPlanting, plant: Spacing, ignore?: CellPlanting,
): PlantingPreview {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const kind = kindOf(desired);
  const rowDir = dirOf(desired);
  const { w, h } = rectOf(desired);
  const at = anchorTopLeft({ w, h }, kind, rowDir, tap);
  const full = snapped(bed, { ...desired, kind, rowDir, cellX: at.x, cellY: at.y, spanX: w, spanY: h });
  const tightOf = (c: CellPlanting) => tooTight(c, plant, cs) !== null;
  const free = freeCheck(bed, ignore, desired);
  if (free(rectOf(full))) return { planting: full, fits: true, tight: tightOf(full) };
  const need = footprint(full, plant, cs);
  const single = kind === "single";
  // A group is never placed smaller than it is (no "too tight").
  const group = isGroup(desired);
  const minW = !group && (single || rowDir === "length") ? Math.min(w, minTightSpan(need.w, cs)) : w;
  const minH = !group && (single || rowDir === "width") ? Math.min(h, minTightSpan(need.h, cs)) : h;
  const f = rectOf(full);
  const mid = { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  // Positions covering the tapped cell (a row keeps its place along its length).
  const coverX = (ww: number) => (single || rowDir === "length"
    ? [Math.max(0, tap.x - ww + 1), Math.min(tap.x, bed.width - ww)] : [f.x, f.x]);
  const coverY = (hh: number) => (single || rowDir === "width"
    ? [Math.max(0, tap.y - hh + 1), Math.min(tap.y, bed.height - hh)] : [f.y, f.y]);
  // A tight gap: no full-size planting covers the tap anywhere. Only there may the smaller one sit off the
  // full rect (a tap off the gap's middle); elsewhere it stays inside it, so it is never shrunk to dodge.
  const [fx0, fx1] = coverX(w), [fy0, fy1] = coverY(h);
  let gap = true;
  for (let x = fx0; gap && x <= fx1; x++) for (let y = fy0; gap && y <= fy1; y++) if (free({ x, y, w, h })) gap = false;
  const xs = (ww: number) => (gap ? coverX(ww) : [f.x, f.x + w - ww]);
  const ys = (hh: number) => (gap ? coverY(hh) : [f.y, f.y + h - hh]);
  let best: { c: CellPlanting; area: number; dist: number } | null = null;
  for (let ww = w; ww >= minW; ww--) {
    for (let hh = h; hh >= minH; hh--) {
      const area = ww * hh;
      if ((ww === w && hh === h) || (best && area < best.area)) continue;
      const [x0, x1] = xs(ww), [y0, y1] = ys(hh);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          if (!free({ x, y, w: ww, h: hh })) continue;
          const dist = (x + ww / 2 - mid.x) ** 2 + (y + hh / 2 - mid.y) ** 2;
          if (!best || area > best.area || dist < best.dist) best = { c: atRect(full, { x, y, w: ww, h: hh }), area, dist };
        }
      }
    }
  }
  return best ? { planting: best.c, fits: true, tight: tightOf(best.c) } : { planting: full, fits: false, tight: false };
}

/** The desired single for a new planting of `plant`: its footprint, turned on request. */
function newSingle(bed: Bed, given: CellPlanting, plant: Spacing, turn: boolean): CellPlanting {
  const base = withPlantingBase(given, plant);
  const fp = footprint({ ...base, kind: "single", rowDir: "length" }, plant, bed.cellSizeCm ?? FREE_CELL_CM);
  const c: CellPlanting = { ...base, kind: "single", rowDir: "length", spanX: fp.w, spanY: fp.h };
  return turn ? turnedPlanting(c) : c;
}

/**
 * A new planting tapped at `tap`: kind from the base, else a single (see `fitAt`, turned on
 * request); rows along the length (across when turned). A row is 1 m long, shortened down to
 * its minimum length until it fits; if no length fits at full width, as long as possible too
 * tight across (see `fitAt`); null if nothing fits.
 */
export function newPlanting(bed: Bed, tap: { x: number; y: number }, given: CellPlanting, plant: Spacing, turn = false): CellPlanting | null {
  if (isGroup(given)) return newGroup(bed, tap, given, plant, turn);
  const base = withPlantingBase(given, plant);
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const kind = base.kind ?? NEW_PLANTING_KIND;
  if (kind === "single") {
    const got = fitAt(bed, tap, newSingle(bed, given, plant, turn), plant);
    return got.fits ? got.planting : null;
  }
  const rowDir: RowDir = turn ? "width" : "length";
  const fp = footprint({ ...base, kind, rowDir: "length" }, plant, cs);
  const len = Math.max(fp.h, Math.round(DEFAULT_ROW_CM / cs));
  const spans = rowDir === "length" ? { w: fp.w, h: len } : { w: len, h: fp.w };
  const at = anchorTopLeft(spans, kind, rowDir, tap);
  const c: CellPlanting = { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: spans.w, spanY: spans.h };
  const full = rowFit(bed, c, len, plant, fp.h);
  if (full) return full;
  const room = rowDir === "length" ? bed.height : bed.width;
  for (let l = Math.min(len, room); l >= Math.max(1, Math.min(fp.h, room)); l--) {
    const got = fitAt(bed, tap, withLength(c, l), plant);
    if (got.fits) return got.planting;
  }
  return null;
}

/**
 * A new plant group tapped at `tap`: rows along the length (across when turned), 150 cm long from the tap
 * (shortened down to its minimum until it fits, as a row), across as wide as the free room at the tap allows,
 * down to its minimum; the widest wins, then the one closest to centred on the tap. Null if nothing fits.
 */
function newGroup(bed: Bed, tap: { x: number; y: number }, given: CellPlanting, plant: Spacing, turn: boolean): CellPlanting | null {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const rowDir: RowDir = turn ? "width" : "length";
  const length = rowDir === "length";
  const min = groupMinCells(given, cs);
  const len = Math.max(min.along, Math.round(DEFAULT_GROUP_CM / cs));
  const room = length ? bed.width : bed.height;
  const t = length ? tap.x : tap.y;
  for (let across = room; across >= min.across; across--) {
    const centred = t - Math.floor(across / 2);
    const starts: number[] = [];
    for (let s = Math.max(0, t - across + 1); s <= Math.min(t, room - across); s++) starts.push(s);
    starts.sort((a, b) => Math.abs(a - centred) - Math.abs(b - centred));
    for (const s of starts) {
      const c: CellPlanting = length
        ? { ...given, kind: "group", rowDir, cellX: s, cellY: tap.y, spanX: across, spanY: len }
        : { ...given, kind: "group", rowDir, cellX: tap.x, cellY: s, spanX: len, spanY: across };
      const fit = rowFit(bed, c, len, plant, min.along);
      if (fit) return fit;
    }
  }
  return null;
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
 * `desired` placed at `tap` as `fitAt`; a row that does not fit at full length is shortened at its far
 * end, down to its minimum length: full width at the longest length that fits first, only then too
 * tight across (again as long as possible). Else the full rect, marked as not fitting.
 */
function fitShortened(bed: Bed, tap: { x: number; y: number }, desired: CellPlanting, plant: Spacing, ignore?: CellPlanting): PlantingPreview {
  const first = fitAt(bed, tap, desired, plant, ignore);
  if (kindOf(desired) === "single" || (first.fits && !first.tight)) return first;
  const len = rowLengthCells(desired);
  const min = Math.min(len, minLength(desired, plant, bed.cellSizeCm ?? FREE_CELL_CM));
  let tight: PlantingPreview | null = first.fits ? first : null;
  for (let l = len - 1; l >= Math.max(1, min); l--) {
    const got = fitAt(bed, tap, withLength(desired, l), plant, ignore);
    if (got.fits && !got.tight) return got;
    if (got.fits && !tight) tight = got;
  }
  return tight ?? first;
}

/**
 * Preview for pasting a copy of `template` at `tap`: all but the position kept (turned on request),
 * its size too (a tight or enlarged planting stays so); a row longer than the bed cut to it, then
 * placed as `fitShortened` (smaller, down to the plant's tight limit, only where its size does not fit).
 */
export function previewPaste(bed: Bed, tap: { x: number; y: number }, template: CellPlanting, plant: Spacing, turn = false): PlantingPreview {
  const turned = turn ? turnedPlanting(template) : template;
  return fitShortened(bed, tap, rowCutToBed(bed, turned), plant);
}

/** The pasted copy of `template` at `tap` (see `previewPaste`), or null if it does not fit there. */
export function pastedPlanting(bed: Bed, tap: { x: number; y: number }, template: CellPlanting, plant: Spacing, turn = false): CellPlanting | null {
  const got = previewPaste(bed, tap, template, plant, turn);
  return got.fits ? got.planting : null;
}

/**
 * Preview for moving `src` to `tap` (turned on request; `src` is no obstacle): as a pasted copy, so it
 * keeps its size where that fits and is set smaller (a row shortened) only where it does not.
 */
export function movedPlanting(bed: Bed, src: CellPlanting, tap: { x: number; y: number }, plant: Spacing, turn = false): PlantingPreview {
  const turned = turn ? turnedPlanting(src) : src;
  return fitShortened(bed, tap, rowCutToBed(bed, turned), plant, src);
}

/** A planting as it would look before placing it at `tap`, whether it fits there, and whether it is too tight. */
export interface PlantingPreview {
  planting: CellPlanting;
  fits: boolean;
  tight: boolean;
}

/**
 * Preview for placing at `tap`: exactly what `newPlanting` creates; when nothing fits,
 * the planting in full size (row: start length) at the same anchor, marked as not fitting.
 */
export function previewPlace(bed: Bed, tap: { x: number; y: number }, given: CellPlanting, plant: Spacing, turn = false): PlantingPreview {
  if (isGroup(given)) return previewGroup(bed, tap, given, plant, turn);
  const base = withPlantingBase(given, plant);
  const kind = base.kind ?? NEW_PLANTING_KIND;
  if (kind === "single") return fitAt(bed, tap, newSingle(bed, given, plant, turn), plant);
  const made = newPlanting(bed, tap, given, plant, turn);
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  if (made) return { planting: made, fits: true, tight: tooTight(made, plant, cs) !== null };
  const rowDir: RowDir = "length";
  const fp = footprint({ ...base, kind, rowDir }, plant, cs);
  // A red row starts at the tap (like one placed there) and ends at the bed edge at the latest.
  const start = Math.max(fp.h, Math.round(DEFAULT_ROW_CM / cs));
  const h = Math.max(1, Math.min(start, bed.height - tap.y));
  const at = anchorTopLeft({ w: fp.w, h }, kind, rowDir, tap);
  return { planting: snapped(bed, { ...base, kind, rowDir, cellX: at.x, cellY: at.y, spanX: fp.w, spanY: h }), fits: false, tight: false };
}

/** Preview for placing a plant group: what `newGroup` makes, else its default size at the tap, not fitting. */
function previewGroup(bed: Bed, tap: { x: number; y: number }, given: CellPlanting, plant: Spacing, turn: boolean): PlantingPreview {
  const made = newGroup(bed, tap, given, plant, turn);
  if (made) return { planting: made, fits: true, tight: false };
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const min = groupMinCells(given, cs);
  const len = Math.max(min.along, Math.round(DEFAULT_GROUP_CM / cs));
  const length = !turn;
  const across = Math.max(min.across, length ? bed.width : bed.height);
  const spans = length ? { w: across, h: len } : { w: len, h: across };
  const at = anchorTopLeft(spans, "row", length ? "length" : "width", tap);
  const c: CellPlanting = { ...given, kind: "group", rowDir: length ? "length" : "width", cellX: at.x, cellY: at.y, spanX: spans.w, spanY: spans.h };
  return { planting: snapped(bed, c), fits: false, tight: false };
}

/** Turning changes something: always for a row (its direction), for a single only if its footprint is not square. */
export function canRotate(
  c: Pick<CellPlanting, "kind" | "rowDir" | "perStation" | "stationSpacingCm" | "stationRowSpacingCm" | "group">,
  plant: Spacing,
  cellSizeCm: number,
): boolean {
  if (kindOf(c) !== "single") return true;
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
 * single's size, oriented like the row. Single → row: see `rowFromSingle`. Null if the result does not fit.
 */
export function switchKind(bed: Bed, c: CellPlanting, plant: Spacing, kind: PlantingKind): CellPlanting | null {
  if (kindOf(c) === kind) return { ...c, kind };
  // A plant group stays a group: it is no row or single.
  if (isGroup(c) || kind === "group") return null;
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  if (kind === "row") return rowFromSingle(bed, c, plant);
  const fp = footprint({ ...c, kind }, plant, cs);
  const next = snapped(bed, { ...c, kind, rowDir: dirOf(c), spanX: fp.w, spanY: fp.h });
  return fitsPlanting(bed, next, plant, c) ? next : null;
}

/**
 * A row in place of a single, long enough to show its direction: 1 m (or the single's own extent) along the
 * bed, else the longer one of along and across, down to one station. It starts at the single's corner; at the
 * bed edge it moves in, so it always covers the corner. Null if no row fits.
 */
function rowFromSingle(bed: Bed, c: CellPlanting, plant: Spacing): CellPlanting | null {
  const cs = bed.cellSizeCm ?? FREE_CELL_CM;
  const longest = (rowDir: RowDir) => {
    const row: CellPlanting = { ...c, kind: "row", rowDir };
    const fp = footprint(row, plant, cs);
    const { w, h } = rectOf(c);
    const [min, own, room] = rowDir === "length" ? [fp.h, h, bed.height] : [fp.w, w, bed.width];
    const want = Math.min(room, Math.max(min, own, Math.round(DEFAULT_ROW_CM / cs)));
    const sized = { ...row, spanX: fp.w, spanY: fp.h };
    for (let len = want; len >= Math.min(min, room); len--) {
      const next = snapped(bed, withLength(sized, len));
      if (fitsPlanting(bed, next, plant, c)) return { next, len, full: len === want };
    }
    return null;
  };
  const along = longest("length");
  if (along?.full) return along.next;
  const across = longest("width");
  return (across && (!along || across.len > along.len) ? across : along)?.next ?? null;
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
  // A plant group has no spacing rule of its own: its size stays.
  if (isGroup(next)) return next;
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

/** Smallest and largest size (cells, bed axes: W = spanX, H = spanY) a planting may be given by hand. */
export interface BlockSizeLimits {
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
}

/**
 * How small and large a planting may be made by hand: each side down to the tight limit
 * (`minTightSpan`), a row's length down to its minimum; upwards only the bed limits it (a larger
 * variety may get more room). A planting already below a limit keeps its own size as that bound.
 */
export function blockSizeLimits(c: CellPlanting, plant: Spacing, cellSizeCm: number): BlockSizeLimits {
  const need = footprint(c, plant, cellSizeCm);
  const { w, h } = rectOf(c);
  if (isGroup(c)) {
    // A group: its minimum (or less, if it already is), no upper bound.
    return { minW: Math.min(w, need.w), maxW: Infinity, minH: Math.min(h, need.h), maxH: Infinity };
  }
  const lo = (n: number, cur: number) => Math.min(cur, minTightSpan(n, cellSizeCm));
  if (kindOf(c) === "single") return { minW: lo(need.w, w), maxW: Infinity, minH: lo(need.h, h), maxH: Infinity };
  const minLen = Math.min(rowLengthCells(c), minLength(c, plant, cellSizeCm));
  return dirOf(c) === "length"
    ? { minW: lo(need.w, w), maxW: Infinity, minH: minLen, maxH: Infinity }
    : { minW: minLen, maxW: Infinity, minH: lo(need.h, h), maxH: Infinity };
}

const withRect = (c: CellPlanting, r: Rect): CellPlanting => ({ ...c, cellX: r.x, cellY: r.y, spanX: r.w, spanY: r.h });

/**
 * The resize a handle drag towards `target` may really do: every edge as close to the target as
 * possible, walking back towards its own place, within `blockSizeLimits` and only where
 * `fitsPlanting` holds; ties go to the larger rect. When nothing fits, the planting's own rect.
 */
export function clampBlockResize(bed: Bed, c: CellPlanting, to: Rect, plant: Spacing): Rect {
  const own = rectOf(c);
  // Edges beyond the bed never fit: cut the target to it first (the walk would else be huge, now
  // that there is no upper bound). The order of the candidates stays the same.
  const cut = (v: number, room: number) => Math.max(0, Math.min(room, v));
  const x0t = cut(to.x, bed.width), y0t = cut(to.y, bed.height);
  const target = { x: x0t, y: y0t, w: cut(to.x + to.w, bed.width) - x0t, h: cut(to.y + to.h, bed.height) - y0t };
  const lim = blockSizeLimits(c, plant, bed.cellSizeCm ?? FREE_CELL_CM);
  let best: Rect | null = null;
  let bestScore = Infinity;
  for (const x0 of walkBack(target.x, own.x)) for (const x1 of walkBack(target.x + target.w, own.x + own.w)) {
    const w = x1 - x0;
    if (w < lim.minW || w > lim.maxW) continue;
    for (const y0 of walkBack(target.y, own.y)) for (const y1 of walkBack(target.y + target.h, own.y + own.h)) {
      const h = y1 - y0;
      if (h < lim.minH || h > lim.maxH) continue;
      const score = (Math.abs(x0 - target.x) + Math.abs(x1 - target.x - target.w) + Math.abs(y0 - target.y) + Math.abs(y1 - target.y - target.h)) * 1e6 - w * h;
      if (score >= bestScore) continue;
      const rect = { x: x0, y: y0, w, h };
      if (!fitsPlanting(bed, withRect(c, rect), plant, c)) continue;
      best = rect;
      bestScore = score;
    }
  }
  return best ?? own;
}

/**
 * The rect for a size typed in the inspector (`w` × `h` cells, first brought within
 * `blockSizeLimits` and the bed): about the old middle, else as close to it as is free, always
 * covering the old rect when growing and inside it when shrinking; on a tie the top-left stays.
 * Null if no such place is free.
 */
export function sizedRect(bed: Bed, c: CellPlanting, w: number, h: number, plant: Spacing): Rect | null {
  const own = rectOf(c);
  const lim = blockSizeLimits(c, plant, bed.cellSizeCm ?? FREE_CELL_CM);
  const W = Math.max(1, Math.min(bed.width, lim.maxW, Math.max(lim.minW, w)));
  const H = Math.max(1, Math.min(bed.height, lim.maxH, Math.max(lim.minH, h)));
  const span = (o: number, ow: number, n: number, room: number) => {
    const [a, b] = n >= ow ? [o + ow - n, o] : [o, o + ow - n];
    return [Math.max(0, a), Math.min(room - n, b)];
  };
  const [xa, xb] = span(own.x, own.w, W, bed.width);
  const [ya, yb] = span(own.y, own.h, H, bed.height);
  const mid = { x: own.x + own.w / 2, y: own.y + own.h / 2 };
  // Ties keep the top-left where it is if they can (the planting's key, so the inspector stays on it).
  let best: { r: Rect; d: number } | null = null;
  for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) {
    const r = { x, y, w: W, h: H };
    const d = (x + W / 2 - mid.x) ** 2 + (y + H / 2 - mid.y) ** 2 + (x === own.x && y === own.y ? -1e-6 : 0);
    if (best && d >= best.d) continue;
    if (fitsPlanting(bed, withRect(c, r), plant, c)) best = { r, d };
  }
  return best?.r ?? null;
}

/** The size a planting has from the plant's master data: a single its footprint, a row its width across at its own length. */
export function needSpans(c: CellPlanting, plant: Spacing, cellSizeCm: number): { w: number; h: number } {
  const need = footprint(c, plant, cellSizeCm);
  const { w, h } = rectOf(c);
  if (kindOf(c) === "single") return need;
  return dirOf(c) === "length" ? { w: need.w, h } : { w, h: need.h };
}

/** The planting has exactly the size from the master data (`needSpans`). */
export function atNeedSize(c: CellPlanting, plant: Spacing, cellSizeCm: number): boolean {
  const n = needSpans(c, plant, cellSizeCm);
  const { w, h } = rectOf(c);
  return w === n.w && h === n.h;
}

/**
 * The least a planting may be made by hand: each side down to the tight limit of what it needs
 * (`minTightSpan`), a row only across (its length stays); never larger than it is now.
 */
export function minimumSpans(c: CellPlanting, plant: Spacing, cellSizeCm: number): { w: number; h: number } {
  const need = footprint(c, plant, cellSizeCm);
  const { w, h } = rectOf(c);
  const lo = (n: number, cur: number) => Math.min(cur, minTightSpan(n, cellSizeCm));
  if (kindOf(c) === "single") return { w: lo(need.w, w), h: lo(need.h, h) };
  return dirOf(c) === "length" ? { w: lo(need.w, w), h } : { w, h: lo(need.h, h) };
}

/** Area in m² the planting could give up by shrinking to `minimumSpans`; 0 at or below it. */
export function savableM2(c: CellPlanting, plant: Spacing, cellSizeCm: number): number {
  const { w, h } = rectOf(c);
  const m = minimumSpans(c, plant, cellSizeCm);
  return Math.max(0, (w * h - m.w * m.h) * cellSizeCm * cellSizeCm) / 10000;
}

/** The rect for "Originalmaße": `needSpans` placed as a typed size (`sizedRect`); null if no such place is free. */
export function needRect(bed: Bed, c: CellPlanting, plant: Spacing): Rect | null {
  const n = needSpans(c, plant, bed.cellSizeCm ?? FREE_CELL_CM);
  return sizedRect(bed, c, n.w, n.h, plant);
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
    // An overlap in time that is already accepted (`clashes`) removes nothing: a crop is never lost for a few days.
    const free = (n: CellPlanting) => fitsPlanting({ ...sized, cells: others.filter((o) => clashes(o, n)) }, n, plant);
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
    const least = isGroup(c) ? groupMinCells(c, cs).along : plant ? minLength(c, plant, cs) : 1;
    if (room < least || !rectInBed(sized, rectOf(next)) || !free(next)) {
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
    cells.every((o, j) => j === i || !overlaps(rectOf(o), r) || !clashes(o, cells[i])) && !pathCells.some(([px, py]) => contains(r, px, py));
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
