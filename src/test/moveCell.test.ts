import { describe, it, expect, beforeEach } from "vitest";
import { create } from "zustand";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { anchorMoveTarget, blockDragTarget, dragTap, blockDropTarget, moveDropOutcome, moveRefusal, snapMoveTarget } from "@/lib/moveCell";
import { anchorTopLeft } from "@/lib/blocks";
import type { CellPlanting } from "@/types/garden";
import type { Bed, Garden } from "@/types/garden";

const tomato = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", plantedDate: "2026-05-01", notes: "3 Pflanzen" };

const bed: Bed = {
  id: "b1",
  name: "Beet 1",
  x: 0,
  y: 0,
  width: 4,
  height: 3,
  cells: [tomato, { cellX: 1, cellY: 0, plantId: "basil" }],
  paths: ["2-0"],
  environmentType: "outdoor_bed",
};

const garden: Garden = {
  id: "g1",
  name: "Garten",
  beds: [bed],
  season: "2026",
  createdAt: "2000-01-01T00:00:00.000Z",
  updatedAt: "2000-01-01T00:00:00.000Z",
};

function createTestStore() {
  const store = create<GardenSlice>()((...a) => ({ ...createGardenSlice(...a) }));
  store.setState({ gardens: [garden], activeGardenId: "g1" });
  return store;
}

describe("moveRefusal", () => {
  it("accepts a free cell", () => {
    expect(moveRefusal(bed, { x: 0, y: 0 }, { x: 3, y: 2 })).toBeNull();
  });

  it.each([
    [{ x: 3, y: 0 }, { x: 3, y: 1 }, "empty"],
    [{ x: 0, y: 0 }, { x: 0, y: 0 }, "same"],
    [{ x: 0, y: 0 }, { x: 4, y: 0 }, "outside"],
    [{ x: 0, y: 0 }, { x: 0, y: -1 }, "outside"],
    [{ x: 0, y: 0 }, { x: 0, y: 3 }, "outside"],
    [{ x: 0, y: 0 }, { x: 2, y: 0 }, "path"],
    [{ x: 0, y: 0 }, { x: 1, y: 0 }, "taken"],
  ])("refuses %o → %o as %s", (from, to, reason) => {
    expect(moveRefusal(bed, from, to)).toBe(reason);
  });
});

describe("moveDropOutcome", () => {
  it.each([
    [{ x: 3, y: 2 }, "move"],
    [{ x: 2, y: 0 }, "path"],
    [{ x: 1, y: 0 }, "taken"],
    [{ x: 0, y: 0 }, "cancel"],
    [{ x: 9, y: 9 }, "cancel"],
    [null, "cancel"],
  ])("dropping (0,0) on %o → %s", (to, outcome) => {
    expect(moveDropOutcome(bed, { x: 0, y: 0 }, to)).toBe(outcome);
  });

  it("cancels when the source is gone", () => {
    expect(moveDropOutcome(bed, { x: 3, y: 0 }, { x: 3, y: 2 })).toBe("cancel");
  });
});

describe("moveCell", () => {
  let store: ReturnType<typeof createTestStore>;
  const bedOf = () => store.getState().gardens[0].beds[0];

  beforeEach(() => {
    store = createTestStore();
  });

  it("moves the cell with all its fields and bumps updatedAt", () => {
    expect(store.getState().moveCell("g1", "b1", { x: 0, y: 0 }, { x: 3, y: 2 })).toBe(true);
    const cells = bedOf().cells;
    expect(cells.find((c) => c.cellX === 0 && c.cellY === 0)).toBeUndefined();
    expect(cells.find((c) => c.cellX === 3 && c.cellY === 2)).toEqual({
      cellX: 3, cellY: 2, plantId: "tomato", variety: "Ochsenherz", plantedDate: "2026-05-01", notes: "3 Pflanzen",
    });
    expect(cells).toHaveLength(2);
    expect(store.getState().gardens[0].updatedAt).not.toBe("2000-01-01T00:00:00.000Z");
  });

  it("refuses without any change", () => {
    const before = store.getState().gardens;
    expect(store.getState().moveCell("g1", "b1", { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(false);
    expect(store.getState().moveCell("g1", "b1", { x: 0, y: 0 }, { x: 2, y: 0 })).toBe(false);
    expect(store.getState().moveCell("g1", "nope", { x: 0, y: 0 }, { x: 3, y: 2 })).toBe(false);
    expect(store.getState().moveCell("nope", "b1", { x: 0, y: 0 }, { x: 3, y: 2 })).toBe(false);
    expect(store.getState().gardens).toBe(before);
  });
});

describe("blockDropTarget", () => {
  // A block at (2, 3), drawn with 20 px cells from (100, 200) on screen.
  const block = { x: 2, y: 3 };
  const at = { left: 100, top: 200 };

  it("moves the top-left by the drop cell minus the grab offset", () => {
    // Grabbed in its cell (1, 2), dropped 3 cells right and 1 up.
    expect(blockDropTarget(block, at, 20, { x: 125, y: 245 }, { x: 60, y: -20 })).toEqual({ x: 5, y: 2 });
  });

  it("snaps to the cell under the pointer, not to the travelled distance", () => {
    // Grabbed near the right edge of cell 0 (x 119): 2 px further is already cell 1.
    expect(blockDropTarget(block, at, 20, { x: 119, y: 205 }, { x: 2, y: 0 })).toEqual({ x: 3, y: 3 });
    // Grabbed at the left edge (x 100): 19 px is still the same cell.
    expect(blockDropTarget(block, at, 20, { x: 100, y: 205 }, { x: 19, y: 0 })).toEqual({ x: 2, y: 3 });
    expect(blockDropTarget(block, at, 20, { x: 100, y: 205 }, { x: -1, y: -6 })).toEqual({ x: 1, y: 2 });
  });
});

describe("moveDropOutcome for spanned blocks", () => {
  const free: Bed = {
    id: "f", name: "F", x: 0, y: 0, width: 12, height: 10, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
    cells: [{ cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 3 }], paths: ["5-1"],
  };
  it("a target over a path or over the bed edge does not fit (its own hint)", () => {
    expect(moveDropOutcome(free, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe("noFit");
    expect(moveDropOutcome(free, { x: 0, y: 0 }, { x: 13, y: 0 })).toBe("noFit");
  });
  it("a 1 × 1 grid planting outside the bed still just cancels", () => {
    expect(moveDropOutcome(bed, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe("cancel");
  });
});

describe("snapMoveTarget: a block moved over the edge snaps into the bed", () => {
  const free: Bed = {
    id: "f", name: "f", x: 0, y: 0, width: 12, height: 20, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
    cells: [{ cellX: 4, cellY: 4, plantId: "garlic", kind: "row", rowDir: "length", spanX: 3, spanY: 6 }],
  };
  const from = { x: 4, y: 4 };

  it("moves the target's top-left so the whole rect lies in the bed", () => {
    expect(snapMoveTarget(free, from, { x: -2, y: 18 })).toEqual({ x: 0, y: 14 });
    expect(snapMoveTarget(free, from, { x: 11, y: -3 })).toEqual({ x: 9, y: 0 });
    expect(snapMoveTarget(free, from, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 });
  });

  it("leaves grid cells and missing sources alone", () => {
    expect(snapMoveTarget(bed, { x: 0, y: 0 }, { x: -1, y: 9 })).toEqual({ x: -1, y: 9 });
    expect(snapMoveTarget(free, { x: 0, y: 0 }, { x: -2, y: 0 })).toEqual({ x: -2, y: 0 });
  });

  it("a tap at the edge anchors the block at the edge", () => {
    expect(anchorMoveTarget(free, from, { x: 0, y: 19 })).toEqual({ x: 0, y: 14 });
  });

  it("a block dragged half over the edge moves (snapped) instead of being refused", () => {
    expect(moveDropOutcome(free, from, snapMoveTarget(free, from, { x: -1, y: 4 }))).toBe("move");
  });
});

describe("blockDragTarget: one rule for the drag preview and the drop", () => {
  // Block 3 × 6 at (4, 4) in a 12 × 20 bed, drawn from (0, 0) with 20-px cells; grabbed in its cell (1, 1).
  const block = { x: 4, y: 4, w: 3, h: 6 };
  const bedSize = { width: 12, height: 20 };
  const origin = { left: 0, top: 0 };
  const start = { x: 30, y: 30 };

  it("pointer in the bed: the snapped top-left", () => {
    expect(blockDragTarget(block, bedSize, origin, 20, start, { x: -100, y: 0 })).toEqual({ x: 0, y: 4 });
    expect(blockDragTarget(block, bedSize, origin, 20, start, { x: 20, y: 40 })).toEqual({ x: 5, y: 6 });
  });

  it("pointer outside the bed: null (the drop cancels, the preview does not snap)", () => {
    expect(blockDragTarget(block, bedSize, origin, 20, start, { x: -200, y: 0 })).toBeNull();
  });
});

describe("dragTap", () => {
  const cases: [string, CellPlanting, { x: number; y: number }][] = [
    ["single", { cellX: 0, cellY: 0, plantId: "cabbage", kind: "single", rowDir: "length", spanX: 5, spanY: 6 }, { x: 4, y: 6 }],
    ["row along", { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8 }, { x: 3, y: 3 }],
    ["row across", { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "width", spanX: 8, spanY: 3 }, { x: 2, y: 4 }],
  ];
  it.each(cases)("%s: the tap whose anchor is the drop's top-left", (_, c, tap) => {
    const to = { x: 2, y: 3 };
    expect(dragTap(to, c)).toEqual(tap);
    expect(anchorTopLeft({ w: c.spanX!, h: c.spanY! }, c.kind!, c.rowDir!, dragTap(to, c))).toEqual(to);
  });
});
