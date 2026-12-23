import { describe, it, expect } from "vitest";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import {
  cellSizeOf, blockSpacing, stationCount, footprint, plantingAt, fitsPlanting, rectGapCm, clipBed, plantCount,
  rectOf, blockAreaM2, resizeTarget, clampRowResize, occupiedCellCount, type Rect,
} from "@/lib/blocks";

const onion = { spacingCm: 10, rowSpacingCm: 20 } as Plant;
const kohl = { spacingCm: 60, rowSpacingCm: 60 } as Plant;

function block(p: Partial<CellPlanting> = {}): CellPlanting {
  return { cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 10, ...p };
}
function freeBed(cells: CellPlanting[] = [], paths: string[] = []): Bed {
  return { id: "b", name: "b", x: 0, y: 0, width: 12, height: 25, cells, paths, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed" };
}

describe("blocks", () => {
  it("cellSizeOf", () => {
    expect(cellSizeOf({}, 30)).toBe(30);
    expect(cellSizeOf({ cellSizeCm: 10 }, 30)).toBe(10);
  });

  it("stationCount by row direction", () => {
    expect(stationCount(block({ rowDir: "length" }), onion, 10)).toBe(10);
    expect(stationCount(block({ rowDir: "width" }), onion, 10)).toBe(3);
    expect(stationCount(block({ kind: "single" }), onion, 10)).toBe(1);
  });

  it("stationCount with multisowing stations", () => {
    const c = block({ rowDir: "length", perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 });
    expect(stationCount(c, onion, 10)).toBe(3);
    expect(plantCount(c, onion, freeBed(), 30)).toBe(15);
  });

  it("has no minimum of one station", () => {
    expect(stationCount(block({ spanX: 1, spanY: 0, rowDir: "length" }), onion, 10)).toBe(0);
  });

  it("footprint replaces minSpan", () => {
    expect(footprint({ rowDir: "length" }, kohl, 10)).toEqual({ w: 6, h: 6 });
    expect(footprint({ rowDir: "length" }, onion, 10)).toEqual({ w: 2, h: 1 });
    expect(footprint({ rowDir: "width" }, onion, 10)).toEqual({ w: 1, h: 2 });
    expect(footprint({ rowDir: "length", perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 }, onion, 10)).toEqual({ w: 3, h: 3 });
  });

  it("plantingAt covers spans", () => {
    const bed = freeBed([block({ cellX: 2, cellY: 3 })]);
    expect(plantingAt(bed, 3, 8)).toBe(bed.cells[0]);
    expect(plantingAt(bed, 5, 8)).toBeUndefined();
    expect(plantingAt(bed, 2, 13)).toBeUndefined();
  });

  it("plantingAt and occupiedCellCount with negative coordinates", () => {
    const bed = freeBed([block({ cellX: -2, cellY: -1, spanX: 3, spanY: 2 })]);
    expect(plantingAt(bed, -2, -1)).toBe(bed.cells[0]);
    expect(plantingAt(bed, 0, 0)).toBe(bed.cells[0]);
    expect(plantingAt(bed, 1, 0)).toBeUndefined();
    expect(occupiedCellCount(bed)).toBe(6);
  });

  it("fitsPlanting", () => {
    const a = block({ cellX: 0, cellY: 0, spanX: 3, spanY: 3 });
    const bed = freeBed([a], ["8-8"]);
    const at = (x: number, y: number, w: number, h: number) => block({ cellX: x, cellY: y, spanX: w, spanY: h, rowDir: "length" });
    expect(fitsPlanting(bed, at(2, 2, 3, 3), onion)).toBe(false);
    expect(fitsPlanting(bed, at(7, 7, 3, 3), onion)).toBe(false);
    expect(fitsPlanting(bed, at(11, 0, 3, 3), onion)).toBe(false);
    expect(fitsPlanting(bed, at(5, 5, 2, 2), onion)).toBe(true);
    expect(fitsPlanting(bed, at(2, 2, 3, 3), onion, a)).toBe(true);
  });

  it("rectGapCm", () => {
    const a = { x: 0, y: 0, w: 2, h: 2 };
    expect(rectGapCm(a, { x: 2, y: 0, w: 2, h: 2 }, 10)).toBe(0);
    expect(rectGapCm(a, { x: 4, y: 0, w: 2, h: 2 }, 10)).toBe(20);
    expect(rectGapCm(a, { x: 5, y: 5, w: 2, h: 2 }, 10)).toBe(30);
    expect(rectGapCm(a, { x: -4, y: 0, w: 2, h: 2 }, 10)).toBe(20);
  });

  it("clipBed shortens rows, removes those that run out, drops outside paths", () => {
    const keep = block({ cellX: 0, cellY: 0, spanX: 3, spanY: 5, rowDir: "length" });
    const cut = block({ cellX: 4, cellY: 18, spanX: 3, spanY: 4, rowDir: "length" });
    const out = block({ cellX: 8, cellY: 22, spanX: 2, spanY: 2, rowDir: "length" });
    const bed = freeBed([keep, cut, out], ["0-23", "1-1"]);
    const map = new Map<string, Plant>([["onion", onion], ["kohl", kohl]]);
    const r = clipBed(bed, 12, 20, map);
    expect(r.bed.height).toBe(20);
    expect(r.bed.cells).toEqual([keep, { ...cut, spanY: 2 }]);
    expect(r.bed.paths).toEqual(["1-1"]);
    expect(r.clipped).toBe(1);
    expect(r.removed).toEqual([out]);
  });

  it("clipBed shortens two crops of a sequence that overlap by some days, instead of removing one", () => {
    const row = { spanX: 6, spanY: 25, kind: "row", rowDir: "length" } as const;
    const early = block({ ...row, plantId: "onion", plantedDate: "2026-04-20", clearedDate: "2026-07-10" });
    const late = block({ ...row, plantId: "kohl", plantedDate: "2026-07-03" });
    const r = clipBed(freeBed([early, late]), 12, 23, new Map([["onion", onion], ["kohl", kohl]]));
    expect(r.removed).toEqual([]);
    expect(r.bed.cells).toEqual([{ ...early, spanY: 23 }, { ...late, spanY: 23 }]);
  });

  it("clipBed keeps a shortened row whose plant is unknown", () => {
    const b = block({ plantId: "ghost", spanX: 3, spanY: 4 });
    const r = clipBed(freeBed([b]), 12, 2, new Map());
    expect(r.bed.cells).toEqual([{ ...b, spanY: 2 }]);
    expect(r.clipped).toBe(1);
    expect(r.removed).toEqual([]);
  });

  it("blockSpacing falls back to spacingCm without rowSpacingCm", () => {
    expect(blockSpacing({}, { spacingCm: 15 } as Plant)).toEqual({ inRowCm: 15, betweenRowsCm: 15 });
  });

  it("plantCount is 1 in grid beds", () => {
    const grid: Bed = { ...freeBed(), layout: undefined };
    expect(plantCount(block(), onion, grid, 30)).toBe(1);
    expect(plantCount(block({ rowDir: "length" }), onion, freeBed(), 30)).toBe(10);
  });

  it("rectOf and blockAreaM2", () => {
    expect(rectOf({ cellX: 1, cellY: 2, plantId: "x" })).toEqual({ x: 1, y: 2, w: 1, h: 1 });
    expect(blockAreaM2(block(), freeBed(), 10)).toBeCloseTo(0.3);
  });
});

describe("resizeTarget", () => {
  const r: Rect = { x: 2, y: 3, w: 4, h: 5 };

  it("moves only the edges of the dragged handle (all 8 handles)", () => {
    expect(resizeTarget(r, "n", 9, -2)).toEqual({ x: 2, y: 1, w: 4, h: 7 });
    expect(resizeTarget(r, "s", 9, 3)).toEqual({ x: 2, y: 3, w: 4, h: 8 });
    expect(resizeTarget(r, "e", 2, 9)).toEqual({ x: 2, y: 3, w: 6, h: 5 });
    expect(resizeTarget(r, "w", -1, 9)).toEqual({ x: 1, y: 3, w: 5, h: 5 });
    expect(resizeTarget(r, "ne", 2, -1)).toEqual({ x: 2, y: 2, w: 6, h: 6 });
    expect(resizeTarget(r, "nw", -1, -1)).toEqual({ x: 1, y: 2, w: 5, h: 6 });
    expect(resizeTarget(r, "se", 1, 1)).toEqual({ x: 2, y: 3, w: 5, h: 6 });
    expect(resizeTarget(r, "sw", -2, 2)).toEqual({ x: 0, y: 3, w: 6, h: 7 });
  });

  it("dragging past the opposite edge keeps a span of 1 at that edge, never mirrors", () => {
    expect(resizeTarget(r, "n", 0, 10)).toEqual({ x: 2, y: 7, w: 4, h: 1 });
    expect(resizeTarget(r, "s", 0, -10)).toEqual({ x: 2, y: 3, w: 4, h: 1 });
    expect(resizeTarget(r, "e", -10, 0)).toEqual({ x: 2, y: 3, w: 1, h: 5 });
    expect(resizeTarget(r, "w", 10, 0)).toEqual({ x: 5, y: 3, w: 1, h: 5 });
    expect(resizeTarget(r, "ne", -10, 10)).toEqual({ x: 2, y: 7, w: 1, h: 1 });
    expect(resizeTarget(r, "nw", 10, 10)).toEqual({ x: 5, y: 7, w: 1, h: 1 });
    expect(resizeTarget(r, "se", -10, -10)).toEqual({ x: 2, y: 3, w: 1, h: 1 });
    expect(resizeTarget(r, "sw", 10, -10)).toEqual({ x: 5, y: 3, w: 1, h: 1 });
  });
});

describe("clampRowResize", () => {
  // Onion 10 × 20 cm, row N-S: 2 cells wide, minimum length 1 cell.
  const own = block({ cellX: 0, cellY: 0, spanX: 2, spanY: 10, rowDir: "length" });

  it("grows up to a neighbouring planting and stops there", () => {
    const bed = freeBed([own, block({ cellX: 0, cellY: 14, spanX: 3, spanY: 3 })]);
    expect(clampRowResize(bed, own, resizeTarget(rectOf(own), "s", 0, 20), onion)).toEqual({ x: 0, y: 0, w: 2, h: 14 });
  });

  it("stops at paths and ignores sideways handles", () => {
    expect(clampRowResize(freeBed([own], ["1-12"]), own, resizeTarget(rectOf(own), "s", 0, 5), onion)).toEqual({ x: 0, y: 0, w: 2, h: 12 });
    expect(clampRowResize(freeBed([own]), own, resizeTarget(rectOf(own), "e", 5, 0), onion)).toEqual(rectOf(own));
  });

  it("moves the start for the north end, up to the obstacle", () => {
    const low = block({ cellX: 2, cellY: 10, spanX: 2, spanY: 5, rowDir: "length" });
    const bed = freeBed([low, block({ cellX: 2, cellY: 0, spanX: 3, spanY: 4 })]);
    expect(clampRowResize(bed, low, resizeTarget(rectOf(low), "n", 0, -10), onion)).toEqual({ x: 2, y: 4, w: 2, h: 11 });
  });

  it("never shrinks below the minimum length", () => {
    const cabbage = block({ plantId: "cabbage", spanX: 6, spanY: 8, rowDir: "length" });
    expect(clampRowResize(freeBed([cabbage]), cabbage, resizeTarget(rectOf(cabbage), "s", 0, -5), kohl)).toEqual({ x: 0, y: 0, w: 6, h: 6 });
  });

  it("returns the row unchanged when nothing fits", () => {
    const bed = freeBed([own, block({ cellX: 0, cellY: 10, spanX: 2, spanY: 2 })]);
    expect(clampRowResize(bed, own, resizeTarget(rectOf(own), "s", 0, 1), onion)).toEqual(rectOf(own));
  });
});
