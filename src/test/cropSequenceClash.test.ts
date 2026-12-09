import { describe, it, expect } from "vitest";
import { create } from "zustand";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { clashes, fitsPlanting, overlapsInTime } from "@/lib/blocks";
import { moveRefusal } from "@/lib/moveCell";
import { encodeGardenToUrl, decodeGardenFromUrl, importTemplateToStore } from "@/lib/sharing";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const potato: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" };
const kale: CellPlanting = { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-20" };

const freeBed = (cells: CellPlanting[]): Bed => ({
  id: "b1", name: "Frei", x: 0, y: 0, width: 12, height: 20, cells, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
});
const gridBed = (cells: CellPlanting[]): Bed => ({
  id: "b1", name: "Raster", x: 0, y: 0, width: 4, height: 6, cells, environmentType: "outdoor_bed",
});
const block = (c: CellPlanting): CellPlanting => ({ ...c, kind: "single", spanX: 4, spanY: 4 });

describe("clashes: plantings on the same ground", () => {
  it("a follower after an explicit clearing date does not clash", () => expect(clashes(potato, kale)).toBe(false));
  it("the order of the arguments does not matter", () => expect(clashes(kale, potato)).toBe(false));
  it("without a clearing date of the earlier one they clash", () =>
    expect(clashes({ ...potato, clearedDate: undefined }, kale)).toBe(true));
  it("a planting without a date clashes", () => expect(clashes(potato, { ...kale, plantedDate: undefined })).toBe(true));
  it("the same planting date clashes", () => expect(clashes(potato, { ...kale, plantedDate: "2026-04-10" })).toBe(true));
  it("a wanted overlap (follower before the clearing date) does not clash", () =>
    expect(clashes(potato, { ...kale, plantedDate: "2026-07-01" })).toBe(false));
});

describe("collision checks follow clashes", () => {
  it("fitsPlanting lets a follower onto the same ground of a free bed", () => {
    const bed = freeBed([block(potato)]);
    expect(fitsPlanting(bed, block(kale), undefined)).toBe(true);
    expect(fitsPlanting(bed, block({ ...kale, plantedDate: undefined }), undefined)).toBe(false);
  });

  it("grid: a later planting may move onto a cleared cell", () => {
    const bed = gridBed([{ ...potato, cellX: 1 }, kale]);
    expect(moveRefusal(bed, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
    const undated = gridBed([{ ...potato, cellX: 1, clearedDate: undefined }, kale]);
    expect(moveRefusal(undated, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe("taken");
  });
});

describe("placing and moving never create an overlap (overlapsInTime)", () => {
  const lettuce: CellPlanting = { cellX: 1, cellY: 0, plantId: "lettuce", plantedDate: "2026-05-01" };
  it("a crop cleared after the other one starts overlaps it", () => {
    expect(overlapsInTime(potato, lettuce)).toBe(true);
    expect(overlapsInTime(potato, kale)).toBe(false);
    // A wanted overlap that already stands is no clash, but no new one is made.
    expect(overlapsInTime(potato, { ...kale, plantedDate: "2026-07-01" })).toBe(true);
  });
  it("grid: the potatoes may not move onto the lettuce standing from May", () => {
    expect(moveRefusal(gridBed([potato, lettuce]), { x: 0, y: 0 }, { x: 1, y: 0 })).toBe("taken");
  });
  it("free: a block may not land on a crop it would stand with", () => {
    const bed = freeBed([block({ ...lettuce, cellX: 0 })]);
    expect(fitsPlanting(bed, block(potato), undefined)).toBe(false);
  });
});

describe("setCell with plantings in sequence", () => {
  function setup(bed: Bed) {
    const garden: Garden = { id: "g1", name: "G", beds: [bed], season: "2026", createdAt: "x", updatedAt: "x" };
    const store = create<GardenSlice>()((...a) => ({ ...createGardenSlice(...a) }));
    store.setState({ gardens: [garden], activeGardenId: "g1" });
    return { store, cells: () => store.getState().gardens[0].beds[0].cells };
  }

  it("replaces only the plantings named in replaces", () => {
    const { store, cells } = setup(gridBed([potato, kale]));
    const before = cells();
    store.getState().setCell("g1", "b1", { cellX: 0, cellY: 0, plantId: "carrot", plantedDate: "2026-04-10", clearedDate: "2026-07-20" }, [before[0]]);
    expect(cells().map((c) => c.plantId).sort()).toEqual(["carrot", "kale"]);
  });

  it("without replaces it replaces only what clashes with the new planting", () => {
    const { store, cells } = setup(gridBed([potato]));
    store.getState().setCell("g1", "b1", kale);
    expect(cells().map((c) => c.plantId).sort()).toEqual(["kale", "potato"]);
    store.getState().setCell("g1", "b1", { cellX: 0, cellY: 0, plantId: "carrot" });
    expect(cells().map((c) => c.plantId)).toEqual(["carrot"]);
  });
});

describe("share links keep the dates of a sequence", () => {
  const base: Garden = { id: "g", name: "G", beds: [], season: "2026", createdAt: "x", updatedAt: "x" };

  function roundtrip(bed: Bed): CellPlanting[] {
    const t = decodeGardenFromUrl(encodeGardenToUrl({ ...base, beds: [bed] }))!;
    const gardens: Garden[] = [];
    importTemplateToStore(
      t,
      () => { gardens.push({ ...base, id: "n", beds: [] }); return "n"; },
      (_g, b) => { gardens[0].beds.push({ ...b, id: "nb", cells: [] } as Bed); },
      (_g, _b, cell) => { gardens[0].beds[0].cells.push(cell); },
      () => ({ gardens }),
    );
    return gardens[0].beds[0].cells;
  }

  it("planting and clearing dates survive a link in a bed with a sequence", () => {
    const cells = roundtrip(freeBed([block(potato), block(kale)]));
    expect(cells.map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["potato", "2026-04-10", "2026-07-20"],
      ["kale", "2026-07-20", undefined],
    ]);
  });

  it("a broken date in a link is dropped", () => {
    const t = decodeGardenFromUrl(encodeGardenToUrl({ ...base, beds: [freeBed([block(potato)])] }))!;
    (t.beds[0].cells[0][3] as Record<string, unknown>).cd = "morgen";
    const gardens: Garden[] = [];
    importTemplateToStore(
      t,
      () => { gardens.push({ ...base, id: "n", beds: [] }); return "n"; },
      (_g, b) => { gardens[0].beds.push({ ...b, id: "nb", cells: [] } as Bed); },
      (_g, _b, cell) => { gardens[0].beds[0].cells.push(cell); },
      () => ({ gardens }),
    );
    expect(gardens[0].beds[0].cells[0].clearedDate).toBeUndefined();
    expect(gardens[0].beds[0].cells[0].plantedDate).toBe("2026-04-10");
  });

  it("a bed without a clearing date shares no dates (as before)", () => {
    const cells = roundtrip(gridBed([{ cellX: 0, cellY: 0, plantId: "tomato", plantedDate: "2026-05-01" }]));
    expect(cells[0].plantedDate).toBeUndefined();
  });
});
