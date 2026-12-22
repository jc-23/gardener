import { describe, it, expect } from "vitest";
import { sortSeeds, type SeedRow } from "@/lib/seedTableSort";
import type { SeedItem } from "@/types/seed";
import type { Viability } from "@/lib/seedViability";

const NAMES: Record<string, string> = { tomato: "Tomate", carrot: "Möhre", potato: "Kartoffel", bean: "Bohne" };
const nameOf = (id: string) => NAMES[id] ?? id;
const sourceOf = (s: SeedItem) => s.shopName ?? s.source;

let n = 0;
function row(p: Partial<SeedItem>, v: Partial<Viability> = {}): SeedRow {
  return {
    seed: { id: `s${++n}`, plantId: "tomato", quantity: 1, unit: "packets", yearAcquired: 2025, source: "shop", ...p },
    viability: { status: "good", viabilityYears: 4, yearsLeft: 3, ...v },
  };
}
const ids = (rows: SeedRow[]) => rows.map((r) => r.seed.id);

describe("sortSeeds", () => {
  it("plant name in the app language, then variety; desc reverses", () => {
    const a = row({ plantId: "tomato", variety: "B" }), b = row({ plantId: "carrot" }), c = row({ plantId: "tomato", variety: "A" });
    expect(ids(sortSeeds([a, b, c], "plant", "asc", nameOf, sourceOf))).toEqual([b, c, a].map((r) => r.seed.id));
    expect(ids(sortSeeds([a, b, c], "plant", "desc", nameOf, sourceOf))).toEqual([a, c, b].map((r) => r.seed.id));
  });

  it("variety: empty last when ascending, first when descending", () => {
    const a = row({ variety: "Zuckertraube" }), b = row({}), c = row({ variety: "Berner Rose" }), d = row({ variety: "" });
    const asc = ids(sortSeeds([a, b, c, d], "variety", "asc", nameOf, sourceOf));
    expect(asc.slice(0, 2)).toEqual([c.seed.id, a.seed.id]);
    expect(asc.slice(2).sort()).toEqual([b.seed.id, d.seed.id].sort());
    const desc = ids(sortSeeds([a, b, c, d], "variety", "desc", nameOf, sourceOf));
    expect(desc.slice(2)).toEqual([a.seed.id, c.seed.id]);
  });

  it("quantity: unit first (packets, grams, seeds), then the number", () => {
    const a = row({ unit: "seeds", quantity: 5 }), b = row({ unit: "grams", quantity: 10 }), c = row({ unit: "packets", quantity: 3 }), d = row({ unit: "packets", quantity: 1 });
    expect(ids(sortSeeds([a, b, c, d], "quantity", "asc", nameOf, sourceOf))).toEqual([d, c, b, a].map((r) => r.seed.id));
  });

  it("source: shop name, else the source label", () => {
    const a = row({ shopName: "Sativa" }), b = row({ source: "gifted", shopName: undefined }), c = row({ shopName: "Bingenheimer" });
    expect(ids(sortSeeds([a, b, c], "source", "asc", nameOf, sourceOf))).toEqual([c, b, a].map((r) => r.seed.id));
  });

  it("year ascending, ties by plant name", () => {
    const a = row({ yearAcquired: 2025, plantId: "tomato" }), b = row({ yearAcquired: 2023 }), c = row({ yearAcquired: 2025, plantId: "bean" });
    expect(ids(sortSeeds([a, b, c], "year", "asc", nameOf, sourceOf))).toEqual([b, c, a].map((r) => r.seed.id));
  });

  it("viability by years left, planting stock last", () => {
    const a = row({}, { yearsLeft: 3 }), b = row({ plantId: "potato" }, { status: "notApplicable", yearsLeft: -2 }), c = row({}, { status: "testRecommended", yearsLeft: -1 });
    expect(ids(sortSeeds([a, b, c], "viability", "asc", nameOf, sourceOf))).toEqual([c, a, b].map((r) => r.seed.id));
  });

  it("cost: missing or zero last when ascending", () => {
    const a = row({ cost: 4.2 }), b = row({}), c = row({ cost: 2.5 }), d = row({ cost: 0 });
    const asc = ids(sortSeeds([a, b, c, d], "cost", "asc", nameOf, sourceOf));
    expect(asc.slice(0, 2)).toEqual([c.seed.id, a.seed.id]);
  });

  it("returns a new array", () => {
    const rows = [row({}), row({})];
    expect(sortSeeds(rows, "plant", "asc", nameOf, sourceOf)).not.toBe(rows);
  });
});
