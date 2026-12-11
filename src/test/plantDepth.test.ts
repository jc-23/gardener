import { describe, it, expect } from "vitest";
import type { Plant } from "@/types/plant";
import { depthOf, parseDepthInput, parseViabilityInput, viabilityYearsOf, withCatalogDepths } from "@/lib/plantDepth";

const base = { id: "x", category: "vegetable" } as Plant;

describe("viabilityYearsOf", () => {
  it("prefers the plant's own value, then seedSaving, then 3", () => {
    expect(viabilityYearsOf({ ...base, seedViabilityYears: 7, seedSaving: { difficulty: "easy", seedViabilityYears: 4 } })).toBe(7);
    expect(viabilityYearsOf({ ...base, seedViabilityYears: null, seedSaving: { difficulty: "easy", seedViabilityYears: 4 } })).toBe(4);
    expect(viabilityYearsOf(base)).toBe(3);
    expect(viabilityYearsOf(undefined)).toBe(3);
  });

  it("ignores foreign values", () => {
    expect(viabilityYearsOf({ ...base, seedViabilityYears: "5" as unknown as number })).toBe(3);
    expect(viabilityYearsOf({ ...base, seedViabilityYears: 0 })).toBe(3);
  });
});

describe("depthOf", () => {
  it("keeps valid numbers, drops the rest", () => {
    expect(depthOf(0)).toBe(0);
    expect(depthOf(2.5)).toBe(2.5);
    expect(depthOf("2")).toBeUndefined();
    expect(depthOf(-1)).toBeUndefined();
    expect(depthOf(Number.NaN)).toBeUndefined();
    expect(depthOf(51)).toBeUndefined();
    expect(depthOf(null)).toBeUndefined();
  });
});

describe("parseDepthInput", () => {
  it("reads comma and point, rounds to 0.5", () => {
    expect(parseDepthInput("1,5")).toBe(1.5);
    expect(parseDepthInput("1.3")).toBe(1.5);
    expect(parseDepthInput(" 0 ")).toBe(0);
    expect(parseDepthInput("50")).toBe(50);
  });

  it("empty is null, nonsense is invalid", () => {
    expect(parseDepthInput("")).toBeNull();
    expect(parseDepthInput("-1")).toBe("invalid");
    expect(parseDepthInput("abc")).toBe("invalid");
    expect(parseDepthInput("51")).toBe("invalid");
  });
});

describe("parseViabilityInput", () => {
  it("accepts whole years 1–15", () => {
    expect(parseViabilityInput("4")).toBe(4);
    expect(parseViabilityInput("15")).toBe(15);
    expect(parseViabilityInput("")).toBeNull();
    expect(parseViabilityInput("0")).toBe("invalid");
    expect(parseViabilityInput("16")).toBe("invalid");
    expect(parseViabilityInput("2,5")).toBe("invalid");
  });
});

describe("withCatalogDepths", () => {
  const catalog = { ...base, sowDepthCm: 1, plantDepthCm: 2 };

  it("fills missing depths from the catalogue", () => {
    expect(withCatalogDepths(base, catalog)).toMatchObject({ sowDepthCm: 1, plantDepthCm: 2 });
  });

  it("keeps null (cleared on purpose) and own values", () => {
    const own = withCatalogDepths({ ...base, sowDepthCm: null, plantDepthCm: 3 }, catalog);
    expect(own.sowDepthCm).toBeNull();
    expect(own.plantDepthCm).toBe(3);
  });

  it("returns the same object without catalogue plant or anything to fill", () => {
    expect(withCatalogDepths(base, undefined)).toBe(base);
    const full = { ...base, sowDepthCm: 1, plantDepthCm: null };
    expect(withCatalogDepths(full, catalog)).toBe(full);
  });
});
