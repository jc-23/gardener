import { describe, it, expect } from "vitest";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import { buildExportData } from "@/lib/dataExport";
import { importAllData } from "@/lib/dataImport";
import { applySnapshot } from "@/hooks/useBackendSync";
import {
  blockAreaM2, clipBed, fitsPlanting, newPlanting, normalizeFreeBedEdges, previewPlace, rectInBed, rectOf, refitSpacing, rotatePlanting,
  rowLengthRect, shiftIntoBed, switchKind,
} from "@/lib/blocks";

// Every planting lies wholly in the bed: its area (from its spacing) ends at the edge at the latest.
const garlic = { spacingCm: 15, rowSpacingCm: 30 } as Plant;
const plantMap = new Map<string, Plant>([["garlic", garlic]]);

const bed = (cells: CellPlanting[] = []): Bed => ({
  id: "b", name: "b", x: 0, y: 0, width: 12, height: 20, cells, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
});
const row = (o: Partial<CellPlanting>): CellPlanting => ({ cellX: 0, cellY: 0, plantId: "garlic", kind: "row", rowDir: "length", spanX: 3, spanY: 6, ...o });
const single = (o: Partial<CellPlanting>): CellPlanting => ({ cellX: 0, cellY: 0, plantId: "garlic", kind: "single", rowDir: "length", spanX: 2, spanY: 3, ...o });
const inBed = (c: CellPlanting | null, b: Bed = bed()) => !!c && rectInBed(b, rectOf(c));

describe("the planting's area lies in the bed", () => {
  it("fitsPlanting refuses anything over the edge", () => {
    expect(fitsPlanting(bed(), row({ cellX: -1 }), garlic)).toBe(false);
    expect(fitsPlanting(bed(), row({ cellX: 0 }), garlic)).toBe(true);
    expect(fitsPlanting(bed(), single({ cellX: 11 }), garlic)).toBe(false);
    expect(fitsPlanting(bed(), single({ cellX: 10 }), garlic)).toBe(true);
  });

  it("rectInBed and shiftIntoBed", () => {
    expect(rectInBed(bed(), { x: 0, y: 0, w: 12, h: 20 })).toBe(true);
    expect(rectInBed(bed(), { x: -1, y: 0, w: 3, h: 3 })).toBe(false);
    expect(shiftIntoBed(bed(), { x: -2, y: 3, w: 3, h: 4 })).toEqual({ x: 0, y: 3, w: 3, h: 4 });
    expect(shiftIntoBed(bed(), { x: 11, y: 18, w: 3, h: 4 })).toEqual({ x: 9, y: 16, w: 3, h: 4 });
  });

  it("a full-size area counts in full", () => {
    expect(blockAreaM2(row({ spanX: 3, spanY: 10 }), bed(), 10)).toBeCloseTo(0.3);
  });
});

describe("snapping at the edge", () => {
  it("a single tapped in the corner moves in and touches the edge", () => {
    const c = newPlanting(bed(), { x: 0, y: 0 }, { plantId: "garlic", kind: "single" } as CellPlanting, garlic);
    expect(inBed(c)).toBe(true);
    expect(c!.cellX).toBe(0);
    expect(c!.cellY).toBe(0);
  });

  it("a row tapped on the last line moves in instead of being refused", () => {
    const c = newPlanting(bed(), { x: 5, y: 19 }, { plantId: "garlic", kind: "row" } as CellPlanting, garlic);
    expect(c).not.toBeNull();
    expect(inBed(c)).toBe(true);
  });

  it("the preview shows the snapped place", () => {
    const given = { plantId: "garlic", kind: "single" } as CellPlanting;
    const p = previewPlace(bed(), { x: 11, y: 19 }, given, garlic);
    expect(p.fits).toBe(true);
    expect(p.planting).toEqual(newPlanting(bed(), { x: 11, y: 19 }, given, garlic));
  });

  it("turning a row at the edge moves it in", () => {
    // East–west row 6 long, 3 deep at the bottom; turned it runs 6 down from row 17.
    const c = row({ rowDir: "width", cellX: 0, cellY: 17, spanX: 6, spanY: 3 });
    const turned = rotatePlanting(bed([c]), c, garlic);
    expect(turned).not.toBeNull();
    expect(inBed(turned)).toBe(true);
  });

  it("a single switched to a row at the bottom edge stays in the bed", () => {
    const c = single({ cellX: 4, cellY: 17 });
    const next = switchKind(bed([c]), c, garlic, "row");
    expect(inBed(next)).toBe(true);
  });

  it("wider spacing at the right edge moves the row in", () => {
    const c = row({ cellX: 9, spanX: 3 });
    const next = refitSpacing(bed([c]), c, { perStation: 4, stationSpacingCm: 40, stationRowSpacingCm: 40 }, garlic);
    expect(rectOf(next).w).toBe(4);
    expect(inBed(next)).toBe(true);
  });

  it("a typed row length ends at the edge, the start stays", () => {
    const c = row({ cellY: 14, spanY: 3 });
    const r = rowLengthRect(bed([c]), c, 10, garlic);
    expect(r).toEqual({ x: 0, y: 14, w: 3, h: 6 });
  });
});

describe("shrinking the bed", () => {
  it("a row across is shortened until it lies in the bed", () => {
    const c = row({ rowDir: "width", cellX: 0, cellY: 0, spanX: 12, spanY: 3 });
    const { bed: out } = clipBed(bed([c]), 10, 20, plantMap);
    expect(rectOf(out.cells[0])).toEqual({ x: 0, y: 0, w: 10, h: 3 });
  });

  it("a single sticking out moves in where it is free, else it goes", () => {
    const s = single({ cellX: 9 });
    expect(rectOf(clipBed(bed([s]), 10, 20, plantMap).bed.cells[0])).toEqual({ x: 8, y: 0, w: 2, h: 3 });
    const blocker = single({ cellX: 7, spanX: 2 });
    const taken = clipBed(bed([s, blocker]), 10, 20, plantMap);
    expect(taken.removed).toEqual([s]);
  });
});

describe("old data with overhang is brought into the bed", () => {
  const garden = (cells: CellPlanting[], over: Partial<Bed> = {}): Garden =>
    ({ id: "g", name: "g", season: "2026", beds: [{ ...bed(cells), ...over }] }) as unknown as Garden;
  const cellsOf = (gs: Garden[]) => gs[0].beds[0].cells;

  it("Tobi's Beet 8: garlic from −10 cm, 140 cm long → from 0, 120 cm", () => {
    const g = row({ rowDir: "width", cellX: -1, cellY: 5, spanX: 14, spanY: 3 });
    expect(rectOf(cellsOf(normalizeFreeBedEdges([garden([g])]))[0])).toEqual({ x: 0, y: 5, w: 12, h: 3 });
  });

  it("a single over the edge with free room moves in, same size", () => {
    const s = single({ cellX: -1, cellY: 4 });
    expect(rectOf(cellsOf(normalizeFreeBedEdges([garden([s])]))[0])).toEqual({ x: 0, y: 4, w: 2, h: 3 });
  });

  it("moving in would overlap a neighbour: cut to the bed instead, nothing removed", () => {
    const s = single({ cellX: -1, cellY: 4 });
    const n = single({ cellX: 1, cellY: 4 });
    const out = cellsOf(normalizeFreeBedEdges([garden([s, n])]));
    expect(out).toHaveLength(2);
    expect(rectOf(out[0])).toEqual({ x: 0, y: 4, w: 1, h: 3 });
    expect(out[1]).toBe(n);
  });

  it("moving in onto a path: cut instead", () => {
    const s = single({ cellX: -1, cellY: 4 });
    expect(rectOf(cellsOf(normalizeFreeBedEdges([garden([s], { paths: ["1-5"] })]))[0])).toEqual({ x: 0, y: 4, w: 1, h: 3 });
  });

  it("wholly outside: brought in at the nearest edge, never lost", () => {
    const s = single({ cellX: -5, cellY: 4 });
    const out = cellsOf(normalizeFreeBedEdges([garden([s])]));
    expect(out).toHaveLength(1);
    expect(rectInBed(bed(), rectOf(out[0]))).toBe(true);
  });

  it("idempotent, and unchanged data keeps its identity (no sync loop)", () => {
    const clean = [garden([row({})])];
    expect(normalizeFreeBedEdges(clean)).toBe(clean);
    const once = normalizeFreeBedEdges([garden([row({ cellX: -1 })])]);
    expect(normalizeFreeBedEdges(once)).toBe(once);
  });

  it("grid beds are left alone", () => {
    const grid = [garden([{ cellX: -1, cellY: 0, plantId: "garlic" }], { layout: undefined })];
    expect(normalizeFreeBedEdges(grid)).toBe(grid);
  });

  it("the store migration (version 4 → 5) brings old data in", () => {
    const { migrate, version } = useStore.persist.getOptions();
    expect(version).toBeGreaterThanOrEqual(5);
    const state = migrate!({ gardens: [garden([row({ cellX: -1 })])] }, 4) as { gardens: Garden[] };
    expect(cellsOf(state.gardens)[0].cellX).toBe(0);
  });

  it("a backup import (overwrite and merge) brings old data in", () => {
    useStore.setState({ gardens: [] });
    const exp = buildExportData();
    exp.data.gardens = [garden([row({ cellX: -1 })])];
    importAllData(exp, "overwrite");
    expect(cellsOf(useStore.getState().gardens)[0].cellX).toBe(0);
    useStore.setState({ gardens: [] });
    importAllData(exp, "merge");
    expect(cellsOf(useStore.getState().gardens)[0].cellX).toBe(0);
  });

  it("a sync snapshot (adopt and merge) brings old data in", () => {
    useStore.setState({ gardens: [] });
    applySnapshot({ gardens: [garden([row({ cellX: -1 })])] }, "adopt");
    expect(cellsOf(useStore.getState().gardens)[0].cellX).toBe(0);
    useStore.setState({ gardens: [] });
    applySnapshot({ gardens: [garden([row({ cellX: -1 })])] }, "merge");
    expect(cellsOf(useStore.getState().gardens)[0].cellX).toBe(0);
  });
});

describe("review fixes", () => {
  it("shrinking: two singles moving in never land on the same spot", () => {
    const a = single({ cellX: 8, spanX: 1, spanY: 1 });
    const b = single({ cellX: 9, spanX: 1, spanY: 1 });
    const { bed: out } = clipBed({ ...bed([a, b]), width: 10 }, 8, 20, plantMap);
    const rects = out.cells.map(rectOf);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++)
        expect(rects[i].x === rects[j].x && rects[i].y === rects[j].y).toBe(false);
    for (const r of rects) expect(rectInBed({ width: 8, height: 20 }, r)).toBe(true);
  });

  it("turning a row at the edge moves it in first and keeps its length when there is room", () => {
    // N-S row 3 wide, 5 long at x 9 (flush with the east edge); turned it is 5 long E-W → moves to x 7.
    const c = row({ cellX: 9, cellY: 4, spanX: 3, spanY: 5 });
    expect(rectOf(rotatePlanting(bed([c]), c, garlic)!)).toEqual({ x: 7, y: 4, w: 5, h: 3 });
  });

  it("a row tapped on the last line gets its full start length, ending at the edge", () => {
    const c = newPlanting(bed(), { x: 5, y: 19 }, { plantId: "garlic", kind: "row" } as CellPlanting, garlic);
    expect(rectOf(c!)).toMatchObject({ y: 10, h: 10 });
  });

  it("shrinking the width: a row along the bed sticking out across moves in instead of going", () => {
    const c = row({ cellX: 9, spanX: 3, spanY: 6 });
    const r = clipBed(bed([c]), 11, 20, plantMap);
    expect(r.removed).toEqual([]);
    expect(rectOf(r.bed.cells[0])).toEqual({ x: 8, y: 0, w: 3, h: 6 });
  });
});

describe("review minors", () => {
  it("a red row preview stays at the tap (not moved away to the edge)", () => {
    const blocker = single({ cellX: 0, cellY: 0, spanX: 12, spanY: 20 });
    const p = previewPlace(bed([blocker]), { x: 5, y: 17 }, { plantId: "garlic", kind: "row" } as CellPlanting, garlic);
    expect(p.fits).toBe(false);
    const r = rectOf(p.planting);
    expect(r.y).toBe(17); // starts at the tap like a row placed there, ends at the edge
    expect(rectInBed(bed(), r)).toBe(true);
  });
});
