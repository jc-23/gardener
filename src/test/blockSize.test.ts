import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { atNeedSize, blockSizeLimits, minimumSpans, savableM2, clampBlockResize, clampRowResize, needRect, needSpans, rectOf, sizedRect } from "@/lib/blocks";

const plants = plantsData as unknown as Plant[];
const cabbage = plants.find((p) => p.id === "cabbage")!; // 50 × 60 cm → 5 × 6 cells
const carrot = plants.find((p) => p.id === "carrot")!; // row 30 cm across → 3 cells

const freeBed = (width: number, height: number, cells: CellPlanting[] = []): Bed => ({
  id: "f", name: "Frei", x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells, paths: [],
});
const block = (x: number, y: number, w: number, h: number): CellPlanting => ({
  cellX: x, cellY: y, plantId: "bean", kind: "single", spanX: w, spanY: h,
});
const kohl = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: 5, cellY: 5, plantId: "cabbage", kind: "single", rowDir: "length", spanX: 5, spanY: 6, ...over,
});
const row = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: 5, cellY: 2, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 10, ...over,
});

describe("blockSizeLimits", () => {
  it("a single: down to the tight limit, no upper bound", () => {
    expect(blockSizeLimits(kohl(), cabbage, 10)).toEqual({ minW: 4, maxW: Infinity, minH: 5, maxH: Infinity });
  });

  it("a turned single: width and length belong to the bed's axes", () => {
    expect(blockSizeLimits(kohl({ rowDir: "width", spanX: 6, spanY: 5 }), cabbage, 10)).toEqual({ minW: 5, maxW: Infinity, minH: 4, maxH: Infinity });
  });

  it("a row: across down to the tight limit, along its minimum length, no upper bound", () => {
    expect(blockSizeLimits(row(), carrot, 10)).toEqual({ minW: 2, maxW: Infinity, minH: 1, maxH: Infinity });
    expect(blockSizeLimits(row({ rowDir: "width", spanX: 10, spanY: 3 }), carrot, 10)).toEqual({ minW: 1, maxW: Infinity, minH: 2, maxH: Infinity });
  });


  it("a planting already below the limit keeps its size as the lower bound", () => {
    expect(blockSizeLimits(kohl({ spanX: 3 }), cabbage, 10)).toMatchObject({ minW: 3 });
  });

  it("a clump: the limits come from its station spacing", () => {
    const clump = kohl({ perStation: 3, stationSpacingCm: 40, stationRowSpacingCm: 40, spanX: 4, spanY: 4 });
    expect(blockSizeLimits(clump, cabbage, 10)).toMatchObject({ minW: 3, maxW: Infinity, minH: 3, maxH: Infinity });
  });
});

describe("clampBlockResize (handles)", () => {
  const k = kohl();
  const bed = freeBed(20, 20, [k]);
  const own = rectOf(k);

  it("the east edge stops at the tight limit and grows above what the plant needs", () => {
    expect(clampBlockResize(bed, k, { ...own, w: 2 }, cabbage)).toEqual({ ...own, w: 4 });
    expect(clampBlockResize(bed, k, { ...own, w: 8 }, cabbage)).toEqual({ ...own, w: 8 });
  });

  it("the west edge stops in front of an obstacle", () => {
    const c = kohl({ spanX: 4 });
    const withBean = freeBed(20, 20, [c, block(0, 5, 5, 6)]);
    // Wants to grow west by 2 (x 3): the bean ends at x 4, so x stays 5.
    expect(clampBlockResize(withBean, c, { x: 3, y: 5, w: 6, h: 6 }, cabbage)).toEqual({ x: 5, y: 5, w: 4, h: 6 });
  });

  it("a row: its sides move within the limit, its ends as before", () => {
    const r = row();
    const rb = freeBed(20, 20, [r]);
    expect(clampBlockResize(rb, r, { x: 5, y: 2, w: 1, h: 10 }, carrot)).toEqual({ x: 5, y: 2, w: 2, h: 10 });
    const longer = { x: 5, y: 2, w: 3, h: 14 };
    expect(clampBlockResize(rb, r, longer, carrot)).toEqual(clampRowResize(rb, r, longer, carrot));
  });
});

describe("sizedRect (fields)", () => {
  it("shrinks about the middle", () => {
    const k = kohl();
    const r = sizedRect(freeBed(20, 20, [k]), k, 4, 6, cabbage);
    expect(r).toMatchObject({ w: 4, h: 6, y: 5 });
    expect([5, 6]).toContain(r!.x);
  });

  it("grows away from an obstacle right beside it", () => {
    const c = kohl({ spanX: 4, spanY: 5 });
    // A bean right east of it (x 9): it grows west.
    expect(sizedRect(freeBed(20, 20, [c, block(9, 0, 5, 20)]), c, 5, 6, cabbage)).toMatchObject({ x: 4, w: 5, h: 6 });
  });

  it("null where it cannot grow anywhere around its rect", () => {
    const c = kohl({ spanX: 4, spanY: 5 });
    const walled = freeBed(20, 20, [c, block(0, 0, 20, 5), block(0, 10, 20, 10), block(0, 5, 5, 5), block(9, 5, 11, 5)]);
    expect(sizedRect(walled, c, 4, 6, cabbage)).toBeNull();
  });

  it("a value below the limit is raised to it, one above what the plant needs is kept", () => {
    const k = kohl();
    expect(sizedRect(freeBed(20, 20, [k]), k, 2, 9, cabbage)).toMatchObject({ w: 4, h: 9 });
  });

  it("a turned single keeps width on x and length on y", () => {
    const c = kohl({ rowDir: "width", spanX: 6, spanY: 5 });
    expect(sizedRect(freeBed(20, 20, [c]), c, 5, 5, cabbage)).toMatchObject({ w: 5, h: 5 });
  });
});

describe("original size (needSpans, atNeedSize, needRect)", () => {
  it("a single needs its footprint, a row its width across at its own length", () => {
    expect(needSpans(kohl({ spanX: 7, spanY: 8 }), cabbage, 10)).toEqual({ w: 5, h: 6 });
    expect(needSpans(row({ spanX: 2, spanY: 12 }), carrot, 10)).toEqual({ w: 3, h: 12 });
    expect(needSpans(row({ rowDir: "width", spanX: 12, spanY: 2 }), carrot, 10)).toEqual({ w: 12, h: 3 });
  });

  it("atNeedSize only at exactly that size", () => {
    expect(atNeedSize(kohl(), cabbage, 10)).toBe(true);
    expect(atNeedSize(kohl({ spanX: 4 }), cabbage, 10)).toBe(false);
    expect(atNeedSize(kohl({ spanX: 7, spanY: 8 }), cabbage, 10)).toBe(false);
    expect(atNeedSize(row({ spanY: 20 }), carrot, 10)).toBe(true);
  });

  it("an enlarged planting shrinks about its middle", () => {
    const k = kohl({ cellX: 2, cellY: 2, spanX: 7, spanY: 8 });
    expect(needRect(freeBed(20, 20, [k]), k, cabbage)).toEqual({ x: 3, y: 3, w: 5, h: 6 });
  });

  it("a tight planting with no room around it: null", () => {
    const k = kohl({ spanX: 4, spanY: 5 });
    const bed = freeBed(20, 20, [k, block(9, 0, 11, 20), block(0, 10, 9, 10), block(0, 0, 9, 5), block(0, 5, 5, 5)]);
    expect(needRect(bed, k, cabbage)).toBeNull();
  });
});

describe("minimum area (minimumSpans, savableM2)", () => {
  it("each side down to the tight limit, a row only across; never above the current size", () => {
    expect(minimumSpans(kohl(), cabbage, 10)).toEqual({ w: 4, h: 5 });
    expect(minimumSpans(kohl({ spanX: 7, spanY: 8 }), cabbage, 10)).toEqual({ w: 4, h: 5 });
    expect(minimumSpans(kohl({ spanX: 3, spanY: 3 }), cabbage, 10)).toEqual({ w: 3, h: 3 });
    expect(minimumSpans(row({ spanX: 3, spanY: 12 }), carrot, 10)).toEqual({ w: 2, h: 12 });
    expect(minimumSpans(row({ rowDir: "width", spanX: 12, spanY: 3 }), carrot, 10)).toEqual({ w: 12, h: 2 });
  });

  it("what could be saved in m², never negative", () => {
    expect(savableM2(kohl(), cabbage, 10)).toBeCloseTo(0.1);
    expect(savableM2(kohl({ spanX: 7, spanY: 8 }), cabbage, 10)).toBeCloseTo(0.36);
    expect(savableM2(kohl({ spanX: 4, spanY: 5 }), cabbage, 10)).toBe(0);
    expect(savableM2(kohl({ spanX: 3, spanY: 3 }), cabbage, 10)).toBe(0);
  });
});
