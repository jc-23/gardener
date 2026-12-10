import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BedStats } from "@/components/planner/BedStats";
import type { Bed } from "@/types/garden";
import type { Plant } from "@/types/plant";

const bed: Bed = {
  id: "b", name: "B", x: 0, y: 0, width: 2, height: 2, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
    { cellX: 1, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
    { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-20" },
  ],
};
const potato = { id: "potato", yieldPerPlant: 1, spacing: 30 } as unknown as Plant;
const kale = { id: "kale", yieldPerPlant: 1, spacing: 30 } as unknown as Plant;
const plantMap = new Map([["potato", potato], ["kale", kale]]);

function occupancy(visible?: (c: Bed["cells"][number]) => boolean) {
  const { container } = render(<BedStats bed={bed} plantMap={plantMap} gridCellSizeCm={30} companionPairs={0} conflictPairs={0} visible={visible} />);
  const dt = [...container.querySelectorAll("dt")].find((e) => e.textContent === "bedStats.occupancy")!;
  return dt.nextElementSibling!.textContent;
}

describe("BedStats in a section", () => {
  it("counts all plantings without a filter and only the visible ones with it, each cell once", () => {
    // kale follows the potato on (0,0): 2 of 4 cells, not 3
    expect(occupancy()).toMatch(/50/);
    expect(occupancy((c) => c.plantId === "kale")).toMatch(/25/);
    screen.getAllByText("bedStats.occupancy");
  });
});
