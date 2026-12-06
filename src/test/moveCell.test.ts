import { describe, it, expect, beforeEach } from "vitest";
import { create } from "zustand";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { moveDropOutcome, moveRefusal } from "@/lib/moveCell";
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
