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
const segs = (r: TimelineRow): Seg[] => [...r.raising, ...r.stand, ...r.harvest];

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
    expect(ox.pos.y).toBe(0);
    expect(rowOf(rows, "tomato", undefined)).toBeDefined();
    sane(rows);
  });

  it("dated planting: raising, stand and harvest from its dates", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2026-05-20" })]), plantMap, opts);
    expect(r.stand[0].from).toBeCloseTo(share(2026, 5, 20), 5);
    expect(r.raising).toHaveLength(1);
    expect(r.raising[0].to).toBeCloseTo(r.stand[0].from, 5);
    expect(r.harvest[0].from).toBeGreaterThan(r.stand[0].from);
    expect(r.harvest[0].to).toBeLessThanOrEqual(r.stand[0].to);
    expect(r.runsOn).toBe(false);
    sane([r]);
  });

  it("cleared before harvest drops the harvest segment", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2026-05-20", clearedDate: "2026-06-01" })]), plantMap, opts);
    expect(r.harvest).toEqual([]);
    expect(r.stand[0].to).toBeCloseTo(share(2026, 6, 1), 5);
  });

  it("crosses the year end", () => {
    const [r] = bedTimeline(free([block(0, { plantId: "lambs_lettuce", plantedDate: "2026-11-01" })]), plantMap, opts);
    expect(r.runsOn).toBe(true);
    expect(r.stand[0].to).toBe(1);
    sane([r]);
  });

  it("undated: season windows", () => {
    const [r] = bedTimeline(free([block(0, {})]), plantMap, opts);
    expect(r.raising).toHaveLength(1);
    expect(r.stand[0].from).toBeCloseTo(r.raising[0].to, 5);
    expect(r.harvest[0].from).toBeGreaterThanOrEqual(r.stand[0].from);
    expect(r.harvest[0].to).toBeLessThanOrEqual(r.stand[0].to);
    sane([r]);
  });

  it("a planting of another year keeps its row without bars", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2025-05-20", clearedDate: "2025-10-01" })]), plantMap, opts);
    expect(r).toBeDefined();
    expect(r.stand).toEqual([]);
    expect(r.harvest).toEqual([]);
    expect(r.raising).toEqual([]);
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
    expect(bean.stand[0].from - corn.stand[0].from).toBeCloseTo(share(2026, 6, 10) - share(2026, 5, 20), 5);
    sane(rows);
  });
});

describe("bedTimeline review findings", () => {
  it("keeps a gap between two sowings of one row", () => {
    const [r] = bedTimeline(free([block(0, { plantId: "radish", plantedDate: "2026-03-10" }), block(10, { plantId: "radish", plantedDate: "2026-09-10" })]), plantMap, opts);
    expect(r.stand).toHaveLength(2);
    expect(r.harvest).toHaveLength(2);
    expect(r.stand[0].to).toBeLessThan(r.stand[1].from);
  });

  it("a continuous cropper from last year draws nothing this year", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2025-05-10" })]), plantMap, opts);
    expect(r.stand).toEqual([]);
    expect(r.harvest).toEqual([]);
  });

  it("a continuous cropper of next year's plan draws in that year", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2027-05-10" })]), plantMap, { ...opts, year: 2027 });
    expect(r.stand).toHaveLength(1);
    expect(r.harvest).toHaveLength(1);
  });
});

describe("bedTimeline: real dates on every part (tooltips)", () => {
  const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

  it("a cleared planting: stand from planting to clearing", () => {
    const [r] = bedTimeline(free([block(0, { plantedDate: "2026-05-21", clearedDate: "2026-07-25" })]), plantMap, opts);
    expect(r.stand[0].start).toEqual(d(2026, 5, 21));
    expect(r.stand[0].end).toEqual(d(2026, 7, 25));
    expect(r.stand[0].open).toBeUndefined();
    expect(r.harvest[0].end.getTime()).toBeLessThanOrEqual(d(2026, 7, 25).getTime());
  });

  it("a planting that runs into next year keeps its real end", () => {
    const [r] = bedTimeline(free([block(0, { plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" })]), plantMap, opts);
    expect(r.stand[0].end).toEqual(d(2027, 2, 15));
    expect(r.stand[0].to).toBe(1);
  });

  it("two overlapping sowings join to one part from the first start to the last end", () => {
    const [r] = bedTimeline(free([
      block(0, { plantedDate: "2026-05-01", clearedDate: "2026-07-01" }),
      block(10, { plantedDate: "2026-06-01", clearedDate: "2026-08-01" }),
    ]), plantMap, opts);
    expect(r.stand).toHaveLength(1);
    expect(r.stand[0].start).toEqual(d(2026, 5, 1));
    expect(r.stand[0].end).toEqual(d(2026, 8, 1));
  });

  it("a perennial without a clearing date is open", () => {
    const [r] = bedTimeline(free([block(0, { plantId: "asparagus", plantedDate: "2026-04-20" })]), plantMap, opts);
    expect(r.stand[0].start).toEqual(d(2026, 4, 20));
    expect(r.stand[0].open).toBe(true);
  });
});
