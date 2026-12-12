import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { CropRotation } from "@/components/planner/CropRotation";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden, SeasonArchive } from "@/types/garden";

function bed(id: string, cells: Array<[string, number]>): Bed {
  const out: CellPlanting[] = [];
  let x = 0;
  for (const [plantId, n] of cells) for (let i = 0; i < n; i++) out.push({ cellX: x++, cellY: 0, plantId } as CellPlanting);
  return { id, name: id, x: 0, y: 0, width: 10, height: 1, cells: out, environmentType: "outdoor_bed" };
}
const garden = (beds: Bed[], season = "2027"): Garden => ({ id: "g", name: "Garten", beds, season, createdAt: "", updatedAt: "" });
const archive = (beds: Bed[], season = "2026"): SeasonArchive => ({ season, gardenId: "g", gardenName: "Garten", beds, archivedAt: "2027-01-02T10:00:00Z" });
const row = (id: string) => screen.getByTestId(`rotation-${id}`);

beforeEach(() => useStore.setState({ customPlants: [], lastFrostDate: "2026-05-18" }));

describe("crop rotation card for this year", () => {
  it("an empty bed with last year's potatoes asks for medium feeders", () => {
    render(<CropRotation garden={garden([bed("b1", [])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    expect(row("b1")).toHaveTextContent("planner.rotation.thisYear");
    expect(row("b1")).toHaveTextContent("planner.rotation.groups.medium");
    expect(row("b1")).toHaveTextContent("planner.rotation.previousYear");
  });

  it("planned cabbage after potatoes is flagged", () => {
    render(<CropRotation garden={garden([bed("b1", [["cabbage", 3]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    expect(row("b1")).toHaveTextContent("planner.rotation.mismatch");
    expect(row("b1")).toHaveTextContent("planner.rotation.planned");
  });

  it("matching plan shows the check mark", () => {
    render(<CropRotation garden={garden([bed("b1", [["carrot", 3]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    expect(row("b1")).toHaveTextContent("planner.rotation.match");
  });

  it("without an archive the card works as before (next year)", () => {
    render(<CropRotation garden={garden([bed("b1", [["potato", 3]]), bed("b2", [])])} gridCellSizeCm={30} archives={[]} advanced={false} />);
    expect(row("b1")).toHaveTextContent("planner.rotation.next");
    expect(screen.queryByTestId("rotation-b2")).toBeNull();
  });

  it("the break line shows only with advanced features", () => {
    const props = { garden: garden([bed("b1", [["cabbage", 3]])]), gridCellSizeCm: 30, archives: [archive([bed("b1", [["kale", 3]])])] };
    const { unmount } = render(<CropRotation {...props} advanced />);
    expect(row("b1")).toHaveTextContent("planner.rotation.pauseLine");
    unmount();
    render(<CropRotation {...props} advanced={false} />);
    expect(row("b1")).not.toHaveTextContent("planner.rotation.pauseLine");
  });

  it("a planting past its standing time gets a line (advanced), also in a bed held by perennials", () => {
    const b = bed("b1", [["carrot", 1]]);
    b.cells.push({ cellX: 5, cellY: 0, plantId: "strawberry", plantedDate: "2024-06-01" } as CellPlanting);
    const only = bed("b2", []);
    only.cells.push({ cellX: 0, cellY: 0, plantId: "strawberry", plantedDate: "2023-06-01" } as CellPlanting);
    const props = { garden: garden([b, only]), gridCellSizeCm: 30, archives: [archive([bed("b1", [["potato", 5]])])] };
    const { unmount } = render(<CropRotation {...props} advanced />);
    expect(row("b1")).toHaveTextContent("planner.standing.expiredLine");
    expect(row("b2")).toHaveTextContent("planner.standing.expiredLine");
    unmount();
    render(<CropRotation {...props} advanced={false} />);
    expect(row("b1")).not.toHaveTextContent("planner.standing.expiredLine");
  });
});
