import { describe, it, expect } from "vitest";
import { DEFAULT_FORM, draftTurns, formOf, newDraft, turnDraft, type PlaceForm } from "@/lib/placeDraft";
import { previewPaste, previewPlace, switchKind } from "@/lib/blocks";
import type { Bed, CellPlanting } from "@/types/garden";
import type { Plant } from "@/types/plant";

const bed = (cells: CellPlanting[] = [], width = 14, height = 30): Bed => ({
  id: "b", name: "B", x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
});
const potato = { id: "potato", spacingCm: 30, rowSpacingCm: 60 } as Plant;
const pumpkin = { id: "pumpkin", spacingCm: 150, rowSpacingCm: 100 } as Plant;
const leek = { id: "leek", spacingCm: 15, rowSpacingCm: 40, multisow: true, multisowPerStation: 4, multisowInRowCm: 30, multisowBetweenRowsCm: 30 } as Plant;
const across: PlaceForm = { kind: "row", rowDir: "width", lengthCm: 100 };

describe("newDraft", () => {
  it("starts as the single a tap sets today", () => {
    for (const plant of [potato, leek]) {
      const today = previewPlace(bed(), { x: 6, y: 10 }, { cellX: 0, cellY: 0, plantId: plant.id }, plant);
      const got = previewPaste(bed(), { x: 6, y: 10 }, newDraft(bed(), plant, DEFAULT_FORM), plant);
      expect(got).toEqual(today);
    }
  });

  it("a row across is 1 m long and as wide as the plant needs", () => {
    expect(newDraft(bed(), potato, across)).toMatchObject({ kind: "row", rowDir: "width", spanX: 10, spanY: 6 });
    expect(newDraft(bed(), potato, { ...across, rowDir: "length" })).toMatchObject({ rowDir: "length", spanX: 6, spanY: 10 });
  });

  it("a row holds at least one plant, also with a wide spacing", () => {
    expect(newDraft(bed(), pumpkin, across)).toMatchObject({ spanX: 15, spanY: 10 });
  });

  it("takes the plant's clump preset, or the values it is given", () => {
    expect(newDraft(bed(), leek, across)).toMatchObject({ perStation: 4, stationSpacingCm: 30, spanX: 10, spanY: 3 });
    expect(newDraft(bed(), leek, across, { perStation: 1 })).toMatchObject({ perStation: 1, spanY: 4 });
  });
});

describe("formOf / turnDraft", () => {
  it("keeps the row length while the planting is a single", () => {
    const row = { ...newDraft(bed(), potato, across), spanX: 14 };
    const form = formOf(bed(), row, DEFAULT_FORM);
    expect(form).toEqual({ kind: "row", rowDir: "width", lengthCm: 140 });
    expect(formOf(bed(), newDraft(bed(), potato, { ...form, kind: "single" }), form)).toEqual({ kind: "single", rowDir: "width", lengthCm: 140 });
  });

  it("turns a row and a long single, not a square one", () => {
    const row = newDraft(bed(), potato, across);
    expect(draftTurns(row)).toBe(true);
    expect(turnDraft(row)).toMatchObject({ rowDir: "length", spanX: 6, spanY: 10 });
    expect(draftTurns(newDraft(bed(), potato, DEFAULT_FORM))).toBe(true);
    expect(draftTurns(newDraft(bed(), leek, DEFAULT_FORM))).toBe(false);
  });
});

describe("switchKind single → row: long enough to see its direction", () => {
  const single = (x: number, y: number): CellPlanting => ({ ...newDraft(bed(), leek, DEFAULT_FORM), cellX: x, cellY: y });
  const block = (x: number, y: number, w: number, h: number): CellPlanting => ({ cellX: x, cellY: y, plantId: "kale", kind: "single", spanX: w, spanY: h });

  it("1 m along the bed from its corner", () => {
    const c = single(2, 3);
    expect(switchKind(bed([c]), c, leek, "row")).toMatchObject({ kind: "row", rowDir: "length", cellX: 2, cellY: 3, spanX: 3, spanY: 10 });
  });

  it("across where there is no metre along the bed", () => {
    const c = single(2, 3);
    expect(switchKind(bed([c, block(0, 7, 14, 4)]), c, leek, "row")).toMatchObject({ rowDir: "width", cellX: 2, cellY: 3, spanX: 10, spanY: 3 });
  });

  it("the longer one of both where neither has a metre, never off its old place", () => {
    const c = single(2, 3);
    expect(switchKind(bed([c, block(0, 8, 14, 4), block(9, 0, 5, 8)]), c, leek, "row"))
      .toMatchObject({ rowDir: "width", cellX: 2, cellY: 3, spanX: 7, spanY: 3 });
    const boxed = bed([c, block(2, 6, 3, 2), block(5, 3, 2, 3)]);
    expect(switchKind(boxed, c, leek, "row")).toMatchObject({ rowDir: "length", cellX: 2, cellY: 3, spanX: 3, spanY: 3 });
  });

  it("at the south edge the row moves up", () => {
    const c = single(2, 27);
    expect(switchKind(bed([c]), c, leek, "row")).toMatchObject({ rowDir: "length", cellX: 2, cellY: 20, spanY: 10 });
  });
});
