import { describe, it, expect, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePlant, usePlantMap, usePlants } from "@/hooks/usePlants";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const leek = (plantsData as Plant[]).find((p) => p.id === "leek")!;
// A catalogue override saved before the field existed: a full copy without it.
const { harvestEndsAtFrost: _omit, ...oldLeek } = { ...leek, spacingCm: 30 };

describe("catalogue overrides saved before harvestEndsAtFrost existed", () => {
  beforeEach(() => useStore.setState({ customPlants: [oldLeek as Plant, { ...oldLeek, id: "custom-x" } as Plant] }));

  it("take the catalogue value in every plant hook", () => {
    expect(renderHook(() => usePlantMap()).result.current.get("leek")).toMatchObject({ spacingCm: 30, harvestEndsAtFrost: false });
    expect(renderHook(() => usePlant("leek")).result.current?.harvestEndsAtFrost).toBe(false);
    expect(renderHook(() => usePlants()).result.current.find((p) => p.id === "leek")?.harvestEndsAtFrost).toBe(false);
  });

  it("keep a value set by hand, and leave own plants without the field alone", () => {
    useStore.setState({ customPlants: [{ ...oldLeek, harvestEndsAtFrost: true } as Plant, { ...oldLeek, id: "custom-x" } as Plant] });
    const map = renderHook(() => usePlantMap()).result.current;
    expect(map.get("leek")?.harvestEndsAtFrost).toBe(true);
    expect(map.get("custom-x")?.harvestEndsAtFrost).toBeUndefined();
  });
});
