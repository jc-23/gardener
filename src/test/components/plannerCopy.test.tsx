import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import type { ComponentProps } from "react";
import { CellInspector } from "@/components/planner/CellInspector";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

/** Carrot row N-S, 2 cells wide, 80 cm long, top-left at (1, 1). */
const carrotRow: CellPlanting = {
  cellX: 1, cellY: 1, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8,
  variety: "Nantaise", notes: "dünn säen", plantedDate: "2026-04-01",
};
const tomatoCell: CellPlanting = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", notes: "3 Pflanzen", plantedDate: "2026-05-20" };

const freeBed: Bed = {
  id: "b1", name: "Frei 1", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10,
  cells: [carrotRow], paths: [], environmentType: "outdoor_bed",
};
const gridBed: Bed = { id: "b2", name: "Raster 1", x: 0, y: 1, width: 4, height: 3, cells: [tomatoCell], environmentType: "outdoor_bed" };

function seed(beds: Bed[]) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [] });
}
const bedNow = (id = "b1") => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

beforeEach(() => {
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
  seed([freeBed, gridBed]);
});

describe("inspector: copy button", () => {
  const inspector = (props: Partial<ComponentProps<typeof CellInspector>>) => render(
    <MemoryRouter>
      <CellInspector
        gardenId="g1" bed={freeBed} cell={carrotRow} plant={plantMap.get("carrot")!} frostProtectionWeeks={0}
        conflictPartners={[]} onClose={() => {}} onPlantMore={() => {}} onRemove={() => {}} onUpdate={() => {}} onMove={() => {}}
        {...props}
      />
    </MemoryRouter>,
  );

  it("shows Copy and calls onCopy", async () => {
    const onCopy = vi.fn();
    inspector({ onCopy });
    await userEvent.click(screen.getByRole("button", { name: "planner.copyCell" }));
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it("shows Copy in the compact sheet too", async () => {
    const onCopy = vi.fn();
    inspector({ onCopy, compact: true, onExpand: () => {} });
    await userEvent.click(screen.getByRole("button", { name: "planner.copyCell" }));
    expect(onCopy).toHaveBeenCalledTimes(1);
  });
});

function renderPlanner(bedId = "b1") {
  const view = render(
    <MemoryRouter initialEntries={[`/?bed=${bedId}`]}><ToastProvider><GardenPlanner /></ToastProvider></MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`)!;
  const blocks = () => grid().querySelectorAll<HTMLElement>("[data-block]");
  // Touch (no fine pointer in jsdom): the first tap previews, the second sets.
  const tap = async (x: number, y: number) => {
    await userEvent.click(cell(x, y));
    await userEvent.click(cell(x, y));
  };
  return { ...view, grid, cell, blocks, tap };
}

const copyKeys = "{Control>}c{/Control}";
const pasteKeys = "{Control>}v{/Control}";
const { cellX: _x, cellY: _y, ...carrotFields } = carrotRow;

describe("planner: copy and paste", () => {
  it("Ctrl+C then Ctrl+V pastes identical copies until Escape", async () => {
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard(copyKeys);
    expect(screen.getByText("planner.plantCopied")).toBeInTheDocument();
    await userEvent.keyboard(pasteKeys);
    expect(screen.getAllByText("planner.pasting").length).toBeGreaterThan(0);
    await tap(5, 2);
    await tap(9, 12);
    const cells = bedNow().cells;
    expect(cells).toHaveLength(3);
    expect(cells[1]).toEqual({ ...carrotFields, cellX: 4, cellY: 2 });
    expect(cells[2]).toEqual({ ...carrotFields, cellX: 8, cellY: 12 });
    await userEvent.keyboard("{Escape}");
    await tap(6, 22);
    expect(bedNow().cells).toHaveLength(3);
  });

  it("the Copy button starts pasting", async () => {
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.copyCell" })[0]);
    expect(screen.getAllByText("planner.pasting").length).toBeGreaterThan(0);
    await tap(6, 12);
    expect(bedNow().cells[1]).toEqual({ ...carrotFields, cellX: 5, cellY: 12 });
  });

  it("a copy that would overlap is not placed, with a hint", async () => {
    // Tap (4, 4): x 3–5 overlaps the carrot row at x 1–3 and a path at x 5; even 2 wide (too tight) it fits nowhere.
    seed([{ ...freeBed, paths: ["5-4"] }, gridBed]);
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard(copyKeys);
    await userEvent.keyboard(pasteKeys);
    await tap(4, 4);
    expect(bedNow().cells).toEqual([carrotRow]);
    expect(screen.getAllByText("planner.previewNoFit").length).toBeGreaterThan(0);
  });

  it("Ctrl+Z undoes only the last paste", async () => {
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard(copyKeys);
    await userEvent.keyboard(pasteKeys);
    await tap(5, 2);
    await tap(9, 12);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow().cells).toEqual([carrotRow, { ...carrotFields, cellX: 4, cellY: 2 }]);
  });

  it("pasting into the other bed kind shows a hint; the same kind works", async () => {
    function GoTo({ bed }: { bed: string }) {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate(`/?bed=${bed}`)}>{`go-${bed}`}</button>;
    }
    const view = render(
      <MemoryRouter initialEntries={["/?bed=b1"]}>
        <ToastProvider><GoTo bed="b2" /><GoTo bed="b1" /><GardenPlanner /></ToastProvider>
      </MemoryRouter>,
    );
    const block = () => view.container.querySelector<HTMLElement>("[data-bed-grid] [data-block]")!;
    await userEvent.click(block());
    await userEvent.keyboard(copyKeys);
    await userEvent.click(screen.getByRole("button", { name: "go-b2" }));
    await userEvent.keyboard(pasteKeys);
    expect(screen.getAllByText("planner.pasteWrongBed").length).toBeGreaterThan(0);
    expect(screen.queryByText("planner.pasting")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "go-b1" }));
    await userEvent.keyboard(pasteKeys);
    expect(screen.getAllByText("planner.pasting").length).toBeGreaterThan(0);
  });

  it("grid bed: copy and paste keeps all fields; an occupied cell is never overwritten", async () => {
    const { cell } = renderPlanner("b2");
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard(copyKeys);
    await userEvent.keyboard(pasteKeys);
    await userEvent.click(cell(2, 1));
    const { cellX: _a, cellY: _b, ...tomatoFields } = tomatoCell;
    expect(bedNow("b2").cells).toContainEqual({ ...tomatoFields, cellX: 2, cellY: 1 });
    await userEvent.click(cell(0, 0));
    expect(bedNow("b2").cells.filter((c) => c.cellX === 0 && c.cellY === 0)).toEqual([tomatoCell]);
  });

  it("Ctrl+C with selected text is left to the browser", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    const spy = vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "Nantaise" } as Selection);
    await userEvent.keyboard(copyKeys);
    spy.mockRestore();
    expect(screen.queryByText("planner.plantCopied")).not.toBeInTheDocument();
    await userEvent.keyboard(pasteKeys);
    expect(screen.queryByText("planner.pasting")).not.toBeInTheDocument();
  });

  it("Ctrl+Shift+C is left to the browser", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("{Control>}{Shift>}c{/Shift}{/Control}");
    expect(screen.queryByText("planner.plantCopied")).not.toBeInTheDocument();
  });

  it("a repeated Ctrl+C keydown does not copy again", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    fireEvent.keyDown(window, { key: "c", ctrlKey: true, repeat: true });
    expect(screen.queryByText("planner.plantCopied")).not.toBeInTheDocument();
  });

  it("the Copy button announces Cmd+C on a Mac and Ctrl+C elsewhere", async () => {
    const platform = vi.spyOn(navigator, "platform", "get");
    platform.mockReturnValue("MacIntel");
    const { blocks, unmount } = renderPlanner();
    await userEvent.click(blocks()[0]);
    expect(screen.getAllByRole("button", { name: "planner.copyCell" })[0]).toHaveAttribute("aria-keyshortcuts", "Meta+C");
    unmount();
    platform.mockReturnValue("Linux x86_64");
    const second = renderPlanner();
    await userEvent.click(second.blocks()[0]);
    expect(screen.getAllByRole("button", { name: "planner.copyCell" })[0]).toHaveAttribute("aria-keyshortcuts", "Control+C");
    platform.mockRestore();
  });

  it("Ctrl+C in a text field is ignored", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    const notes = screen.getAllByRole("textbox").find((el) => el.tagName === "TEXTAREA")!;
    notes.focus();
    await userEvent.keyboard(copyKeys);
    expect(screen.queryByText("planner.plantCopied")).not.toBeInTheDocument();
  });

  it("'plant more' while pasting places a fresh planting, not a copy", async () => {
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard(copyKeys);
    await userEvent.keyboard(pasteKeys);
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.plantMore" })[0]);
    await tap(8, 14);
    const placed = bedNow().cells[1];
    expect(placed).toMatchObject({ plantId: "carrot" });
    expect(placed.variety).toBeUndefined();
    expect(placed.notes).toBeUndefined();
  });

  it("warns about a bad neighbour of the pasted copy, not of a default planting at the tap", async () => {
    // Dill right below where the pasted row ends (y 9–16); a default carrot at (6, 9) would be far from it.
    seed([{ ...freeBed, cells: [carrotRow, { cellX: 6, cellY: 17, plantId: "dill", kind: "single", spanX: 1, spanY: 1 }] }, gridBed]);
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard(copyKeys);
    await userEvent.keyboard(pasteKeys);
    await tap(6, 9);
    expect(bedNow().cells).toHaveLength(3);
    expect(screen.getAllByText("validation.antagonistDirect").length).toBeGreaterThan(0);
  });

  it("picking the copied plant in the palette while pasting starts normal placing", async () => {
    const { blocks, tap } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard(copyKeys);
    await userEvent.keyboard(pasteKeys);
    await userEvent.type(screen.getAllByLabelText("plants.search")[0], "carrot");
    const list = screen.getAllByLabelText("palette.listLabel")[0];
    await userEvent.click((await within(list).findAllByRole("button", { name: /carrot/i }))[0]);
    expect(screen.queryByText("planner.pasting")).not.toBeInTheDocument();
    await tap(8, 14);
    const placed = bedNow().cells[1];
    expect(placed).toMatchObject({ plantId: "carrot" });
    expect(placed.variety).toBeUndefined();
  });
});
