import { describe, it, expect } from "vitest";
import { create } from "zustand";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { anchorMoveTarget, moveDropOutcome, moveRefusal } from "@/lib/moveCell";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";

// 30 x 30 cm spacing, 10 cm cells -> min block 3 x 3
const plant = { id: "kale", spacingCm: 30, rowSpacingCm: 30 } as Plant;

function makeBed(over: Partial<Bed> = {}): Bed {
  return {
    id: "b1",
    name: "Frei",
    x: 0,
    y: 0,
    width: 20,
    height: 10,
    cells: [],
    layout: "free",
    cellSizeCm: 10,
    environmentType: "outdoor_bed",
    ...over,
  };
}

function setup(bed: Bed) {
  const garden: Garden = { id: "g1", name: "G", beds: [bed], season: "2026", createdAt: "x", updatedAt: "x" };
  const store = create<GardenSlice>()((...a) => ({ ...createGardenSlice(...a) }));
  store.setState({ gardens: [garden], activeGardenId: "g1" });
  const bedNow = () => store.getState().gardens[0].beds[0];
  return { store, bedNow };
}

const cell = (cellX: number, cellY: number, extra: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX,
  cellY,
  plantId: "kale",
  ...extra,
});

describe("addBed", () => {
  it("carries layout and cellSizeCm", () => {
    const { store, bedNow } = setup(makeBed());
    store.getState().addBed("g1", { name: "N", x: 0, y: 0, width: 5, height: 5, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed" });
    const added = store.getState().gardens[0].beds[1];
    expect(added.layout).toBe("free");
    expect(added.cellSizeCm).toBe(10);
    expect(bedNow().id).toBe("b1");
  });
});

describe("placeBlock", () => {
  const potato = { id: "potato", spacingCm: 60, rowSpacingCm: 60 } as Plant;
  it("places a single via newPlanting at the tapped cell, snapped into the bed at the edge", () => {
    const { store, bedNow } = setup(makeBed());
    expect(store.getState().placeBlock("g1", "b1", cell(2, 0, { plantId: "potato" }), potato)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ kind: "single", cellX: 0, cellY: 0, spanX: 6, spanY: 6 });
  });
  it("places a single even for a close-spaced plant (a row is pulled up later)", () => {
    const { store, bedNow } = setup(makeBed({ width: 20, height: 20 }));
    const carrot = { id: "carrot", spacingCm: 5, rowSpacingCm: 30 } as Plant;
    expect(store.getState().placeBlock("g1", "b1", cell(5, 0, { plantId: "carrot" }), carrot)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ kind: "single", rowDir: "length", spanX: 1, spanY: 3 });
  });
  it("refuses overlap and path without change", () => {
    // A path strip: even 20 % smaller (2 × 2) the kale would cover it.
    const { store, bedNow } = setup(makeBed({ cells: [cell(0, 0, { kind: "single", spanX: 3, spanY: 3 })], paths: ["8-0", "8-1", "8-2"] }));
    const before = bedNow();
    expect(store.getState().placeBlock("g1", "b1", cell(2, 2), plant)).toBe(false);
    expect(store.getState().placeBlock("g1", "b1", cell(8, 0), plant)).toBe(false);
    expect(bedNow()).toBe(before);
  });
  it("refuses on a grid bed", () => {
    const { store, bedNow } = setup(makeBed({ layout: undefined, cellSizeCm: undefined }));
    expect(store.getState().placeBlock("g1", "b1", cell(0, 0), plant)).toBe(false);
    expect(bedNow().cells).toHaveLength(0);
  });
});

describe("resizeBlock: any planting within its limits", () => {
  const carrot = { id: "carrot", spacingCm: 5, rowSpacingCm: 30 } as Plant;
  it("a single goes down to the tight limit, not below, and above what it needs", () => {
    const single = cell(2, 2, { kind: "single", rowDir: "length", spanX: 3, spanY: 3 });
    const { store, bedNow } = setup(makeBed({ cells: [single] }));
    expect(store.getState().resizeBlock("g1", "b1", { x: 2, y: 2 }, { x: 2, y: 2, w: 1, h: 3 }, plant)).toBe(false);
    expect(store.getState().resizeBlock("g1", "b1", { x: 2, y: 2 }, { x: 2, y: 2, w: 4, h: 3 }, plant)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ cellX: 2, spanX: 4 });
    expect(store.getState().resizeBlock("g1", "b1", { x: 2, y: 2 }, { x: 3, y: 2, w: 2, h: 3 }, plant)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ cellX: 3, cellY: 2, spanX: 2, spanY: 3 });
  });
  it("a row may lose width across, within the limit", () => {
    const row = cell(0, 0, { plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 5 });
    const { store, bedNow } = setup(makeBed({ width: 20, height: 20, cells: [row] }));
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 0 }, { x: 0, y: 0, w: 2, h: 5 }, carrot)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ spanX: 2, spanY: 5 });
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 0 }, { x: 0, y: 0, w: 1, h: 5 }, carrot)).toBe(false);
  });
  it("refuses a size over another planting or a path", () => {
    const single = cell(2, 2, { kind: "single", rowDir: "length", spanX: 2, spanY: 3 });
    const { store } = setup(makeBed({ cells: [single, cell(5, 2, { kind: "single", spanX: 3, spanY: 3 })], paths: ["2-1"] }));
    expect(store.getState().resizeBlock("g1", "b1", { x: 2, y: 2 }, { x: 2, y: 2, w: 3, h: 3 }, plant)).toBe(true);
    expect(store.getState().resizeBlock("g1", "b1", { x: 2, y: 2 }, { x: 2, y: 1, w: 3, h: 3 }, plant)).toBe(false);
  });
});

describe("resizeBlock (rows)", () => {
  const carrot = { id: "carrot", spacingCm: 5, rowSpacingCm: 30 } as Plant;
  const row = () => cell(0, 0, { plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 5 });
  it("allows a row wider across than it needs", () => {
    const { store, bedNow } = setup(makeBed({ width: 20, height: 20, cells: [row()] }));
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 0 }, { x: 0, y: 0, w: 4, h: 5 }, carrot)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ spanX: 4, spanY: 5 });
  });
  it("allows a longer row", () => {
    const { store, bedNow } = setup(makeBed({ width: 20, height: 20, cells: [row()] }));
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 0 }, { x: 0, y: 0, w: 3, h: 9 }, carrot)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ spanX: 3, spanY: 9 });
  });
  it("refuses growing into a neighbour and below the minimum; a single may grow above what it needs", () => {
    const { store } = setup(makeBed({ width: 20, height: 20, cells: [row(), cell(0, 7, { kind: "single", spanX: 3, spanY: 3 })] }));
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 0 }, { x: 0, y: 0, w: 3, h: 9 }, carrot)).toBe(false);
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 0 }, { x: 0, y: 0, w: 3, h: 0 }, carrot)).toBe(false);
    expect(store.getState().resizeBlock("g1", "b1", { x: 0, y: 7 }, { x: 0, y: 7, w: 3, h: 4 }, plant)).toBe(true);
  });
});

describe("rotateBlock", () => {
  const row = cell(0, 0, { kind: "row", rowDir: "length", spanX: 3, spanY: 6 });
  it("turns the planting", () => {
    const { store, bedNow } = setup(makeBed({ cells: [row] }));
    expect(store.getState().rotateBlock("g1", "b1", { x: 0, y: 0 }, plant)).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ rowDir: "width", spanX: 6, spanY: 3 });
  });
  it("returns false without change when it does not fit", () => {
    const { store, bedNow } = setup(makeBed({ cells: [cell(0, 0, { kind: "single", spanX: 2, spanY: 5 }), cell(3, 0, { kind: "single", spanX: 3, spanY: 3 })] }));
    const before = bedNow();
    expect(store.getState().rotateBlock("g1", "b1", { x: 0, y: 0 }, plant)).toBe(false);
    expect(bedNow()).toBe(before);
  });
});

describe("setBlockKind", () => {
  it("switches single to row when there is room", () => {
    const { store, bedNow } = setup(makeBed({ width: 20, height: 20, cells: [cell(0, 0, { kind: "single", spanX: 3, spanY: 3 })] }));
    expect(store.getState().setBlockKind("g1", "b1", { x: 0, y: 0 }, "row", plant)).toBe(true);
    expect(bedNow().cells[0].kind).toBe("row");
  });
  it("returns false without room", () => {
    const { store, bedNow } = setup(makeBed({ cells: [cell(0, 0, { kind: "row", rowDir: "length", spanX: 3, spanY: 6 }), cell(3, 0, { kind: "single", spanX: 3, spanY: 3 })] }));
    const before = bedNow();
    const big = { id: "kale", spacingCm: 60, rowSpacingCm: 60 } as Plant;
    expect(store.getState().setBlockKind("g1", "b1", { x: 0, y: 0 }, "single", big)).toBe(false);
    expect(bedNow()).toBe(before);
  });
});

describe("updateBlockSpacing", () => {
  it("refits the rect to the new rule", () => {
    const { store, bedNow } = setup(makeBed({ width: 20, height: 20, cells: [cell(0, 0, { kind: "single", spanX: 3, spanY: 3 })] }));
    const big = { id: "kale", spacingCm: 50, rowSpacingCm: 50 } as Plant;
    store.getState().updateBlockSpacing("g1", "b1", { x: 0, y: 0 }, {}, big);
    expect(bedNow().cells[0]).toMatchObject({ spanX: 5, spanY: 5 });
  });
  it("keeps the rect when a neighbour blocks, but stores perStation", () => {
    const { store, bedNow } = setup(makeBed({ cells: [cell(0, 0, { kind: "single", spanX: 3, spanY: 3 }), cell(3, 0, { kind: "single", spanX: 3, spanY: 3 })] }));
    store.getState().updateBlockSpacing("g1", "b1", { x: 0, y: 0 }, { perStation: 3, stationSpacingCm: 50, stationRowSpacingCm: 50 }, plant);
    expect(bedNow().cells[0]).toMatchObject({ perStation: 3, spanX: 3, spanY: 3 });
  });
  it("switches plant via updates.plantId", () => {
    const { store, bedNow } = setup(makeBed({ cells: [cell(0, 0, { kind: "single", spanX: 3, spanY: 3 })] }));
    store.getState().updateBlockSpacing("g1", "b1", { x: 0, y: 0 }, { plantId: "pea" }, { id: "pea", spacingCm: 30, rowSpacingCm: 30 } as Plant);
    expect(bedNow().cells[0].plantId).toBe("pea");
  });
});

describe("setPathRect", () => {
  it("skips block cells when setting, removes when clearing", () => {
    const { store, bedNow } = setup(makeBed({ cells: [cell(0, 0, { spanX: 3, spanY: 3 })] }));
    store.getState().setPathRect("g1", "b1", { x: 2, y: 0, w: 3, h: 1 }, true);
    expect([...(bedNow().paths ?? [])].sort()).toEqual(["3-0", "4-0"]);
    expect(bedNow().cells).toHaveLength(1);
    store.getState().setPathRect("g1", "b1", { x: 3, y: 0, w: 1, h: 1 }, false);
    expect(bedNow().paths).toEqual(["4-0"]);
  });
});

describe("setPathRect guards", () => {
  it("ignores grid beds", () => {
    const { store, bedNow } = setup(makeBed({ layout: undefined, cellSizeCm: undefined }));
    const before = bedNow();
    store.getState().setPathRect("g1", "b1", { x: 0, y: 0, w: 2, h: 2 }, true);
    expect(bedNow()).toBe(before);
  });
  it("clamps to the bed", () => {
    const { store, bedNow } = setup(makeBed({ width: 4, height: 2 }));
    store.getState().setPathRect("g1", "b1", { x: -2, y: -1, w: 10, h: 10 }, true);
    expect(bedNow().paths).toHaveLength(8);
    expect(bedNow().paths).not.toContain("4-0");
    expect(bedNow().paths).not.toContain("0--1");
  });
});

describe("resizeFreeBed", () => {
  const plantMap = new Map([["kale", plant]]);
  it("clips, reports and restoreBed restores exactly", () => {
    const { store, bedNow } = setup(
      // The second block would move in onto the first: it goes.
      makeBed({ cells: [cell(0, 0, { spanX: 8, spanY: 3 }), cell(15, 0, { spanX: 3, spanY: 3 })], paths: ["18-5"] }),
    );
    const before = bedNow();
    const res = store.getState().resizeFreeBed("g1", "b1", 10, 10, plantMap);
    expect(res?.before).toBe(before);
    expect(res?.removed).toHaveLength(1);
    expect(bedNow().width).toBe(10);
    expect(bedNow().cells).toHaveLength(1);
    expect(bedNow().paths).toEqual([]);
    store.getState().deleteBed("g1", "b1");
    store.getState().restoreBed("g1", res!.before, 0);
    expect(bedNow()).toEqual(before);
  });
  it("returns null for missing or grid beds", () => {
    const { store } = setup(makeBed({ layout: undefined }));
    expect(store.getState().resizeFreeBed("g1", "b1", 5, 5, plantMap)).toBeNull();
    expect(store.getState().resizeFreeBed("g1", "nope", 5, 5, plantMap)).toBeNull();
  });
});

describe("span-aware move", () => {
  const row = cell(0, 0, { kind: "row", rowDir: "length", spanX: 3, spanY: 6 });
  const bed = makeBed({ width: 20, height: 10, cells: [row, cell(6, 0, { kind: "single", spanX: 3, spanY: 3 })] });
  it("allows a target overlapping itself", () => {
    expect(moveRefusal(bed, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
  });
  it("refuses touching another planting as blocked", () => {
    expect(moveRefusal(bed, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe("blocked");
    expect(moveDropOutcome(bed, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe("noFit");
  });
  it("refuses a target containing a path cell as blocked", () => {
    const b = makeBed({ cells: [cell(0, 0, { kind: "single", spanX: 3, spanY: 3 })], paths: ["5-1"] });
    expect(moveRefusal(b, { x: 0, y: 0 }, { x: 3, y: 0 })).toBe("blocked");
  });
  it("same, and never outside for spans", () => {
    expect(moveRefusal(bed, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe("same");
    expect(moveRefusal(bed, { x: 0, y: 0 }, { x: 18, y: 0 })).not.toBe("outside");
  });
  it("moveCell refuses a target over the edge", () => {
    const { store, bedNow } = setup(bed);
    expect(store.getState().moveCell("g1", "b1", { x: 0, y: 0 }, { x: -1, y: 0 }, plant)).toBe(false);
    expect(bedNow().cells[0].cellX).toBe(0);
  });
  it("moveCell moves keeping spans", () => {
    const { store, bedNow } = setup(bed);
    expect(store.getState().moveCell("g1", "b1", { x: 0, y: 0 }, { x: 1, y: 2 })).toBe(true);
    expect(bedNow().cells[0]).toMatchObject({ cellX: 1, cellY: 2, spanX: 3, spanY: 6 });
  });
  it("undo via replaceBed restores exactly", () => {
    const { store, bedNow } = setup(bed);
    const before = bedNow();
    store.getState().moveCell("g1", "b1", { x: 0, y: 0 }, { x: 1, y: 2 });
    store.getState().replaceBed("g1", before);
    expect(bedNow()).toEqual(before);
  });
});

describe("anchorMoveTarget", () => {
  it("centres a single on the tap (zucchini 10x10), snapped into the bed at the edge", () => {
    const b = makeBed({ cells: [cell(10, 3, { kind: "single", spanX: 10, spanY: 10 })] });
    expect(anchorMoveTarget(b, { x: 10, y: 3 }, { x: 8, y: 5 })).toEqual({ x: 3, y: 0 }); // bed 10 high: y is flush
    expect(anchorMoveTarget(b, { x: 10, y: 3 }, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
  it("starts a row at the tap along its direction", () => {
    const b = makeBed({ cells: [cell(10, 3, { kind: "row", rowDir: "length", spanX: 3, spanY: 6 })] });
    expect(anchorMoveTarget(b, { x: 10, y: 3 }, { x: 5, y: 4 })).toEqual({ x: 4, y: 4 });
  });
});

describe("replaceBed", () => {
  it("replaces a bed wholesale, dropping keys the replacement lacks", () => {
    const orig = makeBed();
    const { store, bedNow } = setup({ ...orig, greenhouseConfig: { heated: true } as never });
    store.getState().replaceBed("g1", orig);
    expect(bedNow()).toEqual(orig);
    expect(bedNow()).not.toHaveProperty("greenhouseConfig");
  });
  it("ignores unknown beds", () => {
    const { store, bedNow } = setup(makeBed());
    store.getState().replaceBed("g1", makeBed({ id: "nope", name: "x" }));
    expect(bedNow().name).toBe("Frei");
  });
});
