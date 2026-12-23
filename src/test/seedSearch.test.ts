import { describe, it, expect } from "vitest";
import { matchesSeedSearch } from "@/lib/seedSearch";

const seed = { variety: "Nantaise", shopName: "Bingenheimer", notes: "Vom Markt" };

describe("matchesSeedSearch", () => {
  it("finds plant name, variety, shop and notes", () => {
    expect(matchesSeedSearch(seed, "Möhre", "möh")).toBe(true);
    expect(matchesSeedSearch(seed, "Möhre", "nant")).toBe(true);
    expect(matchesSeedSearch(seed, "Möhre", "bingen")).toBe(true);
    expect(matchesSeedSearch(seed, "Möhre", "markt")).toBe(true);
  });

  it("ignores case, also for umlauts", () => {
    expect(matchesSeedSearch({}, "MÖHRE", "möhre")).toBe(true);
  });

  it("an empty query matches everything", () => {
    expect(matchesSeedSearch({}, "Tomate", "")).toBe(true);
  });

  it("matches the shown name, not the plant id", () => {
    expect(matchesSeedSearch({}, "Tomate", "tomato")).toBe(false);
  });

  it("nothing fits", () => {
    expect(matchesSeedSearch(seed, "Möhre", "xyz")).toBe(false);
  });
});
