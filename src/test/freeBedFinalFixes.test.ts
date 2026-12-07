import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { rectIntersection, type ClientRect, type CollisionDetection } from "@dnd-kit/core";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, Garden } from "@/types/garden";
import { getHarvestReady } from "@/lib/season";
import { getPlacementHints } from "@/lib/placementValidation";
import { decodeGardenFromUrl, importTemplateToStore, importedBedFields } from "@/lib/sharing";
import { plannerCollision } from "@/lib/dndCollision";
import { parseCellKey } from "@/lib/blocks";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
const base = { id: "g", season: "2026", createdAt: "x", updatedAt: "x" };

describe("harvest ready: free plantings without a single plant", () => {
  it("skips a row that holds 0 plants", () => {
    // Cabbage every 50 cm: a 30 cm row holds no station.
    const bed: Bed = {
      id: "f", name: "Frei", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "cabbage", kind: "row", spanX: 6, spanY: 3, rowDir: "length", plantedDate: "2026-05-01" }],
    };
    const items = getHarvestReady([{ ...base, name: "G", beds: [bed] }], plantMap, new Date(2026, 8, 1), "2026-04-30", 30);
    expect(items).toEqual([]);
  });
});

describe("placement hints while moving a planting", () => {
  // The moving row is 120 cm long; strawberry (antagonist) sits at the south edge. Only the real length reaches it.
  const bed: Bed = {
    id: "f", name: "Frei", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
    cells: [{ cellX: 7, cellY: 24, plantId: "strawberry", kind: "single", spanX: 3, spanY: 1 }],
  };
  const moving = { cellX: 0, cellY: 0, plantId: "cabbage", kind: "row" as const, rowDir: "length" as const, spanX: 6, spanY: 12 };
  it("uses the moving planting's own length, not a default row", () => {
    expect(getPlacementHints("cabbage", bed, plantMap).get("3-10")).toBeUndefined();
    expect(getPlacementHints("cabbage", bed, plantMap, moving).get("3-10")).toBe("bad");
  });
  it("a tap where the moving planting does not fit gets no hint", () => {
    expect(getPlacementHints("cabbage", bed, plantMap, moving).has("3-20")).toBe(false);
  });
});

describe("share links: fields are clamped", () => {
  const encode = (obj: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
  function importLink(template: unknown) {
    const t = decodeGardenFromUrl(encode(template))!;
    const gardens: Garden[] = [];
    importTemplateToStore(
      t,
      () => { gardens.push({ ...base, id: "n", name: "x", beds: [] }); return "n"; },
      (_g, bed) => { gardens[0].beds.push({ ...bed, id: `nb${gardens[0].beds.length}`, cells: [] } as Bed); },
      (_g, bedId, cell) => { gardens[0].beds.find((b) => b.id === bedId)!.cells.push(cell); },
      () => ({ gardens }),
    );
    return gardens[0].beds[0];
  }

  it("a huge span is clamped to twice the bed, a broken row direction, kind and cell size are dropped", () => {
    const bed = importLink({
      v: 1, name: "Evil", beds: [{
        name: "F", w: 12, h: 25, env: "outdoor_bed", layout: "free", cellSizeCm: 1e9,
        cells: [[2, 3, "onion", { k: "diagonal", sx: 1e12, sy: -4, rd: "diagonal", ps: 1e6, ss: -1, sr: "x" }]],
      }],
    });
    expect(bed.cellSizeCm).toBe(100);
    expect(bed.cells[0]).toEqual({ cellX: 2, cellY: 3, plantId: "onion", spanX: 24, spanY: 1, perStation: 20, stationSpacingCm: 1 });
  });

  it("positions are clamped to [-size, size - 1] in a free bed, [0, size - 1] in a grid bed", () => {
    const free = importLink({ v: 1, name: "F", beds: [{ name: "F", w: 12, h: 25, env: "outdoor_bed", layout: "free", cellSizeCm: 10, cells: [[-999, 999, "onion", { k: "row" }], [-3, -30, "onion", { k: "single" }]] }] });
    expect(free.cells.map((c) => [c.cellX, c.cellY])).toEqual([[-12, 24], [-3, -25]]);
    const grid = importLink({ v: 1, name: "G", beds: [{ name: "G", w: 4, h: 8, env: "outdoor_bed", cells: [[-1, 99, "tomato"]] }] });
    expect(grid.cells.map((c) => [c.cellX, c.cellY])).toEqual([[0, 7]]);
  });

  it("a grid bed's spans stay clamped to the bed", () => {
    const grid = importLink({ v: 1, name: "G", beds: [{ name: "G", w: 4, h: 8, env: "outdoor_bed", cells: [[1, 1, "tomato", { sx: 50, sy: 50 }]] }] });
    expect(grid.cells[0]).toMatchObject({ spanX: 3, spanY: 7 });
  });

  it("fractional spans become whole cells; good links stay as they are", () => {
    const bed = importLink({
      v: 1, name: "Ok", beds: [{
        name: "F", w: 12, h: 25, env: "outdoor_bed", layout: "free", cellSizeCm: 10,
        cells: [[0, 0, "onion", { k: "row", sx: 2.6, sy: 10, rd: "width", ps: 5, ss: 30, sr: 30 }]],
      }],
    });
    expect(bed.cellSizeCm).toBe(10);
    expect(bed.cells[0]).toEqual({ cellX: 0, cellY: 0, plantId: "onion", kind: "row", spanX: 3, spanY: 10, rowDir: "width", perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 });
  });

  it("importedBedFields keeps a sane cell size and an unknown layout out", () => {
    expect(importedBedFields({ layout: "free", cellSizeCm: 0 })).toEqual({ layout: "free" });
    expect(importedBedFields({ layout: "free", cellSizeCm: 12.4 })).toEqual({ layout: "free", cellSizeCm: 12 });
    expect(importedBedFields({ layout: "weird" as "free", cellSizeCm: 10 })).toEqual({ cellSizeCm: 10 });
  });
});

describe("palette drops: collision", () => {
  const rect = (left: number, top: number, size: number): ClientRect => ({ left, top, width: size, height: size, right: left + size, bottom: top + size });
  // Two 20 px cells side by side; the 48 px tile overlaps the right one most, the pointer is over the left one.
  const containers = [
    { id: "cell-b-0-0", key: "a", data: { current: { bedId: "b", x: 0, y: 0 } }, disabled: false, node: { current: null }, rect: { current: rect(0, 0, 20) } },
    { id: "cell-b-1-0", key: "b", data: { current: { bedId: "b", x: 1, y: 0 } }, disabled: false, node: { current: null }, rect: { current: rect(20, 0, 20) } },
  ];
  const args = (kind?: string) => ({
    active: { id: "palette-onion", data: { current: { plantId: "onion", kind } }, rect: { current: { initial: null, translated: null } } },
    collisionRect: rect(12, -10, 48),
    droppableRects: new Map(containers.map((c) => [c.id, c.rect.current])),
    droppableContainers: containers,
    pointerCoordinates: { x: 5, y: 5 },
  }) as unknown as Parameters<CollisionDetection>[0];
  const ids = (detect: CollisionDetection, a: Parameters<CollisionDetection>[0]) => detect(a).map((c) => c.id);

  it("grid beds keep dnd-kit's default (rect intersection) exactly", () => {
    expect(ids(plannerCollision(false), args())).toEqual(ids(rectIntersection, args()));
    expect(ids(plannerCollision(false), args())[0]).toBe("cell-b-1-0");
  });

  it("a palette drag over a free bed takes the cell under the pointer", () => {
    expect(ids(plannerCollision(true), args())[0]).toBe("cell-b-0-0");
  });

  it("falls back to rect intersection when the pointer is over no cell", () => {
    const a = { ...args(), pointerCoordinates: { x: 500, y: 500 } } as Parameters<CollisionDetection>[0];
    expect(ids(plannerCollision(true), a)).toEqual(ids(rectIntersection, a));
  });

  it("moving a planting (kind 'cell') keeps rect intersection, also in a free bed", () => {
    expect(ids(plannerCollision(true), args("cell"))).toEqual(ids(rectIntersection, args("cell")));
  });
});

describe("review fix 1: planting keys with negative cells", () => {
  it("parses 'x-y' and 'x-y-stamp' with negative x or y", () => {
    expect(parseCellKey("3-4")).toEqual({ x: 3, y: 4 });
    expect(parseCellKey("-1-3")).toEqual({ x: -1, y: 3 });
    expect(parseCellKey("2--1")).toEqual({ x: 2, y: -1 });
    expect(parseCellKey("-2--1-1765000000000")).toEqual({ x: -2, y: -1 });
    expect(parseCellKey("x")).toBeNull();
  });
});

describe("review fix 6: the move hint speaks of plantings, not blocks", () => {
  const moveNoFit = (l: string) =>
    (JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) as { planner: Record<string, string> }).planner.moveNoFit;
  it.each([
    ["de", "Die Pflanzung passt hier nicht hin (Beetrand, andere Pflanzung oder Weg)."],
    ["en", "The planting does not fit here (bed edge, another planting or a path)."],
    ["es", "La plantación no cabe aquí (borde del bancal, otra plantación o un camino)."],
    ["fr", "La plantation ne tient pas ici (bord de la planche, autre plantation ou allée)."],
  ])("%s", (l, text) => {
    expect(moveNoFit(l)).toBe(text);
    expect(moveNoFit(l)).not.toMatch(/block|bloque|bloc/i);
  });
});
