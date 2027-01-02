import { describe, it, expect } from "vitest";
import { matchesSeedSearch } from "@/lib/seedSearch";
import { foldedIndexToRaw, foldedMatch, normalizeSearch } from "@/lib/searchText";

const seed = { variety: "Ochsenherz", shopName: "Bingenheimer", notes: "Bio, samenfest" };
const find = (query: string, s: Parameters<typeof matchesSeedSearch>[0] = seed, name = "Tomate") => matchesSeedSearch(s, name, query);

describe("matchesSeedSearch", () => {
  it.each(["tomate", "ochsen", "BINGEN", "samenfest"])("finds %s in plant name, variety, shop or notes", (q) => {
    expect(find(q)).toBe(true);
  });

  it("needs every word, each in any field", () => {
    expect(find("tomate ochsen")).toBe(true);
    expect(find("  bingen   tomate ")).toBe(true);
    expect(find("tomate nantaise")).toBe(false);
  });

  it("ignores accents on both sides", () => {
    expect(find("jalapeno", { variety: "Jalapeño" }, "Chili")).toBe(true);
    expect(find("möhre", {}, "Mohre")).toBe(true);
  });

  it("folds ß, ø and æ, which have no accent to strip", () => {
    expect(find("grossmann", { shopName: "Großmann" })).toBe(true);
    expect(find("GROSS", { shopName: "Großmann" })).toBe(true);
    expect(find("kobenhavn", { notes: "København" })).toBe(true);
    expect(find("aebler", { variety: "Æbler" })).toBe(true);
    expect(find("øbro", { variety: "Obro" })).toBe(true);
  });

  it("an empty search matches everything", () => {
    expect(find("")).toBe(true);
    expect(find("   ", {})).toBe(true);
  });

  it("does not match across two fields or on missing ones", () => {
    expect(find("tomateochsen")).toBe(false);
    expect(find("undefined", {})).toBe(false);
  });
});

describe("foldedIndexToRaw", () => {
  it("maps folded positions back to the raw text", () => {
    const raw = "Straße Zucchini";
    const at = normalizeSearch(raw).indexOf("zucchini");
    expect(raw.slice(foldedIndexToRaw(raw, at))).toBe("Zucchini");
    expect(foldedIndexToRaw(raw, 0)).toBe(0);
    expect(foldedIndexToRaw(raw, 999)).toBe(raw.length);
  });

  it("handles decomposed accents and characters outside the BMP", () => {
    const raw = "Café 🌱 Bohne";
    expect(foldedMatch(raw, "bohne")).toEqual([raw.indexOf("Bohne"), raw.length]);
    expect(foldedMatch(raw, "cafe")).toEqual([0, 4]);
  });

  it("returns the raw range of a folded match, or null", () => {
    expect(foldedMatch("Großmann", "grossmann")).toEqual([0, 8]);
    expect(foldedMatch("Æbler", "aeb")).toEqual([0, 2]);
    expect(foldedMatch("Tomate", "gurke")).toBeNull();
    expect(foldedMatch("Tomate", "  ")).toBeNull();
  });
});
