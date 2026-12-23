import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Bed, CellPlanting } from "@/types/garden";
import { useStore } from "@/store";
import { bedNow, renderPlanner, seed, setupPlannerEnv } from "./sequenceHarness";

/** Undo in the planner: takes back its own step once, and nothing that was entered since. */
const tomato: CellPlanting = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz" };
const grid = (cells: CellPlanting[]): Bed => ({ id: "b", name: "Beet", x: 0, y: 0, width: 4, height: 3, environmentType: "outdoor_bed", cells, paths: [] });
const free = (cells: CellPlanting[]): Bed => ({ id: "f", name: "Frei", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells, paths: [] });
const ctrlZ = () => userEvent.keyboard("{Control>}z{/Control}");
/** Entered in the inspector: no undo step of its own. */
const enter = (bedId: string, x: number, y: number, updates: Partial<CellPlanting>) => useStore.getState().updateCell("g1", bedId, x, y, updates);

beforeEach(setupPlannerEnv);
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("undo after removing", () => {
  const remove = async (cell: (x: number, y: number) => HTMLElement) => {
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("{Delete}");
    expect(bedNow("b").cells).toEqual([]);
  };

  it("toast, then Ctrl+Z: the planting is back once", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b");
    await remove(cell);
    await userEvent.click(screen.getByRole("button", { name: "common.undo" }));
    await ctrlZ();
    expect(bedNow("b").cells).toEqual([tomato]);
  });

  it("Ctrl+Z skips a step already taken back by its toast", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b", "lettuce");
    await userEvent.click(cell(3, 2));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("{Delete}");
    await userEvent.click(screen.getByRole("button", { name: "common.undo" }));
    await ctrlZ();
    expect(bedNow("b").cells).toEqual([tomato]);
  });

  it("another plant stands there by now: nothing is put on top of it, with a hint", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b");
    await remove(cell);
    useStore.getState().setCell("g1", "b", { cellX: 0, cellY: 0, plantId: "kale" }, []);
    await userEvent.click(screen.getByRole("button", { name: "common.undo" }));
    expect(bedNow("b").cells.map((c) => c.plantId)).toEqual(["kale"]);
    expect(screen.getByText("planner.bedResizeUndoStale")).toBeInTheDocument();
  });
});

describe("undo after entries in the inspector", () => {
  it("grid bed: a placed planting that got its date since is taken back", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b", "lettuce");
    await userEvent.click(cell(3, 2));
    enter("b", 3, 2, { plantedDate: "2026-05-01" });
    await ctrlZ();
    expect(bedNow("b").cells).toEqual([tomato]);
  });

  it("grid bed: a moved planting goes back and keeps the date entered since", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    await userEvent.keyboard("m");
    await userEvent.click(cell(2, 2));
    enter("b", 2, 2, { plantedDate: "2026-05-20" });
    await ctrlZ();
    expect(bedNow("b").cells).toEqual([{ ...tomato, plantedDate: "2026-05-20" }]);
  });

  it("a path taken back keeps notes entered since", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.pathMode" }));
    await userEvent.click(cell(3, 2));
    expect(bedNow("b").paths).toEqual(["3-2"]);
    enter("b", 0, 0, { notes: "gut" });
    await ctrlZ();
    expect(bedNow("b").paths).toEqual([]);
    expect(bedNow("b").cells).toEqual([{ ...tomato, notes: "gut" }]);
  });

  it("a path set over a plant: the plant comes back with it", async () => {
    seed([grid([tomato])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.pathMode" }));
    await userEvent.click(cell(0, 0));
    expect(bedNow("b").cells).toEqual([]);
    await ctrlZ();
    expect(bedNow("b")).toMatchObject({ cells: [tomato], paths: [] });
  });

  it("free bed made smaller: Ctrl+Z does not overwrite later entries either", async () => {
    const row: CellPlanting = { cellX: 0, cellY: 14, plantId: "potato", kind: "row", spanX: 7, spanY: 10, rowDir: "length" };
    seed([free([row])]);
    renderPlanner("f");
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.editBed" }));
    const length = within(screen.getByRole("dialog")).getByLabelText("planner.heightM");
    await userEvent.clear(length);
    await userEvent.type(length, "2,00");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "common.save" }));
    enter("f", 0, 14, { notes: "später" });
    await ctrlZ();
    expect(bedNow("f").cells[0].notes).toBe("später");
    expect(screen.getByText("planner.bedResizeUndoStale")).toBeInTheDocument();
  });
});

describe("two crops on one corner", () => {
  const potato: CellPlanting = { cellX: 2, cellY: 3, plantId: "potato", kind: "row", spanX: 7, spanY: 5, rowDir: "length", plantedDate: "2026-04-01", clearedDate: "2026-07-01" };
  const garlic: CellPlanting = { cellX: 2, cellY: 3, plantId: "garlic", kind: "row", spanX: 3, spanY: 5, rowDir: "length", plantedDate: "2026-10-01" };
  let media: typeof window.matchMedia;
  beforeEach(() => {
    media = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: fine)", media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => { window.matchMedia = media; });

  it("undoing the later crop's new size keeps it selected: Delete removes it, not the earlier crop", async () => {
    seed([free([potato, garlic])]);
    const { container } = renderPlanner("f");
    await userEvent.click([...container.querySelectorAll<HTMLElement>("[data-block]")].find((b) => b.getAttribute("aria-label")?.includes("garlic"))!);
    fireEvent.pointerDown(container.querySelector('[data-handle="s"]')!, { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 100 });
    expect(bedNow("f").cells[1].spanY).toBeGreaterThan(5);
    await ctrlZ();
    expect(bedNow("f").cells).toEqual([potato, garlic]);
    await userEvent.keyboard("{Delete}");
    expect(bedNow("f").cells).toEqual([potato]);
  });

  it("a click on the later crop in the bed's crop list selects it", async () => {
    seed([free([potato, garlic])]);
    renderPlanner("f");
    const list = screen.getByRole("region", { name: "planner.cropListTitle", hidden: true });
    await userEvent.click(within(list).getByRole("button", { name: /garlic/, hidden: true }));
    await userEvent.keyboard("{Delete}");
    expect(bedNow("f").cells).toEqual([potato]);
  });
});
