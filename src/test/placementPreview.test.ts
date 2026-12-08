import { describe, it, expect } from "vitest";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { previewPlace, canRotate } from "@/lib/blocks";
import { previewMove } from "@/lib/moveCell";

const zucchini = { spacingCm: 100, rowSpacingCm: 100 } as Plant;
const cucumber = { spacingCm: 40, rowSpacingCm: 100 } as Plant;
const potato = { spacingCm: 35, rowSpacingCm: 70 } as Plant;
const onion = { spacingCm: 10, rowSpacingCm: 30 } as Plant;

const empty: Bed = {
  id: "b2", name: "Beet 2", x: 0, y: 0, width: 12, height: 24, cells: [], layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed",
};
const z0 = { cellX: 1, cellY: 0, plantId: "zucchini", kind: "single", rowDir: "length", spanX: 10, spanY: 10 } as CellPlanting;
const bed: Bed = { ...empty, cells: [z0] };
const base = { cellX: 0, cellY: 0, plantId: "zucchini" } as CellPlanting;

describe("previewPlace", () => {
  it("shows the full single, red where it would overlap the other zucchini", () => {
    expect(previewPlace(bed, { x: 1, y: 10 }, base, zucchini)).toEqual({
      planting: expect.objectContaining({ cellX: 0, cellY: 5, spanX: 10, spanY: 10, kind: "single" }),
      fits: false,
      tight: false,
    });
  });

  it("green where it fits, exactly the planting a tap would create", () => {
    expect(previewPlace(bed, { x: 1, y: 15 }, base, zucchini)).toEqual({
      planting: expect.objectContaining({ cellX: 0, cellY: 10, spanX: 10, spanY: 10 }),
      fits: true,
      tight: false,
    });
  });

  it("a row shows its start length, line through the tapped cell", () => {
    const p = previewPlace(empty, { x: 2, y: 0 }, { cellX: 0, cellY: 0, plantId: "potato", kind: "row" } as CellPlanting, potato);
    expect(p.fits).toBe(true);
    expect(p.planting).toMatchObject({ cellX: 0, cellY: 0, spanX: 7, spanY: 10, kind: "row" });
  });

  it("a row that does not fit shows its start length in red", () => {
    const blocker = { cellX: 0, cellY: 0, plantId: "zucchini", kind: "single", rowDir: "length", spanX: 12, spanY: 24 } as CellPlanting;
    const p = previewPlace({ ...empty, cells: [blocker] }, { x: 2, y: 0 }, { cellX: 0, cellY: 0, plantId: "potato", kind: "row" } as CellPlanting, potato);
    expect(p).toEqual({ planting: expect.objectContaining({ cellX: 0, cellY: 0, spanX: 7, spanY: 10, kind: "row" }), fits: false, tight: false });
  });

  it("a single tapped at the west edge snaps into the bed", () => {
    const p = previewPlace(empty, { x: 0, y: 15 }, base, zucchini);
    expect(p).toEqual({ planting: expect.objectContaining({ cellX: 0, cellY: 10, spanX: 10, spanY: 10 }), fits: true, tight: false });
  });
});

describe("previewMove", () => {
  it("the source itself is no obstacle (one cell south fits)", () => {
    expect(previewMove(bed, { x: 1, y: 0 }, { x: 6, y: 6 }, zucchini)).toEqual({
      planting: expect.objectContaining({ cellX: 1, cellY: 1, spanX: 10, spanY: 10 }),
      fits: true,
      tight: false,
    });
  });

  it("red where the moved planting would hit another one", () => {
    const other = { ...z0, cellX: 1, cellY: 12 };
    expect(previewMove({ ...empty, cells: [z0, other] }, { x: 1, y: 0 }, { x: 6, y: 10 }, zucchini)?.fits).toBe(false);
  });

  it("null without a source", () => {
    expect(previewMove(bed, { x: 5, y: 20 }, { x: 6, y: 6 }, zucchini)).toBeNull();
  });
});

describe("canRotate", () => {
  const single = { kind: "single", rowDir: "length" } as CellPlanting;
  it("a square single cannot be turned, whatever the plant", () => {
    expect(canRotate(single, zucchini, 10)).toBe(false);
    expect(canRotate(single, { spacingCm: 45, rowSpacingCm: 45 } as Plant, 10)).toBe(false);
  });
  it("a non-square single can", () => {
    expect(canRotate(single, cucumber, 10)).toBe(true);
  });
  it("multisown single with square station spacing cannot", () => {
    expect(canRotate({ ...single, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 }, onion, 10)).toBe(false);
  });
  it("rows always can", () => {
    expect(canRotate({ kind: "row", rowDir: "length" } as CellPlanting, zucchini, 10)).toBe(true);
  });
});
