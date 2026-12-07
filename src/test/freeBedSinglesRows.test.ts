import { describe, it, expect } from "vitest";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import {
  kindOf, footprint, rowLengthCells, stationCount, stationCentresCm, centresInBed, fitsPlanting,
  plantCount, blockAreaM2, tooTight, anchorTopLeft, newPlanting, rotatePlanting, switchKind, refitSpacing,
  clampRowResize, clipBed, DEFAULT_ROW_CM, rowLengthRect,
} from "@/lib/blocks";

const cucumber = { spacingCm: 40, rowSpacingCm: 100 } as Plant;
const potato = { spacingCm: 35, rowSpacingCm: 70 } as Plant;
const garlic = { spacingCm: 15, rowSpacingCm: 30 } as Plant;
const zucchini = { spacingCm: 100, rowSpacingCm: 100 } as Plant;
const rhubarb = { spacingCm: 120, rowSpacingCm: 150 } as Plant;
const onion = { spacingCm: 10, rowSpacingCm: 30 } as Plant;
const carrot = { spacingCm: 3, rowSpacingCm: 25 } as Plant;

const bed: Bed = {
  id: "b", name: "b", x: 0, y: 0, width: 12, height: 18, cells: [], layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed",
};

const g9 = { cellX: -1, cellY: 5, plantId: "garlic", kind: "row", rowDir: "width", spanX: 14, spanY: 3 } as CellPlanting;
const p1 = { cellX: -1, cellY: 0, plantId: "potato", kind: "row", rowDir: "length", spanX: 7, spanY: 18 } as CellPlanting;
const p2 = { ...p1, cellX: 6 };
const z = { cellX: -5, cellY: 0, plantId: "zucchini", kind: "single", rowDir: "length", spanX: 10, spanY: 10 } as CellPlanting;
const on = {
  cellX: 0, cellY: 0, plantId: "onion", kind: "row", rowDir: "width", spanX: 12, spanY: 3,
  perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30,
} as CellPlanting;

describe("kinds and sizes", () => {
  it("constants and kindOf", () => {
    expect(DEFAULT_ROW_CM).toBe(100);
    expect(kindOf({})).toBe("row");
    expect(kindOf({ kind: "single" })).toBe("single");
  });

  it("a new planting is always a single first, whatever the spacing (Tobi: rows are pulled up from it)", () => {
    for (const [id, plant] of [["garlic", garlic], ["carrot", carrot], ["potato", potato], ["cucumber", cucumber]] as const) {
      const c = newPlanting(bed, { x: 6, y: 9 }, { cellX: 0, cellY: 0, plantId: id }, plant);
      expect(c?.kind).toBe("single");
    }
    expect(newPlanting(bed, { x: 6, y: 9 }, { cellX: 0, cellY: 0, plantId: "garlic" }, garlic)).toMatchObject({ spanX: 2, spanY: 3 });
  });

  it("footprint", () => {
    expect(footprint({ kind: "single", rowDir: "length" }, cucumber, 10)).toEqual({ w: 4, h: 10 });
    expect(footprint({ kind: "single", rowDir: "width" }, cucumber, 10)).toEqual({ w: 10, h: 4 });
    expect(footprint({ kind: "single" }, rhubarb, 10)).toEqual({ w: 12, h: 15 });
    expect(footprint({ kind: "row", rowDir: "length" }, potato, 10)).toEqual({ w: 7, h: 4 });
    expect(footprint({ kind: "row", rowDir: "width" }, potato, 10)).toEqual({ w: 4, h: 7 });
  });

  it("rowLengthCells", () => {
    expect(rowLengthCells(g9)).toBe(14);
    expect(rowLengthCells(p1)).toBe(18);
    expect(rowLengthCells({ ...z, rowDir: "width", spanX: 7 })).toBe(7);
  });
});

describe("centres over the bed edge", () => {
  it("garlic E-W, 140 cm from x = -10: 9 cloves, the first on the edge", () => {
    expect(stationCount(g9, garlic, 10)).toBe(9);
    expect(stationCentresCm(g9, garlic, 10).map((p) => p.x)).toEqual([0, 15, 30, 45, 60, 75, 90, 105, 120]);
    expect(stationCentresCm(g9, garlic, 10)[0].y).toBe(65);
    expect(fitsPlanting(bed, g9, garlic)).toBe(true);
    expect(fitsPlanting(bed, { ...g9, cellX: -2 }, garlic)).toBe(false);
    const g8 = { ...g9, cellX: 0, spanX: 12 };
    expect(stationCentresCm(g8, garlic, 10).map((p) => p.x)).toEqual([7.5, 22.5, 37.5, 52.5, 67.5, 82.5, 97.5, 112.5]);
  });

  it("potatoes: two rows 70 cm apart, 25 cm from each edge", () => {
    expect(fitsPlanting(bed, p1, potato)).toBe(true);
    expect(fitsPlanting({ ...bed, cells: [p1] }, p2, potato)).toBe(true);
    expect(fitsPlanting(bed, { ...p1, cellX: -4 }, potato)).toBe(false);
    expect(stationCount(p1, potato, 10)).toBe(5);
    expect(blockAreaM2(p1, bed, 10)).toBeCloseTo(1.08);
  });

  it("zucchini on the edge", () => {
    expect(fitsPlanting(bed, z, zucchini)).toBe(true);
    expect(fitsPlanting(bed, { ...z, cellX: -6 }, zucchini)).toBe(false);
    expect(stationCentresCm(z, zucchini, 10)).toEqual([{ x: 0, y: 50 }]);
  });

  it("fitsPlanting refuses overlaps (also outside the bed) and path cells in the bed", () => {
    expect(fitsPlanting({ ...bed, cells: [p1] }, { ...p2, cellX: 5 }, potato)).toBe(false);
    expect(fitsPlanting({ ...bed, cells: [p1] }, p1, potato, p1)).toBe(true);
    expect(fitsPlanting({ ...bed, paths: ["0-17"] }, p1, potato)).toBe(false);
    expect(fitsPlanting({ ...bed, paths: ["6-0"] }, p1, potato)).toBe(true);
    // A zucchini overhanging the west edge collides with a planting overhanging there as well.
    const other = { cellX: -5, cellY: 10, plantId: "x", spanX: 4, spanY: 8 };
    expect(fitsPlanting({ ...bed, cells: [other] }, { ...z, cellY: 3 }, zucchini)).toBe(false);
  });

  it("centresInBed without a plant: cross centre, whole rect along", () => {
    expect(centresInBed(bed, p1, undefined)).toBe(true);
    expect(centresInBed(bed, { ...p1, cellY: -1 }, undefined)).toBe(false);
    expect(centresInBed(bed, { ...p1, cellX: -4 }, undefined)).toBe(false);
    expect(centresInBed(bed, z, undefined)).toBe(true);
  });
});

describe("counting", () => {
  it("multisowing row and single", () => {
    expect(plantCount(on, onion, bed, 30)).toBe(20);
    expect(plantCount({ ...z }, zucchini, bed, 30)).toBe(1);
    expect(plantCount({ ...z, perStation: 3 }, zucchini, bed, 30)).toBe(3);
  });

  it("grid beds count one station per cell: its plants per station, else 1", () => {
    expect(plantCount(on, onion, { ...bed, layout: undefined }, 30)).toBe(5);
    expect(plantCount({ ...on, perStation: undefined }, onion, { ...bed, layout: undefined }, 30)).toBe(1);
  });

  it("carrot: 33 in a 100 cm row", () => {
    const c = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 10 } as CellPlanting;
    expect(stationCount(c, carrot, 10)).toBe(33);
  });

  it("a row shorter than one spacing has no stations", () => {
    expect(stationCount({ ...p1, spanY: 3 }, potato, 10)).toBe(0);
  });

  it("missing kind counts as row", () => {
    const { kind: _kind, ...rest } = p1;
    expect(stationCount(rest as CellPlanting, potato, 10)).toBe(5);
  });
});

describe("tooTight and anchors", () => {
  it("tooTight", () => {
    expect(tooTight({ ...p1, spanX: 5 }, potato, 10)).toEqual({ w: 7, h: 18 });
    expect(tooTight(p1, potato, 10)).toBeNull();
    expect(tooTight({ ...z, spanX: 8 }, zucchini, 10)).toEqual({ w: 10, h: 10 });
    expect(tooTight(z, zucchini, 10)).toBeNull();
  });

  it("anchorTopLeft", () => {
    expect(anchorTopLeft({ w: 7, h: 10 }, "row", "length", { x: 2, y: 3 })).toEqual({ x: -1, y: 3 });
    expect(anchorTopLeft({ w: 10, h: 3 }, "row", "width", { x: 2, y: 3 })).toEqual({ x: 2, y: 2 });
    expect(anchorTopLeft({ w: 10, h: 10 }, "single", "length", { x: 0, y: 0 })).toEqual({ x: -5, y: -5 });
  });
});

describe("newPlanting", () => {
  it("potato row (asked for): 1 m along the length, centred across the tapped cell", () => {
    expect(newPlanting(bed, { x: 2, y: 0 }, { cellX: 2, cellY: 0, plantId: "potato", kind: "row" }, potato)).toEqual({
      cellX: -1, cellY: 0, plantId: "potato", kind: "row", rowDir: "length", spanX: 7, spanY: 10,
    });
  });

  it("cucumber single centred on the tap (centre at 20/20 cm)", () => {
    const c = newPlanting(bed, { x: 2, y: 2 }, { cellX: 2, cellY: 2, plantId: "cucumber" }, cucumber);
    expect(c).toMatchObject({ kind: "single", rowDir: "length", cellX: 0, cellY: -3, spanX: 4, spanY: 10 });
    expect(stationCentresCm(c!, cucumber, 10)).toEqual([{ x: 20, y: 20 }]);
  });

  it("shortens a row near the south edge until the last centre is in the bed", () => {
    expect(newPlanting(bed, { x: 2, y: 14 }, { cellX: 2, cellY: 14, plantId: "potato", kind: "row" }, potato)).toMatchObject({ spanY: 6 });
  });

  it("explicit kind from the base wins", () => {
    expect(newPlanting(bed, { x: 2, y: 2 }, { cellX: 2, cellY: 2, plantId: "cucumber", kind: "row" }, cucumber)).toMatchObject({
      kind: "row", spanX: 10, spanY: 10,
    });
  });

  it("returns null in a full bed", () => {
    const full = { ...bed, cells: [{ cellX: -10, cellY: -10, plantId: "x", spanX: 40, spanY: 40 }] };
    expect(newPlanting(full, { x: 2, y: 2 }, { cellX: 2, cellY: 2, plantId: "potato" }, potato)).toBeNull();
    expect(newPlanting(full, { x: 2, y: 2 }, { cellX: 2, cellY: 2, plantId: "cucumber" }, cucumber)).toBeNull();
  });
});

describe("rotatePlanting", () => {
  const g = { cellX: -1, cellY: 5, plantId: "garlic", kind: "row", rowDir: "length", spanX: 3, spanY: 10 } as CellPlanting;

  it("row: keeps top-left and length", () => {
    expect(rotatePlanting(bed, g, garlic)).toMatchObject({ rowDir: "width", spanX: 10, spanY: 3, cellX: -1, cellY: 5 });
  });

  it("row: shortened to what is free in the new direction", () => {
    const blocker = { cellX: 6, cellY: 0, plantId: "x", spanX: 2, spanY: 18 };
    expect(rotatePlanting({ ...bed, cells: [g, blocker] }, g, garlic)).toMatchObject({ rowDir: "width", spanX: 7, spanY: 3 });
  });

  it("single: swaps spans", () => {
    const cu = { cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", rowDir: "length", spanX: 4, spanY: 10 } as CellPlanting;
    expect(rotatePlanting(bed, cu, cucumber)).toMatchObject({ rowDir: "width", cellX: 0, cellY: 0, spanX: 10, spanY: 4 });
  });

  it("returns null when the rotation runs into a neighbour", () => {
    const cu = { cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", rowDir: "length", spanX: 4, spanY: 10 } as CellPlanting;
    const n = { cellX: 4, cellY: 0, plantId: "x", spanX: 4, spanY: 4 };
    expect(rotatePlanting({ ...bed, cells: [cu, n] }, cu, cucumber)).toBeNull();
  });
});

describe("switchKind", () => {
  it("row to single at the same corner, oriented like the row", () => {
    const r = { ...p1, spanY: 10 };
    expect(switchKind(bed, r, potato, "single")).toMatchObject({ kind: "single", rowDir: "length", cellX: -1, cellY: 0, spanX: 4, spanY: 7 });
    const rw = { ...g9, kind: "row" } as CellPlanting;
    expect(switchKind(bed, { ...rw, cellX: 0 }, potato, "single")).toMatchObject({ kind: "single", rowDir: "width", spanX: 7, spanY: 4 });
  });

  it("single to row N-S, length = N-S extent", () => {
    const cu = { cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", rowDir: "length", spanX: 4, spanY: 10 } as CellPlanting;
    expect(switchKind(bed, cu, cucumber, "row")).toMatchObject({ kind: "row", rowDir: "length", cellX: 0, cellY: 0, spanX: 10, spanY: 10 });
  });

  it("single to row uses at least the minimum length", () => {
    const cu = { cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", rowDir: "width", spanX: 10, spanY: 4 } as CellPlanting;
    expect(switchKind(bed, cu, { spacingCm: 60, rowSpacingCm: 40 } as Plant, "row")).toMatchObject({ spanX: 4, spanY: 6 });
  });

  it("returns null without room", () => {
    const cu = { cellX: 0, cellY: 0, plantId: "cucumber", kind: "single", rowDir: "length", spanX: 4, spanY: 10 } as CellPlanting;
    const n = { cellX: 5, cellY: 0, plantId: "x", spanX: 2, spanY: 2 };
    expect(switchKind({ ...bed, cells: [cu, n] }, cu, cucumber, "row")).toBeNull();
  });
});

describe("refitSpacing", () => {
  // An onion row that is too tight (20 cm wide): multisowing 5 per station, 30 cm apart.
  const row = { cellX: 0, cellY: 2, plantId: "onion", kind: "row", rowDir: "width", spanX: 12, spanY: 2 } as CellPlanting;
  const updates = { perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };

  it("recomputes the width across the row when it fits", () => {
    const got = refitSpacing({ ...bed, cells: [row] }, row, updates, onion);
    expect(got).toMatchObject({ ...updates, cellX: 0, cellY: 2, spanX: 12, spanY: 3 });
    expect(tooTight(got, onion, 10)).toBeNull();
  });

  it("keeps the rect when a neighbour blocks the new width", () => {
    const n = { cellX: 0, cellY: 4, plantId: "x", spanX: 12, spanY: 2 };
    const got = refitSpacing({ ...bed, cells: [row, n] }, row, updates, onion);
    expect(got).toMatchObject({ ...updates, spanX: 12, spanY: 2 });
    expect(tooTight(got, onion, 10)).not.toBeNull();
    expect(plantCount(got, onion, bed, 30)).toBe(Math.floor(120 / 30) * 5);
  });

  it("an E-W row from −10 cm, 140 cm long: station spacing 11 cm would put a centre at −0,5 cm, so it is shortened from the east end", () => {
    // 12 stations à 11 cm in 140 cm: first centre at −10 + 4 + 5,5 = −0,5 cm (outside). 130 cm: 11 stations, first at 0 cm.
    const g = { ...g9, perStation: 2, stationSpacingCm: 15, stationRowSpacingCm: 30 } as CellPlanting;
    const b = { ...bed, cells: [g] };
    expect(centresInBed(b, g, garlic)).toBe(true);
    const got = refitSpacing(b, g, { stationSpacingCm: 11 }, garlic);
    expect(got).toMatchObject({ cellX: -1, cellY: 5, spanX: 13, spanY: 3, stationSpacingCm: 11 });
    expect(centresInBed(b, got, garlic)).toBe(true);
    expect(fitsPlanting(b, got, garlic, g)).toBe(true);
  });

  it("keeps the rect when even the minimum length leaves a centre outside (shown as too tight)", () => {
    // A 1-cell row at cellY −1 (N-S): its single 10-cm station centres at −5 cm, at every length down to the minimum.
    const r = { cellX: 0, cellY: -1, plantId: "onion", kind: "row", rowDir: "length", spanX: 3, spanY: 1 } as CellPlanting;
    const got = refitSpacing({ ...bed, cells: [r] }, r, { stationSpacingCm: 10 }, onion);
    expect(got).toMatchObject({ cellX: 0, cellY: -1, spanX: 3, spanY: 1 });
  });

  it("single: new footprint", () => {
    const s = { ...z, cellX: 0 };
    expect(refitSpacing({ ...bed, cells: [s] }, s, { plantId: "cucumber" }, cucumber)).toMatchObject({ plantId: "cucumber", spanX: 4, spanY: 10 });
  });
});

describe("clampRowResize", () => {
  const r = { cellX: -1, cellY: 0, plantId: "potato", kind: "row", rowDir: "length", spanX: 7, spanY: 10 } as CellPlanting;

  it("moves only the ends along the row", () => {
    expect(clampRowResize({ ...bed, cells: [r] }, r, { x: 2, y: 0, w: 3, h: 12 }, potato)).toEqual({ x: -1, y: 0, w: 7, h: 12 });
  });

  it("stops where the last centre is still in the bed", () => {
    const got = clampRowResize({ ...bed, cells: [r] }, r, { x: -1, y: 0, w: 7, h: 30 }, potato);
    expect(got).toEqual({ x: -1, y: 0, w: 7, h: 20 });
    const centres = stationCentresCm({ ...r, spanY: got.h }, potato, 10);
    expect(centres[centres.length - 1].y).toBeLessThanOrEqual(180);
  });

  it("stops at a neighbour and never below the minimum length", () => {
    const n = { cellX: 0, cellY: 13, plantId: "x", spanX: 2, spanY: 2 };
    expect(clampRowResize({ ...bed, cells: [r, n] }, r, { x: -1, y: 0, w: 7, h: 18 }, potato)).toEqual({ x: -1, y: 0, w: 7, h: 13 });
    expect(clampRowResize({ ...bed, cells: [r] }, r, { x: -1, y: 0, w: 7, h: 1 }, potato)).toEqual({ x: -1, y: 0, w: 7, h: 4 });
  });

  it("E-W row: only x and w move", () => {
    const e = { ...g9, cellX: 0, spanX: 10 };
    expect(clampRowResize({ ...bed, cells: [e] }, e, { x: -5, y: 0, w: 20, h: 9 }, garlic)).toEqual({ x: -1, y: 5, w: 14, h: 3 });
  });
});

describe("clipBed with singles and rows", () => {
  const map = new Map<string, Plant>([["potato", potato], ["zucchini", zucchini], ["cucumber", cucumber]]);

  it("shortens a row along its direction until the last centre is in the bed", () => {
    const r = clipBed({ ...bed, cells: [p1] }, 12, 15, map);
    expect(r.clipped).toBe(1);
    expect(r.removed).toEqual([]);
    const c = r.bed.cells[0];
    expect(c.spanY).toBeLessThan(18);
    const centres = stationCentresCm(c, potato, 10);
    expect(centres[centres.length - 1].y).toBeLessThanOrEqual(150);
    expect(c.spanY).toBe(17);
  });

  it("removes a row whose line lies outside", () => {
    const r = clipBed({ ...bed, cells: [p1] }, 2, 18, map);
    expect(r.removed).toEqual([p1]);
    expect(r.bed.cells).toEqual([]);
  });

  it("keeps a single whose centre is in the bed, removes one whose centre is outside", () => {
    const cu = { cellX: 8, cellY: 10, plantId: "cucumber", kind: "single", rowDir: "length", spanX: 4, spanY: 10 } as CellPlanting;
    const r = clipBed({ ...bed, cells: [z, cu] }, 12, 14, map);
    expect(r.bed.cells).toEqual([z]);
    expect(r.removed).toEqual([cu]);
    expect(r.clipped).toBe(0);
  });

  it("removes a row shortened below the minimum length", () => {
    const short = { ...p1, cellY: 10, spanY: 8 };
    const r = clipBed({ ...bed, cells: [short] }, 12, 11, map);
    expect(r.removed).toEqual([short]);
  });

  it("drops paths outside", () => {
    const r = clipBed({ ...bed, paths: ["0-17", "1-1", "11-0"] }, 11, 15, map);
    expect(r.bed.paths).toEqual(["1-1"]);
  });
});

describe("rows without a station (shorter than one spacing)", () => {
  const map = new Map<string, Plant>([["garlic", garlic]]);
  const g0 = { cellX: 0, cellY: 0, plantId: "garlic", kind: "row", rowDir: "length", spanX: 3, spanY: 1 } as CellPlanting;

  it("has no stations", () => {
    expect(stationCount(g0, garlic, 10)).toBe(0);
  });

  it("fitsPlanting checks the line across and the rect along", () => {
    expect(fitsPlanting(bed, g0, garlic)).toBe(true);
    expect(fitsPlanting(bed, { ...g0, cellX: 40 }, garlic)).toBe(false);
    expect(fitsPlanting(bed, { ...g0, cellX: -3 }, garlic)).toBe(false);
    expect(fitsPlanting(bed, { ...g0, cellY: 17 }, garlic)).toBe(true);
    expect(fitsPlanting(bed, { ...g0, cellY: 18 }, garlic)).toBe(false);
    expect(fitsPlanting(bed, { ...g0, cellY: -1 }, garlic)).toBe(false);
    const ew = { ...g0, rowDir: "width", spanX: 1, spanY: 3 } as CellPlanting;
    expect(fitsPlanting(bed, { ...ew, cellY: 40 }, garlic)).toBe(false);
    expect(fitsPlanting(bed, { ...ew, cellX: 12 }, garlic)).toBe(false);
  });

  it("clipBed removes one that ends up outside along its direction, keeps one inside", () => {
    const out = { ...g0, cellY: 16 };
    const r = clipBed({ ...bed, cells: [g0, out] }, 12, 10, map);
    expect(r.bed.cells).toEqual([g0]);
    expect(r.removed).toEqual([out]);
  });

  it("clampRowResize cannot push it out of the bed", () => {
    const at = { ...g0, cellY: 17 };
    expect(clampRowResize({ ...bed, cells: [at] }, at, { x: 0, y: 25, w: 3, h: 1 }, garlic)).toEqual({ x: 0, y: 17, w: 3, h: 2 }); // one station at 180 cm, on the edge
  });
});

describe("row length typed in the inspector", () => {
  it("an overhanging garlic row set to the bed width moves into the bed (Beet 8)", () => {
    expect(rowLengthRect(bed, g9, 12, garlic)).toEqual({ x: 0, y: 5, w: 12, h: 3 });
  });
  it("keeps the overhang when the length still fits from where it starts", () => {
    expect(rowLengthRect(bed, g9, 14, garlic)).toEqual({ x: -1, y: 5, w: 14, h: 3 });
  });
  it("a row inside the bed keeps its start; the far end moves", () => {
    expect(rowLengthRect(bed, on, 8, onion)).toEqual({ x: 0, y: 0, w: 8, h: 3 });
  });
  it("too long for the bed is still clamped to what fits", () => {
    const row = { ...on, cellX: 2, spanX: 6, perStation: 1 } as CellPlanting;
    const got = rowLengthRect(bed, row, 30, onion);
    expect(got.w).toBeLessThan(30);
    expect(fitsPlanting(bed, { ...row, cellX: got.x, spanX: got.w }, onion, row)).toBe(true);
  });
});
