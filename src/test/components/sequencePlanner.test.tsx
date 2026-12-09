import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const potato = (x: number): CellPlanting => ({ cellX: x, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" });
// Kale stands over the winter: its computed end (75 days) is too early, so the clearing date is set.
const kale = (x: number): CellPlanting => ({ cellX: x, cellY: 0, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" });
const beet4 = (): Bed => ({ id: "b4", name: "Beet 4", x: 0, y: 0, width: 2, height: 2, cells: [potato(0), kale(0), potato(1), kale(1)], environmentType: "outdoor_bed" });

function seed(beds: Bed[], advancedFeatures = true) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures, lastFrostDate: "2026-05-18" });
}
export const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T10:00:00") });
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  seed([beet4()]);
});

export function renderPlanner(bedId: string, placePlantId?: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}`, state: placePlantId ? { placePlantId } : null }]}>
      <ToastProvider><GardenPlanner /></ToastProvider>
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`button[data-x="${x}"][data-y="${y}"]:not([data-block])`)!;
  return { ...view, grid, cell };
}

describe("planner with a crop sequence (Beet 4)", () => {
  it("opens on the section of today: kale from August, a tap selects the kale", async () => {
    const { cell } = renderPlanner("b4");
    expect(cell(0, 0)).toHaveAttribute("aria-label", expect.stringMatching(/kale/i));
    await userEvent.click(cell(0, 0));
    expect(cell(0, 0)).toHaveAttribute("aria-pressed", "true");
  });

  it("in July the badge selects the kale under the potatoes", async () => {
    const { cell, grid } = renderPlanner("b4");
    await userEvent.click(screen.getByRole("button", { name: /planner\.sequence\.change/ }));
    expect(cell(0, 0)).toHaveAttribute("data-leaving", "true");
    const badge = grid().querySelectorAll<HTMLElement>("[data-badge]")[0];
    await userEvent.click(badge);
    expect(badge).toHaveAttribute("aria-pressed", "true");
  });
});

describe("placing a following crop in a later section", () => {
  const potatoBlock: CellPlanting = { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", kind: "single", rowDir: "length", spanX: 6, spanY: 6 };
  const freeBed = (): Bed => ({ id: "f", name: "Frei", x: 0, y: 1, width: 12, height: 12, layout: "free", cellSizeCm: 10, cells: [potatoBlock], paths: [], environmentType: "outdoor_bed" });
  const gridBed = (): Bed => ({ id: "r", name: "Raster", x: 0, y: 2, width: 2, height: 1, environmentType: "outdoor_bed",
    cells: [{ cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10" }] });
  const lastSection = () => screen.getAllByRole("button", { name: /planner\.sequence\.empty/ }).at(-1)!;

  it("free bed: kale on the potato ground after its end; undo restores both", async () => {
    seed([freeBed()]);
    const { grid } = renderPlanner("f", "kale");
    await userEvent.click(lastSection());
    const cell = () => grid().querySelector<HTMLElement>('[data-x="2"][data-y="2"]:not([data-block])')!;
    await userEvent.click(cell());
    await userEvent.click(cell());
    const cells = bedNow("f").cells;
    expect(cells.map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["potato", "2026-04-10", "2026-08-08"],
      ["kale", "2026-08-08", undefined],
    ]);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow("f").cells).toEqual([potatoBlock]);
  });

  it("grid bed: kale on the potato cell after its end", async () => {
    seed([gridBed()]);
    const { cell } = renderPlanner("r", "kale");
    await userEvent.click(lastSection());
    await userEvent.click(cell(0, 0));
    expect(bedNow("r").cells.map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["potato", "2026-04-10", "2026-08-08"],
      ["kale", "2026-08-08", undefined],
    ]);
  });

  it("without advanced features there is no section bar and the potatoes stay alone", async () => {
    seed([gridBed()], false);
    const { cell } = renderPlanner("r", "kale");
    expect(screen.queryByRole("group", { name: "planner.sequence.sections" })).toBeNull();
    await userEvent.click(cell(0, 0));
    expect(bedNow("r").cells).toHaveLength(1);
  });
});

describe("neighbours count only within the chosen section", () => {
  const bed = (): Bed => ({ id: "n", name: "N", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed", cells: [
    { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
    { cellX: 1, cellY: 0, plantId: "tomato", plantedDate: "2026-08-01", clearedDate: "2026-10-15" },
  ] });

  it("tomato after the potatoes: no conflict in autumn, one in the full year without the feature", async () => {
    seed([bed()]);
    const { cell, unmount } = renderPlanner("n");
    const bar = screen.getByRole("group", { name: "planner.sequence.sections" });
    await userEvent.click(within(bar).getByRole("button", { name: /tomato/i }));
    expect(cell(1, 0).getAttribute("aria-label")).toMatch(/tomato/i);
    expect(cell(1, 0).getAttribute("aria-label")).not.toMatch(/planner\.conflictWith/);
    unmount();
    seed([bed()], false);
    const again = renderPlanner("n");
    expect(again.cell(1, 0).getAttribute("aria-label")).toMatch(/planner\.conflictWith/);
  });
});

describe("review fixes", () => {
  it("a grid tap in an early section keeps a later crop of the cell and ends before it", async () => {
    seed([{ id: "z", name: "Z", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "zucchini", plantedDate: "2026-07-01" }] }]);
    const { cell } = renderPlanner("z", "lettuce");
    await userEvent.click(screen.getAllByRole("button", { name: /planner\.sequence\.empty/ })[0]);
    await userEvent.click(cell(0, 0));
    const cells = bedNow("z").cells;
    expect(cells.find((c) => c.plantId === "zucchini")).toBeDefined();
    expect(cells.find((c) => c.plantId === "lettuce")).toMatchObject({ plantedDate: "2026-01-01", clearedDate: "2026-07-01" });
  });

  it("plantings outside the season year stay visible", async () => {
    seed([{ id: "o", name: "O", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10" }, { cellX: 1, cellY: 0, plantId: "garlic", plantedDate: "2025-03-01" }] }]);
    const { cell } = renderPlanner("o");
    expect(cell(1, 0)).toHaveAttribute("aria-label", expect.stringMatching(/garlic/i));
  });

  it("only plantings outside the year: placing works as before (today's date)", async () => {
    seed([{ id: "p", name: "P", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [{ cellX: 0, cellY: 0, plantId: "garlic", plantedDate: "2025-03-01" }] }]);
    const { cell } = renderPlanner("p", "lettuce");
    await userEvent.click(cell(1, 0));
    expect(bedNow("p").cells.find((c) => c.plantId === "lettuce")?.plantedDate).toBe("2026-12-09");
  });
});
