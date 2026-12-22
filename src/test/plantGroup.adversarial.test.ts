import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import {
  bedPlantTotal, blockSizeLimits, clampBlockResize, clipBed, footprint, fitsPlanting, movedPlanting, newPlanting,
  pastedPlanting, plantCount, previewPaste, previewPlace, rectOf, refitSpacing, rotatePlanting, sizedRect, switchKind,
  tooTight, overlapsInTime,
} from "@/lib/blocks";
import { isGroup, memberCounts, milpaLayout, newMilpaGroup, spread } from "@/lib/plantGroup";
import { expandGroups, memberPlantings } from "@/lib/groupMembers";
import { groupStanding, plantingSpan, seasonSpanOf } from "@/lib/sequence";
import { bedPlantAreas } from "@/lib/metrics";
import { calculateSufficiency } from "@/lib/sufficiency";
import { classifyBed } from "@/lib/cropRotation";
import { analyzeNeighbours } from "@/lib/placementValidation";
import { plannedRaisings } from "@/lib/plannedRaising";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
const corn = plantMap.get("corn")!;

const freeBed = (width: number, height: number, cells: CellPlanting[] = [], cellSizeCm = 10, paths: string[] = []): Bed => ({
  id: "f", name: "Beet 6", x: 0, y: 0, width, height, layout: "free", cellSizeCm,
  environmentType: "outdoor_bed", cells, paths,
});
const milpa = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group: newMilpaGroup(), ...over,
});
const given = (): CellPlanting => ({ cellX: 0, cellY: 0, plantId: "corn", kind: "group", group: newMilpaGroup() });
const carrot = (x: number, y: number, w: number, h: number, over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: x, cellY: y, plantId: "carrot", kind: "row", rowDir: "length", spanX: w, spanY: h, ...over,
});
const garden = (bed: Bed): Garden => ({ id: "g", name: "Garten", beds: [bed] } as unknown as Garden);
const season = { lastFrostDate: "2027-05-18", now: new Date(2027, 2, 1), protectionWeeks: 0 };

describe("sizes and odd cell sizes", () => {
  for (const cs of [5, 7, 10, 15, 20, 25, 30, 40]) {
    it(`cell ${cs} cm: a group of exactly the minimum has two corn rows and one squash and fits (min 120 x 150 cm)`, () => {
      const fp = footprint(milpa(), corn, cs);
      expect(fp.w * cs).toBeGreaterThanOrEqual(120);
      expect(fp.h * cs).toBeGreaterThanOrEqual(150);
      const c = milpa({ spanX: fp.w, spanY: fp.h });
      const bed = freeBed(fp.w + 3, fp.h + 3, [], cs);
      expect(fitsPlanting(bed, c, corn)).toBe(true);
      const l = milpaLayout(c, cs);
      expect(l.cornRows).toBeGreaterThanOrEqual(2);
      expect(l.squash.length).toBeGreaterThanOrEqual(1);
      const counts = memberCounts(c, cs).map((m) => m.count);
      expect(counts.every((n) => n > 0)).toBe(true);
    });

    it(`cell ${cs} cm: one cell below the minimum across or along does not fit`, () => {
      const fp = footprint(milpa(), corn, cs);
      const bed = freeBed(fp.w + 3, fp.h + 3, [], cs);
      if (fp.w > 1) expect(fitsPlanting(bed, milpa({ spanX: fp.w - 1, spanY: fp.h }), corn)).toBe(false);
      if (fp.h > 1) expect(fitsPlanting(bed, milpa({ spanX: fp.w, spanY: fp.h - 1 }), corn)).toBe(false);
    });

    it(`cell ${cs} cm: turning a group keeps every member count (a group turns as a whole)`, () => {
      const fp = footprint(milpa(), corn, cs);
      const a = milpa({ spanX: fp.w + 4, spanY: fp.h + 9 });
      const b = milpa({ rowDir: "width", spanX: fp.h + 9, spanY: fp.w + 4 });
      expect(memberCounts(b, cs).map((m) => m.count)).toEqual(memberCounts(a, cs).map((m) => m.count));
    });
  }

  it("a turned group has its rows along the width: corn stations differ in x, not y, along a row", () => {
    const c = milpa({ rowDir: "width", spanX: 50, spanY: 12 });
    const l = milpaLayout(c, 10);
    expect(l.corn).toHaveLength(24);
    expect(new Set(l.corn.map((p) => p.y))).toEqual(new Set([30, 90]));
    expect(l.squash.every((s) => s.at.y === 60)).toBe(true);
  });

  it("spread with an extent smaller than the step gives no places (no NaN)", () => {
    expect(spread(30, 60)).toEqual([]);
    expect(spread(0, 60)).toEqual([]);
  });

  it("a group in a bed exactly 120 cm wide is placed full width", () => {
    const c = newPlanting(freeBed(12, 50), { x: 0, y: 0 }, given(), corn);
    expect(c && rectOf(c)).toEqual({ x: 0, y: 0, w: 12, h: 15 });
  });

  it("a group at a bed corner is placed in the bed, not over the edge", () => {
    const c = newPlanting(freeBed(20, 20), { x: 19, y: 19 }, given(), corn);
    if (c) {
      const r = rectOf(c);
      expect(r.x + r.w).toBeLessThanOrEqual(20);
      expect(r.y + r.h).toBeLessThanOrEqual(20);
    }
  });

  it("turned placement across needs the minimum along the bed (turn in a bed 100 cm high is refused)", () => {
    expect(newPlanting(freeBed(50, 10), { x: 5, y: 5 }, given(), corn, true)).toBeNull();
    expect(previewPlace(freeBed(50, 10), { x: 5, y: 5 }, given(), corn, true).fits).toBe(false);
  });
});

describe("rotate, resize, paste and move keep a group at least its minimum", () => {
  it("rotating a group in a bed too narrow for the turned shape is refused, never a smaller group", () => {
    const c = milpa({ spanY: 30 });
    const turned = rotatePlanting(freeBed(12, 50, [c]), c, corn);
    if (turned) {
      const r = rectOf(turned);
      expect(r.w).toBeGreaterThanOrEqual(15);
      expect(r.h).toBeGreaterThanOrEqual(12);
    }
  });

  it("rotating twice gives the original rect", () => {
    const c = milpa({ cellX: 3, cellY: 3, spanX: 14, spanY: 20 });
    const bed = freeBed(60, 60, [c]);
    const once = rotatePlanting(bed, c, corn)!;
    const twice = rotatePlanting(freeBed(60, 60, [once]), once, corn)!;
    expect(rectOf(twice)).toEqual(rectOf(c));
    expect(twice.rowDir).toBe("length");
  });

  it("rotation never lets a group overlap another planting at the same time", () => {
    const c = milpa({ spanY: 20 });
    const other = carrot(14, 0, 3, 20);
    const bed = freeBed(40, 40, [c, other]);
    const turned = rotatePlanting(bed, c, corn);
    if (turned) expect(fitsPlanting(bed, turned, corn, c)).toBe(true);
  });

  it("shrinking a group by the handle never goes below the minimum, also turned", () => {
    const c = milpa({ rowDir: "width", spanX: 30, spanY: 15 });
    const bed = freeBed(60, 60, [c]);
    expect(clampBlockResize(bed, c, { x: 0, y: 0, w: 3, h: 3 }, corn)).toEqual({ x: 0, y: 0, w: 15, h: 12 });
  });

  it("typed size 1 x 1 gives the minimum size (a group is not shrunk below it)", () => {
    const c = milpa({ spanY: 30 });
    expect(sizedRect(freeBed(20, 60, [c]), c, 1, 1, corn)).toMatchObject({ w: 12, h: 15 });
  });

  it("resizing cannot grow over a planting that stands at the same time or over a path", () => {
    const c = milpa({ spanY: 15 });
    const bed = freeBed(12, 60, [c, carrot(0, 20, 12, 5)], 10, ["3-18"]);
    const r = clampBlockResize(bed, c, { x: 0, y: 0, w: 12, h: 40 }, corn);
    expect(r.y + r.h).toBeLessThanOrEqual(18);
  });

  it("a group is not placed or pasted over a path cell", () => {
    const bed = freeBed(12, 50, [], 10, ["5-10"]);
    const got = pastedPlanting(bed, { x: 5, y: 8 }, milpa({ spanY: 15 }), corn);
    if (got) expect(fitsPlanting(bed, got, corn)).toBe(true);
  });

  it("pasting into free room shorter than the minimum along is refused; longer is shortened but never below 150 cm", () => {
    const template = milpa({ spanY: 40 });
    const tight = freeBed(12, 50, [carrot(0, 25, 12, 3)]);
    const got = pastedPlanting(tight, { x: 5, y: 0 }, template, corn);
    expect(got && rectOf(got).h).toBeGreaterThanOrEqual(15);
    expect(got && rectOf(got).y + rectOf(got).h).toBeLessThanOrEqual(25);
    expect(pastedPlanting(freeBed(12, 50, [carrot(0, 12, 12, 3)]), { x: 5, y: 0 }, template, corn)).toBeNull();
  });

  it("pasting or moving a group never marks it too tight and never cuts it below its minimum", () => {
    const template = milpa({ spanX: 20, spanY: 20 });
    const bed = freeBed(30, 50, [carrot(14, 0, 3, 50)]);
    const prev = previewPaste(bed, { x: 5, y: 5 }, template, corn);
    expect(prev.tight).toBe(false);
    // Cut to the free room at most down to the group minimum (2 × 60 cm rows = 12 cells across).
    if (prev.fits) expect(rectOf(prev.planting).w).toBeGreaterThanOrEqual(12);
    const mv = movedPlanting(bed, template, { x: 22, y: 5 }, corn);
    expect(mv.tight).toBe(false);
  });

  it("moving a group onto its own place changes nothing and fits", () => {
    const c = milpa({ cellX: 4, cellY: 4, spanX: 14, spanY: 20 });
    const bed = freeBed(40, 40, [c]);
    const mv = movedPlanting(bed, c, { x: 11, y: 4 }, corn);
    expect(mv.fits).toBe(true);
    expect(rectOf(mv.planting)).toEqual(rectOf(c));
  });

  it("a turned paste (R) of a group needs the turned minimum and keeps kind and group", () => {
    const got = pastedPlanting(freeBed(50, 12), { x: 3, y: 1 }, milpa({ spanY: 20 }), corn, true);
    expect(got?.kind).toBe("group");
    expect(got?.group?.members).toHaveLength(3);
    expect(got && rectOf(got).h).toBeGreaterThanOrEqual(12);
    expect(pastedPlanting(freeBed(50, 11), { x: 3, y: 1 }, milpa({ spanY: 20 }), corn, true)).toBeNull();
  });

  // FINDING: refitSpacing (inspector "Abstände"/plant change, store.updateBlockSpacing) treats a group like a row and
  // cuts its width to the minimum. Plan Task 3: "Bedienwege sehen nur ein Rechteck"; a group has no spacing rule.
  it("FINDING: updateBlockSpacing/refitSpacing on a group leaves its size alone", () => {
    const c = milpa({ spanX: 20, spanY: 30 });
    const next = refitSpacing(freeBed(30, 50, [c]), c, {}, corn);
    expect(rectOf(next)).toEqual(rectOf(c));
  });

  // FINDING: switchKind on a group (store.setBlockKind) turns it into a row/single that still carries `group`.
  // Design: a group is its own kind ("kind: group, keine Reihe"); it must not silently become a corn row.
  it("FINDING: switching a group to a row or single is refused (or keeps the group)", () => {
    const c = milpa({ spanX: 12, spanY: 30 });
    for (const kind of ["row", "single"] as const) {
      const next = switchKind(freeBed(30, 50, [c]), c, corn, kind);
      if (next) expect(isGroup(next)).toBe(true);
    }
  });

  it("tooTight and limits of a turned group use the turned minimum", () => {
    const c = milpa({ rowDir: "width", spanX: 20, spanY: 12 });
    expect(tooTight(c, corn, 10)).toBeNull();
    expect(blockSizeLimits(c, corn, 10)).toEqual({ minW: 15, maxW: Infinity, minH: 12, maxH: Infinity });
  });
});

describe("clipBed (bed shrunk under a group)", () => {
  it("removes a group that no longer has its minimum along or across, never keeps it smaller", () => {
    const c = milpa({ spanY: 30 });
    const along = clipBed(freeBed(12, 50, [c]), 12, 14, plantMap);
    expect(along.bed.cells).toHaveLength(0);
    const across = clipBed(freeBed(12, 50, [c]), 10, 50, plantMap);
    expect(across.bed.cells).toHaveLength(0);
    const kept = clipBed(freeBed(12, 50, [c]), 12, 20, plantMap);
    expect(kept.bed.cells.map((x) => rectOf(x))).toEqual([{ x: 0, y: 0, w: 12, h: 20 }]);
  });

  // FINDING: clipBed looks the plant up by `plantId` only; when the main plant (corn) is gone from the plant map
  // the minimum length is skipped ("unknown plants: 1 cell") and a group is cut below 150 cm.
  it("FINDING: clipBed keeps the group minimum also when its main plant is unknown (Review Focus 3)", () => {
    const c = milpa({ plantId: "custom-gone", spanY: 30 });
    const r = clipBed(freeBed(12, 50, [c]), 12, 5, plantMap);
    for (const x of r.bed.cells) expect(rectOf(x).h).toBeGreaterThanOrEqual(15);
  });
});

describe("unknown group type counts as a normal planting (Review Focus 2)", () => {
  const later = (): CellPlanting => ({ ...milpa({ spanY: 20 }), group: { type: "later" as never, members: [] } });
  it("is counted by its plantId and does not crash anywhere", () => {
    const c = later();
    const bed = freeBed(12, 50, [c]);
    expect(isGroup(c)).toBe(false);
    expect(() => bedPlantTotal(bed, plantMap, 10)).not.toThrow();
    expect(() => memberPlantings(c, plantMap, 10)).not.toThrow();
    expect(expandGroups(bed, plantMap, 10)).toBe(bed);
    expect(() => bedPlantAreas(bed, plantMap, 10)).not.toThrow();
    expect(() => plantingSpan(c, plantMap, season)).not.toThrow();
    expect(() => classifyBed(bed, plantMap, 10)).not.toThrow();
    expect(() => analyzeNeighbours(bed, plantMap)).not.toThrow();
    expect(() => rotatePlanting(bed, c, corn)).not.toThrow();
    expect(() => pastedPlanting(freeBed(10, 50), { x: 2, y: 2 }, c, corn)).not.toThrow();
    expect(plantCount(c, corn, bed, 10)).toBeGreaterThan(0);
  });
  it("a corn row of the unknown group is counted exactly like a plain corn row", () => {
    const row: CellPlanting = { ...later(), kind: "row", group: undefined };
    const bed = freeBed(12, 50, [later()]);
    expect(bedPlantTotal(bed, plantMap, 10)).toBe(bedPlantTotal(freeBed(12, 50, [row]), plantMap, 10));
  });
});

describe("members with unknown plants (Review Focus 3)", () => {
  const withGone = (idx: number) => {
    const g = newMilpaGroup();
    g.members[idx].plantId = "custom-gone";
    return milpa({ group: g, plantedDate: "2027-05-18" });
  };

  // FINDING: bedPlantTotal/plantCount sum memberCounts including the member whose plant is gone, while bedPlantAreas
  // and memberPlantings leave it out. Review Focus 3: "Mitglied fällt aus Zahlen/Ertrag heraus, Rest stimmt".
  it("FINDING: a deleted bean drops out of the plant total (24 corn + 3 pumpkin = 27)", () => {
    expect(bedPlantTotal(freeBed(12, 50, [withGone(1)]), plantMap, 10)).toBe(27);
  });

  // FINDING: same cause for the corn member: its plant is gone but its 24 stations stay in the total (99, not 75).
  it("FINDING: a deleted corn plant leaves bean and pumpkin in the total (72 + 3)", () => {
    expect(bedPlantTotal(freeBed(12, 50, [withGone(0)]), plantMap, 10)).toBe(75);
  });

  // FINDING: bedPlantTotal looks up the group's own `plantId` (corn) and skips the whole group when that plant is
  // unknown, although bean and pumpkin are known (expected 99 minus nothing: all three members are known).
  it("FINDING: a group whose plantId is unknown still counts its known members", () => {
    expect(bedPlantTotal(freeBed(12, 50, [milpa({ plantId: "custom-gone" })]), plantMap, 10)).toBe(99);
  });

  it("a group with a deleted squash still evaluates corn and bean areas", () => {
    const areas = bedPlantAreas(freeBed(12, 50, [withGone(2)]), plantMap, 30).map((a) => a.plantId);
    expect(areas).toEqual(["corn", "bean"]);
  });
});

describe("several entries per role", () => {
  it("two squash entries share the three places 2 + 1, and the total stays 99", () => {
    const g = newMilpaGroup();
    g.members.push({ role: "squash", plantId: "squash", variety: "Muscade" });
    const c = milpa({ group: g });
    expect(memberCounts(c, 10).map((m) => m.count)).toEqual([24, 72, 2, 1]);
    expect(bedPlantTotal(freeBed(12, 50, [c]), plantMap, 10)).toBe(99);
  });

  it("squash entries alternate over several gaps (3 rows = 2 gaps x 3 places = 6 -> 3 + 3)", () => {
    const g = newMilpaGroup();
    g.members.push({ role: "squash", plantId: "squash" });
    const c = milpa({ group: g, spanX: 18 });
    const l = milpaLayout(c, 10);
    expect(l.cornRows).toBe(3);
    expect(l.squash).toHaveLength(6);
    expect(memberCounts(c, 10).slice(2).map((m) => m.count)).toEqual([3, 3]);
  });

  it("three squash entries on three places get one each; a fourth gets none but does not crash", () => {
    const g = newMilpaGroup();
    g.members.push({ role: "squash", plantId: "squash" }, { role: "squash", plantId: "zucchini" }, { role: "squash", plantId: "pumpkin" });
    const counts = memberCounts(milpa({ group: g }), 10).slice(2).map((m) => m.count);
    expect(counts).toEqual([1, 1, 1, 0]);
  });

  it("two corn entries split the 24 stations and the 72 beans between them", () => {
    const g = newMilpaGroup();
    g.members.splice(1, 0, { role: "corn", plantId: "corn", variety: "B" });
    const counts = memberCounts(milpa({ group: g }), 10);
    expect(counts.filter((m) => m.member.role === "corn").map((m) => m.count)).toEqual([12, 12]);
    expect(counts.reduce((n, m) => n + m.count, 0)).toBe(99);
  });

  it("a group without any squash entry does not crash and counts corn and bean only", () => {
    const g = newMilpaGroup();
    g.members = g.members.filter((m) => m.role !== "squash");
    expect(memberCounts(milpa({ group: g }), 10).reduce((n, m) => n + m.count, 0)).toBe(96);
  });
});

describe("settings changes", () => {
  it("beansPerCorn 0 gives no beans and no NaN", () => {
    const g = newMilpaGroup();
    g.settings = { beansPerCorn: 0 };
    const c = milpa({ group: g });
    expect(memberCounts(c, 10).map((m) => m.count)).toEqual([24, 0, 3]);
    const areas = bedPlantAreas(freeBed(12, 50, [c]), plantMap, 30);
    expect(areas.every((a) => Number.isFinite(a.areaM2))).toBe(true);
  });

  it("cornRowsCm larger than the group (no row fits) gives no corn, no squash, no crash", () => {
    const g = newMilpaGroup();
    g.settings = { cornRowsCm: 200 };
    const c = milpa({ group: g });
    expect(() => memberCounts(c, 10)).not.toThrow();
    expect(memberCounts(c, 10).map((m) => m.count)).toEqual([0, 0, 0]);
    expect(bedPlantTotal(freeBed(12, 50, [c]), plantMap, 10)).toBe(0);
  });

  it("a group that a new setting made smaller than its minimum can still be grown to the new minimum", () => {
    const g = newMilpaGroup();
    g.settings = { cornRowsCm: 80 };
    const c = milpa({ group: g, spanY: 20 });
    const bed = freeBed(20, 50, [c]);
    expect(fitsPlanting(bed, c, corn)).toBe(false);
    expect(clampBlockResize(bed, c, { x: 0, y: 0, w: 16, h: 20 }, corn)).toEqual({ x: 0, y: 0, w: 16, h: 20 });
  });

  it("only changed settings count: a group with settings {} behaves as the defaults", () => {
    const g = newMilpaGroup();
    g.settings = {};
    expect(memberCounts(milpa({ group: g }), 10).map((m) => m.count)).toEqual([24, 72, 3]);
  });

  // FINDING: a zero step (cornRowsCm / cornInRowCm / squashCm = 0, accepted as a typed setting since the minimum
  // becomes 0) makes spread() ask for Array.from({length: Infinity}) and throws RangeError in every evaluation.
  it("FINDING: a 0 setting does not throw (zero rows/in row/squash distance)", () => {
    for (const s of [{ cornRowsCm: 0 }, { cornInRowCm: 0 }, { squashCm: 0 }]) {
      const g = newMilpaGroup();
      g.settings = s;
      expect(() => memberCounts(milpa({ group: g }), 10)).not.toThrow();
    }
  });
});

describe("crop sequence with a group", () => {
  const dated = (over: Partial<CellPlanting> = {}) => milpa({ spanY: 20, plantedDate: "2027-05-18", ...over });

  it("a following planting on the same ground fits only from the clearing date on", () => {
    const g = dated({ clearedDate: "2027-09-15" });
    const bed = freeBed(12, 50, [g]);
    const after = carrot(0, 0, 12, 20, { plantedDate: "2027-09-15" });
    const before = carrot(0, 0, 12, 20, { plantedDate: "2027-09-14" });
    expect(fitsPlanting(bed, after, undefined)).toBe(true);
    expect(fitsPlanting(bed, before, undefined)).toBe(false);
    expect(overlapsInTime(g, after)).toBe(false);
  });

  it("a group without a clearing date blocks the ground for every later planting (Nachkultur erst nach Räumen)", () => {
    const bed = freeBed(12, 50, [dated()]);
    expect(fitsPlanting(bed, carrot(0, 0, 12, 20, { plantedDate: "2028-03-01" }), undefined)).toBe(false);
  });

  it("an undated group blocks the ground for dated and undated plantings (Review Focus 4)", () => {
    const bed = freeBed(12, 50, [milpa({ spanY: 20 })]);
    expect(fitsPlanting(bed, carrot(0, 0, 12, 20, { plantedDate: "2027-10-01" }), undefined)).toBe(false);
    expect(fitsPlanting(bed, carrot(0, 0, 12, 20), undefined)).toBe(false);
  });

  it("a group placed on ground of a cleared earlier crop is allowed after it, not before", () => {
    const early = carrot(0, 0, 12, 50, { plantedDate: "2027-03-01", clearedDate: "2027-05-01" });
    const bed = freeBed(12, 50, [early]);
    const ok = newPlanting(bed, { x: 5, y: 5 }, { ...given(), plantedDate: "2027-05-18" }, corn);
    expect(ok && rectOf(ok).w).toBe(12);
    expect(newPlanting(bed, { x: 5, y: 5 }, { ...given(), plantedDate: "2027-04-01" }, corn)).toBeNull();
  });

  it("standing: from the group date until clearing, even if a member would end later", () => {
    const span = plantingSpan(dated({ clearedDate: "2027-07-01" }), plantMap, season);
    expect(span.start).toEqual(new Date(2027, 4, 18));
    expect(span.end).toEqual(new Date(2027, 6, 1));
  });

  it("standing without clearing ends no earlier than every member's own end and after the start", () => {
    const c = dated();
    const span = groupStanding(c, plantMap, season);
    expect(span.end!.getTime()).toBeGreaterThan(span.start!.getTime());
    for (const m of memberPlantings(c, plantMap, 10)) {
      expect(span.end!.getTime()).toBeGreaterThanOrEqual(plantingSpan(m, plantMap, season).end!.getTime());
    }
  });

  it("standing of an undated group is unbounded like any undated planting (archive keeps it as before)", () => {
    expect(plantingSpan(milpa(), plantMap, season)).toEqual({ start: null, end: null });
  });

  it("a late group (clearing in the next year) stands past the year end, a cleared one does not (archive)", () => {
    const yearEnd = new Date(2028, 0, 1).getTime();
    expect(plantingSpan(dated({ clearedDate: "2028-02-01" }), plantMap, season).end!.getTime()).toBeGreaterThan(yearEnd);
    expect(plantingSpan(dated({ clearedDate: "2027-10-01" }), plantMap, season).end!.getTime()).toBeLessThan(yearEnd);
  });

  it("the bean delay (+21 days) moves the bean's end, so a late group's standing can end in the bean's time", () => {
    const g = newMilpaGroup();
    g.members[1].delayDays = 120;
    const normal = groupStanding(dated(), plantMap, season).end!.getTime();
    const slow = groupStanding(dated({ group: g }), plantMap, season).end!.getTime();
    expect(slow).toBeGreaterThanOrEqual(normal);
  });

  it("rotation with timed shares counts a group's members by the share of the year they stand", () => {
    const c = dated({ clearedDate: "2027-09-15" });
    const bed = freeBed(12, 50, [c]);
    const rot = classifyBed(bed, plantMap, 10, seasonSpanOf(bed, plantMap, "2027-05-18", season.now), 2027);
    expect(rot.families.length).toBe(3);
    expect(rot.families.every(([, w]) => Number.isFinite(w) && w > 0)).toBe(true);
  });
});

describe("evaluations", () => {
  const g = () => milpa({ plantedDate: "2027-05-18" });

  it("yield and rotation weight do not count the group's area per member (no double counting)", () => {
    const bed = freeBed(12, 50, [g()]);
    const members = memberPlantings(g(), plantMap, 10);
    const sum = bedPlantAreas(bed, plantMap, 30).reduce((s, a) => s + a.areaM2, 0);
    expect(sum).toBeCloseTo(members.reduce((s, m) => s + m.memberAreaM2, 0));
    const rot = classifyBed(bed, plantMap, 30);
    expect(rot.families.reduce((s, [, w]) => s + w, 0)).toBeCloseTo(sum);
  });

  it("two groups in one bed each count once", () => {
    const bed = freeBed(12, 100, [g(), milpa({ cellY: 50, plantedDate: "2027-05-18" })]);
    expect(bedPlantTotal(bed, plantMap, 10)).toBe(198);
    const one = bedPlantAreas(freeBed(12, 50, [g()]), plantMap, 30).reduce((s, a) => s + a.areaM2, 0);
    expect(bedPlantAreas(bed, plantMap, 30).reduce((s, a) => s + a.areaM2, 0)).toBeCloseTo(2 * one);
  });

  it("an undated group's members have no dates and the plan of raising does not invent any", () => {
    const got = plannedRaisings([garden(freeBed(12, 50, [milpa()]))], plantMap, new Date(2027, 2, 1));
    expect(got).toEqual(plannedRaisings([garden(freeBed(12, 50, memberPlantings(milpa(), plantMap, 10)))], plantMap, new Date(2027, 2, 1)));
  });

  it("raising of the group's pumpkin equals raising of the same pumpkin as a lone planting", () => {
    const bed = freeBed(12, 50, [g()]);
    const raised = plannedRaisings([garden(bed)], plantMap, new Date(2027, 2, 1)).filter((r) => r.plantId === "pumpkin");
    const lone = freeBed(12, 50, memberPlantings(g(), plantMap, 10).filter((m) => m.plantId === "pumpkin"));
    expect(raised).toEqual(plannedRaisings([garden(lone)], plantMap, new Date(2027, 2, 1)));
  });

  it("sufficiency: the bean's harvest months follow its own date (group date + 21), not the group's", () => {
    const grp = calculateSufficiency([garden(freeBed(12, 50, [g()]))], plants, 2, 30, "2027-05-18", [], [], new Date(2027, 2, 1));
    const lone: CellPlanting = { cellX: 0, cellY: 0, plantId: "bean", kind: "single", spanX: 12, spanY: 50, plantedDate: "2027-06-08" };
    const sole = calculateSufficiency([garden(freeBed(12, 50, [lone]))], plants, 2, 30, "2027-05-18", [], [], new Date(2027, 2, 1));
    expect(grp.plantYields.find((y) => y.plantId === "bean")!.harvestMonths).toEqual(sole.plantYields[0].harvestMonths);
  });

  it("sufficiency: an undated group harvests in the undated (spring) months like undated plantings", () => {
    const grp = calculateSufficiency([garden(freeBed(12, 50, [milpa()]))], plants, 2, 30, "2027-05-18", [], [], new Date(2027, 2, 1));
    const lone: CellPlanting = { cellX: 0, cellY: 0, plantId: "bean", kind: "single", spanX: 12, spanY: 50 };
    const sole = calculateSufficiency([garden(freeBed(12, 50, [lone]))], plants, 2, 30, "2027-05-18", [], [], new Date(2027, 2, 1));
    expect(grp.plantYields.find((y) => y.plantId === "bean")!.harvestMonths).toEqual(sole.plantYields[0].harvestMonths);
  });

  it("neighbours: two groups side by side are judged against each other's members, but not within a group", () => {
    const a = newMilpaGroup();
    a.members[1].plantId = "chard"; // bad neighbour of corn
    const left = milpa({ group: a });
    const bed = freeBed(24, 50, [left]);
    expect(analyzeNeighbours(bed, plantMap).conflicts).toEqual([]);
    const right = milpa({ cellX: 12 });
    const both = analyzeNeighbours(freeBed(24, 50, [left, right]), plantMap).conflicts;
    expect(both.length).toBeGreaterThan(0);
  });

  it("neighbours: a group far from a bad neighbour is not flagged", () => {
    const fennel = plantMap.get("fennel")!;
    const far: CellPlanting = { cellX: 40, cellY: 0, plantId: fennel.id, kind: "single", spanX: 3, spanY: 3 };
    expect(analyzeNeighbours(freeBed(50, 50, [milpa(), far]), plantMap).conflicts).toEqual([]);
  });

  it("expandGroups does not mutate the bed or the group and leaves non-group cells identical", () => {
    const c = g();
    const snapshot = JSON.stringify(c);
    const bed = freeBed(12, 50, [c]);
    expandGroups(bed, plantMap, 10);
    expect(JSON.stringify(c)).toBe(snapshot);
    expect(bed.cells[0]).toBe(c);
  });
});
