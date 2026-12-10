import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { DndContext } from "@dnd-kit/core";
import type { ComponentProps } from "react";
import { CellInspector } from "@/components/planner/CellInspector";
import { EditableBedGrid } from "@/components/planner/BedGrid";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

const tomatoCell = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", plantedDate: "2026-05-01", notes: "3 Pflanzen" };

const testBed: Bed = {
  id: "b1",
  name: "Beet 1",
  x: 0,
  y: 0,
  width: 4,
  height: 3,
  cells: [tomatoCell, { cellX: 1, cellY: 0, plantId: "basil" }],
  paths: ["2-0"],
  environmentType: "outdoor_bed",
};

// The Modal renders through <dialog>, which jsdom knows but does not implement.
beforeEach(() => {
    // jsdom has no matchMedia; the planner and the inspector ask it for the pointer type.
    window.matchMedia ??= ((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
});

describe("move building blocks", () => {
  const inspector = (props: Partial<ComponentProps<typeof CellInspector>>) => (
    <MemoryRouter>
      <CellInspector
        gardenId="g1"
        bed={testBed}
        cell={tomatoCell}
        plant={plantMap.get("tomato")!}
        frostProtectionWeeks={0}
        conflictPartners={[]}
        onClose={() => {}}
        onPlantMore={() => {}}
        onRemove={() => {}}
        onUpdate={() => {}}
        onMove={() => {}}
        {...props}
      />
    </MemoryRouter>
  );

  const grid = (props: Partial<ComponentProps<typeof EditableBedGrid>>) =>
    render(
      <DndContext>
        <EditableBedGrid
          bed={testBed}
          plantMap={plantMap}
          getPlantName={(id) => id}
          mode="inspect"
          conflicts={new Map()}
          selectedKey={null}
          zoom={1}
          onActivate={() => {}}
          {...props}
        />
      </DndContext>,
    );

  it("CellInspector offers 'move' in the full and the compact view", async () => {
    const onMove = vi.fn();
    const { rerender } = render(inspector({ onMove }));
    await userEvent.click(screen.getByRole("button", { name: "planner.moveCell" }));
    rerender(inspector({ onMove, compact: true }));
    await userEvent.click(screen.getByRole("button", { name: "planner.moveCell" }));
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it("EditableBedGrid marks the source cell in move mode and still reports taps", async () => {
    const onActivate = vi.fn();
    const { container } = grid({ mode: "move", movingKey: "0-0", onActivate });
    expect(container.querySelector('[data-x="0"][data-y="0"]')).toHaveAttribute("data-moving", "true");
    expect(container.querySelectorAll("[data-moving]")).toHaveLength(1);
    await userEvent.click(container.querySelector('[data-x="3"][data-y="2"]')!);
    expect(onActivate).toHaveBeenCalledWith(3, 2);
  });

  it("EditableBedGrid shows good/bad hints on empty cells in move mode", () => {
    const { container } = grid({ mode: "move", movingKey: "0-0", hints: new Map([["3-2", "bad"], ["3-1", "good"]]) });
    expect(container.querySelector('[data-x="3"][data-y="2"]')).toHaveAttribute("data-hint", "bad");
    expect(container.querySelector('[data-x="3"][data-y="1"]')).toHaveAttribute("data-hint", "good");
  });

  it("planted cells are grabbable only with dragCells", () => {
    const { container, unmount } = grid({ dragCells: true });
    expect(container.querySelector('[data-x="0"][data-y="0"]')).toHaveClass("cursor-grab");
    expect(container.querySelector('[data-x="3"][data-y="2"]')).not.toHaveClass("cursor-grab");
    unmount();
    const touch = grid({ dragCells: false });
    expect(touch.container.querySelector('[data-x="0"][data-y="0"]')).not.toHaveClass("cursor-grab");
  });

  it("Enter and Space on a draggable cell still select it", async () => {
    const onActivate = vi.fn();
    const { container } = grid({ dragCells: true, onActivate });
    container.querySelector<HTMLElement>('[data-x="0"][data-y="0"]')!.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onActivate).toHaveBeenCalledTimes(2);
  });
});

describe("planner flow", () => {
  function seed(cells: CellPlanting[] = testBed.cells) {
    const garden: Garden = {
      id: "g1",
      name: "Garten",
      beds: [{ ...testBed, cells }],
      season: "2026",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30 });
  }

  const cellsNow = () => useStore.getState().gardens[0].beds[0].cells;
  const cellAt = (x: number, y: number) => cellsNow().find((c) => c.cellX === x && c.cellY === y);

  function renderPlanner() {
    const view = render(
      <MemoryRouter initialEntries={["/?bed=b1"]}>
        <GardenPlanner />
      </MemoryRouter>,
    );
    const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
    const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`)!;
    const startMove = async (x = 0, y = 0) => {
      await userEvent.click(cell(x, y));
      await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
      expect(screen.getByText("planner.moving")).toBeInTheDocument();
    };
    return { ...view, cell, startMove };
  }

  const moving = () => screen.queryByText("planner.moving");

  beforeEach(() => seed());

  it("moves a planting with all its fields and selects the new cell", async () => {
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(cell(3, 2));
    expect(cellAt(0, 0)).toBeUndefined();
    expect(cellAt(3, 2)).toEqual({ ...tomatoCell, cellX: 3, cellY: 2 });
    expect(cell(3, 2)).toHaveAttribute("aria-pressed", "true");
    expect(moving()).not.toBeInTheDocument();
  });

  it("refuses a path or a planted cell with a hint and stays in move mode", async () => {
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(cell(2, 0));
    expect(screen.getByText("planner.onPath")).toBeInTheDocument();
    await userEvent.click(cell(1, 0));
    expect(screen.getByText("planner.cellTaken")).toBeInTheDocument();
    expect(cellsNow()).toEqual(testBed.cells);
    expect(moving()).toBeInTheDocument();
  });

  it("undo puts the planting back with all its fields", async () => {
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(cell(3, 2));
    await userEvent.click(screen.getAllByRole("button", { name: "planner.undo" })[0]);
    expect(cellAt(3, 2)).toBeUndefined();
    expect(cellAt(0, 0)).toEqual(tomatoCell);
  });

  it("Ctrl+Z that takes the source away ends move mode", async () => {
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(cell(3, 2));
    // The moved planting stays selected: move it again right away.
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    expect(moving()).toBeInTheDocument();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(cellAt(0, 0)).toEqual(tomatoCell);
    expect(moving()).not.toBeInTheDocument();
    expect(screen.queryByText("planner.legendGood")).not.toBeInTheDocument();
  });

  it("does not warn about the planting's own old spot", async () => {
    seed([{ cellX: 0, cellY: 0, plantId: "pumpkin" }, { cellX: 1, cellY: 0, plantId: "basil" }]);
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(cell(0, 1));
    expect(cellAt(0, 1)?.plantId).toBe("pumpkin");
    expect(screen.queryByText("validation.tooClose")).not.toBeInTheDocument();
  });

  it("marks bad neighbours for the moving plant", async () => {
    seed([...testBed.cells, { cellX: 3, cellY: 0, plantId: "potato" }]);
    const { cell, startMove } = renderPlanner();
    await startMove();
    expect(cell(3, 1)).toHaveAttribute("data-hint", "bad");
  });

  it("tapping the source again ends move mode without a change", async () => {
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(cell(0, 0));
    expect(moving()).not.toBeInTheDocument();
    expect(cellsNow()).toEqual(testBed.cells);
    expect(screen.queryByText("planner.cellTaken")).not.toBeInTheDocument();
  });

  it("Escape ends move mode without a change", async () => {
    const { startMove } = renderPlanner();
    await startMove();
    await userEvent.keyboard("{Escape}");
    expect(moving()).not.toBeInTheDocument();
    expect(cellsNow()).toEqual(testBed.cells);
  });

  it("M starts move mode for the selected planting and M again ends it", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("m");
    expect(moving()).toBeInTheDocument();
    await userEvent.keyboard("m");
    expect(moving()).not.toBeInTheDocument();
  });

  it("holding M down does not toggle move mode back and forth", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("{m>2/}");
    expect(moving()).toBeInTheDocument();
  });

  it("M does nothing without a selected planting", async () => {
    renderPlanner();
    await userEvent.keyboard("m");
    expect(moving()).not.toBeInTheDocument();
  });

  it("an m typed into the variety field stays a letter", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    const variety = screen.getAllByLabelText("planner.variety")[0];
    await userEvent.type(variety, "m");
    expect(cellAt(0, 0)?.variety).toBe("Ochsenherzm");
    expect(moving()).not.toBeInTheDocument();
  });

  it("M is ignored while a select has focus", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    const select = document.createElement("select");
    document.body.appendChild(select);
    select.focus();
    await userEvent.keyboard("m");
    select.remove();
    expect(moving()).not.toBeInTheDocument();
  });

  it("M is ignored while a menu is open", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(cell(0, 0));
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    await userEvent.keyboard("m");
    menu.remove();
    expect(moving()).not.toBeInTheDocument();
  });

  it("removing the source ends move mode", async () => {
    const { cell, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(screen.getAllByRole("button", { name: "planner.removePlant" })[0]);
    expect(moving()).not.toBeInTheDocument();
    await userEvent.click(cell(3, 2));
    expect(cellAt(3, 2)).toBeUndefined();
  });

  it("leaving the bed ends move mode", async () => {
    const { container, startMove } = renderPlanner();
    await startMove();
    await userEvent.click(screen.getAllByRole("button", { name: "planner.allBeds" })[0]);
    const overview = within(container).getByRole("region", { name: "planner.bedsOverview" });
    await userEvent.click(within(overview).getByRole("button", { name: "Beet 1" }));
    expect(moving()).not.toBeInTheDocument();
  });
});
