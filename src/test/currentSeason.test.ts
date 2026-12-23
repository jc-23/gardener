import { afterEach, beforeEach, describe, expect, it } from "vitest";
import plantsData from "@/data/plants.json";
import { useStore } from "@/store";
import { clearInSeason, gardensInSeason, seasonYears, standsBetween } from "@/lib/currentSeason";
import { newMilpaGroup } from "@/lib/plantGroup";
import { bedsStanding } from "@/lib/weatherAlerts";
import type { Bed, CellPlanting, Garden, SeasonArchive } from "@/types/garden";
import type { Plant } from "@/types/plant";

const plants = new Map((plantsData as unknown as Plant[]).map((p) => [p.id, p]));
const bed = (id: string, cells: CellPlanting[], over: Partial<Bed> = {}): Bed =>
  ({ id, name: `Beet ${id}`, x: 0, y: 0, width: 12, height: 20, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells, ...over });
const garden = (season: string, beds: Bed[], id = "g"): Garden => ({ id, name: id, season, beds, createdAt: "", updatedAt: "" });
const archive = (season: string, beds: Bed[], over: Partial<SeasonArchive> = {}): SeasonArchive =>
  ({ season, gardenId: "g", gardenName: "g", beds, archivedAt: `${season}-12-12T08:00:00.000Z`, ...over });
const c = (plantId: string, x: number, over: Partial<CellPlanting> = {}): CellPlanting => ({ cellX: x, cellY: 0, plantId, kind: "single", spanX: 3, spanY: 3, ...over });
const ids = (gs: Garden[]) => gs.flatMap((g) => g.beds.flatMap((b) => b.cells.map((x) => x.plantId)));
const DEC = new Date(2026, 11, 14, 12);

describe("gardensInSeason", () => {
  const kale = c("kale", 0, { plantedDate: "2026-05-30" });
  const plan = garden("2027", [bed("1", [kale, c("cucumber", 4)])]);
  const old = archive("2026", [bed("1", [kale, c("onion", 4, { plantedDate: "2026-03-20" })])]);

  it("the current season comes from the archive once the garden plans ahead", () => {
    const [g] = gardensInSeason([plan], [old], 2026, DEC);
    expect(g.season).toBe("2026");
    expect(ids([g])).toEqual(["kale", "onion"]);
  });
  it("from 1 January the plan is the current season", () => {
    expect(ids(gardensInSeason([plan], [old], 2027, new Date(2027, 0, 1)))).toEqual(["kale", "cucumber"]);
  });
  it("the planned season is the garden itself, undated crops included", () => {
    expect(ids(gardensInSeason([plan], [old], 2027, DEC))).toEqual(["kale", "cucumber"]);
  });
  it("what is already planted for next season belongs to the current one too, a planting in both counts once", () => {
    const garlic = c("garlic", 8, { plantedDate: "2026-10-20" });
    const later = c("onion", 8, { cellY: 6, plantedDate: "2027-03-20" });
    const moved = { ...kale, cellX: 2, cellY: 9 };
    const g = garden("2027", [bed("1", [moved, garlic, later]), bed("new", [c("leek", 0, { plantedDate: "2026-11-01" })])]);
    expect(ids(gardensInSeason([g], [old], 2026, DEC))).toEqual(["kale", "onion", "garlic", "leek"]);
    // The past season seen from 2027 is the archive alone.
    expect(ids(gardensInSeason([g], [old], 2026, new Date(2027, 1, 1)))).toEqual(["kale", "onion"]);
  });
  it("a date corrected after archiving: still the same planting, counted once", () => {
    const garlic = c("garlic", 8, { plantedDate: "2026-10-20" });
    const past = archive("2026", [bed("1", [garlic])]);
    const corrected = garden("2027", [bed("1", [{ ...garlic, plantedDate: "2026-10-12" }])]);
    expect(ids(gardensInSeason([corrected], [past], 2026, DEC))).toEqual(["garlic"]);
    // Sown again on the same ground much later: two plantings.
    const radish = c("radish", 0, { plantedDate: "2026-04-01" });
    const again = garden("2027", [bed("1", [{ ...radish, plantedDate: "2026-09-10" }])]);
    expect(ids(gardensInSeason([again], [archive("2026", [bed("1", [radish])])], 2026, DEC))).toEqual(["radish", "radish"]);
  });
  it("a clearing date set in the plan holds for the archived twin as well", () => {
    const g = garden("2027", [bed("1", [{ ...kale, clearedDate: "2026-12-10" }])]);
    expect(gardensInSeason([g], [old], 2026, DEC)[0].beds[0].cells[0].clearedDate).toBe("2026-12-10");
  });
  it("a garden not archived yet stays as it is in the current season, but is no plan for a later one", () => {
    const balcony = garden("2026", [bed("h", [c("lettuce", 0)])], "b");
    expect(ids(gardensInSeason([balcony], [], 2027, new Date(2027, 0, 5)))).toEqual(["lettuce"]);
    expect(ids(gardensInSeason([plan, balcony], [], 2027, DEC))).toEqual(["kale", "cucumber"]);
  });
  it("ahead without an archive: only what has been planted", () => {
    const [g] = gardensInSeason([plan], [], 2026, DEC);
    expect(g.beds).toHaveLength(1);
    expect(ids([g])).toEqual(["kale"]);
  });
  it("an undated archived crop takes nothing from next year's crop on its ground, but is the one dated since", () => {
    const undated = archive("2026", [bed("1", [c("kale", 0)])]);
    const next = garden("2027", [bed("1", [c("kale", 0, { plantedDate: "2027-04-20", clearedDate: "2027-09-01" })])]);
    expect(gardensInSeason([next], [undated], 2026, DEC)[0].beds[0].cells).toEqual([c("kale", 0)]);
    const since = garden("2027", [bed("1", [c("kale", 1, { plantedDate: "2026-11-01" })])]);
    expect(ids(gardensInSeason([since], [undated], 2026, DEC))).toEqual(["kale"]);
  });
  it("gardens more than a year ahead or behind", () => {
    expect(ids(gardensInSeason([garden("2028", [bed("1", [c("corn", 0)])])], [old], 2026, DEC))).toEqual(["kale", "onion"]);
    expect(ids(gardensInSeason([garden("2023", [bed("1", [c("corn", 0)])])], [], 2026, DEC))).toEqual(["corn"]);
  });
  it("the bed keeps its size of that season when the plan changed it", () => {
    const g = garden("2027", [bed("1", [kale], { width: 8, height: 30 })]);
    expect(gardensInSeason([g], [old], 2026, DEC)[0].beds[0]).toMatchObject({ width: 12, height: 20 });
  });
  it("the latest archive of a year counts, and neither store object is changed", () => {
    const older = archive("2026", [bed("1", [c("corn", 0)])], { archivedAt: "2026-01-01T00:00:00.000Z" });
    const before = JSON.stringify([plan, old, older]);
    expect(ids(gardensInSeason([plan], [old, older], 2026, DEC))).toEqual(["kale", "onion"]);
    expect(JSON.stringify([plan, old, older])).toBe(before);
  });
});

describe("seasonYears", () => {
  it("planned, current and archived years, newest first", () => {
    const arch = [archive("2025", []), archive("2026", []), archive("Alt", [])];
    expect(seasonYears([garden("2027", []), garden("2026", [], "b")], arch, 2026)).toEqual([
      { year: 2027, kind: "planned" }, { year: 2026, kind: "current" }, { year: 2025, kind: "past" },
    ]);
  });
  it("a garden left at an old year adds nothing to choose", () => {
    expect(seasonYears([garden("2025", [])], [], 2026)).toEqual([{ year: 2026, kind: "current" }]);
  });
});

describe("standsBetween", () => {
  const b = bed("1", []);
  const stands = (cell: CellPlanting, from: string, to = from, over: Partial<Bed> = {}) =>
    standsBetween(cell, plants.get(cell.plantId)!, { ...b, ...over }, "2026-05-18", from, to);
  it("from the planting date until it is cleared", () => {
    const x = c("pumpkin", 0, { plantedDate: "2026-06-01", clearedDate: "2026-09-10" });
    expect([stands(x, "2026-05-31"), stands(x, "2026-05-30", "2026-06-01"), stands(x, "2026-09-09"), stands(x, "2026-09-10")]).toEqual([false, true, true, false]);
  });
  it("without a date: from the usual planting time of that year, gone after its harvest", () => {
    const x = c("cucumber", 0);
    expect([stands(x, "2027-01-05"), stands(x, "2027-04-20"), stands(x, "2027-07-01"), stands(x, "2026-12-15")]).toEqual([false, false, true, false]);
  });
  it("perennials stand all winter, with or without a date", () => {
    expect([stands(c("currant", 0), "2026-12-15"), stands(c("currant", 0, { plantedDate: "2020-10-01" }), "2026-12-15")]).toEqual([true, true]);
  });
  it("an undated crop cleared already is gone", () => {
    expect(stands(c("cucumber", 0, { clearedDate: "2027-06-20" }), "2027-07-01")).toBe(false);
  });
});

describe("bedsStanding with a plant group", () => {
  const milpa = (over: Partial<CellPlanting>) => bed("1", [{ cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 20, group: newMilpaGroup(), ...over }]);
  const n = (b: Bed, from: string) => bedsStanding([b], plants, "2026-05-18", from, from)[0].cells.length;
  it("counts from its planting date until it is over", () => {
    expect([n(milpa({ plantedDate: "2027-05-20" }), "2026-12-15"), n(milpa({ plantedDate: "2027-05-20" }), "2027-07-01"),
      n(milpa({ plantedDate: "2026-05-20", clearedDate: "2026-10-10" }), "2026-12-15")]).toEqual([0, 1, 0]);
  });
  it("without a date from the usual time of its crops", () => {
    expect([n(milpa({ plantedDate: undefined }), "2027-01-10"), n(milpa({ plantedDate: undefined }), "2027-07-10")]).toEqual([0, 1]);
  });
});

describe("clearInSeason", () => {
  const twin = c("kale", 0, { plantedDate: "2026-05-30" });
  const ref = { x: 0, y: 0 };
  beforeEach(() => useStore.setState({
    gardens: [garden("2027", [bed("1", [{ ...twin, cellX: 5 }, c("cucumber", 9)])])],
    seasonArchives: [archive("2025", [bed("1", [c("corn", 0)])]), archive("2026", [bed("1", [twin, c("onion", 4, { plantedDate: "2026-03-20" })])])],
  }));
  afterEach(() => useStore.setState({ gardens: [], seasonArchives: [] }));
  const cells = () => useStore.getState().gardens[0].beds[0].cells;
  const archived = () => useStore.getState().seasonArchives[1].beds[0].cells;

  it("writes the date into the archive, takes the planting out of the plan, and undoes both", () => {
    const before = JSON.stringify([cells(), archived()]);
    const undo = clearInSeason("g", "1", 2026, [ref], "2026-12-14", () => { throw new Error("stale"); }, DEC);
    expect(archived()[0].clearedDate).toBe("2026-12-14");
    expect(archived()[1].clearedDate).toBeUndefined();
    expect(cells().map((x) => x.plantId)).toEqual(["cucumber"]);
    undo!();
    expect(JSON.stringify([cells(), archived()])).toBe(before);
  });
  it("undo after a change from elsewhere restores nothing half", () => {
    let stale = false;
    const undo = clearInSeason("g", "1", 2026, [ref], "2026-12-14", () => { stale = true; }, DEC);
    useStore.setState((s) => ({ seasonArchives: s.seasonArchives.map((a) => (a.season === "2026" ? { ...a, beds: [bed("1", [])] } : a)) }));
    undo!();
    expect(stale).toBe(true);
    expect(cells().map((x) => x.plantId)).toEqual(["cucumber"]);
  });
  it("never takes next season's crop on the same ground out of the plan", () => {
    const old = [bed("1", [c("kale", 0)])];
    for (const next of [c("kale", 0, { plantedDate: "2027-04-20" }), c("kale", 0)]) {
      useStore.setState({ gardens: [garden("2027", [bed("1", [next])])], seasonArchives: [archive("2026", old)] });
      clearInSeason("g", "1", 2026, [ref], "2026-12-14", () => {}, DEC);
      expect(cells()).toEqual([next]);
      expect(useStore.getState().seasonArchives[0].beds[0].cells[0].clearedDate).toBe("2026-12-14");
    }
  });
  it("only the current season can be cleared", () => {
    const before = JSON.stringify(useStore.getState().seasonArchives);
    expect(clearInSeason("g", "1", 2025, [ref], "2026-12-14", () => {}, DEC)).toBeNull();
    expect(JSON.stringify(useStore.getState().seasonArchives)).toBe(before);
  });
  it("a planting that stands in the garden of that season is cleared there", () => {
    useStore.setState({ gardens: [garden("2026", [bed("1", [twin])])], seasonArchives: [] });
    clearInSeason("g", "1", 2026, [ref], "2026-12-14", () => {}, DEC);
    expect(cells()[0].clearedDate).toBe("2026-12-14");
  });
});
