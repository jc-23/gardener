import { describe, it, expect } from "vitest";
import type { CellPlanting, PlantGroup } from "@/types/garden";
import { groupMinCm, isGroup, memberCounts, milpaLayout, milpaSettings, newMilpaGroup, MILPA_DEFAULTS } from "@/lib/plantGroup";

const CS = 10;

function group(w: number, h: number, extra: Partial<CellPlanting> = {}, g: PlantGroup = newMilpaGroup()): CellPlanting {
  return { cellX: 0, cellY: 0, spanX: w, spanY: h, plantId: "corn", kind: "group", rowDir: "length", group: g, ...extra };
}

describe("milpa schema", () => {
  it("has Tobi's values", () => {
    expect(MILPA_DEFAULTS).toEqual({ cornInRowCm: 40, cornRowsCm: 60, beansPerCorn: 3, squashCm: 150 });
    expect(milpaSettings({ type: "milpa", members: [], settings: { beansPerCorn: 2 } }).beansPerCorn).toBe(2);
  });

  it("starts with corn, bean and pumpkin", () => {
    expect(newMilpaGroup().members.map((m) => [m.role, m.plantId])).toEqual([["corn", "corn"], ["bean", "bean"], ["squash", "pumpkin"]]);
  });

  it("lays out bed 6 (120 × 500 cm): two corn rows, squash in the middle between them", () => {
    const l = milpaLayout(group(12, 50), CS);
    expect(l.cornRows).toBe(2);
    expect([...new Set(l.corn.map((p) => p.x))]).toEqual([30, 90]);
    const ys = l.corn.filter((p) => p.x === 30).map((p) => p.y);
    expect(ys).toHaveLength(12);
    expect(ys[0]).toBe(30);
    expect(ys[11]).toBe(470);
    expect(l.squash.map((s) => s.at)).toEqual([{ x: 60, y: 100 }, { x: 60, y: 250 }, { x: 60, y: 400 }]);
  });

  it("counts bed 6: 24 corn, 72 beans, 3 squash", () => {
    expect(memberCounts(group(12, 50), CS).map((m) => [m.member.role, m.count])).toEqual([["corn", 24], ["bean", 72], ["squash", 3]]);
  });

  it("works in bed coordinates for a group off the corner", () => {
    const l = milpaLayout(group(12, 15, { cellX: 3, cellY: 20 }), CS);
    expect(l.corn[0]).toEqual({ x: 60, y: 235 });
    expect(l.squash[0].at).toEqual({ x: 90, y: 275 });
  });

  it("alternates the squash places between two squash entries", () => {
    const g = newMilpaGroup();
    g.members.push({ role: "squash", plantId: "squash", variety: "Muscade de Provence" });
    const c = group(12, 50, {}, g);
    expect(milpaLayout(c, CS).squash.map((s) => s.member)).toEqual([2, 3, 2]);
    expect(memberCounts(c, CS).map((m) => m.count)).toEqual([24, 72, 2, 1]);
  });

  it("turned (rows across), the same counts with the axes swapped", () => {
    const c = group(50, 12, { rowDir: "width" });
    expect(memberCounts(c, CS).map((m) => m.count)).toEqual([24, 72, 3]);
    const l = milpaLayout(c, CS);
    expect([...new Set(l.corn.map((p) => p.y))]).toEqual([30, 90]);
    expect(l.squash.map((s) => s.at)).toEqual([{ x: 100, y: 60 }, { x: 250, y: 60 }, { x: 400, y: 60 }]);
  });

  it("a small group of 120 × 150 cm: 6 corn, 18 beans, 1 squash; 2 beans per corn → 12", () => {
    expect(memberCounts(group(12, 15), CS).map((m) => m.count)).toEqual([6, 18, 1]);
    const two = newMilpaGroup();
    two.settings = { beansPerCorn: 2 };
    expect(memberCounts(group(12, 15, {}, two), CS).map((m) => m.count)).toEqual([6, 12, 1]);
  });

  it("needs two corn rows across and one squash along", () => {
    expect(groupMinCm(newMilpaGroup())).toEqual({ across: 120, along: 150 });
    expect(groupMinCm({ ...newMilpaGroup(), settings: { cornRowsCm: 70 } })).toEqual({ across: 140, along: 150 });
  });

  it("knows only the milpa schema (RF 2)", () => {
    expect(isGroup(group(12, 15))).toBe(true);
    expect(isGroup({ kind: "group", group: { type: "other" as never, members: [] } })).toBe(false);
    expect(isGroup({ kind: "row" })).toBe(false);
    expect(isGroup({ kind: "group" })).toBe(false);
  });
});
