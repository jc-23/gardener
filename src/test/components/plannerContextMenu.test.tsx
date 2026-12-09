import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const tomato: CellPlanting = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz" };
const gridBed: Bed = { id: "r", name: "Raster", x: 0, y: 0, width: 4, height: 3, cells: [tomato], environmentType: "outdoor_bed" };
/** Carrot row N-S, 3 cells wide, 80 cm long, top-left at (1, 1). */
const carrotRow: CellPlanting = { cellX: 1, cellY: 1, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8, plantedDate: "2026-04-01" };
const freeBed: Bed = {
  id: "f", name: "Frei", x: 0, y: 1, width: 12, height: 25, layout: "free", cellSizeCm: 10, cells: [carrotRow], paths: [], environmentType: "outdoor_bed",
};

function seed(beds: Bed[], advancedFeatures = true) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures, lastFrostDate: "2026-05-18" });
}
const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T10:00:00") });
  // A mouse: the right-click menu exists only with a fine pointer.
  window.matchMedia = ((query: string) => ({
    matches: query === "(pointer: fine)", media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  seed([gridBed, freeBed]);
});

function renderPlanner(bedId: string) {
  const view = render(
    <MemoryRouter initialEntries={[`/?bed=${bedId}`]}><ToastProvider><GardenPlanner /></ToastProvider></MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`button[data-x="${x}"][data-y="${y}"]:not([data-block])`)!;
  const block = () => grid().querySelector<HTMLElement>("[data-block]")!;
  /** Right click; true = the browser's own menu would show. */
  const rightClick = (el: HTMLElement) => fireEvent.contextMenu(el, { clientX: 40, clientY: 50 });
  return { ...view, grid, cell, block, rightClick };
}

const menu = () => screen.queryByRole("menu");
const item = (name: RegExp) => screen.getByRole("menuitem", { name });

describe("right-click menu: grid bed", () => {
  it("selects the planting and offers move, copy and remove with their keys", () => {
    const { cell, rightClick } = renderPlanner("r");
    expect(rightClick(cell(0, 0))).toBe(false);
    expect(cell(0, 0)).toHaveAttribute("aria-pressed", "true");
    expect(menu()).toHaveAccessibleName("planner.plantingMenu");
    expect(item(/planner\.moveCell/)).toHaveTextContent("planner.keys.move");
    expect(item(/planner\.copyCell/)).toHaveTextContent("planner.keys.copy");
    expect(item(/planner\.removePlant/)).toHaveTextContent("planner.keys.remove");
    expect(screen.queryByRole("menuitem", { name: /planner\.rotate/ })).toBeNull();
  });

  it("Remove removes the planting and closes the menu", async () => {
    const { cell, rightClick } = renderPlanner("r");
    rightClick(cell(0, 0));
    await userEvent.click(item(/planner\.removePlant/));
    expect(bedNow("r").cells).toHaveLength(0);
    expect(menu()).toBeNull();
  });

  it("Move starts moving; the next click moves the planting there", async () => {
    const { cell, rightClick } = renderPlanner("r");
    rightClick(cell(0, 0));
    await userEvent.click(item(/planner\.moveCell/));
    await userEvent.click(cell(2, 1));
    expect(bedNow("r").cells).toEqual([{ ...tomato, cellX: 2, cellY: 1 }]);
  });

  it("an empty cell without a copy keeps the browser's menu", () => {
    const { cell, rightClick } = renderPlanner("r");
    expect(rightClick(cell(3, 2))).toBe(true);
    expect(menu()).toBeNull();
  });

  it("Copy then right click on an empty cell: paste there", async () => {
    const { cell, rightClick } = renderPlanner("r");
    rightClick(cell(0, 0));
    await userEvent.click(item(/planner\.copyCell/));
    expect(rightClick(cell(3, 2))).toBe(false);
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    await userEvent.click(item(/planner\.pasteHere/));
    expect(bedNow("r").cells).toContainEqual(expect.objectContaining({ cellX: 3, cellY: 2, plantId: "tomato", variety: "Ochsenherz" }));
  });

  it("the menu closes when its planting disappears", () => {
    const { cell, rightClick } = renderPlanner("r");
    rightClick(cell(0, 0));
    expect(menu()).not.toBeNull();
    act(() => useStore.getState().updateBed("g1", "r", { cells: [] }));
    expect(menu()).toBeNull();
  });

  it("Shift+F10 opens the menu of the selected planting", async () => {
    const { cell } = renderPlanner("r");
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    expect(menu()).not.toBeNull();
  });
});

describe("right-click menu: free bed", () => {
  it("offers rotate, the other kind and the original size where they apply", () => {
    seed([gridBed, freeBed], true);
    const { block, rightClick } = renderPlanner("f");
    rightClick(block());
    expect(item(/planner\.toSingle/)).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /planner\.toRow/ })).toBeNull();
  });

  it("To singles changes the row's kind", async () => {
    const { block, rightClick } = renderPlanner("f");
    rightClick(block());
    await userEvent.click(item(/planner\.toSingle/));
    expect(bedNow("f").cells[0].kind).toBe("single");
  });

  it("a copy from a grid bed offers no paste here", async () => {
    const view = renderPlanner("r");
    view.rightClick(view.cell(0, 0));
    await userEvent.click(item(/planner\.copyCell/));
    view.unmount();
    const { cell, rightClick } = renderPlanner("f");
    expect(rightClick(cell(10, 20))).toBe(true);
    expect(menu()).toBeNull();
  });

  it("Copy, then paste on an empty spot of the free bed", async () => {
    const { block, cell, rightClick } = renderPlanner("f");
    rightClick(block());
    await userEvent.click(item(/planner\.copyCell/));
    rightClick(cell(8, 12));
    await userEvent.click(item(/planner\.pasteHere/));
    expect(bedNow("f").cells).toHaveLength(2);
  });

  it("while pasting, a right click only ends paste mode", async () => {
    const { block, cell, rightClick } = renderPlanner("f");
    await userEvent.click(block());
    await userEvent.keyboard("{Control>}c{/Control}{Control>}v{/Control}");
    expect(screen.getAllByText("planner.pasting").length).toBeGreaterThan(0);
    expect(rightClick(cell(8, 12))).toBe(false);
    expect(menu()).toBeNull();
    expect(screen.queryAllByText("planner.pasting")).toHaveLength(0);
  });

  it("a right click means the crop of the shown section, not one hidden under it", async () => {
    // Radish, then lettuce at (8, 8): the shown section has the lettuce, the radish is hidden.
    const radish: CellPlanting = { cellX: 8, cellY: 8, plantId: "radish", plantedDate: "2026-04-01", clearedDate: "2026-05-01", kind: "single", spanX: 3, spanY: 3 };
    const lettuce: CellPlanting = { ...radish, plantId: "lettuce", plantedDate: "2026-05-01", clearedDate: "2026-06-15" };
    seed([gridBed, { ...freeBed, cells: [carrotRow, radish, lettuce] }]);
    const { grid, rightClick } = renderPlanner("f");
    const shown = grid().querySelector<HTMLElement>('[data-block][data-x="8"][data-y="8"]')!;
    expect(shown).toHaveAttribute("aria-label", expect.stringMatching(/^lettuce/));
    expect(rightClick(shown)).toBe(false);
    expect(shown).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(item(/planner\.removePlant/));
    expect(bedNow("f").cells.map((c) => c.plantId)).toEqual(["carrot", "radish"]);
  });

  it("a planting with a date offers a preceding and a following crop; Vorkultur starts picking one", async () => {
    const { block, rightClick } = renderPlanner("f");
    rightClick(block());
    expect(item(/planner\.sequence\.after/)).toBeEnabled();
    await userEvent.click(item(/planner\.sequence\.before/));
    expect(menu()).toBeNull();
    // Picking mode: the palette asks for the crop before the carrots.
    expect(screen.getByText("planner.sequence.beforeOf")).toBeInTheDocument();
  });

  it("without a planting date both are disabled with their reasons", () => {
    seed([gridBed, { ...freeBed, cells: [{ ...carrotRow, plantedDate: undefined }] }]);
    const { block, rightClick } = renderPlanner("f");
    rightClick(block());
    expect(item(/planner\.sequence\.before/)).toHaveAttribute("title", "planner.sequence.beforeNeedsDate");
    expect(item(/planner\.sequence\.after/)).toHaveAttribute("title", "planner.sequence.afterNeedsDate");
  });
});
