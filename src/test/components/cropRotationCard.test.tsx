import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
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

  it("peas after potatoes fit although medium feeders are due", () => {
    render(<CropRotation garden={garden([bed("b1", [["pea", 3]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    expect(row("b1")).toHaveTextContent("✓ planner.rotation.mismatch");
    expect(row("b1")).not.toHaveTextContent("⚠");
  });

  it("names what the bed was last year and marks each family with its demand", () => {
    render(<CropRotation garden={garden([bed("b1", [["cucumber", 1], ["zucchini", 2], ["marigold", 1]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5], ["pea", 2]])])]} advanced={false} />);
    const before = within(row("b1")).getByTestId("rotation-previous");
    expect(before).toHaveTextContent("planner.rotation.previousYear · planner.rotation.groups.heavy");
    const marks = (li: HTMLElement) => within(li).queryAllByRole("img").map((i) => i.getAttribute("aria-label"));
    expect(within(before).getAllByRole("listitem").map(marks)).toEqual([["planner.rotation.groups.heavy"], ["planner.rotation.groups.improver"]]);
    const now = within(within(row("b1")).getByTestId("rotation-planned")).getAllByRole("listitem");
    expect(marks(now[0])).toEqual(["planner.rotation.groups.heavy"]);
    // Companion flowers have no demand.
    expect(marks(now[1])).toEqual([]);
  });

  it("free beds give m², also for a crop sequence the real area; grid beds count their cells", () => {
    const free = (cells: Partial<CellPlanting>[]): Bed => ({ id: "b1", name: "b1", x: 0, y: 0, width: 20, height: 20, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
      cells: cells.map((c) => ({ cellX: 0, cellY: 0, kind: "single", spanX: 10, spanY: 20, ...c }) as CellPlanting) });
    const before = free([{ plantId: "spinach", plantedDate: "2026-03-01", clearedDate: "2026-05-15" }, { plantId: "tomato", plantedDate: "2026-05-20", clearedDate: "2026-10-15" }]);
    const { unmount } = render(<CropRotation garden={garden([free([{ plantId: "carrot" }])])} gridCellSizeCm={30} archives={[archive([before])]} advanced={false} />);
    expect(within(within(row("b1")).getByTestId("rotation-previous")).getAllByRole("listitem").map((l) => /([\d.,]+)\sm²/.exec(l.textContent ?? "")?.[1])).toEqual(["2", "2"]);
    unmount();
    render(<CropRotation garden={garden([bed("b1", [["carrot", 3]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    expect(row("b1")).not.toHaveTextContent("m²");
  });

  it("the plan names its demand too", () => {
    render(<CropRotation garden={garden([bed("b1", [["cabbage", 3], ["carrot", 1]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    expect(within(row("b1")).getByTestId("rotation-planned")).toHaveTextContent("planner.rotation.planned · planner.rotation.groups.heavy");
  });

  it("a family's segment and legend entry tell its plants with their share", () => {
    render(<CropRotation garden={garden([bed("b1", [["cucumber", 1], ["zucchini", 3], ["carrot", 4]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    const bar = within(within(row("b1")).getByTestId("rotation-planned"));
    const lines = () => within(bar.getByRole("tooltip")).getAllByRole("listitem").map((l) => l.textContent!.replace(/\s/g, " "));
    expect(bar.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(bar.getByTestId("segment-cucurbitaceae"));
    expect(lines()).toEqual([expect.stringMatching(/zucchini.*38 ?%/), expect.stringMatching(/cucumber.*13 ?%/)]);
    fireEvent.mouseLeave(bar.getByTestId("segment-cucurbitaceae"));
    expect(bar.queryByRole("tooltip")).toBeNull();
    const entry = bar.getByRole("button", { name: /families\.apiaceae/ });
    fireEvent.focus(entry);
    expect(lines()).toEqual([expect.stringMatching(/carrot.*50 ?%/)]);
    expect(entry).toHaveAttribute("aria-describedby", bar.getByRole("tooltip").id);
    fireEvent.keyDown(entry, { key: "Escape" });
    expect(bar.queryByRole("tooltip")).toBeNull();
  });

  it("the tooltip follows the pointer, also in the legend, and stays at the entry for the keyboard", () => {
    render(<CropRotation garden={garden([bed("b1", [["carrot", 4]])])} gridCellSizeCm={30} archives={[archive([bed("b1", [["potato", 5]])])]} advanced={false} />);
    const bar = within(within(row("b1")).getByTestId("rotation-planned"));
    const left = () => bar.getByRole("tooltip").style.left;
    const segment = bar.getByTestId("segment-apiaceae"), entry = bar.getByRole("button", { name: /families\.apiaceae/ });
    fireEvent.mouseEnter(segment, { clientX: 100, clientY: 300 });
    expect(left()).toBe("100px");
    fireEvent.mouseMove(segment, { clientX: 700, clientY: 300 });
    expect(left()).toBe("700px");
    fireEvent.mouseLeave(segment);
    fireEvent.mouseEnter(entry, { clientX: 55, clientY: 320 });
    // A click focuses the entry: the tooltip stays at the pointer.
    fireEvent.focus(entry);
    expect(left()).toBe("55px");
    fireEvent.mouseLeave(entry);
    fireEvent.focus(entry);
    expect(left()).toBe("0px");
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
