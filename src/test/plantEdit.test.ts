import { describe, it, expect, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { familyOf } from "@/data/plantFamilies";
import { useStore } from "@/store";
import { changedFields, plantDescription } from "@/lib/plantEdit";
import { usePlantEditor } from "@/hooks/usePlantEditor";

const catalog = (id: string) => (plantsData as Plant[]).find((p) => p.id === id)!;
const garlic = catalog("garlic");
const t = (key: string) => key;

beforeEach(() => useStore.setState({ customPlants: [] }));

describe("changedFields", () => {
  it("compares lists as sets and objects by value", () => {
    expect(changedFields(garlic, { companions: [...garlic.companions].reverse() })).toEqual({});
    expect(changedFields(garlic, { seedSaving: { ...garlic.seedSaving! } })).toEqual({});
    expect(changedFields(garlic, { companions: [...garlic.companions, "lettuce"] })).toEqual({ companions: [...garlic.companions, "lettuce"] });
  });
  it("treats undefined as missing", () => {
    expect(changedFields(garlic, { expectedYieldKgPerM2: undefined })).toEqual({ expectedYieldKgPerM2: undefined });
    expect(changedFields({ ...garlic, expectedYieldKgPerM2: undefined }, { expectedYieldKgPerM2: undefined })).toEqual({});
  });
});

describe("plantDescription", () => {
  it("prefers the own text, an empty one meaning none", () => {
    expect(plantDescription(garlic, t)).toBe("plants.catalog.garlic.description");
    expect(plantDescription({ ...garlic, description: "Frühjahr" }, t)).toBe("Frühjahr");
    expect(plantDescription({ ...garlic, description: "" }, t)).toBe("");
  });
});

describe("usePlantEditor", () => {
  it("a catalogue plant without override gets one: catalogue plus exactly the change", () => {
    const { result } = renderHook(() => usePlantEditor(garlic));
    expect(result.current.isCatalog).toBe(true);
    act(() => { expect(result.current.save({ description: "X" })).toBe(true); });
    expect(useStore.getState().customPlants).toEqual([{ ...garlic, family: familyOf("garlic"), description: "X" }]);
  });
  it("saving nothing new creates no override", () => {
    const { result } = renderHook(() => usePlantEditor(garlic));
    act(() => { expect(result.current.save({ companions: garlic.companions })).toBe(false); });
    expect(useStore.getState().customPlants).toEqual([]);
  });
  it("an existing override keeps its other edits", () => {
    const override = { ...garlic, spacingCm: 12 };
    useStore.setState({ customPlants: [override] });
    const { result } = renderHook(() => usePlantEditor(override));
    act(() => { result.current.save({ description: "X" }); });
    expect(useStore.getState().customPlants[0]).toMatchObject({ spacingCm: 12, description: "X" });
  });
  it("an own plant is updated", () => {
    const own: Plant = { ...garlic, id: "custom-x", displayName: "X" };
    useStore.setState({ customPlants: [own] });
    const { result } = renderHook(() => usePlantEditor(own));
    expect(result.current.isCatalog).toBe(false);
    act(() => { result.current.save({ expectedYieldKgPerM2: 2 }); });
    expect(useStore.getState().customPlants[0].expectedYieldKgPerM2).toBe(2);
  });
});
