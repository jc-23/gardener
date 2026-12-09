import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { newMilpaGroup } from "@/lib/plantGroup";
import { expandGroups, memberPlantings } from "@/lib/groupMembers";
import { blockAreaM2, plantCount, stationCount } from "@/lib/blocks";
import { computedEnd, groupStanding, seasonSpanOf } from "@/lib/sequence";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
const area = (id: string) => (plantMap.get(id)!.spacingCm * plantMap.get(id)!.rowSpacingCm) / 10000;
const season = { lastFrostDate: "2027-05-18", now: new Date(2027, 2, 1), protectionWeeks: 0 };

const milpa = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group: newMilpaGroup(), ...over,
});
const freeBed = (cells: CellPlanting[]): Bed => ({
  id: "f", name: "Beet 6", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells, paths: [],
});

describe("members of a plant group", () => {
  it("are corn 24, bean 72, pumpkin 3 on the group's rect", () => {
    const ms = memberPlantings(milpa(), plantMap, 10);
    expect(ms.map((m) => [m.plantId, m.memberCount])).toEqual([["corn", 24], ["bean", 72], ["pumpkin", 3]]);
    for (const m of ms) {
      expect(m.kind).toBe("single");
      expect(m.group).toBeUndefined();
      expect([m.cellX, m.cellY, m.spanX, m.spanY]).toEqual([0, 0, 12, 50]);
    }
  });

  it("each credits its own plants' area, not the group's", () => {
    const ms = memberPlantings(milpa(), plantMap, 10);
    expect(ms[0].memberAreaM2).toBeCloseTo(24 * area("corn"));
    expect(ms[1].memberAreaM2).toBeCloseTo(72 * area("bean"));
    expect(ms[2].memberAreaM2).toBeCloseTo(3 * area("pumpkin"));
  });

  it("a plant sown in stations credits a station's area per plant", () => {
    const map = new Map(plantMap);
    map.set("bean", { ...plantMap.get("bean")!, multisow: true, multisowPerStation: 5, multisowInRowCm: 30, multisowBetweenRowsCm: 30 });
    const ms = memberPlantings(milpa(), map, 10);
    expect(ms[1].memberAreaM2).toBeCloseTo((72 * 0.09) / 5);
  });

  it("counting functions read the member's own numbers", () => {
    const m = memberPlantings(milpa(), plantMap, 10)[1];
    const bed = freeBed([m]);
    expect(plantCount(m, plantMap.get("bean")!, bed, 10)).toBe(72);
    expect(stationCount(m, plantMap.get("bean")!, 10)).toBe(1);
    expect(blockAreaM2(m, bed, 10)).toBeCloseTo(72 * area("bean"));
  });

  it("are planted with the group plus their offset: beans 21 days later, squash the same day", () => {
    const ms = memberPlantings(milpa({ plantedDate: "2027-05-18", clearedDate: "2027-10-01" }), plantMap, 10);
    expect(ms.map((m) => m.plantedDate)).toEqual(["2027-05-18", "2027-06-08", "2027-05-18"]);
    expect(ms.map((m) => m.clearedDate)).toEqual(["2027-10-01", "2027-10-01", "2027-10-01"]);
    const g = newMilpaGroup();
    g.members[2].delayDays = 7;
    expect(memberPlantings(milpa({ plantedDate: "2027-05-18", group: g }), plantMap, 10)[2].plantedDate).toBe("2027-05-25");
  });

  it("have no date while the group has none", () => {
    expect(memberPlantings(milpa(), plantMap, 10).map((m) => m.plantedDate)).toEqual([undefined, undefined, undefined]);
  });

  it("leave out a member whose plant is gone (RF 3)", () => {
    const g = newMilpaGroup();
    g.members[1].plantId = "custom-gone";
    expect(memberPlantings(milpa({ group: g }), plantMap, 10).map((m) => m.plantId)).toEqual(["corn", "pumpkin"]);
  });

  it("expandGroups replaces groups by their members and keeps everything else (RF 2)", () => {
    const row: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", spanX: 3, spanY: 10 };
    const unknown: CellPlanting = { ...milpa(), group: { type: "later" as never, members: [] } };
    const bed = freeBed([row, milpa(), unknown]);
    const out = expandGroups(bed, plantMap, 30);
    expect(out.cells.map((c) => c.plantId)).toEqual(["carrot", "corn", "bean", "pumpkin", "corn"]);
    expect(out.cells[0]).toBe(row);
    expect(out.cells[4]).toBe(unknown);
    expect(out.name).toBe("Beet 6");
    expect(expandGroups(freeBed([row]), plantMap, 30)).toEqual(freeBed([row]));
  });

  it("the group stands from its date until it is cleared, else until its last member ends", () => {
    const dated = milpa({ plantedDate: "2027-05-18" });
    const ends = memberPlantings(dated, plantMap, 10).map((m) => computedEnd(m, plantMap.get(m.plantId), season)!.getTime());
    const span = groupStanding(dated, plantMap, season);
    expect(span.start).toEqual(new Date(2027, 4, 18));
    expect(span.end!.getTime()).toBe(Math.max(...ends));
    expect(groupStanding(milpa({ plantedDate: "2027-05-18", clearedDate: "2027-09-01" }), plantMap, season).end).toEqual(new Date(2027, 8, 1));
    expect(groupStanding(milpa(), plantMap, season)).toEqual({ start: null, end: null });
  });

  it("seasonSpanOf gives a group its whole standing time", () => {
    const dated = milpa({ plantedDate: "2027-05-18" });
    const spanOf = seasonSpanOf(freeBed([dated]), plantMap, "2027-05-18", season.now);
    expect(spanOf(dated)).toEqual(groupStanding(dated, plantMap, season));
  });
});
