import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { newMilpaGroup } from "@/lib/plantGroup";
import { memberPlantings } from "@/lib/groupMembers";
import { calculateSufficiency } from "@/lib/sufficiency";
import { plannedRaisings } from "@/lib/plannedRaising";
import { classifyBed } from "@/lib/cropRotation";
import { getHarvestReady } from "@/lib/season";
import { analyzeNeighbours, calculateBedScore, getPlacementHints, validatePlacement } from "@/lib/placementValidation";
import { bedForecastKg, bedPlantAreas } from "@/lib/metrics";
import { familyOf } from "@/data/plantFamilies";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

const milpa = (over: Partial<CellPlanting> = {}): CellPlanting => ({
  cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50,
  group: newMilpaGroup(), plantedDate: "2027-05-18", ...over,
});
const freeBed = (cells: CellPlanting[], width = 12): Bed => ({
  id: "b6", name: "Beet 6", x: 0, y: 0, width, height: 50, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells, paths: [],
});
const garden = (bed: Bed): Garden => ({ id: "g", name: "Garten", beds: [bed] } as unknown as Garden);
const members = () => memberPlantings(milpa(), plantMap, 10);

describe("evaluations count a plant group as its crops", () => {
  it("credits each crop's own area (metrics)", () => {
    const areas = bedPlantAreas(freeBed([milpa()]), plantMap, 30);
    expect(areas.map((a) => a.plantId)).toEqual(["corn", "bean", "pumpkin"]);
    members().forEach((m, i) => expect(areas[i].areaM2).toBeCloseTo(m.memberAreaM2));
    const kg = members().reduce((s, m) => s + m.memberAreaM2 * (plantMap.get(m.plantId)!.expectedYieldKgPerM2 ?? 0), 0);
    expect(bedForecastKg(freeBed([milpa()]), plantMap, 30)).toBeCloseTo(kg);
  });

  it("yields corn, bean and pumpkin (sufficiency)", () => {
    const r = calculateSufficiency([garden(freeBed([milpa()]))], plants, 2, 30, "2027-05-18", [], [], new Date(2027, 2, 1));
    const ids = r.plantYields.map((y) => y.plantId).sort();
    expect(ids).toEqual(["bean", "corn", "pumpkin"]);
    const bean = r.plantYields.find((y) => y.plantId === "bean")!;
    expect(bean.areaM2).toBeCloseTo(members()[1].memberAreaM2);
  });

  it("plans the raising of the crops that are raised indoors (pumpkin), from their own date", () => {
    const got = plannedRaisings([garden(freeBed([milpa()]))], plantMap, new Date(2027, 2, 1));
    const raised = plants.filter((p) => ["corn", "bean", "pumpkin"].includes(p.id) && p.sowIndoorsWeeks !== null).map((p) => p.id).sort();
    expect(got.map((r) => r.plantId).sort()).toEqual(raised);
    expect(got.every((r) => r.bedName === "Beet 6")).toBe(true);
  });

  it("weighs the rotation by all three families", () => {
    const rot = classifyBed(freeBed([milpa()]), plantMap, 30);
    const fams = new Set(["corn", "bean", "pumpkin"].map((id) => familyOf(id, plantMap.get(id))));
    expect(new Set(rot.families.map(([f]) => f))).toEqual(fams);
  });

  it("lists the beans as ready to harvest in August, with their count", () => {
    const ready = getHarvestReady([garden(freeBed([milpa()]))], plantMap, new Date(2027, 7, 10), "2027-05-18", 30);
    const bean = ready.find((r) => r.plantId === "bean");
    expect(bean?.cells).toBe(72);
  });

  it("offers no clearing for a crop that grows in a group (its members are not plantings of their own)", () => {
    const loose: CellPlanting = { cellX: 0, cellY: 0, plantId: "bean", rowDir: "length", spanX: 4, spanY: 4, plantedDate: "2027-05-18" };
    const ready = getHarvestReady([garden(freeBed([milpa({ cellX: 4 }), loose], 16))], plantMap, new Date(2027, 7, 10), "2027-05-18", 30);
    const bean = ready.find((r) => r.plantId === "bean");
    expect(bean?.clearable).toBe(false);
    expect(bean?.plantings).toHaveLength(1);
    expect(bean?.plantings[0]).toMatchObject({ x: 0, y: 0 });
    const alone = getHarvestReady([garden(freeBed([loose]))], plantMap, new Date(2027, 7, 10), "2027-05-18", 30);
    expect(alone.find((r) => r.plantId === "bean")?.clearable).toBe(true);
  });

  it("does not judge the crops of a group against each other (neighbours)", () => {
    // Chard is a bad neighbour of corn and would be flagged if the members were compared.
    const g = newMilpaGroup();
    g.members[1].plantId = "chard";
    const bed = freeBed([milpa({ group: g })]);
    expect(analyzeNeighbours(bed, plantMap).conflicts).toEqual([]);
    expect(calculateBedScore(bed, plantMap)).toMatchObject({ companionPairs: 0, antagonistPairs: 0 });
  });

  it("judges a planting next to the group against each crop", () => {
    const fennel = plantMap.get("fennel")!; // a bad neighbour of the bean only
    const neighbour: CellPlanting = { cellX: 12, cellY: 0, plantId: fennel.id, kind: "single", spanX: 3, spanY: 3 };
    const bed = freeBed([milpa(), neighbour], 20);
    const pairs = analyzeNeighbours(bed, plantMap).conflicts;
    expect(pairs.some((p) => [p.a.plantId, p.b.plantId].includes("bean"))).toBe(true);
    const v = validatePlacement(fennel.id, 13, 1, freeBed([milpa()], 20), plantMap, 30, { x: 12, y: 0, w: 3, h: 3 });
    expect(v.antagonistCount).toBeGreaterThan(0);
    const hints = getPlacementHints(fennel.id, freeBed([milpa()], 20), plantMap, undefined, { candidateAt: () => ({ x: 12, y: 0, w: 3, h: 3 }) });
    expect(hints.get("13-1")).toBe("bad");
  });
});
