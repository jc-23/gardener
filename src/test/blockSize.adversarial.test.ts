import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import {
  blockSizeLimits, clampBlockResize, sizedRect, rectOf, fitsPlanting, minTightSpan, footprint,
} from "@/lib/blocks";

const plants = plantsData as unknown as Plant[];
const P = (id: string) => plants.find((p) => p.id === id)!;
const cabbage = P("cabbage"), carrot = P("carrot"), pumpkin = P("pumpkin"), rosemary = P("rosemary"), lettuce = P("lettuce");

const bedOf = (w: number, h: number, cells: CellPlanting[] = [], paths: string[] = [], cs = 10): Bed => ({
  id: "f", name: "Frei", x: 0, y: 0, width: w, height: h, layout: "free", cellSizeCm: cs,
  environmentType: "outdoor_bed", cells, paths,
});
const single = (id: string, x: number, y: number, w: number, h: number, over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: x, cellY: y, plantId: id, kind: "single", rowDir: "length", spanX: w, spanY: h, ...over,
});
const rowOf = (id: string, x: number, y: number, w: number, h: number, over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: x, cellY: y, plantId: id, kind: "row", rowDir: "length", spanX: w, spanY: h, ...over,
});
const wall = (x: number, y: number, w: number, h: number): CellPlanting => single("bean", x, y, w, h);
const inBed = (b: Bed, r: { x: number; y: number; w: number; h: number }) =>
  r.x >= 0 && r.y >= 0 && r.x + r.w <= b.width && r.y + r.h <= b.height && r.w >= 1 && r.h >= 1;
const withRect = (c: CellPlanting, r: { x: number; y: number; w: number; h: number }): CellPlanting =>
  ({ ...c, cellX: r.x, cellY: r.y, spanX: r.w, spanY: r.h });

describe("minTightSpan", () => {
  it("never below 1, also for needs of 1 and 2 cells", () => {
    expect(minTightSpan(1, 10)).toBe(1);
    expect(minTightSpan(2, 10)).toBe(1);
    expect(minTightSpan(3, 10)).toBe(2);
    expect(minTightSpan(10, 10)).toBe(8);
  });
  it("20 cm cells: at least ceil(10/20)=1 cell less", () => {
    expect(minTightSpan(3, 20)).toBe(2);
    expect(minTightSpan(1, 20)).toBe(1);
    expect(minTightSpan(10, 20)).toBe(8);
  });
});

describe("blockSizeLimits", () => {
  it("cabbage on 20 cm cells: 3 cells need, down to 2", () => {
    const c = single("cabbage", 0, 0, 3, 3);
    expect(blockSizeLimits(c, cabbage, 20)).toEqual({ minW: 2, maxW: Infinity, minH: 2, maxH: Infinity });
  });
  it("pumpkin 100 x 200: single limits per axis", () => {
    const need = footprint(single("pumpkin", 0, 0, 10, 20), pumpkin, 10);
    expect(need).toEqual({ w: 10, h: 20 });
    expect(blockSizeLimits(single("pumpkin", 0, 0, 10, 20), pumpkin, 10)).toEqual({ minW: 8, maxW: Infinity, minH: 16, maxH: Infinity });
  });
  it("rotated pumpkin: 20 wide, 10 long", () => {
    const c = single("pumpkin", 0, 0, 20, 10, { rowDir: "width" });
    expect(blockSizeLimits(c, pumpkin, 10)).toEqual({ minW: 16, maxW: Infinity, minH: 8, maxH: Infinity });
  });
  it("a single smaller than the min and larger than need on different axes", () => {
    const c = single("cabbage", 0, 0, 2, 9);
    const l = blockSizeLimits(c, cabbage, 10);
    expect(l.minW).toBe(2);
    expect(l.maxW).toBe(Infinity);
    expect(l.minH).toBe(5);
    expect(l.maxH).toBe(Infinity);
  });
  it("row across: no upper bound, length has a floor of 1 minimum", () => {
    const r = rowOf("carrot", 0, 0, 3, 10);
    const l = blockSizeLimits(r, carrot, 10);
    expect(l.maxW).toBe(Infinity);
    expect(l.minW).toBe(2);
    expect(l.maxH).toBe(Infinity);
    expect(l.minH).toBeGreaterThanOrEqual(1);
  });
  it("clump: need derives from station spacing, not plant spacing", () => {
    const c = single("lettuce", 0, 0, 3, 3, { perStation: 3, stationSpacingCm: 30, stationRowSpacingCm: 30 });
    expect(blockSizeLimits(c, lettuce, 10)).toEqual({ minW: 2, maxW: Infinity, minH: 2, maxH: Infinity });
  });
});

describe("clampBlockResize", () => {
  it("rosemary at the east edge: growing outwards stays inside the bed", () => {
    const c = single("rosemary", 14, 4, 5, 6);
    const bed = bedOf(20, 20, [c]);
    const r = clampBlockResize(bed, c, { x: 14, y: 4, w: 9, h: 6 }, rosemary);
    expect(inBed(bed, r)).toBe(true);
    expect(r.w).toBeLessThanOrEqual(6);
  });
  it("does not grow beyond a path cell", () => {
    const c = single("rosemary", 5, 5, 5, 5);
    const bed = bedOf(20, 20, [c], ["10-6"]);
    const r = clampBlockResize(bed, c, { x: 5, y: 5, w: 6, h: 5 }, rosemary);
    expect(fitsPlanting(bed, withRect(c, r), rosemary, c)).toBe(true);
    expect(r).toEqual(rectOf(c));
  });
  it("negative width/height target returns the own rect or a valid rect", () => {
    const c = single("cabbage", 5, 5, 5, 6);
    const bed = bedOf(20, 20, [c]);
    for (const t of [{ x: 5, y: 5, w: -3, h: 6 }, { x: 5, y: 5, w: 5, h: -1 }, { x: 8, y: 8, w: 0, h: 0 }]) {
      const r = clampBlockResize(bed, c, t, cabbage);
      const l = blockSizeLimits(c, cabbage, 10);
      expect(r.w).toBeGreaterThanOrEqual(l.minW);
      expect(r.h).toBeGreaterThanOrEqual(l.minH);
      expect(fitsPlanting(bed, withRect(c, r), cabbage, c)).toBe(true);
    }
  });
  it("target far outside the bed is clamped into the bed, quickly", () => {
    const c = single("cabbage", 5, 5, 5, 6);
    const bed = bedOf(20, 20, [c]);
    for (const t of [{ x: -50, y: -50, w: 200, h: 200 }, { x: 40, y: 40, w: 5, h: 5 }, { x: -9, y: 5, w: 5, h: 6 }]) {
      const r = clampBlockResize(bed, c, t, cabbage);
      expect(inBed(bed, r)).toBe(true);
      expect(fitsPlanting(bed, withRect(c, r), cabbage, c)).toBe(true);
    }
    const t0 = performance.now();
    expect(clampBlockResize(bed, c, { x: -50, y: -50, w: 200, h: 200 }, cabbage)).toEqual({ x: 0, y: 0, w: 20, h: 20 });
    expect(performance.now() - t0).toBeLessThan(500);
  });
  it("a turned row (rowDir width): handles on the long sides change the width, down to the row's cross limit", () => {
    const r = rowOf("carrot", 2, 5, 10, 3, { rowDir: "width" });
    const bed = bedOf(20, 20, [r]);
    const out = clampBlockResize(bed, r, { x: 2, y: 5, w: 10, h: 1 }, carrot);
    expect(out.h).toBe(2);
    const out2 = clampBlockResize(bed, r, { x: 2, y: 5, w: 10, h: 8 }, carrot);
    expect(out2.h).toBe(8);
  });
  it("a row's length growth stops at a neighbour", () => {
    const r = rowOf("carrot", 5, 2, 3, 5);
    const bed = bedOf(20, 20, [r, wall(0, 9, 20, 3)]);
    const out = clampBlockResize(bed, r, { x: 5, y: 2, w: 3, h: 15 }, carrot);
    expect(out).toEqual({ x: 5, y: 2, w: 3, h: 7 });
  });
  it("very small plant (need 1 cell) cannot be shrunk below 1 and does not vanish", () => {
    const c = single("rosemary", 5, 5, 1, 1);
    const bed = bedOf(10, 10, [c]);
    const r = clampBlockResize(bed, c, { x: 5, y: 5, w: 0, h: 0 }, rosemary);
    expect(r.w).toBeGreaterThanOrEqual(1);
    expect(r.h).toBeGreaterThanOrEqual(1);
  });
  it("20 cm cells: result within limits", () => {
    const c = single("cabbage", 3, 3, 3, 3);
    const bed = bedOf(10, 10, [c], [], 20);
    const r = clampBlockResize(bed, c, { x: 3, y: 3, w: 1, h: 9 }, cabbage);
    expect(r.w).toBe(2);
    expect(r.h).toBe(7);
  });
  it("does not mutate the bed or other plantings", () => {
    const c = single("cabbage", 5, 5, 5, 6);
    const o = wall(0, 0, 3, 3);
    const bed = bedOf(20, 20, [c, o]);
    const snap = JSON.stringify(bed);
    clampBlockResize(bed, c, { x: 2, y: 2, w: 9, h: 9 }, cabbage);
    sizedRect(bed, c, 4, 5, cabbage);
    expect(JSON.stringify(bed)).toBe(snap);
  });
  it("property: always within limits, in bed, fits, never overlaps others (many targets, mixed shapes)", () => {
    const shapes: [CellPlanting, Plant][] = [
      [single("cabbage", 6, 6, 5, 6), cabbage],
      [single("cabbage", 6, 6, 6, 5, { rowDir: "width" }), cabbage],
      [single("pumpkin", 4, 1, 8, 17), pumpkin],
      [single("rosemary", 0, 0, 5, 5), rosemary],
      [single("lettuce", 15, 15, 3, 3, { perStation: 3, stationSpacingCm: 30, stationRowSpacingCm: 30 }), lettuce],
      [rowOf("carrot", 8, 3, 3, 8), carrot],
      [rowOf("carrot", 3, 8, 8, 3, { rowDir: "width" }), carrot],
    ];
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed % (2 * n + 1)) - n; };
    for (const [c, plant] of shapes) {
      const bed = bedOf(24, 24, [c, wall(20, 0, 4, 10), wall(0, 20, 6, 4)], ["12-12", "0-23"]);
      const lim = blockSizeLimits(c, plant, 10);
      for (let i = 0; i < 300; i++) {
        const t = { x: rnd(12) + 10, y: rnd(12) + 10, w: rnd(14), h: rnd(14) };
        const r = clampBlockResize(bed, c, t, plant);
        const ctx = JSON.stringify({ c, t, r });
        expect(inBed(bed, r), ctx).toBe(true);
        expect(fitsPlanting(bed, withRect(c, r), plant, c), ctx).toBe(true);
        expect(r.w >= lim.minW && r.w <= lim.maxW && r.h >= lim.minH && r.h <= lim.maxH, ctx).toBe(true);
      }
    }
  });
});

describe("sizedRect", () => {
  it("shrink result lies inside the old rect, grow result covers it", () => {
    const c = single("cabbage", 5, 5, 4, 5);
    const bed = bedOf(20, 20, [c]);
    const g = sizedRect(bed, c, 5, 6, cabbage)!;
    expect(g.x <= 5 && g.y <= 5 && g.x + g.w >= 9 && g.y + g.h >= 10).toBe(true);
    const k = single("cabbage", 5, 5, 5, 6);
    const bed2 = bedOf(20, 20, [k]);
    const s = sizedRect(bed2, k, 4, 5, cabbage)!;
    expect(s.x >= 5 && s.y >= 5 && s.x + s.w <= 10 && s.y + s.h <= 11).toBe(true);
  });
  it("mixed: grow width while shrinking length keeps each axis rule", () => {
    const c = single("cabbage", 5, 5, 4, 6);
    const bed = bedOf(20, 20, [c]);
    const r = sizedRect(bed, c, 5, 5, cabbage)!;
    expect(r.x <= 5 && r.x + r.w >= 9).toBe(true);
    expect(r.y >= 5 && r.y + r.h <= 11).toBe(true);
  });
  it("at the bed edge growing goes inwards, stays in bed", () => {
    const c = single("cabbage", 0, 0, 4, 5);
    const bed = bedOf(20, 20, [c]);
    const r = sizedRect(bed, c, 5, 6, cabbage)!;
    expect(r).toEqual({ x: 0, y: 0, w: 5, h: 6 });
  });
  it("a path next to the planting blocks growth on that side", () => {
    const c = single("cabbage", 5, 5, 4, 5);
    const bed = bedOf(20, 20, [c], ["9-5", "9-6", "9-7", "9-8", "9-9"]);
    const r = sizedRect(bed, c, 5, 5, cabbage)!;
    expect(r).toEqual({ x: 4, y: 5, w: 5, h: 5 });
  });
  it("a path in the old rect's growth ring on all sides gives null", () => {
    const c = single("cabbage", 5, 5, 4, 5);
    const bed = bedOf(20, 20, [c], ["9-5", "4-5"]);
    expect(sizedRect(bed, c, 5, 5, cabbage)).toBeNull();
  });
  it("value above need is kept, capped at the bed; below min is raised, also for 0 / negative", () => {
    const c = single("cabbage", 5, 5, 5, 6);
    const bed = bedOf(20, 20, [c]);
    expect(sizedRect(bed, c, 8, 9, cabbage)).toMatchObject({ w: 8, h: 9 });
    expect(sizedRect(bed, c, 99, 99, cabbage)).toMatchObject({ w: 20, h: 20 });
    expect(sizedRect(bed, c, 0, -4, cabbage)).toMatchObject({ w: 4, h: 5 });
  });
  it("a row grows freely along and across", () => {
    const r = rowOf("carrot", 5, 2, 3, 5);
    const bed = bedOf(20, 20, [r]);
    expect(sizedRect(bed, r, 9, 12, carrot)).toMatchObject({ w: 9, h: 12 });
  });
  it("row longer than the bed is cut to the bed", () => {
    const r = rowOf("carrot", 5, 0, 3, 5);
    const bed = bedOf(20, 20, [r]);
    const out = sizedRect(bed, r, 3, 99, carrot)!;
    expect(out.h).toBeLessThanOrEqual(20);
    expect(inBed(bed, out)).toBe(true);
  });
  it("20 cm cells", () => {
    const c = single("cabbage", 3, 3, 2, 2);
    const bed = bedOf(10, 10, [c], [], 20);
    expect(sizedRect(bed, c, 3, 3, cabbage)).toMatchObject({ w: 3, h: 3 });
    expect(sizedRect(bed, c, 1, 1, cabbage)).toMatchObject({ w: 2, h: 2 });
  });
  it("property: result always fits, is in bed, within limits, others untouched", () => {
    const shapes: [CellPlanting, Plant][] = [
      [single("cabbage", 6, 6, 5, 6), cabbage],
      [single("cabbage", 6, 6, 6, 5, { rowDir: "width" }), cabbage],
      [single("pumpkin", 4, 1, 8, 17), pumpkin],
      [single("rosemary", 0, 0, 5, 5), rosemary],
      [single("lettuce", 15, 15, 3, 3, { perStation: 3, stationSpacingCm: 30, stationRowSpacingCm: 30 }), lettuce],
      [rowOf("carrot", 8, 3, 3, 8), carrot],
      [rowOf("carrot", 3, 8, 8, 3, { rowDir: "width" }), carrot],
    ];
    for (const [c, plant] of shapes) {
      const bed = bedOf(24, 24, [c, wall(20, 0, 4, 10), wall(0, 20, 6, 4)], ["12-12", "0-23"]);
      const lim = blockSizeLimits(c, plant, 10);
      for (let w = -1; w <= 26; w++) for (let h = -1; h <= 26; h += 3) {
        const r = sizedRect(bed, c, w, h, plant);
        if (!r) continue;
        const ctx = JSON.stringify({ c, w, h, r });
        expect(inBed(bed, r), ctx).toBe(true);
        expect(fitsPlanting(bed, withRect(c, r), plant, c), ctx).toBe(true);
        expect(r.w >= lim.minW && r.w <= lim.maxW && r.h >= lim.minH && r.h <= lim.maxH, ctx).toBe(true);
        const own = rectOf(c);
        const okX = r.w >= own.w ? r.x <= own.x && r.x + r.w >= own.x + own.w : r.x >= own.x && r.x + r.w <= own.x + own.w;
        const okY = r.h >= own.h ? r.y <= own.y && r.y + r.h >= own.y + own.h : r.y >= own.y && r.y + r.h <= own.y + own.h;
        expect(okX && okY, ctx).toBe(true);
      }
    }
  });
});
