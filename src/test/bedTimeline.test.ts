import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { bedTimeline, type Seg, type TimelineRow } from "@/lib/bedTimeline";
import { newMilpaGroup } from "@/lib/plantGroup";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
const YEAR = 2026;
const opts = { gridCellSizeCm: 30, lastFrostDate: "2026-05-18", today: new Date(2026, 6, 15), year: YEAR };
const share = (y: number, m: number, d: number) => (new Date(y, m - 1, d).getTime() - new Date(YEAR, 0, 1).getTime()) / (new Date(YEAR + 1, 0, 1).getTime() - new Date(YEAR, 0, 1).getTime());

const free = (cells: CellPlanting[]): Bed => ({
  id: "b", name: "B", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
});
const block = (y: number, over: Partial<CellPlanting>): CellPlanting => ({ cellX: 0, cellY: y, plantId: "tomato", spanX: 6, spanY: 6, rowDir: "length", ...over });
const rowOf = (rows: TimelineRow[], plantId: string, variety?: string) => rows.find((r) => r.plantId === plantId && r.variety === variety)!;
const segs = (r: TimelineRow) => [r.raising, r.stand, r.harvest].filter((s): s is Seg => !!s);

function sane(rows: TimelineRow[]) {
  for (const r of rows) for (const s of segs(r)) {
    expect(s.from).toBeGreaterThanOrEqual(0);
    expect(s.to).toBeLessThanOrEqual(1);
    expect(s.from).toBeLessThan(s.to);
  }
}

describe("bedTimeline", () => {
  it("keys rows by plant and variety", () => {
    const rows = bedTimeline(free([
      block(0, { variety: "Ochsenherz" }), block(10, { variety: "Ochsenherz" }), block(20, { variety: "Berner Rose" }), block(30, {}),
    ]), plantMap, opts);
    expect(rows).toHaveLength(3);
    const ox = rowOf(rows, "tomato", "Ochsenherz");
    const single = bedTimeline(free([block(0, { variety: "Ochsenherz" })]), plantMap, opts)[0];
    expect(ox.count).toBe(single.count * 2);
    expect(ox.y).toBe(0);
    expect(rowOf(rows, "tomato", undefined)).toBeDefined();
    sane(rows);
  });

  it("dated planting: raising, stand and harvest from its dates", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2026-05-20" })]), plantMap, opts);
    expect(r.stand!.from).toBeCloseTo(share(2026, 5, 20), 5);
    expect(r.raising).not.toBeNull();
    expect(r.raising!.to).toBeCloseTo(r.stand!.from, 5);
    expect(r.harvest!.from).toBeGreaterThan(r.stand!.from);
    expect(r.harvest!.to).toBeLessThanOrEqual(r.stand!.to);
    expect(r.runsOn).toBe(false);
    sane([r]);
  });

  it("cleared before harvest drops the harvest segment", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2026-05-20", clearedDate: "2026-06-01" })]), plantMap, opts);
    expect(r.harvest).toBeNull();
    expect(r.stand!.to).toBeCloseTo(share(2026, 6, 1), 5);
  });

  it("crosses the year end", () => {
    const [r] = bedTimeline(free([block(0, { plantId: "lambs_lettuce", plantedDate: "2026-11-01" })]), plantMap, opts);
    expect(r.runsOn).toBe(true);
    expect(r.stand!.to).toBe(1);
    sane([r]);
  });

  it("undated: season windows", () => {
    const [r] = bedTimeline(free([block(0, {})]), plantMap, opts);
    expect(r.raising).not.toBeNull();
    expect(r.stand!.from).toBeCloseTo(r.raising!.to, 5);
    expect(r.harvest!.from).toBeGreaterThanOrEqual(r.stand!.from);
    expect(r.harvest!.to).toBeLessThanOrEqual(r.stand!.to);
    sane([r]);
  });

  it("a planting of another year keeps its row without bars", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2025-05-20", clearedDate: "2025-10-01" })]), plantMap, opts);
    expect(r).toBeDefined();
    expect(r.stand).toBeNull();
    expect(r.harvest).toBeNull();
    expect(r.raising).toBeNull();
  });

  it("a plant group lists its members with their variety", () => {
    const group = newMilpaGroup();
    group.members[0].variety = "Cinema";
    const rows = bedTimeline(free([{ cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group, plantedDate: "2026-05-20" }]), plantMap, opts);
    const corn = rowOf(rows, "corn", "Cinema");
    const bean = rowOf(rows, "bean", undefined);
    expect(corn).toBeDefined();
    expect(bean).toBeDefined();
    expect(rowOf(rows, "pumpkin", undefined)).toBeDefined();
    expect(bean.stand!.from - corn.stand!.from).toBeCloseTo(share(2026, 6, 10) - share(2026, 5, 20), 5);
    sane(rows);
  });
});
