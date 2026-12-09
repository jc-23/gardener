import { describe, it, expect } from "vitest";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import {
  minTightSpan, movedPlanting, newPlanting, pastedPlanting, previewPaste, previewPlace, turnedPlanting,
} from "@/lib/blocks";

const plants = plantsData as unknown as Plant[];
const pumpkin = plants.find((p) => p.id === "pumpkin")!; // 100 × 200 cm → 10 × 20 cells
const carrot = plants.find((p) => p.id === "carrot")!;

const freeBed = (width: number, height: number, cells: CellPlanting[] = []): Bed => ({
  id: "f", name: "Frei", x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells, paths: [],
});
const block = (x: number, y: number, w: number, h: number): CellPlanting => ({
  cellX: x, cellY: y, plantId: "bean", kind: "single", spanX: w, spanY: h,
});
const given = (plantId = "pumpkin"): CellPlanting => ({ cellX: 0, cellY: 0, plantId });

describe("turnedPlanting", () => {
  it("swaps spans and direction", () => {
    expect(turnedPlanting({ ...given(), kind: "single", rowDir: "length", spanX: 10, spanY: 20 }))
      .toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });
    expect(turnedPlanting({ ...given("carrot"), kind: "row", rowDir: "length", spanX: 3, spanY: 8 }))
      .toMatchObject({ kind: "row", rowDir: "width", spanX: 8, spanY: 3 });
  });
});

describe("minTightSpan: 20 % per side, at least 10 cm", () => {
  it.each([[20, 16], [10, 8], [3, 2], [1, 1]])("%i cells → %i", (need, min) => {
    expect(minTightSpan(need, 10)).toBe(min);
  });
});

describe("placing a single: turn and tight", () => {
  it("full size where it fits", () => {
    const bed = freeBed(16, 25);
    expect(newPlanting(bed, { x: 8, y: 12 }, given(), pumpkin)).toMatchObject({ spanX: 10, spanY: 20, rowDir: "length" });
    expect(previewPlace(bed, { x: 8, y: 12 }, given(), pumpkin)).toMatchObject({ fits: true, tight: false });
  });

  it("turned: across the bed", () => {
    expect(newPlanting(freeBed(25, 16), { x: 12, y: 8 }, given(), pumpkin, true)).toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });
  });

  it("10 cm too short: placed tight", () => {
    const bed = freeBed(16, 19);
    expect(newPlanting(bed, { x: 8, y: 9 }, given(), pumpkin)).toMatchObject({ cellY: 0, spanX: 10, spanY: 19 });
    expect(previewPlace(bed, { x: 8, y: 9 }, given(), pumpkin)).toMatchObject({ fits: true, tight: true });
  });

  it("50 cm too short: refused", () => {
    const bed = freeBed(16, 15);
    expect(newPlanting(bed, { x: 8, y: 7 }, given(), pumpkin)).toBeNull();
    expect(previewPlace(bed, { x: 8, y: 7 }, given(), pumpkin)).toMatchObject({ fits: false, tight: false });
  });

  it("a 90 cm gap between two plantings takes the pumpkin 90 cm wide", () => {
    const bed = freeBed(30, 25, [block(0, 0, 10, 25), block(19, 0, 11, 25)]);
    expect(newPlanting(bed, { x: 14, y: 12 }, given(), pumpkin)).toMatchObject({ cellX: 10, spanX: 9, spanY: 20 });
  });

  it("a tap off the middle of a tight gap still lands in it", () => {
    const bed = freeBed(30, 25, [block(0, 0, 10, 25), block(19, 0, 11, 25)]);
    expect(newPlanting(bed, { x: 12, y: 12 }, given(), pumpkin)).toMatchObject({ cellX: 10, spanX: 9, spanY: 20 });
    expect(newPlanting(bed, { x: 17, y: 12 }, given(), pumpkin)).toMatchObject({ cellX: 10, spanX: 9, spanY: 20 });
  });

  it("the tight planting always covers the tapped cell", () => {
    const bed = freeBed(30, 25, [block(0, 0, 10, 25), block(19, 0, 11, 25)]);
    // A tap on the left planting: nothing, though the gap is right beside it.
    expect(newPlanting(bed, { x: 9, y: 12 }, given(), pumpkin)).toBeNull();
    const got = newPlanting(bed, { x: 18, y: 3 }, given(), pumpkin)!;
    expect(got.cellX).toBeLessThanOrEqual(18);
    expect(got.cellY).toBeLessThanOrEqual(3);
    expect(got).toMatchObject({ cellX: 10, spanX: 9 });
  });

  it("fits only turned", () => {
    const bed = freeBed(25, 12);
    expect(newPlanting(bed, { x: 12, y: 6 }, given(), pumpkin)).toBeNull();
    expect(newPlanting(bed, { x: 12, y: 6 }, given(), pumpkin, true)).toMatchObject({ spanX: 20, spanY: 10 });
  });

  it("prefers the larger area", () => {
    // One cell taken at the top-left corner of the full pumpkin (x 5–14, y 5–24):
    // 9 × 20 (180) or 10 × 19 (190) – the latter wins.
    const bed = freeBed(20, 30, [block(5, 5, 1, 1)]);
    expect(newPlanting(bed, { x: 10, y: 15 }, given(), pumpkin)).toMatchObject({ cellX: 5, cellY: 6, spanX: 10, spanY: 19 });
  });
});

describe("pasting a copy keeps its size", () => {
  const cabbage = plants.find((p) => p.id === "cabbage")!; // 50 × 60 cm → 5 × 6 cells
  const tight: CellPlanting = { cellX: 0, cellY: 0, plantId: "cabbage", kind: "single", rowDir: "length", spanX: 5, spanY: 5, variety: "Kalibos" };
  const large: CellPlanting = { ...tight, spanX: 7, spanY: 8 };
  const gap = (h: number) => freeBed(20, 20, [block(0, 0, 20, 5), block(0, 5 + h, 20, 15 - h)]);

  it("a too tight copy keeps its size where there is room", () => {
    expect(previewPaste(freeBed(20, 20), { x: 10, y: 10 }, tight, cabbage))
      .toMatchObject({ planting: { spanX: 5, spanY: 5, variety: "Kalibos" }, fits: true, tight: true });
  });

  it("keeps its size after turning, a row keeps its width", () => {
    expect(pastedPlanting(freeBed(20, 20), { x: 10, y: 10 }, { ...tight, spanX: 5, spanY: 6 }, cabbage, true))
      .toMatchObject({ rowDir: "width", spanX: 6, spanY: 5 });
    const row: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 2, spanY: 8 };
    expect(pastedPlanting(freeBed(12, 20), { x: 6, y: 5 }, row, carrot)).toMatchObject({ spanX: 2, spanY: 8 });
  });

  it("an enlarged planting keeps its size", () => {
    expect(previewPaste(freeBed(20, 20), { x: 10, y: 10 }, large, cabbage))
      .toMatchObject({ planting: { spanX: 7, spanY: 8 }, fits: true, tight: false });
  });

  it("an enlarged planting in a tight gap shrinks to the gap, never below the minimum", () => {
    expect(previewPaste(gap(5), { x: 10, y: 7 }, large, cabbage)).toMatchObject({ planting: { spanY: 5 }, fits: true, tight: true });
    expect(previewPaste(gap(minTightSpan(6, 10) - 1), { x: 10, y: 7 }, large, cabbage)).toMatchObject({ fits: false });
  });
});

describe("moving a too tight planting", () => {
  const cabbage = plants.find((p) => p.id === "cabbage")!; // 50 × 60 cm → 5 × 6 cells
  const tight: CellPlanting = { cellX: 0, cellY: 0, plantId: "cabbage", kind: "single", rowDir: "length", spanX: 5, spanY: 5 };

  it("keeps its size where there is room", () => {
    expect(movedPlanting(freeBed(20, 20, [tight]), tight, { x: 10, y: 10 }, cabbage))
      .toMatchObject({ planting: { spanX: 5, spanY: 5 }, fits: true, tight: true });
  });
});

describe("moving a row: shortened to the room", () => {
  it("ends before an obstacle instead of being refused", () => {
    const src: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 12 };
    const bed = freeBed(12, 20, [src, block(4, 14, 8, 6)]);
    expect(movedPlanting(bed, src, { x: 6, y: 5 }, carrot)).toMatchObject({ planting: { cellX: 5, cellY: 5, spanY: 9 }, fits: true, tight: false });
  });
});

describe("placing a row too tight", () => {
  it("narrower across where the full width does not fit, as long as possible", () => {
    // A 2-cell strip (20 cm) for a carrot row that needs 3 (30 cm).
    const strip = freeBed(12, 20, [block(0, 0, 5, 20), block(7, 0, 5, 20)]);
    const row = newPlanting(strip, { x: 5, y: 2 }, { cellX: 0, cellY: 0, plantId: "carrot", kind: "row" }, carrot);
    expect(row).toMatchObject({ kind: "row", rowDir: "length", cellX: 5, spanX: 2, spanY: 10 });
    expect(previewPlace(strip, { x: 6, y: 2 }, { cellX: 0, cellY: 0, plantId: "carrot", kind: "row" }, carrot))
      .toMatchObject({ planting: { cellX: 5, spanX: 2 }, fits: true, tight: true });
  });

  it("full width first, shorter if need be", () => {
    // Room for the full width, but only 6 cells long: a shorter full-width row, not a narrower long one.
    const short = freeBed(12, 20, [block(0, 8, 12, 12)]);
    expect(newPlanting(short, { x: 6, y: 2 }, { cellX: 0, cellY: 0, plantId: "carrot", kind: "row" }, carrot))
      .toMatchObject({ spanX: 3, spanY: 6 });
  });

  it("never below the limit", () => {
    const one = freeBed(12, 20, [block(0, 0, 5, 20), block(6, 0, 6, 20)]);
    expect(newPlanting(one, { x: 5, y: 2 }, { cellX: 0, cellY: 0, plantId: "carrot", kind: "row" }, carrot)).toBeNull();
  });
});

describe("pasting and moving: turn and tight", () => {
  const row: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8 };

  it("a row shrinks only across", () => {
    const two = freeBed(12, 20, [block(0, 0, 5, 20), block(7, 0, 5, 20)]);
    expect(pastedPlanting(two, { x: 6, y: 5 }, row, carrot)).toMatchObject({ cellX: 5, spanX: 2, spanY: 8 });
    expect(previewPaste(two, { x: 6, y: 5 }, row, carrot)).toMatchObject({ fits: true, tight: true });
    const one = freeBed(12, 20, [block(0, 0, 5, 20), block(6, 0, 6, 20)]);
    expect(pastedPlanting(one, { x: 5, y: 5 }, row, carrot)).toBeNull();
  });

  it("a turned paste runs across, cut to the bed", () => {
    expect(pastedPlanting(freeBed(6, 20), { x: 2, y: 5 }, row, carrot, true)).toMatchObject({ rowDir: "width", cellX: 0, spanX: 6, spanY: 3 });
  });

  it("moving ignores the planting itself and turns it", () => {
    const src: CellPlanting = { cellX: 3, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20 };
    const bed = freeBed(20, 20, [src]);
    expect(movedPlanting(bed, src, { x: 10, y: 10 }, pumpkin, true)).toMatchObject({
      fits: true, planting: { rowDir: "width", cellX: 0, cellY: 5, spanX: 20, spanY: 10 },
    });
    expect(movedPlanting(bed, src, { x: 10, y: 10 }, pumpkin)).toMatchObject({ fits: true, planting: { cellX: 5, cellY: 0 } });
  });
});

describe("store: turned placing, moving with turn, replace", () => {
  const seedStore = (beds: Bed[]) =>
    useStore.setState({ gardens: [{ id: "gd", name: "G", season: "2026", createdAt: "x", updatedAt: "x", beds }] });
  const bedOf = (id = "f") => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

  it("placeBlock with turn places across", () => {
    seedStore([freeBed(25, 16)]);
    expect(useStore.getState().placeBlock("gd", "f", { ...given(), cellX: 12, cellY: 8 }, pumpkin, true)).toBe(true);
    expect(bedOf().cells[0]).toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });
  });

  it("pasteBlock with turn pastes across", () => {
    seedStore([freeBed(25, 16)]);
    const tpl: CellPlanting = { cellX: 0, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20 };
    expect(useStore.getState().pasteBlock("gd", "f", { x: 12, y: 8 }, tpl, pumpkin, true)).toMatchObject({ rowDir: "width", spanX: 20 });
  });

  it("moveBlock turns and moves in one step; replaceBlock restores the original", () => {
    const src: CellPlanting = { cellX: 3, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20, variety: "Hokkaido" };
    seedStore([freeBed(20, 20, [src])]);
    const moved = useStore.getState().moveBlock("gd", "f", { x: 3, y: 0 }, { x: 10, y: 10 }, pumpkin, true);
    expect(moved).toMatchObject({ rowDir: "width", cellX: 0, cellY: 5, spanX: 20, spanY: 10, variety: "Hokkaido" });
    expect(bedOf().cells).toEqual([moved]);
    expect(useStore.getState().replaceBlock("gd", "f", { x: 0, y: 5 }, src, moved!)).toBe(true);
    expect(bedOf().cells).toEqual([src]);
  });

  it("moveBlock refuses without change where it does not fit, and in a grid bed", () => {
    const src: CellPlanting = { cellX: 0, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20 };
    seedStore([freeBed(20, 20, [src, block(10, 0, 10, 20)])]);
    const before = bedOf();
    expect(useStore.getState().moveBlock("gd", "f", { x: 0, y: 0 }, { x: 15, y: 10 }, pumpkin, false)).toBeNull();
    expect(bedOf()).toBe(before);
    seedStore([{ ...freeBed(4, 4, [{ cellX: 0, cellY: 0, plantId: "tomato" }]), layout: undefined, cellSizeCm: undefined }]);
    expect(useStore.getState().moveBlock("gd", "f", { x: 0, y: 0 }, { x: 2, y: 2 }, pumpkin, false)).toBeNull();
  });
});

describe("store: replaceBlock never overlaps (undo from a late toast)", () => {
  it("refuses when the old spot was taken meanwhile", () => {
    const src: CellPlanting = { cellX: 0, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20 };
    useStore.setState({ gardens: [{ id: "gd", name: "G", season: "2026", createdAt: "x", updatedAt: "x", beds: [freeBed(30, 30, [src])] }] });
    const moved = useStore.getState().moveBlock("gd", "f", { x: 0, y: 0 }, { x: 20, y: 15 }, pumpkin, false)!;
    // A new planting where the pumpkin stood.
    const bean = block(2, 2, 3, 3);
    useStore.setState((s) => ({ gardens: s.gardens.map((g) => ({ ...g, beds: g.beds.map((b) => ({ ...b, cells: [...b.cells, bean] })) })) }));
    const before = useStore.getState().gardens[0].beds[0];
    expect(useStore.getState().replaceBlock("gd", "f", { x: moved.cellX, y: moved.cellY }, src, moved)).toBe(false);
    expect(useStore.getState().gardens[0].beds[0]).toBe(before);
  });

  it("refuses when another planting now stands at the moved spot", () => {
    const src: CellPlanting = { cellX: 0, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20 };
    const other = block(20, 5, 3, 3);
    useStore.setState({ gardens: [{ id: "gd", name: "G", season: "2026", createdAt: "x", updatedAt: "x", beds: [freeBed(30, 30, [other])] }] });
    const before = useStore.getState().gardens[0].beds[0];
    expect(useStore.getState().replaceBlock("gd", "f", { x: 20, y: 5 }, src, { ...src, cellX: 20, cellY: 5 })).toBe(false);
    expect(useStore.getState().gardens[0].beds[0]).toBe(before);
  });
});
