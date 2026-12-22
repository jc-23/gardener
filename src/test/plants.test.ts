import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { readFileSync } from "node:fs";
import { plantFamilyMap } from "@/data/plantFamilies";
import { hasPlantSvg } from "@/components/ui/PlantIcon";
import { needsNewStock, propagation } from "@/lib/seedViability";
import { fixedInBed, staysOverWinter } from "@/lib/standing";
import { endsAtFrost, isContinuousCropper } from "@/lib/season";

const plants = plantsData as Plant[];

describe("Plant database", () => {
  it("should have at least 30 plants", () => {
    expect(plants.length).toBeGreaterThanOrEqual(30);
  });

  it("every plant should have a unique id", () => {
    const ids = plants.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every plant should have valid category", () => {
    const valid = ["vegetable", "fruit", "berry", "herb", "flower"];
    for (const p of plants) {
      expect(valid).toContain(p.category);
    }
  });

  it("every plant should have valid sun requirement", () => {
    const valid = ["full", "partial", "shade"];
    for (const p of plants) {
      expect(valid).toContain(p.sunRequirement);
    }
  });

  it("every plant should have valid water need", () => {
    const valid = ["low", "medium", "high"];
    for (const p of plants) {
      expect(valid).toContain(p.waterNeed);
    }
  });

  it("companion and antagonist references should be valid plant ids", () => {
    const ids = new Set(plants.map((p) => p.id));
    for (const p of plants) {
      for (const c of p.companions) {
        expect(ids.has(c), `${p.id} companion "${c}" not found`).toBe(true);
      }
      for (const a of p.antagonists) {
        expect(ids.has(a), `${p.id} antagonist "${a}" not found`).toBe(true);
      }
    }
  });

  it("harvest days should be positive and max >= min", () => {
    for (const p of plants) {
      expect(p.harvestDaysMin).toBeGreaterThan(0);
      expect(p.harvestDaysMax).toBeGreaterThanOrEqual(p.harvestDaysMin);
    }
  });

  it("spacing should be positive", () => {
    for (const p of plants) {
      expect(p.spacingCm).toBeGreaterThan(0);
      expect(p.rowSpacingCm).toBeGreaterThan(0);
    }
  });
});

describe("new catalogue plants", () => {
  const families: Record<string, string> = { chamomile: "asteraceae", annual_mallow: "malvaceae", mauritanian_mallow: "malvaceae", land_cress: "brassicaceae", herb_fennel: "apiaceae", garden_cress: "brassicaceae", sage: "lamiaceae", clary_sage: "lamiaceae", asian_greens: "brassicaceae", borage: "boraginaceae", nettle: "urticaceae", california_poppy: "papaveraceae", cornflower: "asteraceae", rhubarb: "polygonaceae", melon: "cucurbitaceae", marigold: "asteraceae", calendula: "asteraceae", palm_kale: "brassicaceae", leaf_lettuce: "asteraceae" };
  const added = ["chamomile", "annual_mallow", "mauritanian_mallow", "land_cress", "herb_fennel", "garden_cress", "sage",
    "clary_sage", "asian_greens", "borage", "nettle", "california_poppy", "cornflower", "rhubarb", "melon", "marigold",
    "calendula", "palm_kale", "leaf_lettuce"];
  const byId = new Map(plants.map((p) => [p.id, p]));
  const locales = Object.fromEntries((["de", "en", "fr", "es"] as const).map((l) => [l, JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8"))]));

  it("all 19 exist with their family and texts in four languages", () => {
    for (const id of added) {
      expect(byId.has(id), id).toBe(true);
      expect(plantFamilyMap[id], id).toBe(families[id]);
      for (const [lang, t] of Object.entries(locales)) {
        expect(t.plants.catalog[id]?.name, `${id} ${lang}`).toBeTruthy();
        expect(t.plants.catalog[id]?.description, `${id} ${lang}`).toBeTruthy();
      }
    }
  });

  it("takes the approved values (sample)", () => {
    expect(byId.get("rhubarb")).toMatchObject({ transplantWeeks: -4, harvestDaysMin: 365, harvestDaysMax: 430, spacingCm: 100, rowSpacingCm: 100 });
    expect(byId.get("melon")).toMatchObject({ sowIndoorsWeeks: -6, transplantWeeks: 2, spacingCm: 100, rowSpacingCm: 150 });
    expect(byId.get("leaf_lettuce")).toMatchObject({ sowIndoorsWeeks: -8, sowOutdoorsWeeks: -4, transplantWeeks: -3, spacingCm: 20, rowSpacingCm: 25 });
    expect(byId.get("clary_sage")).toMatchObject({ sowIndoorsWeeks: -8, sowOutdoorsWeeks: -3, transplantWeeks: 0 });
    expect(byId.get("land_cress")?.sowOutdoorsWeeks).toBe(-8);
  });

  it("mint is peppermint: planted only, no seed saving", () => {
    const mint = byId.get("mint")!;
    expect(mint).toMatchObject({ sowIndoorsWeeks: null, sowOutdoorsWeeks: null });
    expect(mint.seedSaving).toBeUndefined();
    expect(locales.de.plants.catalog.mint.name).toBe("Pfefferminze");
    expect(locales.en.plants.catalog.mint.name).toBe("Peppermint");
  });
});

describe("catalogue icons", () => {
  it("every catalogue plant has an SVG icon", () => {
    expect(plants.filter((p) => !hasPlantSvg(p.id)).map((p) => p.id)).toEqual([]);
  });
});

describe("sowing and planting depth", () => {
  const byId = new Map(plants.map((p) => [p.id, p]));

  it("has the approved catalogue values", () => {
    expect(byId.get("onion")).toMatchObject({ sowDepthCm: 1, plantDepthCm: 2 });
    expect(byId.get("lettuce")?.sowDepthCm).toBe(0);
    expect(byId.get("potato")?.sowDepthCm).toBeUndefined();
    expect(byId.get("potato")?.plantDepthCm).toBe(10);
    expect(byId.get("asparagus")?.plantDepthCm).toBe(20);
  });

  it("depths are steps of 0.5 cm up to 50", () => {
    for (const p of plants) {
      for (const d of [p.sowDepthCm, p.plantDepthCm]) {
        if (d === undefined || d === null) continue;
        expect(d * 2).toBe(Math.round(d * 2));
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(50);
      }
    }
  });
});

describe("catalogue multisow presets (Dowding, pole bean)", () => {
  const expected: Record<string, [number, number, number]> = {
    basil: [2, 25, 25], beetroot: [4, 30, 30], chard: [2, 25, 25], dill: [2, 22, 22], parsley: [2, 22, 22],
    fennel: [2, 30, 30], leek: [3, 30, 30], onion: [5, 30, 30], pea: [2, 15, 75], radish: [4, 15, 15],
    arugula: [2, 22, 22], spinach: [3, 22, 22], turnip: [3, 30, 30], bean: [5, 30, 30],
    kale: [3, 30, 30],
  };

  it("exactly these 15 plants carry presets, with these values", () => {
    const withPreset = plants.filter((p) => p.multisowPerStation !== undefined);
    expect(withPreset.map((p) => p.id).sort()).toEqual(Object.keys(expected).sort());
    for (const p of withPreset) {
      expect([p.multisowPerStation, p.multisowInRowCm, p.multisowBetweenRowsCm]).toEqual(expected[p.id]);
    }
  });

  it("the switch is off for every catalogue plant", () => {
    expect(plants.filter((p) => p.multisow === true)).toEqual([]);
  });
});

describe("harvest ends at the first frost (frost hardiness at harvest)", () => {
  const TENDER = ["tomato", "pepper", "eggplant", "cucumber", "zucchini", "pumpkin", "squash", "basil", "bean", "corn", "sunflower", "celery", "endive",
    "annual_mallow", "california_poppy", "marigold", "borage", "melon"];

  it("every catalogue plant says whether its harvest ends at the first frost", () => {
    const catalogue = plantsData as Plant[];
    for (const p of catalogue) expect(typeof p.harvestEndsAtFrost, p.id).toBe("boolean");
    expect(catalogue.filter((p) => p.harvestEndsAtFrost).map((p) => p.id).sort()).toEqual([...TENDER].sort());
  });

  it("endsAtFrost: missing counts as yes", () => {
    expect(endsAtFrost({})).toBe(true);
    expect(endsAtFrost({ harvestEndsAtFrost: true })).toBe(true);
    expect(endsAtFrost({ harvestEndsAtFrost: false })).toBe(false);
  });
});

describe("seed and season lists know the new catalogue plants", () => {
  const byId = new Map(plants.map((p) => [p.id, p]));
  it("propagation, perennials, continuous cropping", () => {
    for (const id of ["rhubarb", "nettle", "mint"]) expect(propagation(byId.get(id)), id).toBe("vegetative");
    for (const id of ["sage", "herb_fennel", "nettle", "rhubarb"]) {
      expect(staysOverWinter(byId.get(id)), id).toBe(true);
      expect(fixedInBed(byId.get(id)), id).toBe(true);
    }
    for (const id of ["annual_mallow", "california_poppy", "marigold", "borage"]) expect(isContinuousCropper(byId.get(id)!), id).toBe(true);
  });

  it("melon is an annual fruit: new seed every year", () => {
    expect(needsNewStock(byId.get("melon"))).toBe(true);
    expect(needsNewStock(byId.get("strawberry"))).toBe(false);
  });

  it("palm kale stays over the winter (no new stock), kale is annual", () => {
    expect(needsNewStock(byId.get("palm_kale"))).toBe(false);
    expect(needsNewStock(byId.get("kale"))).toBe(true);
  });
});

describe("fork fields of the new catalogue plants", () => {
  const byId = new Map(plants.map((p) => [p.id, p]));

  it("sowing and planting depths follow the approved table", () => {
    expect(byId.get("sage")?.sowDepthCm).toBe(0.5);
    expect(byId.get("chamomile")?.sowDepthCm).toBe(0);
    expect(byId.get("herb_fennel")?.sowDepthCm).toBe(1.5);
    expect(byId.get("rhubarb")).toMatchObject({ plantDepthCm: 3 });
    expect(byId.get("rhubarb")?.sowDepthCm).toBeUndefined();
    expect(byId.get("nettle")?.sowDepthCm).toBeUndefined();
    expect(byId.get("mint")?.sowDepthCm).toBeUndefined();
  });
});
