import { describe, it, expect } from "vitest";
import { sortPlants } from "@/lib/plantTableSort";
import type { Plant } from "@/types/plant";

const plant = (id: string, p: Partial<Plant> = {}): Plant => ({
  id, category: "vegetable", sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null,
  harvestDaysMin: 60, harvestDaysMax: 80, spacingCm: 30, rowSpacingCm: 40,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#000", icon: "🌱",
  ...p,
} as Plant);

const names: Record<string, string> = { a: "Apfel", ae: "Äpfelchen", b: "Bohne", z: "Zwiebel" };
const nameOf = (id: string) => names[id] ?? id;
const categoryOf = (c: string) => ({ vegetable: "Gemüse", herb: "Kräuter", fruit: "Obst" })[c] ?? c;
const ids = (list: Plant[]) => list.map((p) => p.id);
const sort = (list: Plant[], key: Parameters<typeof sortPlants>[1], dir: "asc" | "desc" = "asc") =>
  ids(sortPlants(list, key, dir, nameOf, categoryOf));

describe("sortPlants", () => {
  it("name ascending and descending", () => {
    const list = [plant("z"), plant("b"), plant("ae"), plant("a")];
    expect(sort(list, "name")).toEqual(["a", "ae", "b", "z"]);
    expect(sort(list, "name", "desc")).toEqual(["z", "b", "ae", "a"]);
  });

  it("does not change the given array", () => {
    const list = [plant("z"), plant("a")];
    sortPlants(list, "name", "asc", nameOf, categoryOf);
    expect(ids(list)).toEqual(["z", "a"]);
  });

  it("sun: full, partial, shade", () => {
    const list = [plant("a", { sunRequirement: "shade" }), plant("b", { sunRequirement: "full" }), plant("z", { sunRequirement: "partial" })];
    expect(sort(list, "sun")).toEqual(["b", "z", "a"]);
  });

  it("water: low, medium, high", () => {
    const list = [plant("a", { waterNeed: "high" }), plant("b", { waterNeed: "low" }), plant("z", { waterNeed: "medium" })];
    expect(sort(list, "water")).toEqual(["b", "z", "a"]);
  });

  it("harvest by min, then max", () => {
    const list = [plant("a", { harvestDaysMin: 70, harvestDaysMax: 75 }), plant("b", { harvestDaysMin: 60, harvestDaysMax: 90 }), plant("z", { harvestDaysMin: 60, harvestDaysMax: 80 })];
    expect(sort(list, "harvest")).toEqual(["z", "b", "a"]);
  });

  it("spacing and row spacing numeric", () => {
    const list = [plant("a", { spacingCm: 100, rowSpacingCm: 5 }), plant("b", { spacingCm: 5, rowSpacingCm: 100 }), plant("z", { spacingCm: 30, rowSpacingCm: 30 })];
    expect(sort(list, "spacing")).toEqual(["b", "z", "a"]);
    expect(sort(list, "rowSpacing")).toEqual(["a", "z", "b"]);
  });

  it("category by translated name", () => {
    const list = [plant("a", { category: "fruit" }), plant("b", { category: "herb" }), plant("z", { category: "vegetable" })];
    expect(sort(list, "category")).toEqual(["z", "b", "a"]);
  });

  it("ties fall back to the name, ascending also when descending", () => {
    const list = [plant("z", { spacingCm: 30 }), plant("b", { spacingCm: 10 }), plant("a", { spacingCm: 30 })];
    expect(sort(list, "spacing")).toEqual(["b", "a", "z"]);
    expect(sort(list, "spacing", "desc")).toEqual(["a", "z", "b"]);
  });
});
