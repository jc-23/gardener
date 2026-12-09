import { describe, it, expect } from "vitest";
import { create } from "zustand";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { findPlanting, plantingKey, refOfKey } from "@/lib/plantingRef";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";

const potato: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" };
const kale: CellPlanting = { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-20" };
const grid = (cells: CellPlanting[]): Bed => ({ id: "b1", name: "R", x: 0, y: 0, width: 4, height: 6, cells, environmentType: "outdoor_bed" });
const free = (cells: CellPlanting[]): Bed => ({ ...grid(cells), width: 12, height: 20, layout: "free", cellSizeCm: 10 });
const block = (c: CellPlanting): CellPlanting => ({ ...c, kind: "single", spanX: 3, spanY: 3 });

function setup(bed: Bed) {
  const garden: Garden = { id: "g1", name: "G", beds: [bed], season: "2026", createdAt: "x", updatedAt: "x" };
  const store = create<GardenSlice>()((...a) => ({ ...createGardenSlice(...a) }));
  store.setState({ gardens: [garden], activeGardenId: "g1" });
  return { store, cells: () => store.getState().gardens[0].beds[0].cells };
}

describe("plantingKey / refOfKey / findPlanting", () => {
  // Listed in reverse order on purpose: the first at a corner is the earliest, not the first in the array.
  const bed = grid([kale, potato]);

  it("the earliest planting at a corner keeps the plain key, later ones carry their date", () => {
    expect(plantingKey(bed, potato)).toBe("0-0");
    expect(plantingKey(bed, kale)).toBe("0-0-2026-07-20");
  });

  it("a key leads back to its planting", () => {
    expect(findPlanting(bed, refOfKey("0-0-2026-07-20")!)).toBe(kale);
    expect(findPlanting(bed, refOfKey("0-0")!)).toBe(potato);
  });

  it("negative corners of free beds parse", () => {
    expect(refOfKey("-1-5")).toEqual({ x: -1, y: 5 });
    expect(refOfKey("-1-5-2026-07-20")).toEqual({ x: -1, y: 5, planted: "2026-07-20" });
    expect(refOfKey("kaputt")).toBeNull();
  });

  it("a planting without a date comes first at its corner", () => {
    const solo: CellPlanting = { cellX: 1, cellY: 1, plantId: "tomato" };
    expect(plantingKey(grid([solo]), solo)).toBe("1-1");
  });
});

describe("store actions address one planting of a sequence", () => {
  it("updateCell with a planting date changes only that planting", () => {
    const { store, cells } = setup(grid([potato, kale]));
    store.getState().updateCell("g1", "b1", 0, 0, { notes: "x" }, "2026-07-20");
    expect(cells().find((c) => c.plantId === "kale")!.notes).toBe("x");
    expect(cells().find((c) => c.plantId === "potato")!.notes).toBeUndefined();
  });

  it("removeCell without a date removes only the first planting at the corner", () => {
    const { store, cells } = setup(grid([kale, potato]));
    store.getState().removeCell("g1", "b1", 0, 0);
    expect(cells().map((c) => c.plantId)).toEqual(["kale"]);
  });

  it("moveBlock with from.planted moves the follower", () => {
    const { store, cells } = setup(free([block(potato), block(kale)]));
    const plant = { id: "kale", spacingCm: 30, rowSpacingCm: 30 } as Plant;
    const moved = store.getState().moveBlock("g1", "b1", { x: 0, y: 0, planted: "2026-07-20" }, { x: 7, y: 7 }, plant, false);
    expect(moved?.plantId).toBe("kale");
    expect(cells().find((c) => c.plantId === "potato")!.cellX).toBe(0);
  });

  it("moveCell (grid) with from.planted moves the follower", () => {
    const { store, cells } = setup(grid([potato, kale]));
    expect(store.getState().moveCell("g1", "b1", { x: 0, y: 0, planted: "2026-07-20" }, { x: 2, y: 2 })).toBe(true);
    expect(cells().find((c) => c.plantId === "kale")!.cellX).toBe(2);
    expect(cells().find((c) => c.plantId === "potato")!.cellX).toBe(0);
  });
});
