import { describe, it, expect } from "vitest";
import plantsData from "@/data/plants.json";
import type { Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { plannedRaisings } from "@/lib/plannedRaising";

const catalog = (plantsData as unknown as { plants?: Plant[] }).plants ?? (plantsData as unknown as Plant[]);
const plantMap = new Map(catalog.map((p) => [p.id, p]));
const d = (iso: string) => new Date(`${iso}T10:00:00`);

const cell = (x: number, y: number, plantId: string, plantedDate?: string, clearedDate?: string) =>
  ({ cellX: x, cellY: y, plantId, ...(plantedDate && { plantedDate }), ...(clearedDate && { clearedDate }) });
/** Beet 4: potatoes until 20 July, then kale on the same ground (two cells). */
const garden = (): Garden => ({
  id: "g", name: "G", season: "2026", createdAt: "", updatedAt: "",
  beds: [{
    id: "b4", name: "Beet 4", x: 0, y: 0, width: 2, height: 2, environmentType: "outdoor_bed",
    cells: [
      cell(0, 0, "potato", "2026-04-10", "2026-07-20"), cell(0, 0, "kale", "2026-07-20"),
      cell(1, 0, "potato", "2026-04-10", "2026-07-20"), cell(1, 0, "kale", "2026-07-20"),
    ],
  }],
});

describe("plannedRaisings", () => {
  it("kale planted on 20 July is sown indoors from 22 June (one entry, not one per cell)", () => {
    const r = plannedRaisings([garden()], plantMap, d("2026-06-01"));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ plantId: "kale", bedId: "b4", bedName: "Beet 4" });
    expect(r[0].sowBy).toEqual(new Date(2026, 5, 22));
    expect(r[0].plantOn).toEqual(new Date(2026, 6, 20));
  });

  it("nothing once the planting date has come, and never for potatoes", () => {
    expect(plannedRaisings([garden()], plantMap, d("2026-07-21"))).toEqual([]);
    expect(plannedRaisings([garden()], plantMap, d("2026-06-01")).some((x) => x.plantId === "potato")).toBe(false);
  });

  it("sorted by the sowing date, across beds", () => {
    const g = garden();
    g.beds.push({ id: "b5", name: "Beet 5", x: 0, y: 0, width: 2, height: 2, environmentType: "outdoor_bed", cells: [cell(0, 0, "kale", "2026-07-01")] });
    expect(plannedRaisings([g], plantMap, d("2026-05-01")).map((x) => x.bedId)).toEqual(["b5", "b4"]);
  });
});
