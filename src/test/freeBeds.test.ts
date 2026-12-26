/** Free beds (docs/design/plant-counts-and-free-beds.md §4.2, §7.3): shapes per planting, room, and the storage limits in every store action. */
import { beforeEach, describe, expect, it } from "vitest";
import { create } from "zustand";
import plantsData from "@/data/plants.json";
import type { Bed, CellPlanting, Planting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { createSettingsSlice, type SettingsSlice } from "@/store/settingsSlice";
import { createGardenSlice, type GardenSlice } from "@/store/gardenSlice";
import { bedRoom, cellRects, hasRoomFor, outlinePath, plantingShapes } from "@/lib/freeBeds";
import { getGardenSowingAgenda } from "@/lib/advisor";
import { freeProjectionBytes, GRID_LIMITS } from "@/lib/plantCounts";
import { analyzeNeighbours, getPlacementHints } from "@/lib/placementValidation";
import { normalizeGardens, withPlantings } from "@/lib/plantings";
import { forecastPlanting, type ForecastCtx } from "@/lib/sufficiency";

const plants = plantsData as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

const block = (x: number, y: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)}-${y + Math.floor(i / w)}`);
const planting = (id: string, plantId: string, cells: string[], over: Partial<Planting> = {}): Planting => ({
  id, plantId, cells, status: "growing", plantedDate: "2026-04-10", plannedDate: "2026-04-10", updatedAt: "2026-04-10T10:00:00.000Z", ...over,
});
const freeBed = (plantings: Planting[], over: Partial<Bed> = {}): Bed =>
  withPlantings({ id: "b", name: "Free", x: 0, y: 0, width: 12, height: 40, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells: [], plantings: [], ...over }, plantings);

describe("plantingShapes", () => {
  it("draws a rectangular planting as one rectangle, however many cells it has", () => {
    const [garlic, tomato, ...rest] = plantingShapes(freeBed([planting("g", "garlic", block(0, 0, 12, 2)), planting("t", "tomato", block(2, 5, 6, 5))]).cells);
    expect(rest).toEqual([]);
    expect(garlic).toMatchObject({ id: "g", plantId: "garlic", rects: [{ x: 0, y: 0, w: 12, h: 2 }], cells: 24 });
    expect(tomato).toMatchObject({ id: "t", main: { x: 2, y: 5, w: 6, h: 5 }, bounds: { x: 2, y: 5, w: 6, h: 5 } });
  });

  it("two plantings of one crop side by side stay two shapes", () => {
    expect(plantingShapes(freeBed([planting("a", "carrot", block(0, 0, 3, 3)), planting("b", "carrot", block(3, 0, 3, 3))]).cells).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("an L shape and a split planting keep their cells; the label goes to the largest part", () => {
    const l = [...block(0, 0, 2, 4), ...block(2, 3, 4, 1)];
    const [shape] = plantingShapes(freeBed([planting("l", "pea", [...l, "9-9"])]).cells);
    const covered = shape.rects.flatMap((r) => block(r.x, r.y, r.w, r.h));
    expect([...covered].sort()).toEqual([...l, "9-9"].sort());
    expect(shape.main.w * shape.main.h).toBe(Math.max(...shape.rects.map((r) => r.w * r.h)));
    expect(shape.bounds).toEqual({ x: 0, y: 0, w: 10, h: 10 });
  });

  it("rows without a planting id share a shape per crop; no rows, no shapes", () => {
    const rows: CellPlanting[] = [{ cellX: 0, cellY: 0, plantId: "pea" }, { cellX: 1, cellY: 0, plantId: "pea" }];
    expect(plantingShapes(rows)).toHaveLength(1);
    expect(plantingShapes([])).toEqual([]);
  });

  it("cellRects never covers a cell twice, for scattered cells too", () => {
    const cells = Array.from({ length: 200 }, (_, i) => ({ x: (i * 7) % 13, y: (i * 11) % 17 }));
    const wanted = new Set(cells.map((c) => `${c.x}-${c.y}`));
    const covered = cellRects(cells).flatMap((r) => block(r.x, r.y, r.w, r.h));
    expect(covered).toHaveLength(wanted.size);
    expect(new Set(covered)).toEqual(wanted);
  });

  it("the outline leaves out the edges that parts share", () => {
    expect(outlinePath([{ x: 1, y: 2, w: 3, h: 4 }], 10)).toBe("M10 20h30v40h-30Z");
    // Two cells in a row given as two rectangles: 6 edges, not 8.
    expect(outlinePath([{ x: 0, y: 0, w: 1, h: 1 }, { x: 1, y: 0, w: 1, h: 1 }], 10).match(/M/g)).toHaveLength(6);
  });
});

describe("room for another crop", () => {
  const tomato = plantMap.get("tomato")!;
  const need = tomato.spacingCm * (tomato.rowSpacingCm || tomato.spacingCm);

  it("a free bed has room by area, the others by free cells", () => {
    expect(bedRoom(freeBed([planting("g", "garlic", block(0, 0, 12, 2))], { paths: ["0-39"] }))).toEqual({ freeCells: 455, freeAreaCm2: 45500 });
    const classic = { ...freeBed([]), layout: undefined, cellSizeCm: undefined };
    expect(bedRoom(classic)).toEqual({ freeCells: 480 });
    expect(hasRoomFor({ freeCells: 1 }, tomato)).toBe(true);
    expect(hasRoomFor({ freeCells: 0 }, tomato)).toBe(false);
    expect(hasRoomFor({ freeCells: 5, freeAreaCm2: need - 1 }, tomato)).toBe(false);
    expect(hasRoomFor({ freeCells: 5, freeAreaCm2: need }, tomato)).toBe(true);
    expect(hasRoomFor({}, tomato)).toBe(true);
  });

  it("the sowing agenda leaves out a free bed with only 10 cm left", () => {
    const bed = (freeAreaCm2: number) => ({ id: "b", name: "Free", environmentType: "outdoor_bed" as const, frostProtectionWeeks: 0, freeCells: 1, freeAreaCm2, plantIds: [] });
    const ids = (area: number) => getGardenSowingAgenda(plants, "2026-05-15", [bed(area)], { now: new Date(2026, 4, 25) }).now.map((r) => r.plantId);
    const all = ids(1e6);
    const little = ids(100);
    expect(all.length).toBeGreaterThan(little.length);
    for (const id of little) expect(plantMap.get(id)!.spacingCm).toBeLessThanOrEqual(10);
  });
});

describe("neighbours", () => {
  it("free beds report no cell neighbours, the same rows in a classic bed do", () => {
    const antagonist = plants.find((p) => p.antagonists.length > 0 && plantMap.has(p.antagonists[0]))!;
    const bed = freeBed([planting("a", antagonist.id, ["0-0"]), planting("b", antagonist.antagonists[0], ["1-0"])]);
    expect(analyzeNeighbours(bed, plantMap)).toEqual({ conflicts: [], companionPairs: 0 });
    expect(getPlacementHints(antagonist.id, bed, plantMap).size).toBe(0);
    expect(analyzeNeighbours({ ...bed, layout: undefined, cellSizeCm: undefined }, plantMap).conflicts).toHaveLength(1);
  });
});

describe("storage limits of free beds (§4.2)", () => {
  type Store = SettingsSlice & GardenSlice;
  const createStore = () => create<Store>()((...a) => ({ ...createSettingsSlice(...a), ...createGardenSlice(...a) }));
  let store: ReturnType<typeof createStore>;
  let gid: string;
  let bid: string;
  const bedNow = (id = bid) => store.getState().gardens.find((g) => g.id === gid)!.beds.find((b) => b.id === id)!;
  const reason = () => store.getState().freeBedNotice?.reason;

  /** Note length that brings a full 40 × 50 bed just below (or over) the budget of one bed. */
  const noteFor = (bytes: number) => {
    const empty = freeProjectionBytes(freeBed([planting("p", "carrot", block(0, 0, 40, 50), { notes: "" })], { width: 40, height: 50 }));
    return "n".repeat(Math.floor((bytes - empty) / 2000) - 12);
  };

  beforeEach(() => {
    store = createStore();
    gid = store.getState().addGarden("G");
    bid = store.getState().addBed(gid, { name: "B", x: 0, y: 0, width: 40, height: 50, environmentType: "outdoor_bed", layout: "free", cellSizeCm: 10 })!;
    store.getState().setBedPlantings(gid, bid, [planting("p", "carrot", block(0, 0, 40, 50))]);
    expect(store.getState().freeBedNotice).toBeNull();
    expect(bedNow().cells).toHaveLength(2000);
  });

  it("refuses a note that would cross the budget, changes nothing and says so", () => {
    const before = store.getState().gardens;
    const over = "n".repeat(noteFor(GRID_LIMITS.freeBedBytes).length + 60);
    store.getState().updatePlanting(gid, bid, "p", { notes: over });
    expect(store.getState().gardens).toBe(before);
    expect(reason()).toBe("budget");
    store.getState().updatePlanting(gid, bid, "p", { notes: "short" });
    expect(bedNow().plantings[0].notes).toBe("short");
  });

  it("every refusal is a new notice, so the same message can be shown twice", () => {
    const over = "n".repeat(noteFor(GRID_LIMITS.freeBedBytes).length + 60);
    store.getState().updatePlanting(gid, bid, "p", { notes: over });
    const first = store.getState().freeBedNotice;
    store.getState().updatePlanting(gid, bid, "p", { notes: over });
    expect(store.getState().freeBedNotice).not.toBe(first);
  });

  it("undo is written over the budget and flagged; clearing always works", () => {
    const over = "n".repeat(noteFor(GRID_LIMITS.freeBedBytes).length + 60);
    store.getState().setBedPlantings(gid, bid, [planting("p", "carrot", block(0, 0, 40, 50), { notes: over })]);
    expect(bedNow().plantings[0].notes).toBe(over);
    expect(reason()).toBe("budgetOver");
    store.getState().clearPlanting(gid, bid, "p", "2026-06-01");
    expect(bedNow().cells).toEqual([]);
  });

  it("refuses growing the bed past its cell cap, keeps smaller sizes and other fields possible", () => {
    store.getState().updateBed(gid, bid, { height: 51 });
    expect(bedNow().height).toBe(50);
    expect(reason()).toBe("tooLarge");
    store.getState().updateBed(gid, bid, { name: "New", height: 40 });
    expect(bedNow()).toMatchObject({ name: "New", height: 40 });
  });

  it("copies: refused when all free beds together would cross their budget", () => {
    // Room for the longer ids of the copies.
    store.getState().setBedPlantings(gid, bid, [planting("p", "carrot", block(0, 0, 40, 38))]);
    let copies = 0;
    while (copies < 10 && store.getState().duplicateBed(gid, bid)) copies++;
    expect(copies).toBeGreaterThan(1);
    expect(copies).toBeLessThan(6);
    expect(reason()).toBe("budget");
    const { gardens, activeGardenId } = store.getState();
    expect(store.getState().duplicateGarden(gid).refused).toBe(true);
    expect(store.getState().gardens).toBe(gardens);
    expect(store.getState().activeGardenId).toBe(activeGardenId);
  });

  it("classic beds are never limited", () => {
    const id = store.getState().addBed(gid, { name: "C", x: 0, y: 1, width: 60, height: 60, environmentType: "outdoor_bed" })!;
    store.getState().setBedPlantings(gid, id, [planting("c", "carrot", block(0, 0, 60, 60), { notes: "n".repeat(400) })]);
    expect(store.getState().duplicateBed(gid, id)).toBe(true);
    expect(store.getState().freeBedNotice).toBeNull();
  });
});

describe("size and speed (§9)", () => {
  /** Six full free beds of 1.2 × 5 m, ten seasons of 14 plantings a year, umlauts in notes. */
  const heavy = () => Array.from({ length: 6 }, (_, b) => {
    const plantings: Planting[] = [];
    for (let year = 2017; year <= 2026; year++) {
      for (let i = 0; i < 14; i++) {
        const cells = block(0, Math.floor(i * 3.5), 12, 3);
        plantings.push(planting(`pl-${b}aaaaaaa-bbbb-4ccc-addd-${year}${String(i).padStart(8, "0")}`, i % 2 ? "carrot" : "onion", cells, {
          plannedDate: `${year}-04-10`, plantedDate: `${year}-04-10`, notes: i === 0 ? "Gießen früh, Möhren dünnen" : undefined,
          ...(year < 2026 && { status: "cleared" as const, clearedDate: `${year}-09-10` }),
          count: { plants: 24, cells: 36, plantId: i % 2 ? "carrot" : "onion" },
        }));
      }
    }
    return freeBed(plantings, { id: `b${b}`, height: 50 });
  });

  it("six free beds after ten years stay below 1.75 MB (UTF-8)", () => {
    const garden = { id: "g", name: "Hof", season: "2026", beds: heavy(), createdAt: "2017-01-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z" };
    const { gardens } = normalizeGardens([garden], []);
    expect(new TextEncoder().encode(JSON.stringify(gardens)).length).toBeLessThan(1.75 * 1024 * 1024);
  });

  it("shapes and the forecast of a full bed take well below 50 ms", () => {
    const bed = heavy()[0];
    const ctx: ForecastCtx = { lastFrostDate: "2026-05-15", today: new Date(2026, 5, 1), plantMap, locationLat: null, gardenCreatedAt: "2017-01-01", gridCellSizeCm: 30 };
    const best = Math.min(...[0, 1, 2, 3, 4].map(() => {
      const t0 = performance.now();
      plantingShapes(bed.cells);
      for (const p of bed.plantings) if (p.status === "growing") forecastPlanting(p, bed, ctx);
      return performance.now() - t0;
    }));
    expect(best).toBeLessThan(50);
  });
});
