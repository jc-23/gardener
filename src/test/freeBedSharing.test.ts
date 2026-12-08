import { describe, it, expect } from "vitest";
import { encodeGardenToUrl, decodeGardenFromUrl, importTemplateToStore, importedBedFields } from "@/lib/sharing";
import type { Bed, Garden } from "@/types/garden";

// Generated with the code as it was before the free bed: grid beds must stay byte-identical.
const GRID_ANCHOR =
  "eyJ2IjoxLCJuYW1lIjoiR3JpZCIsImJlZHMiOlt7Im5hbWUiOiJCMSIsInciOjQsImgiOjgsImVudiI6Im91dGRvb3JfYmVkIiwiY2VsbHMiOltbMCwwLCJ0b21hdG8iXSxbMSwyLCJiYXNpbCJdXX1dfQ==";
const OLD_LINK =
  "eyJ2IjoxLCJuYW1lIjoiT2xkIiwiYmVkcyI6W3sibmFtZSI6IkEiLCJ3Ijo0LCJoIjozLCJlbnYiOiJvdXRkb29yX2JlZCIsImNlbGxzIjpbWzAsMCwidG9tYXRvIl1dfV19";

const base = { id: "g", season: "2026", createdAt: "x", updatedAt: "x" };
const gridGarden: Garden = {
  ...base, name: "Grid",
  beds: [{ id: "b", name: "B1", x: 0, y: 0, width: 4, height: 8, environmentType: "outdoor_bed",
    cells: [{ cellX: 0, cellY: 0, plantId: "tomato" }, { cellX: 1, cellY: 2, plantId: "basil", variety: "Genovese" }] }],
};
const freeBed: Bed = {
  id: "f", name: "Frei", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "onion", kind: "row", spanX: 3, spanY: 10, rowDir: "length", perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 },
    { cellX: 5, cellY: 0, plantId: "cabbage", kind: "single", spanX: 6, spanY: 6, rowDir: "width" },
    { cellX: 0, cellY: 12, plantId: "tomato" },
    // Garlic E-W from -10 to 130 cm: sticks out of the bed on both sides.
    { cellX: -1, cellY: 5, plantId: "garlic", kind: "row", rowDir: "width", spanX: 14, spanY: 3 },
  ],
};

describe("sharing links with free beds", () => {
  it("encodes a grid bed byte-identically to before", () => {
    expect(encodeGardenToUrl(gridGarden)).toBe(GRID_ANCHOR);
  });

  it("still decodes an old link", () => {
    const t = decodeGardenFromUrl(OLD_LINK)!;
    expect(t.beds[0].cells).toEqual([[0, 0, "tomato"]]);
    expect(t.beds[0].layout).toBeUndefined();
  });

  it("writes the extra object only for cells with block fields", () => {
    const t = decodeGardenFromUrl(encodeGardenToUrl({ ...base, name: "F", beds: [freeBed] }))!;
    expect(t.beds[0].layout).toBe("free");
    expect(t.beds[0].cellSizeCm).toBe(10);
    expect(t.beds[0].cells).toEqual([
      [0, 0, "onion", { k: "row", sx: 3, sy: 10, rd: "length", ps: 5, ss: 30, sr: 30 }],
      [5, 0, "cabbage", { k: "single", sx: 6, sy: 6, rd: "width" }],
      [0, 12, "tomato"],
      [-1, 5, "garlic", { k: "row", sx: 14, sy: 3, rd: "width" }],
    ]);
  });

  it("survives encode, decode and import with every field", () => {
    const t = decodeGardenFromUrl(encodeGardenToUrl({ ...base, name: "F", beds: [freeBed] }))!;
    const gardens: Garden[] = [];
    const getState = () => ({ gardens });
    importTemplateToStore(
      t,
      () => { gardens.push({ ...base, id: "n", name: "x", beds: [] }); return "n"; },
      (_g, bed) => { gardens[0].beds.push({ ...bed, id: "nb", cells: [] } as Bed); },
      (_g, _b, cell) => { gardens[0].beds[0].cells.push(cell); },
      getState,
    );
    const bed = gardens[0].beds[0];
    expect(bed.layout).toBe("free");
    expect(bed.cellSizeCm).toBe(10);
    // Every field survives; only the garlic over both edges is cut to the bed (0 … 120 cm).
    expect(bed.cells).toEqual(freeBed.cells.map((c) => (c.plantId === "garlic" ? { ...c, cellX: 0, spanX: 12 } : c)));
  });
});

describe("sharing: old links with overhanging plantings", () => {
  it("a garlic row at cellX -1 is brought into the bed on import (0 … 120 cm)", () => {
    const g9 = freeBed.cells[3];
    const bed: Bed = { ...freeBed, cells: [g9] };
    const t = decodeGardenFromUrl(encodeGardenToUrl({ ...base, name: "F", beds: [bed] }))!;
    const gardens: Garden[] = [];
    importTemplateToStore(
      t,
      () => { gardens.push({ ...base, id: "n", name: "x", beds: [] }); return "n"; },
      (_g, b) => { gardens[0].beds.push({ ...b, id: "nb", cells: [] } as Bed); },
      (_g, _b, cell) => { gardens[0].beds[0].cells.push(cell); },
      () => ({ gardens }),
    );
    expect(gardens[0].beds[0].cells).toEqual([{ ...g9, cellX: 0, spanX: 12 }]);
  });

  it("a grid bed link has no k field", () => {
    const t = decodeGardenFromUrl(encodeGardenToUrl(gridGarden))!;
    expect(JSON.stringify(t.beds[0].cells)).not.toContain('"k"');
  });
});

describe("importedBedFields (JSON import in the planner)", () => {
  it("keeps layout and cellSizeCm, omits them for grid beds", () => {
    expect(importedBedFields(freeBed)).toEqual({ layout: "free", cellSizeCm: 10 });
    expect(importedBedFields({ ...freeBed, layout: undefined, cellSizeCm: undefined })).toEqual({});
  });
});
