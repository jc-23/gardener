import { describe, it, expect, beforeEach } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { pastedPlanting, previewPaste, rectOf } from "@/lib/blocks";
import { useStore } from "@/store";
import { getPlacementHints } from "@/lib/placementValidation";

const plants = plantsData as unknown as Plant[];
const carrot = plants.find((p) => p.id === "carrot")!;

const freeBed = (over: Partial<Bed> = {}): Bed => ({
  id: "f", name: "Frei", x: 0, y: 0, width: 12, height: 20, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells: [], paths: [], ...over,
});

const row: CellPlanting = {
  plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8,
  variety: "Nantaise", notes: "x", plantedDate: "2026-04-01", cellX: 3, cellY: 3,
};

describe("pastedPlanting", () => {
  it("keeps everything but the position", () => {
    expect(pastedPlanting(freeBed(), { x: 6, y: 2 }, row, carrot)).toEqual({ ...row, cellX: 5, cellY: 2 });
  });

  it("snaps a row at the bottom edge into the bed", () => {
    expect(pastedPlanting(freeBed(), { x: 6, y: 18 }, row, carrot)).toMatchObject({ cellX: 5, cellY: 12, spanY: 8 });
  });

  it("cuts a row longer than the bed to the bed", () => {
    expect(pastedPlanting(freeBed(), { x: 6, y: 5 }, { ...row, spanY: 30 }, carrot)).toMatchObject({ cellY: 0, spanY: 20 });
  });

  it("refuses where the row's start is taken", () => {
    const bed = freeBed({ cells: [{ ...row, cellX: 5, cellY: 2 }] });
    expect(pastedPlanting(bed, { x: 6, y: 4 }, row, carrot)).toBeNull();
    expect(pastedPlanting(bed, { x: 6, y: 8 }, row, carrot)).toBeNull();
  });

  it("shortens a row to the room in front of an obstacle, down to its minimum", () => {
    // 120 cm row, a planting 100 cm below the tap: a 100 cm copy, full width.
    const long = { ...row, spanY: 12 };
    const bed = freeBed({ cells: [{ ...row, kind: "single", cellX: 0, cellY: 12, spanX: 12, spanY: 3 }] });
    expect(pastedPlanting(bed, { x: 6, y: 2 }, long, carrot)).toMatchObject({ cellY: 2, spanX: 3, spanY: 10 });
    expect(previewPaste(bed, { x: 6, y: 2 }, long, carrot)).toMatchObject({ fits: true, tight: false });
  });

  it("ends before a path, refuses on it", () => {
    expect(pastedPlanting(freeBed({ paths: ["6-4"] }), { x: 6, y: 2 }, row, carrot)).toMatchObject({ cellY: 2, spanX: 3, spanY: 2 });
    expect(pastedPlanting(freeBed({ paths: ["6-4"] }), { x: 6, y: 4 }, row, carrot)).toBeNull();
  });

  it("keeps a width row and a single", () => {
    const wide = { ...row, rowDir: "width" as const, spanX: 8, spanY: 3 };
    expect(pastedPlanting(freeBed(), { x: 2, y: 10 }, wide, carrot)).toMatchObject({ rowDir: "width", cellX: 2, cellY: 9, spanX: 8, spanY: 3 });
    const single = { ...row, kind: "single" as const, spanX: 3, spanY: 3 };
    expect(pastedPlanting(freeBed(), { x: 6, y: 10 }, single, carrot)).toMatchObject({ kind: "single", cellX: 5, cellY: 9, spanX: 3, spanY: 3 });
  });
});

describe("previewPaste", () => {
  it("fits where pastedPlanting places it", () => {
    const bed = freeBed();
    expect(previewPaste(bed, { x: 6, y: 2 }, row, carrot)).toEqual({ planting: pastedPlanting(bed, { x: 6, y: 2 }, row, carrot), fits: true, tight: false });
  });

  it("shows the snapped copy as not fitting on an occupied spot", () => {
    const bed = freeBed({ cells: [{ ...row, cellX: 5, cellY: 2 }] });
    expect(previewPaste(bed, { x: 6, y: 4 }, row, carrot)).toEqual({ planting: { ...row, cellX: 5, cellY: 4 }, fits: false, tight: false });
  });
});

describe("store pasteBlock", () => {
  beforeEach(() => {
    const grid: Bed = { id: "g", name: "Raster", x: 0, y: 0, width: 4, height: 4, cells: [], environmentType: "outdoor_bed" };
    useStore.setState({
      gardens: [{ id: "gd", name: "G", season: "2026", createdAt: "x", updatedAt: "x", beds: [freeBed(), grid] }],
    });
  });
  const bedOf = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

  it("appends the copy to the free bed and returns it", () => {
    const placed = useStore.getState().pasteBlock("gd", "f", { x: 6, y: 2 }, row, carrot);
    expect(placed).toEqual({ ...row, cellX: 5, cellY: 2 });
    expect(bedOf("f").cells).toEqual([placed]);
  });

  it("does nothing in a grid bed", () => {
    expect(useStore.getState().pasteBlock("gd", "g", { x: 1, y: 1 }, row, carrot)).toBeNull();
    expect(bedOf("g").cells).toEqual([]);
  });
});

describe("placement hints while pasting", () => {
  const plantMap = new Map(plants.map((p) => [p.id, p]));
  // As the planner passes it: the rect a paste at (x, y) would set.
  const pasting = (bed: Bed, tpl: CellPlanting) => ({
    candidateAt: (x: number, y: number) => {
      const got = previewPaste(bed, { x, y }, tpl, carrot);
      return got.fits ? rectOf(got.planting) : null;
    },
  });
  it("judge the snapped copy: a tap at the bottom edge sees the dill beside the snapped row", () => {
    // The copy tapped at (6, 18) snaps to y 12–19, x 5–7; dill right beside it at x 8.
    const bed = freeBed({ cells: [{ cellX: 8, cellY: 15, plantId: "dill", kind: "single", spanX: 1, spanY: 1 }] });
    expect(getPlacementHints("carrot", bed, plantMap, undefined, pasting(bed, { ...row, spanX: 3 })).get("6-18")).toBe("bad");
  });
  it("judge a row longer than the bed cut to the bed", () => {
    // Cut to 20 cells at x 5–7 (tap x 6), dill right beside it at x 8.
    const bed = freeBed({ cells: [{ cellX: 8, cellY: 10, plantId: "dill", kind: "single", spanX: 1, spanY: 1 }] });
    expect(getPlacementHints("carrot", bed, plantMap, undefined, pasting(bed, { ...row, spanX: 3, spanY: 30 })).get("6-5")).toBe("bad");
  });
});
