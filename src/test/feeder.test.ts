import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { feederOf, nextFeeder, FEEDER_ORDER } from "@/lib/feeder";
import { pauseYearsOf } from "@/data/plantFamilies";
import { isPerennial } from "@/lib/season";

const catalog = plantsData as Plant[];
const plantMap = new Map(catalog.map((p) => [p.id, p]));
const p = (id: string) => plantMap.get(id);

describe("Nährstoffbedarf (feeder)", () => {
  it("catalogue feeders follow the approved table", () => {
    expect(feederOf("kale", p("kale"))).toBe("heavy");
    expect(feederOf("leek", p("leek"))).toBe("heavy");
    expect(feederOf("celery", p("celery"))).toBe("heavy");
    expect(feederOf("corn", p("corn"))).toBe("heavy");
    expect(feederOf("sunflower", p("sunflower"))).toBe("heavy");
    expect(feederOf("onion", p("onion"))).toBe("medium");
    expect(feederOf("spinach", p("spinach"))).toBe("medium");
    expect(feederOf("basil", p("basil"))).toBe("medium");
    expect(feederOf("radish", p("radish"))).toBe("light");
    expect(feederOf("lambs_lettuce", p("lambs_lettuce"))).toBe("light");
    expect(feederOf("parsley", p("parsley"))).toBe("light");
    expect(feederOf("bean", p("bean"))).toBe("improver");
    expect(feederOf("pea", p("pea"))).toBe("improver");
    expect(feederOf("marigold", p("marigold"))).toBeNull();
    expect(feederOf("borage", p("borage"))).toBeNull();
  });

  it("every annual catalogue plant has a feeder, perennials none", () => {
    for (const plant of catalog) {
      expect(plant.feeder === undefined, `${plant.id}: feeder ${plant.feeder}, perennial ${isPerennial(plant)}`).toBe(isPerennial(plant));
    }
  });

  it("a custom plant without feeder uses its family group, a family without group counts not", () => {
    expect(feederOf("custom-x", { family: "solanaceae" })).toBe("heavy");
    expect(feederOf("custom-y", { family: "lamiaceae" })).toBeNull();
    expect(feederOf("custom-z", { family: "fabaceae", feeder: "medium" })).toBe("medium");
  });

  it("nextFeeder cycles through the order", () => {
    expect(FEEDER_ORDER).toEqual(["heavy", "medium", "light", "improver"]);
    expect(nextFeeder("heavy")).toBe("medium");
    expect(nextFeeder("light")).toBe("improver");
    expect(nextFeeder("improver")).toBe("heavy");
  });
});

describe("Anbaupause (pauseYearsOf)", () => {
  it("brassicas 4, pea 4, others 2, corn and lamb's lettuce 0, companion flowers 0", () => {
    expect(pauseYearsOf("kale", p("kale"))).toBe(4);
    expect(pauseYearsOf("radish", p("radish"))).toBe(4);
    expect(pauseYearsOf("pea", p("pea"))).toBe(4);
    expect(pauseYearsOf("bean", p("bean"))).toBe(2);
    expect(pauseYearsOf("tomato", p("tomato"))).toBe(2);
    expect(pauseYearsOf("corn", p("corn"))).toBe(0);
    expect(pauseYearsOf("lambs_lettuce", p("lambs_lettuce"))).toBe(0);
    // "Sonstige" is a catch-all, not a family: unrelated plants must not warn against each other (Tobi 11.12.2026).
    expect(pauseYearsOf("custom-x", { family: "other" })).toBe(0);
    for (const id of ["marigold", "calendula", "cornflower", "chamomile", "california_poppy", "annual_mallow", "mauritanian_mallow", "borage"]) {
      expect(pauseYearsOf(id, p(id)), id).toBe(0);
    }
    expect(pauseYearsOf("custom-z", { family: "brassicaceae" })).toBe(4);
  });
});
