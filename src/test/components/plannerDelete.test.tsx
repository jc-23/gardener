import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const tomatoCell = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", plantedDate: "2026-05-01", notes: "3 Pflanzen" };
const basilCell = { cellX: 1, cellY: 0, plantId: "basil" };

const testBed: Bed = {
  id: "b1", name: "Beet 1", x: 0, y: 0, width: 4, height: 3,
  cells: [tomatoCell, basilCell], paths: ["2-0"], environmentType: "outdoor_bed",
};

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
});

function seed(cells: CellPlanting[] = testBed.cells) {
  const garden: Garden = {
    id: "g1", name: "Garten", beds: [{ ...testBed, cells }], season: "2026",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30 });
}

const cellsNow = () => useStore.getState().gardens[0].beds[0].cells;
const cellAt = (x: number, y: number) => cellsNow().find((c) => c.cellX === x && c.cellY === y);

function renderPlanner() {
  const view = render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/?bed=b1"]}>
        <GardenPlanner />
      </MemoryRouter>
    </ToastProvider>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`)!;
  return { ...view, cell };
}

const undoButton = () => screen.getAllByRole("button", { name: "planner.undo" })[0];

beforeEach(() => seed());

describe("delete key", () => {
  it("Entf removes the selected planting; undo puts it back with all its fields", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("{Delete}");
    expect(cellAt(0, 0)).toBeUndefined();
    expect(cellAt(1, 0)).toEqual(basilCell);
    await userEvent.click(undoButton());
    expect(cellAt(0, 0)).toEqual(tomatoCell);
  });

  it("the backspace key removes it as well (Mac keyboards have no Entf)", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("{Backspace}");
    expect(cellAt(0, 0)).toBeUndefined();
  });

  it("does nothing without a selected planting", async () => {
    renderPlanner();
    await userEvent.keyboard("{Delete}");
    expect(cellsNow()).toEqual(testBed.cells);
  });

  it("a backspace in the variety field deletes a letter, not the planting", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    const variety = screen.getAllByLabelText("planner.variety")[0];
    await userEvent.type(variety, "{Backspace}");
    expect(cellAt(0, 0)?.variety).toBe("Ochsenher");
  });

  it("does nothing while a dialog is open", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.editBed" }));
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    await userEvent.keyboard("{Delete}");
    expect(cellAt(0, 0)).toEqual(tomatoCell);
  });
});

describe("undo after removing", () => {
  it("Ctrl+Z after 'remove' in the inspector puts the planting back", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    await userEvent.click(screen.getAllByRole("button", { name: "planner.removePlant" })[0]);
    expect(cellAt(0, 0)).toBeUndefined();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(cellAt(0, 0)).toEqual(tomatoCell);
  });

  it("the undo button after 'clear bed' brings all plantings back", async () => {
    renderPlanner();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.clearBed" }));
    const confirmButton = await screen.findByRole("button", { name: "planner.clearBed" });
    await userEvent.click(confirmButton);
    expect(cellsNow()).toEqual([]);
    await userEvent.click(undoButton());
    expect(cellsNow()).toEqual(testBed.cells);
  });

  it("the undo button after 'auto fill' takes the added plantings away", async () => {
    renderPlanner();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.autoFill" }));
    await userEvent.click(screen.getByRole("button", { name: "planner.autoFillApply" }));
    expect(cellsNow().length).toBeGreaterThan(testBed.cells.length);
    await userEvent.click(undoButton());
    expect(cellsNow()).toEqual(testBed.cells);
  });
});

describe("remove button tooltip", () => {
  const fine = (on: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: on && query === "(pointer: fine)", media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  };

  it("names the Delete key with a mouse", async () => {
    fine(true);
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    const remove = screen.getAllByRole("button", { name: "planner.removePlant" })[0];
    expect(remove).toHaveAttribute("title", "planner.removePlantShortcut");
    expect(remove).toHaveAttribute("aria-keyshortcuts", "Delete");
  });

  it("has no tooltip on touch", async () => {
    fine(false);
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    const remove = screen.getAllByRole("button", { name: "planner.removePlant" })[0];
    expect(remove).not.toHaveAttribute("title");
  });
});
