import { describe, it, expect } from "vitest";
import { matchesSeedSearch } from "@/lib/seedSearch";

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
