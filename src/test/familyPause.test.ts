import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, SeasonArchive } from "@/types/garden";
import { bedPauseFor, bedPauseHits, pauseAreas, pauseHitAt, plantingRectCm } from "@/lib/familyPause";
import { newMilpaGroup } from "@/lib/plantGroup";
import { standsSinceEarlierYear } from "@/lib/rotationYear";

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

  it("kale on top last year: brassicas wait in the whole bed (clubroot)", () => {
    expect(hit(freeBed([]), cm(0, 150, 120, 100), "cabbage", [kale2026])).toEqual({ family: "brassicaceae", year: 2026, until: 2030, plantIds: ["kale"] });
  });

  it("a tiny brassica corner anywhere in the bed is enough (no 10 % rule for a whole-bed break)", () => {
    const corner = archive("2026", [freeBed([block("cabbage", 11, 29, 1, 1)])]);
    expect(hit(freeBed([]), cm(0, 0, 40, 40), "kale", [corner])).toMatchObject({ until: 2030 });
  });

  it("peas wait four years in the whole bed after legumes", () => {
    const beans = archive("2026", [freeBed([block("bean", 0, 0, 12, 5)])]);
    expect(hit(freeBed([]), cm(0, 200, 120, 100), "pea", [beans])).toMatchObject({ family: "fabaceae", year: 2026, until: 2030 });
    // Beans themselves keep the area rule (break 2): the bottom is free.
    expect(hit(freeBed([]), cm(0, 200, 120, 100), "bean", [beans])).toBeNull();
  });

  it("other families keep the area rule: potatoes on top, tomatoes at the bottom are fine", () => {
    const potato = archive("2026", [freeBed([block("potato", 0, 0, 12, 10)])]);
    expect(hit(freeBed([]), cm(0, 150, 120, 100), "tomato", [potato])).toBeNull();
  });

  it("kale on the same spot: break until 2030", () => {
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "cabbage", [kale2026])).toEqual({ family: "brassicaceae", year: 2026, until: 2030, plantIds: ["kale"] });
  });

  it("10 % overlap warns, less does not (area rule)", () => {
    const potato2026 = archive("2026", [freeBed([block("potato", 0, 0, 12, 10)])]);
    // new planting 0–120 × 90–190: overlap 0–120 × 90–100 = 10 %
    expect(hit(freeBed([]), cm(0, 90, 120, 100), "tomato", [potato2026])).not.toBeNull();
    // 0–120 × 90–200: the same 10 cm strip is 9 % of a longer planting
    expect(hit(freeBed([]), cm(0, 90, 120, 110), "tomato", [potato2026])).toBeNull();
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
    const grid: Bed = { id: "beet-7", name: "Beet 7", x: 0, y: 0, width: 4, height: 8, cells: [{ plantId: "potato", cellX: 1, cellY: 0 } as CellPlanting], environmentType: "outdoor_bed" };
    const a = [archive("2026", [grid])];
    expect(hit(freeBed([]), cm(30, 0, 30, 30), "tomato", a)).not.toBeNull();
    expect(hit(freeBed([]), cm(0, 0, 30, 30), "tomato", a)).toBeNull();
  });

  it("an archived planting beyond today's smaller bed counts only inside", () => {
    const wide = archive("2026", [freeBed([block("potato", 12, 0, 6, 10)], 18)]); // 120–180 cm
    expect(() => hit(freeBed([], 14), cm(120, 0, 20, 100), "tomato", [wide])).not.toThrow();
    expect(hit(freeBed([], 14), cm(120, 0, 20, 100), "tomato", [wide])).not.toBeNull();
    expect(hit(freeBed([], 12), cm(100, 0, 20, 100), "tomato", [wide])).toBeNull();
    // A whole-bed break also counts only what lies inside today's bed.
    expect(hit(freeBed([], 12), cm(0, 0, 20, 100), "cabbage", [archive("2026", [freeBed([block("kale", 12, 0, 6, 10)], 18)])])).toBeNull();
  });

  it("two archives of a year: the newer counts", () => {
    const older = archive("2026", [freeBed([block("kale", 0, 0, 12, 10)])], "2026-12-11T20:00:00Z");
    const newer = archive("2026", [freeBed([])], "2026-12-12T08:00:00Z");
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "cabbage", [older, newer])).toBeNull();
  });

  it("overlapping archived plantings are not counted twice", () => {
    // two 5 % strips on the same ground stay 5 %
    const a = archive("2026", [freeBed([block("potato", 0, 0, 6, 1), block("pepper", 0, 0, 6, 1)])]);
    expect(hit(freeBed([]), cm(0, 0, 120, 100), "tomato", [a])).toBeNull();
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

describe("plantings standing since an earlier year", () => {
  it("palm kale planted 2026 is not warned in 2027 although kale stood in the bed in 2026; new kale is", () => {
    const palm = { ...block("palm_kale", 0, 0, 7, 5), plantedDate: "2026-05-30" } as CellPlanting;
    const fresh = { ...block("kale", 0, 15, 4, 4), plantedDate: "2027-04-01" } as CellPlanting;
    const before = archive("2026", [freeBed([palm, block("kale", 4, 7, 4, 4)])]);
    const hits = bedPauseHits(freeBed([palm, fresh]), garden, [before], plantMap, 30);
    expect(hits.has(palm)).toBe(false);
    expect(hits.has(fresh)).toBe(true);
    expect(standsSinceEarlierYear(palm, garden)).toBe(true);
    expect(standsSinceEarlierYear(fresh, garden)).toBe(false);
  });
});

describe("garlic planted in autumn for the coming season", () => {
  const garlic = { ...block("garlic", 0, 0, 12, 10), plantedDate: "2026-10-10" } as CellPlanting;
  const onion = { ...block("onion", 0, 0, 12, 10), plantedDate: "2026-04-01", clearedDate: "2026-08-20" } as CellPlanting;

  it("warns on last season's onion ground, with a date as without one", () => {
    const before = archive("2026", [freeBed([onion, garlic])]);
    const undated = { ...garlic, plantedDate: undefined } as CellPlanting;
    expect(bedPauseHits(freeBed([undated]), garden, [archive("2026", [freeBed([onion])])], plantMap, 30).get(undated)?.year).toBe(2026);
    expect(bedPauseHits(freeBed([garlic]), garden, [before], plantMap, 30).get(garlic)).toMatchObject({ year: 2026, plantIds: ["onion"] });
    expect(standsSinceEarlierYear(garlic, garden)).toBe(false);
    expect(standsSinceEarlierYear(garlic, { season: "2028" })).toBe(true);
  });

  it("its date corrected after archiving, or moved: still not its own predecessor", () => {
    const before = archive("2026", [freeBed([garlic])]);
    for (const now of [{ ...garlic, plantedDate: "2026-10-18" }, { ...garlic, cellY: 15 }]) {
      expect(bedPauseHits(freeBed([now]), garden, [before], plantMap, 30).size).toBe(0);
    }
  });

  it("the same crop a year later on the same ground is a new planting", () => {
    const again = { ...garlic, plantedDate: "2027-10-10" } as CellPlanting;
    expect(bedPauseHits(freeBed([again]), { id: "g", season: "2028" }, [archive("2027", [freeBed([garlic])])], plantMap, 30).get(again)?.year).toBe(2027);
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

describe("whole bed and areas, for the palette and the placing preview", () => {
  const potato = archive("2026", [freeBed([block("potato", 0, 0, 12, 10)])]); // a third of 120 × 300
  const kale = archive("2026", [freeBed([block("kale", 0, 0, 2, 2)])]);

  it("bedPauseFor: a whole-bed break hits on any trace, the area rule on 10 % of the bed", () => {
    expect(bedPauseFor(freeBed([]), "cabbage", garden, [kale], plantMap, 30)).toMatchObject({ until: 2030 });
    expect(bedPauseFor(freeBed([]), "tomato", garden, [potato], plantMap, 30)).toMatchObject({ until: 2028 });
    const strip = archive("2026", [freeBed([block("potato", 0, 0, 12, 2)])]); // 7 % of the bed
    expect(bedPauseFor(freeBed([]), "tomato", garden, [strip], plantMap, 30)).toBeNull();
    expect(bedPauseFor(freeBed([]), "carrot", garden, [potato], plantMap, 30)).toBeNull();
  });

  it("pauseAreas: whole bed for brassicas, the archived ground for the rest", () => {
    expect(pauseAreas(freeBed([]), "cabbage", garden, [kale], plantMap, 30)).toEqual({ wholeBed: expect.objectContaining({ until: 2030 }), rects: [] });
    expect(pauseAreas(freeBed([]), "tomato", garden, [potato], plantMap, 30)).toEqual({ wholeBed: null, rects: [{ x: 0, y: 0, w: 120, h: 100 }] });
    expect(pauseAreas(freeBed([]), "carrot", garden, [potato], plantMap, 30)).toEqual({ wholeBed: null, rects: [] });
  });
});
