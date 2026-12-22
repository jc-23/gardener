import { describe, it, expect, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useStore } from "@/store";
import { usePlant, usePlantMap, usePlants } from "@/hooks/usePlants";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const catalogOnion = (plantsData as Plant[]).find((p) => p.id === "onion")!;
// An edit saved before the depths existed: a full copy without the new fields.
const { sowDepthCm: _s, plantDepthCm: _p, ...oldOnion } = { ...catalogOnion, spacingCm: 12 };

beforeEach(() => useStore.setState({ customPlants: [] }));

describe("catalogue depths for edited catalogue plants", () => {
  it("fills missing depths in usePlant, usePlants and usePlantMap", () => {
    useStore.setState({ customPlants: [oldOnion as Plant] });
    expect(renderHook(() => usePlant("onion")).result.current).toMatchObject({ spacingCm: 12, sowDepthCm: 1, plantDepthCm: 2 });
    expect(renderHook(() => usePlants()).result.current.find((p) => p.id === "onion")).toMatchObject({ sowDepthCm: 1 });
    expect(renderHook(() => usePlantMap()).result.current.get("onion")).toMatchObject({ plantDepthCm: 2 });
  });

  it("keeps a depth cleared on purpose", () => {
    useStore.setState({ customPlants: [{ ...(oldOnion as Plant), sowDepthCm: null }] });
    const onion = renderHook(() => usePlant("onion")).result.current!;
    expect(onion.sowDepthCm).toBeNull();
    expect(onion.plantDepthCm).toBe(2);
  });

  it("leaves custom plants alone", () => {
    const own = { ...(oldOnion as Plant), id: "custom-x", displayName: "X" };
    useStore.setState({ customPlants: [own] });
    expect(renderHook(() => usePlant("custom-x")).result.current?.sowDepthCm).toBeUndefined();
  });
});
