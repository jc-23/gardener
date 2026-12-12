import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, SeasonArchive } from "@/types/garden";
import { bedPauseHits, pauseHitAt, plantingRectCm } from "@/lib/familyPause";
import { newMilpaGroup } from "@/lib/plantGroup";

const plantMap = new Map((plantsData as Plant[]).map((p) => [p.id, p]));
const garden = { id: "g", season: "2027" };

/** A free bed of 10-cm cells, 120 × 300 cm. */
function freeBed(cells: CellPlanting[], width = 12, height = 30): Bed {
  return { id: "beet-7", name: "Beet 7", x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, cells, environmentType: "outdoor_bed" };
}
const block = (plantId: string, x: number, y: number, w: number, h: number) =>
  ({ plantId, cellX: x, cellY: y, spanX: w, spanY: h, kind: "single" }) as CellPlanting;
function archive(season: string, beds: Bed[], archivedAt = `${Number(season) + 1}-01-02T10:00:00Z`): SeasonArchive {
  return { season, gardenId: "g", gardenName: "Garten", beds, archivedAt };
}
const cm = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const hit = (bed: Bed, rect: ReturnType<typeof cm>, plantId: string, archives: SeasonArchive[]) =>
  pauseHitAt(bed, rect, plantId, garden, archives, plantMap, 30);

describe("pauseHitAt", () => {
  const kale2026 = archive("2026", [freeBed([block("kale", 0, 0, 12, 10)])]); // 0–100 cm from the top

  it("kale on top last year: the bottom is free for brassicas", () => {
    expect(hit(freeBed([]), cm(0, 150, 120, 100), "cabbage", [kale2026])).toBeNull();
  });

  it("kale on the same spot: break until 2030", () => {
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "cabbage", [kale2026])).toEqual({ family: "brassicaceae", year: 2026, until: 2030, plantIds: ["kale"] });
  });

  it("10 % overlap warns, less does not", () => {
    // new planting 0–120 × 90–190: overlap 0–120 × 90–100 = 10 %
    expect(hit(freeBed([]), cm(0, 90, 120, 100), "cabbage", [kale2026])).not.toBeNull();
    // 0–120 × 90–200: the same 10 cm strip is 9 % of a longer planting
    expect(hit(freeBed([]), cm(0, 90, 120, 110), "cabbage", [kale2026])).toBeNull();
  });

  it("older archives within the break count, the newest hit is named", () => {
    const kale2024 = archive("2024", [freeBed([block("kale", 0, 0, 12, 10)])]);
    const empty = (s: string) => archive(s, [freeBed([])]);
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "broccoli", [kale2024, empty("2025"), empty("2026")])).toMatchObject({ year: 2024, until: 2028 });
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "broccoli", [kale2024, kale2026])).toMatchObject({ year: 2026 });
  });

  it("outside the break nothing warns", () => {
    const kale2023 = archive("2023", [freeBed([block("kale", 0, 0, 12, 10)])]);
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "cabbage", [kale2023])).toBeNull();
  });

  it("companion flowers, perennials and plants without a break do not count", () => {
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "lettuce", [archive("2026", [freeBed([block("marigold", 0, 0, 12, 10)])])])).toBeNull();
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "rhubarb", [archive("2026", [freeBed([block("rhubarb", 0, 0, 12, 10)])])])).toBeNull();
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "corn", [archive("2026", [freeBed([block("corn", 0, 0, 12, 10)])])])).toBeNull();
  });

  it("tomato after potato warns for two years (nightshades)", () => {
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "tomato", [archive("2026", [freeBed([block("potato", 0, 0, 12, 10)])])])).toMatchObject({ family: "solanaceae", until: 2028 });
  });

  it("an archived grid bed (30-cm cells) compares in cm", () => {
    const grid: Bed = { id: "beet-7", name: "Beet 7", x: 0, y: 0, width: 4, height: 8, cells: [{ plantId: "kale", cellX: 1, cellY: 0 } as CellPlanting], environmentType: "outdoor_bed" };
    const a = [archive("2026", [grid])];
    expect(hit(freeBed([]), cm(30, 0, 30, 30), "cabbage", a)).not.toBeNull();
    expect(hit(freeBed([]), cm(0, 0, 30, 30), "cabbage", a)).toBeNull();
  });

  it("an archived planting beyond today's smaller bed counts only inside", () => {
    const wide = archive("2026", [freeBed([block("kale", 12, 0, 6, 10)], 18)]); // 120–180 cm
    expect(() => hit(freeBed([], 14), cm(120, 0, 20, 100), "cabbage", [wide])).not.toThrow();
    expect(hit(freeBed([], 14), cm(120, 0, 20, 100), "cabbage", [wide])).not.toBeNull();
    expect(hit(freeBed([], 12), cm(100, 0, 20, 100), "cabbage", [wide])).toBeNull();
  });

  it("two archives of a year: the newer counts", () => {
    const older = archive("2026", [freeBed([block("kale", 0, 0, 12, 10)])], "2026-12-11T20:00:00Z");
    const newer = archive("2026", [freeBed([])], "2026-12-12T08:00:00Z");
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "cabbage", [older, newer])).toBeNull();
  });

  it("overlapping archived plantings are not counted twice", () => {
    // two 5 % strips on the same ground stay 5 %
    const a = archive("2026", [freeBed([block("kale", 0, 0, 6, 1), block("radish", 0, 0, 6, 1)])]);
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "cabbage", [a])).toBeNull();
  });
});

describe("bedPauseHits and plantingRectCm", () => {
  it("finds the plantings of today's bed that break the pause", () => {
    const cabbage = block("cabbage", 0, 0, 12, 10);
    const carrot = block("carrot", 0, 15, 12, 10);
    const hits = bedPauseHits(freeBed([cabbage, carrot]), garden, [archive("2026", [freeBed([block("kale", 0, 0, 12, 10)])])], plantMap, 30);
    expect(hits.get(cabbage)?.year).toBe(2026);
    expect(hits.has(carrot)).toBe(false);
    expect(plantingRectCm(carrot, freeBed([]), 30)).toEqual({ x: 0, y: 150, w: 120, h: 100 });
  });
});

describe("review fixes", () => {
  it("a planting carried over the winter (garlic) does not warn against itself", () => {
    const garlic = { ...block("garlic", 0, 0, 12, 10), plantedDate: "2026-10-10" } as CellPlanting;
    const today = freeBed([garlic]);
    expect(bedPauseHits(today, garden, [archive("2026", [freeBed([garlic])])], plantMap, 30).size).toBe(0);
    // Last year's onions further down (not carried over) still count for a new onion there.
    const onion2026 = { ...block("onion", 0, 12, 12, 10), plantedDate: "2026-04-01" } as CellPlanting;
    const onion = { ...block("onion", 0, 12, 12, 10), plantedDate: "2027-04-01" } as CellPlanting;
    const hits = bedPauseHits(freeBed([garlic, onion]), garden, [archive("2026", [freeBed([garlic, onion2026])])], plantMap, 30);
    expect(hits.get(onion)?.year).toBe(2026);
    expect(hits.has(garlic)).toBe(false);
  });

  it("a garden without a season does not throw", () => {
    const g = { id: "g" } as unknown as { id: string; season: string };
    expect(pauseHitAt(freeBed([]), cm(0, 0, 120, 100), "kale", g, [], plantMap, 30)).toBeNull();
  });
});

describe("plant groups count as their crops (Milpa)", () => {
  const milpa = (plantedDate: string) =>
    ({ cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 30, group: newMilpaGroup(), plantedDate }) as CellPlanting;

  it("beans after last year's Milpa warn", () => {
    const got = hit(freeBed([]), cm(0, 0, 120, 100), "bean", [archive("2026", [freeBed([milpa("2026-05-04")])])]);
    expect(got).toMatchObject({ family: "fabaceae", year: 2026 });
  });

  it("a Milpa where beans stood last year warns with the crop that clashes", () => {
    const today = freeBed([milpa("2027-05-18")]);
    const hits = [...bedPauseHits(today, garden, [archive("2026", [freeBed([block("bean", 0, 0, 12, 30)])])], plantMap, 30)];
    expect(hits).toHaveLength(1);
    expect(hits[0][0]).toBe(today.cells[0]);
    expect(hits[0][1]).toMatchObject({ family: "fabaceae", year: 2026, crop: "bean" });
  });

  it("a Milpa standing into the new year is not its own predecessor", () => {
    const m = milpa("2026-05-04");
    expect(bedPauseHits(freeBed([m]), garden, [archive("2026", [freeBed([{ ...m }])])], plantMap, 30).size).toBe(0);
  });
});
