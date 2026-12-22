import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, within, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { DndContext } from "@dnd-kit/core";
import { EditableBedGrid } from "@/components/planner/BedGrid";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { draftToBed, bedToDraft } from "@/components/planner/PlannerDialogs";
import { useStore } from "@/store";
import { resizeToastText } from "@/lib/resizeToast";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const plants = plantsData as unknown as Plant[];

/** Cabbage single (50 × 60 cm: 5 × 6 cells), top-left at column 3, row 4. */
const cabbageBlock: CellPlanting = { cellX: 2, cellY: 3, plantId: "cabbage", kind: "single", spanX: 5, spanY: 6, rowDir: "length", variety: "Filder" };
/** Potato row N-S (35 × 70 cm: 7 cells wide), 50 cm long, top-left at column 3, row 4. */
const potatoRow: CellPlanting = { cellX: 2, cellY: 3, plantId: "potato", kind: "row", spanX: 7, spanY: 5, rowDir: "length", variety: "Linda" };

const freeBed: Bed = {
  id: "b1", name: "Frei 1", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10,
  cells: [cabbageBlock], paths: ["11-24"], environmentType: "outdoor_bed",
};
const gridBed: Bed = { id: "b2", name: "Raster 1", x: 0, y: 1, width: 4, height: 3, cells: [], environmentType: "outdoor_bed" };

function seed(beds: Bed[]) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  // Free beds are created with the advanced features on.
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures: true });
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

function renderPlanner(bedId = "b1", placePlantId?: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}`, state: placePlantId ? { placePlantId } : null }]}>
      <GardenPlanner />
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`);
  const blocks = () => grid().querySelectorAll<HTMLElement>("[data-block]");
  return { ...view, grid, cell, blocks };
}

describe("bed dialog: free layout", () => {
  it("'Frei' with 1,20 m wide × 2,50 m long creates a free bed of 12 × 25 cells of 10 cm", async () => {
    seed([gridBed]);
    render(<MemoryRouter initialEntries={["/"]}><GardenPlanner /></MemoryRouter>);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.addBed" })[0]);
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("planner.bedName"), "Frei");
    await userEvent.click(within(dialog).getByRole("radio", { name: "planner.bedLayoutFree" }));
    const width = within(dialog).getByLabelText("planner.widthM");
    const length = within(dialog).getByLabelText("planner.heightM");
    await userEvent.clear(width);
    await userEvent.type(width, "1,20");
    await userEvent.clear(length);
    await userEvent.type(length, "2,50");
    await userEvent.click(within(dialog).getByRole("button", { name: "common.save" }));
    const created = useStore.getState().gardens[0].beds.at(-1)!;
    expect(created).toMatchObject({ name: "Frei", layout: "free", cellSizeCm: 10, width: 12, height: 25 });
  });

  it("rounds a free bed to 10 cm and keeps grid beds without layout fields", () => {
    const free = draftToBed({ ...bedToDraft(undefined, 30), name: "F", layout: "free", widthM: 1.23, heightM: 2.47 }, 30);
    expect(free).toMatchObject({ layout: "free", cellSizeCm: 10, width: 12, height: 25 });
    const grid = draftToBed({ ...bedToDraft(undefined, 30), name: "G" }, 30);
    expect(grid).not.toHaveProperty("layout");
    expect(grid).not.toHaveProperty("cellSizeCm");
    expect(bedToDraft(freeBed, 30)).toMatchObject({ layout: "free", widthM: 1.2, heightM: 2.5 });
    expect(bedToDraft(undefined, 30).layout).toBe("grid");
  });

  it("editing an existing bed does not offer the bed type", async () => {
    renderPlanner();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.editBed" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("radio", { name: "planner.bedLayoutFree" })).not.toBeInTheDocument();
  });
});

describe("free bed grid", () => {
  it("renders a block once and no cells under it", () => {
    const { blocks, cell } = renderPlanner();
    expect(blocks()).toHaveLength(1);
    expect(blocks()[0]).toHaveAttribute("data-x", "2");
    expect(blocks()[0]).toHaveAttribute("data-y", "3");
    // An inner cell of the block has no element of its own.
    expect(cell(4, 5)).toBeNull();
    expect(cell(0, 0)).not.toBeNull();
  });

  it("a click on the block selects it; the inspector acts on its top-left corner", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    expect(blocks()[0]).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getAllByRole("button", { name: "planner.removePlant" })[0]);
    expect(bedNow().cells).toEqual([]);
  });

  it("placing a potato by tap sets a single first, centred on the tapped cell (no automatic row)", async () => {
    const { cell } = renderPlanner("b1", "potato");
    // Touch: the first tap shows the preview, the second (same cell, inside it) sets.
    await userEvent.click(cell(2, 14)!);
    await userEvent.click(cell(2, 14)!);
    // Single 35 × 70 cm = 4 × 7 cells: x = 2 − 2 = 0, y = 14 − 3 = 11.
    expect(bedNow().cells).toContainEqual(expect.objectContaining({ cellX: 0, cellY: 11, plantId: "potato", kind: "single", rowDir: "length", spanX: 4, spanY: 7 }));
  });

  it("placing sets no planted date (chosen later in the inspector)", async () => {
    const { cell } = renderPlanner("b1", "potato");
    await userEvent.click(cell(2, 14)!);
    await userEvent.click(cell(2, 14)!);
    const placed = bedNow().cells.find((c) => c.plantId === "potato")!;
    expect(placed).toBeDefined();
    expect(placed.plantedDate).toBeUndefined();
  });

  it("placing a cabbage by tap centres a single on the tapped cell", async () => {
    const { cell } = renderPlanner("b1", "cabbage");
    await userEvent.click(cell(6, 15)!);
    await userEvent.click(cell(6, 15)!);
    expect(bedNow().cells).toContainEqual(expect.objectContaining({ cellX: 4, cellY: 12, plantId: "cabbage", kind: "single", spanX: 5, spanY: 6 }));
  });

  it("placing without room shows a hint and changes nothing; undo removes a placed planting", async () => {
    const { cell } = renderPlanner("b1", "cabbage");
    // Tap (4, 10): x 2–6, y 7–12 overlaps the cabbage at y 3–8.
    await userEvent.click(cell(4, 10)!);
    await userEvent.click(cell(4, 10)!);
    expect(screen.getByText("planner.previewNoFit")).toBeInTheDocument();
    expect(bedNow().cells).toEqual([cabbageBlock]);
    await userEvent.click(cell(6, 15)!);
    await userEvent.click(cell(6, 15)!);
    expect(bedNow().cells).toHaveLength(2);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow().cells).toEqual([cabbageBlock]);
  });

  it("tapping a block while placing selects it instead of planting under it", async () => {
    const { blocks } = renderPlanner("b1", "cabbage");
    await userEvent.click(blocks()[0]);
    expect(bedNow().cells).toEqual([cabbageBlock]);
    expect(blocks()[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("marks a block with an unfavourable neighbour", () => {
    seed([{ ...freeBed, cells: [cabbageBlock, { cellX: 8, cellY: 3, plantId: "strawberry", spanX: 3, spanY: 3 }] }]);
    const { blocks } = renderPlanner();
    expect(blocks()).toHaveLength(2);
    expect([...blocks()].every((b) => b.getAttribute("data-conflict") === "true")).toBe(true);
  });

  it("moving a block onto another block refuses with the 'does not fit' hint", async () => {
    seed([{ ...freeBed, cells: [cabbageBlock, { cellX: 0, cellY: 15, plantId: "lettuce", spanX: 3, spanY: 3, rowDir: "length" }] }]);
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    // Touch: a tap on the lettuce shows the red preview there, a second one moves nothing.
    await userEvent.click(blocks()[1]);
    await userEvent.click(blocks()[1]);
    expect(screen.getByText("planner.previewNoFit")).toBeInTheDocument();
    expect(bedNow().cells[0]).toEqual(cabbageBlock);
  });
});

describe("block card text (real locales)", () => {
  const locale = (l: string) => JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) as Record<string, unknown>;
  async function cardText(lng: string, cell: CellPlanting) {
    const i18n = i18next.createInstance();
    await i18n.init({ lng, fallbackLng: false, resources: Object.fromEntries(["de", "en", "es", "fr"].map((l) => [l, { translation: locale(l) }])) });
    const bed: Bed = { ...freeBed, cells: [cell], paths: [] };
    // Zoom 1.6: jsdom measures no width (20 px cells), so a 3-cell block would show only its icon.
    const view = render(
      <I18nextProvider i18n={i18n}>
        <DndContext>
          <EditableBedGrid bed={bed} plantMap={new Map(plants.map((p) => [p.id, p]))} getPlantName={(id) => id} mode="inspect" conflicts={new Map()} selectedKey={null} zoom={1.6} onActivate={() => {}} />
        </DndContext>
      </I18nextProvider>,
    );
    // A row shows tiles; its plant count is in the card's accessible name.
    const text = view.container.querySelector("[data-block]")!.getAttribute("aria-label");
    view.unmount();
    return text;
  }
  // Onion 10 × 30 cm, a row 30 cm wide, 100 cm long N-S: 10 plants.
  const oneRow: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "row", spanX: 3, spanY: 10, rowDir: "length" };

  it("a row counts its plants (de, en)", async () => {
    expect(await cardText("de", oneRow)).toContain("10 Pflanzen");
    expect(await cardText("en", oneRow)).toContain("10 plants");
  });
});

describe("bed editor header", () => {
  const meta = (container: HTMLElement) => container.querySelector("[data-bed-header] p")!.textContent;

  it("names the bed type 'Frei' for a free bed, nothing extra for a grid bed", () => {
    const free = renderPlanner("b1");
    expect(meta(free.container)).toContain("planner.bedLayoutFree");
    free.unmount();
    const grid = renderPlanner("b2");
    expect(meta(grid.container)).not.toContain("planner.bedLayout");
  });
});

describe("auto-fill and guilds", () => {
  it("are hidden in a free bed", async () => {
    seed([{ ...freeBed, cells: [] }, gridBed]);
    renderPlanner("b1");
    expect(screen.queryByText("guilds.title")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    expect(screen.queryByRole("menuitem", { name: "planner.autoFill" })).not.toBeInTheDocument();
  });

  it("are offered in a grid bed", async () => {
    renderPlanner("b2");
    expect(screen.getByText("guilds.title")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    expect(screen.getByRole("menuitem", { name: "planner.autoFill" })).toBeInTheDocument();
  });
});

describe("touch: preview first, the second tap sets", () => {
  // Default matchMedia: no fine pointer (a phone).
  const preview = (g: HTMLElement) => g.querySelector<HTMLElement>("[data-preview]");
  const status = () => screen.getByText(/planner\.(tapAgain|previewNoFit)/);

  it("the first tap only shows the preview; a tap inside the green preview sets exactly it", async () => {
    const { grid, cell } = renderPlanner("b1", "cabbage");
    await userEvent.click(cell(6, 15)!);
    expect(bedNow().cells).toEqual([cabbageBlock]);
    expect(preview(grid())).toHaveAttribute("data-fits", "true");
    expect(preview(grid())!.style.gridRow).toBe("13 / span 6");
    expect(status()).toHaveTextContent("planner.tapAgain");
    // Any cell inside the preview (x 4–8, y 12–17) sets it.
    await userEvent.click(cell(8, 17)!);
    expect(bedNow().cells).toContainEqual(expect.objectContaining({ cellX: 4, cellY: 12, plantId: "cabbage", spanX: 5, spanY: 6 }));
    expect(preview(grid())).toBeNull();
  });

  it("a tap outside the preview moves it; nothing is set", async () => {
    const { grid, cell } = renderPlanner("b1", "cabbage");
    await userEvent.click(cell(6, 15)!);
    await userEvent.click(cell(6, 21)!);
    expect(bedNow().cells).toEqual([cabbageBlock]);
    expect(preview(grid())!.style.gridRow).toBe("19 / span 6");
  });

  it("a red preview never sets, not even a second tap on the same cell", async () => {
    const { grid, cell } = renderPlanner("b1", "cabbage");
    // x 2–6, y 7–12 overlaps the cabbage at y 3–8.
    await userEvent.click(cell(4, 10)!);
    expect(preview(grid())).toHaveAttribute("data-fits", "false");
    expect(status()).toHaveTextContent("planner.previewNoFit");
    await userEvent.click(cell(4, 10)!);
    expect(bedNow().cells).toEqual([cabbageBlock]);
    expect(preview(grid())).toHaveAttribute("data-fits", "false");
  });

  it("moving by tap is two-step as well", async () => {
    const { grid, cell, blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    // Cabbage (5 × 6) centred on (6, 18): x 4–8, y 15–20.
    await userEvent.click(cell(6, 18)!);
    expect(bedNow().cells).toEqual([cabbageBlock]);
    expect(preview(grid())).toHaveAttribute("data-fits", "true");
    await userEvent.click(cell(5, 16)!);
    expect(bedNow().cells).toEqual([expect.objectContaining({ plantId: "cabbage", cellX: 4, cellY: 15 })]);
  });

  it("'Fertig' drops the preview", async () => {
    const { grid, cell } = renderPlanner("b1", "cabbage");
    await userEvent.click(cell(6, 15)!);
    await userEvent.click(screen.getByRole("button", { name: "planner.done" }));
    expect(preview(grid())).toBeNull();
  });

  it("a grid bed still places on the first tap", async () => {
    const { cell } = renderPlanner("b2", "lettuce");
    await userEvent.click(cell(1, 1)!);
    expect(bedNow("b2").cells).toEqual([expect.objectContaining({ cellX: 1, cellY: 1, plantId: "lettuce" })]);
  });
});

describe("desktop gestures (fine pointer)", () => {
  const lettuce: CellPlanting = { cellX: 2, cellY: 12, plantId: "lettuce", kind: "single", spanX: 3, spanY: 3, rowDir: "length" };
  let fine = true;
  beforeEach(() => {
    fine = true;
    window.matchMedia = ((query: string) => ({
      matches: fine && query === "(pointer: fine)", media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    seed([{ ...freeBed, cells: [potatoRow, lettuce] }, gridBed]);
  });
  const rowNow = () => bedNow().cells.find((c) => c.plantId === "potato")!;
  const handle = (name: string) => screen.getByRole("button", { name: `planner.resizeHandle.${name}` });

  it("shows the two end handles only on the selected row, and only with a fine pointer (without advanced features)", async () => {
    useStore.setState({ advancedFeatures: false });
    const { blocks } = renderPlanner();
    expect(screen.queryAllByRole("button", { name: /planner\.resizeHandle/ })).toHaveLength(0);
    await userEvent.click(blocks()[0]);
    expect(screen.getAllByRole("button", { name: /planner\.resizeHandle/ }).map((b) => b.getAttribute("data-handle"))).toEqual(["n", "s"]);
  });

  describe("placement preview", () => {
    const preview = (g: HTMLElement) => g.querySelector<HTMLElement>("[data-preview]");
    // jsdom: no layout, 20 px cells from (0, 0).
    const hover = (g: HTMLElement, x: number, y: number) =>
      fireEvent.mouseMove(g.querySelector<HTMLElement>("[role=group]")!, { clientX: x * 20 + 5, clientY: y * 20 + 5 });

    it("placing: the cabbage's footprint follows the mouse, and the click sets it exactly there", async () => {
      const { grid, cell } = renderPlanner("b1", "cabbage");
      hover(grid(), 6, 9);
      // x 4–8, y 6–11: overlaps the potato row (x 2–8, y 3–7).
      expect(preview(grid())).toHaveAttribute("data-fits", "false");
      // x 4–8, y 17–22: clear of the lettuce (x 2–4, y 12–14).
      hover(grid(), 6, 20);
      expect(preview(grid())).toHaveAttribute("data-fits", "true");
      expect(preview(grid())!.style.gridColumn).toBe("5 / span 5");
      expect(preview(grid())!.style.gridRow).toBe("18 / span 6");
      await userEvent.click(cell(6, 20)!);
      expect(bedNow().cells).toContainEqual(expect.objectContaining({ plantId: "cabbage", cellX: 4, cellY: 17, spanX: 5, spanY: 6 }));
    });

    it("moving: the planting's own footprint, its source no obstacle", async () => {
      const { grid, blocks } = renderPlanner();
      await userEvent.click(blocks()[1]);
      await userEvent.keyboard("m");
      // Lettuce (3 × 3) centred on (3, 20): x 2–4, y 19–21; itself at y 12–14 does not count.
      hover(grid(), 3, 20);
      expect(preview(grid())).toHaveAttribute("data-fits", "true");
      expect(preview(grid())!.style.gridColumn).toBe("3 / span 3");
      expect(preview(grid())!.style.gridRow).toBe("20 / span 3");
      // One cell down: still fits (overlaps only itself).
      hover(grid(), 3, 14);
      expect(preview(grid())).toHaveAttribute("data-fits", "true");
    });

    it("inspecting shows none; a grid bed never shows one", async () => {
      const { grid } = renderPlanner();
      hover(grid(), 6, 15);
      expect(preview(grid())).toBeNull();
    });

    it("a grid bed has no preview", () => {
      const { grid } = renderPlanner("b2", "cabbage");
      fireEvent.mouseMove(grid().firstElementChild as HTMLElement, { clientX: 5, clientY: 5 });
      expect(preview(grid())).toBeNull();
    });
  });

  it("shows no handles for touch", async () => {
    fine = false;
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    expect(screen.queryAllByRole("button", { name: /planner\.resizeHandle/ })).toHaveLength(0);
  });

  it("dragging the south handle lengthens the row up to its neighbour (live preview, one store call, undo)", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    // jsdom measures no width: 20 px cells. 400 px down = 20 cells, the lettuce stops it at row 12.
    fireEvent.pointerDown(handle("s"), { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 400 });
    expect(rowNow().spanY).toBe(5);
    expect(blocks()[0].style.gridRow).toBe("4 / span 9");
    fireEvent.pointerUp(window, { clientX: 0, clientY: 400 });
    expect(rowNow()).toMatchObject({ cellX: 2, cellY: 3, spanX: 7, spanY: 9, rowDir: "length", variety: "Linda" });
    await userEvent.click(screen.getByRole("button", { name: "planner.undo" }));
    expect(rowNow()).toEqual(potatoRow);
  });

  it("a north drag moves the top-left, stops at the bed edge and keeps the row selected", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    fireEvent.pointerDown(handle("n"), { clientX: 0, clientY: 100, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 0 });
    expect(rowNow()).toMatchObject({ cellX: 2, cellY: 0, spanX: 7, spanY: 8 });
    expect(blocks()[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("a handle never shrinks the row below its minimum length, nor changes its width", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    // A sideways pull on an end handle changes nothing.
    fireEvent.pointerDown(handle("s"), { clientX: 200, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 0 });
    expect(rowNow()).toEqual(potatoRow);
    fireEvent.pointerDown(handle("s"), { clientX: 0, clientY: 200, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 0 });
    expect(rowNow()).toMatchObject({ spanX: 7, spanY: 4 });
  });

  it("arrow keys on a focused handle resize by one cell", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    handle("s").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(rowNow()).toMatchObject({ cellY: 3, spanX: 7, spanY: 6 });
  });

  async function pathMode() {
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.pathMode" }));
  }

  it("path mode: press-drag-release sets a rectangle of paths, never over blocks", async () => {
    const { cell } = renderPlanner();
    await pathMode();
    fireEvent.pointerDown(cell(0, 0)!, { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(window, { clientX: 45, clientY: 65 });
    expect(bedNow().paths).toEqual(["11-24"]);
    fireEvent.pointerUp(window, { clientX: 45, clientY: 65 });
    const paths = bedNow().paths!;
    expect(paths).toEqual(expect.arrayContaining(["11-24", "0-0", "2-0", "0-3", "1-3", "2-2"]));
    expect(paths).not.toContain("2-3");
    expect(paths).toHaveLength(1 + 12 - 1);
    expect(bedNow().cells).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "planner.undo" }));
    expect(bedNow().paths).toEqual(["11-24"]);
  });

  it("path mode: a rectangle that starts on a path removes paths", async () => {
    seed([{ ...freeBed, cells: [], paths: ["0-0", "1-0", "0-1", "1-1", "5-5"] }]);
    const { cell } = renderPlanner();
    await pathMode();
    fireEvent.pointerDown(cell(0, 0)!, { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(window, { clientX: 30, clientY: 30 });
    fireEvent.pointerUp(window, { clientX: 30, clientY: 30 });
    expect(bedNow().paths).toEqual(["5-5"]);
  });

  it("path mode: a plain click still toggles one cell", async () => {
    const { cell } = renderPlanner();
    await pathMode();
    await userEvent.click(cell(0, 20)!);
    expect(bedNow().paths).toEqual(["11-24", "0-20"]);
  });

  it("grid beds get no handles", async () => {
    seed([{ ...gridBed, cells: [{ cellX: 0, cellY: 0, plantId: "tomato" }] }]);
    const { cell } = renderPlanner("b2");
    await userEvent.click(cell(0, 0)!);
    expect(screen.queryAllByRole("button", { name: /planner\.resizeHandle/ })).toHaveLength(0);
  });

  it("a follow-up crop at the same corner as its pre-crop: its handle resizes it, not the pre-crop", async () => {
    // Potato April–July, garlic from October on the same ground, both with their top-left at (2, 3).
    const early: CellPlanting = { ...potatoRow, plantedDate: "2026-04-01", clearedDate: "2026-07-01" };
    const garlic: CellPlanting = { cellX: 2, cellY: 3, plantId: "garlic", kind: "row", spanX: 3, spanY: 5, rowDir: "length", plantedDate: "2026-10-01" };
    seed([{ ...freeBed, cells: [early, garlic] }, gridBed]);
    const { blocks } = renderPlanner();
    const card = [...blocks()].find((b) => b.getAttribute("aria-label")?.includes("garlic"));
    await userEvent.click(card!);
    fireEvent.pointerDown(handle("s"), { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 100 });
    const now = bedNow().cells;
    expect(now.find((c) => c.plantId === "garlic")).toMatchObject({ cellX: 2, cellY: 3, spanY: 10 });
    expect(now.find((c) => c.plantId === "potato")).toEqual(early);
  });
});

describe("review fixes: block drag refusals, handles, Escape, neighbours", () => {
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: fine)", media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });
  const cabbageNow = () => bedNow().cells.find((c) => c.plantId === "cabbage")!;

  /** Mouse drag of the first block (jsdom: rects at 0, 20 px cells); grabbed in its cell (1, 1). */
  async function dragBlock(blocks: () => NodeListOf<HTMLElement>, dx: number, dy: number) {
    const el = blocks()[0];
    fireEvent.mouseDown(el, { clientX: 30, clientY: 30, button: 0 });
    fireEvent.mouseMove(document, { clientX: 40, clientY: 40 });
    fireEvent.mouseMove(document, { clientX: 30 + dx, clientY: 30 + dy });
    fireEvent.mouseUp(document, { clientX: 30 + dx, clientY: 30 + dy });
    await new Promise((r) => setTimeout(r, 0));
  }

  it("dragging a block by mouse moves its top-left by the cells the pointer crossed", async () => {
    const { blocks } = renderPlanner();
    await dragBlock(blocks, 40, 100);
    expect(cabbageNow()).toMatchObject({ cellX: 4, cellY: 8, spanX: 5, spanY: 6 });
  });

  it("a too tight block dragged into the open keeps its size", async () => {
    seed([{ ...freeBed, cells: [{ ...cabbageBlock, spanY: 5 }] }]);
    const { blocks } = renderPlanner();
    // Top-left (4, 8), 5 × 5: the move's tap is its middle (6, 10); the 5 × 5 stays centred there.
    await dragBlock(blocks, 40, 100);
    expect(cabbageNow()).toMatchObject({ cellX: 4, cellY: 8, spanX: 5, spanY: 5 });
    expect(blocks()[0]).toHaveAttribute("data-too-tight");
  });

  it("a drag of a few pixels that lands on its own place changes nothing, not even a too tight size", async () => {
    seed([{ ...freeBed, cells: [{ ...cabbageBlock, spanY: 5 }] }]);
    const { blocks } = renderPlanner();
    await dragBlock(blocks, 6, 4);
    expect(cabbageNow()).toEqual({ ...cabbageBlock, spanY: 5 });
  });

  it("R while dragging turns the block, as with M", async () => {
    const { blocks } = renderPlanner();
    const el = blocks()[0];
    fireEvent.mouseDown(el, { clientX: 30, clientY: 30, button: 0 });
    fireEvent.mouseMove(document, { clientX: 40, clientY: 40 });
    fireEvent.mouseMove(document, { clientX: 70, clientY: 130 });
    fireEvent.keyDown(window, { key: "r" });
    fireEvent.mouseUp(document, { clientX: 70, clientY: 130 });
    await new Promise((r) => setTimeout(r, 0));
    // Tap (6, 11), turned 6 × 5 centred there.
    expect(cabbageNow()).toMatchObject({ rowDir: "width", cellX: 3, cellY: 9, spanX: 6, spanY: 5 });
  });

  it("with the grab offset the new top-left would lie outside the bed: it snaps to the edge", async () => {
    const { blocks } = renderPlanner();
    // Grabbed in its cell (1, 1), released 3 cells west: top-left (−1, 3) snaps to (0, 3).
    await dragBlock(blocks, -60, 0);
    expect(cabbageNow()).toMatchObject({ cellX: 0, cellY: 3, spanX: 5, spanY: 6 });
    expect(screen.queryByText("planner.moveNoFit")).not.toBeInTheDocument();
  });

  it("a block dropped over a path lands too tight beside it, like a move with M", async () => {
    const { blocks } = renderPlanner();
    // (2, 3) → (7, 19) snapped: the full 5 × 6 would cover the path 11-24; 5 × 5 above it is the largest that fits.
    await dragBlock(blocks, 120, 340);
    expect(cabbageNow()).toMatchObject({ cellX: 7, cellY: 19, spanX: 5, spanY: 5 });
    expect(blocks()[0]).toHaveAttribute("data-too-tight", "true");
  });

  it("a block dropped where even the tight size crosses a path is refused with the 'does not fit' hint", async () => {
    seed([{ ...freeBed, paths: ["7-21", "8-21", "9-21", "10-21", "11-21"] }]);
    const { blocks } = renderPlanner();
    await dragBlock(blocks, 120, 340);
    expect(cabbageNow()).toEqual(cabbageBlock);
    expect(screen.getByText("planner.moveNoFit")).toBeInTheDocument();
    expect(screen.queryByText("planner.cellTaken")).not.toBeInTheDocument();
  });

  it("dragged over the east edge (pointer still in the bed): snaps to the edge", async () => {
    const { blocks } = renderPlanner();
    // (2, 3) → (10, 3) would stick out 30 cm: it lands at (7, 3), flush with the edge.
    await dragBlock(blocks, 160, 0);
    expect(cabbageNow()).toMatchObject({ cellX: 7, cellY: 3 });
    expect(screen.queryByText("planner.moveNoFit")).not.toBeInTheDocument();
  });

  it("a drop with the pointer outside the bed simply cancels", async () => {
    const { blocks } = renderPlanner();
    await dragBlock(blocks, 400, 0);
    expect(cabbageNow()).toEqual(cabbageBlock);
    expect(screen.queryByText("planner.moveNoFit")).not.toBeInTheDocument();
  });

  describe("advanced features: size by hand with handles on all sides", () => {
    const advanced = () => useStore.setState({ advancedFeatures: true });

    it("a single gets four handles only with the setting", async () => {
      useStore.setState({ advancedFeatures: false });
      const { blocks } = renderPlanner();
      await userEvent.click(blocks()[0]);
      expect(screen.queryByRole("button", { name: "planner.resizeHandle.e" })).not.toBeInTheDocument();
      act(() => advanced());
      for (const h of ["n", "e", "s", "w"]) expect(screen.getByRole("button", { name: `planner.resizeHandle.${h}` })).toBeInTheDocument();
    });

    it("a row without the setting keeps only its ends, with it its sides too", async () => {
      seed([{ ...freeBed, cells: [potatoRow] }]);
      useStore.setState({ advancedFeatures: false });
      const { blocks } = renderPlanner();
      await userEvent.click(blocks()[0]);
      expect(screen.getByRole("button", { name: "planner.resizeHandle.n" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "planner.resizeHandle.w" })).not.toBeInTheDocument();
      act(() => advanced());
      expect(screen.getByRole("button", { name: "planner.resizeHandle.w" })).toBeInTheDocument();
    });

    it("a selected planting shows its minimum area, also in the move preview; at minimum size or unselected none", async () => {
      advanced();
      const { grid, blocks } = renderPlanner();
      const mark = (el: Element | null) => el?.querySelector<HTMLElement>("[data-min-area]") ?? null;
      expect(mark(grid())).toBeNull();
      await userEvent.click(blocks()[0]);
      expect(mark(grid())).toHaveAttribute("data-min-w", "4");
      expect(mark(grid())).toHaveAttribute("data-min-h", "5");
      await userEvent.keyboard("m");
      fireEvent.mouseMove(grid().querySelector<HTMLElement>("[role=group]")!, { clientX: 6 * 20 + 5, clientY: 20 * 20 + 5 });
      expect(mark(grid().querySelector("[data-preview]"))).not.toBeNull();
    });

    it("no minimum area mark at minimum size or without the setting", async () => {
      seed([{ ...freeBed, cells: [{ ...cabbageBlock, spanX: 4, spanY: 5 }] }]);
      advanced();
      const first = renderPlanner();
      await userEvent.click(first.blocks()[0]);
      expect(first.grid().querySelector("[data-min-area]")).toBeNull();
      first.unmount();
      seed([{ ...freeBed, cells: [cabbageBlock] }]);
      useStore.setState({ advancedFeatures: false });
      const second = renderPlanner();
      await userEvent.click(second.blocks()[0]);
      expect(second.grid().querySelector("[data-min-area]")).toBeNull();
    });

    it("the north handle one cell down: 5 × 5 too tight, the planting stays selected", async () => {
      advanced();
      const { blocks } = renderPlanner();
      await userEvent.click(blocks()[0]);
      screen.getByRole("button", { name: "planner.resizeHandle.n" }).focus();
      await userEvent.keyboard("{ArrowDown}");
      expect(cabbageNow()).toMatchObject({ cellX: 2, cellY: 4, spanX: 5, spanY: 5 });
      expect(blocks()[0]).toHaveAttribute("aria-pressed", "true");
      expect(blocks()[0]).toHaveAttribute("data-too-tight", "true");
      // Not below the limit (5 cells for 60 cm); above what it needs it may grow.
      await userEvent.keyboard("{ArrowDown}");
      expect(cabbageNow()).toMatchObject({ cellY: 4, spanY: 5 });
      screen.getByRole("button", { name: "planner.resizeHandle.e" }).focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(cabbageNow()).toMatchObject({ spanX: 6 });
    });
  });

  it("an arrow step on the north handle keeps the focus on that handle", async () => {
    seed([{ ...freeBed, cells: [potatoRow] }]);
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    screen.getByRole("button", { name: "planner.resizeHandle.n" }).focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(bedNow().cells[0]).toMatchObject({ cellX: 2, cellY: 2, spanY: 6 });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "planner.resizeHandle.n" }));
  });

  it("Escape cancels a handle drag: no change, preview gone, block stays selected", async () => {
    seed([{ ...freeBed, cells: [potatoRow] }]);
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    fireEvent.pointerDown(screen.getByRole("button", { name: "planner.resizeHandle.s" }), { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 100 });
    expect(blocks()[0].style.gridRow).toBe("4 / span 10");
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 100 });
    expect(bedNow().cells[0]).toEqual(potatoRow);
    expect(blocks()[0].style.gridRow).toBe("4 / span 5");
    expect(blocks()[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("Escape cancels a path rectangle: no paths set, path mode stays on", async () => {
    const { cell } = renderPlanner();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.pathMode" }));
    fireEvent.pointerDown(cell(0, 0)!, { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(window, { clientX: 45, clientY: 45 });
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(window, { clientX: 45, clientY: 45 });
    expect(bedNow().paths).toEqual(["11-24"]);
    expect(screen.getByText("planner.pathModeHint")).toBeInTheDocument();
  });

  it("moving by tap warns about a neighbour the planting centred on the tap is next to", async () => {
    // Cabbage 5 × 6 at (6, 15); strawberry (antagonist) at x 0–2, y 0–2. A tap on (6, 8) puts the
    // cabbage at (4, 5): 20 cm away. A rect starting at the tap would be 50 cm away (only "near").
    const big: CellPlanting = { ...cabbageBlock, cellX: 6, cellY: 15 };
    seed([{ ...freeBed, paths: [], cells: [big, { cellX: 0, cellY: 0, plantId: "strawberry", kind: "single", spanX: 3, spanY: 3, rowDir: "length" }] }]);
    const view = render(
      <ToastProvider>
        <MemoryRouter initialEntries={[{ pathname: "/", search: "?bed=b1" }]}><GardenPlanner /></MemoryRouter>
      </ToastProvider>,
    );
    const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
    await userEvent.click(grid().querySelector<HTMLElement>('[data-block][data-x="6"]')!);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    await userEvent.click(grid().querySelector<HTMLElement>('[data-x="6"][data-y="8"]')!);
    expect(cabbageNow()).toMatchObject({ cellX: 4, cellY: 5 });
    // The direct-neighbour warning comes as a toast with undo; the minimum block would only be "near".
    expect(await screen.findByText("validation.antagonistDirect")).toBeInTheDocument();
    expect(screen.queryByText("validation.antagonistNear")).not.toBeInTheDocument();
  });
});

describe("resizing a free bed in the dialog", () => {
  const renderWithToasts = () => render(
    <MemoryRouter initialEntries={["/?bed=b1"]}><ToastProvider><GardenPlanner /></ToastProvider></MemoryRouter>,
  );

  async function saveLength(text: string) {
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.editBed" }));
    const dialog = screen.getByRole("dialog");
    const length = within(dialog).getByLabelText("planner.heightM");
    await userEvent.clear(length);
    await userEvent.type(length, text);
    await userEvent.click(within(dialog).getByRole("button", { name: "common.save" }));
  }

  // Potato row y 14–23: at 2,00 m it is shortened along to 80 cm (centres 162,5 and 197,5 cm).
  const sticking: CellPlanting = { ...potatoRow, cellX: 0, cellY: 14, spanY: 10 };

  it("shrinking from 2,50 to 2,00 m clips one row, removes one, and the toast undoes it exactly", async () => {
    // A row starting beyond the new south edge has no room left: it goes.
    const outside: CellPlanting = { cellX: 8, cellY: 22, plantId: "lettuce", kind: "row", spanX: 3, spanY: 3, rowDir: "length" };
    seed([{ ...freeBed, cells: [sticking, outside], paths: ["11-24", "11-2"] }]);
    const before = structuredClone(bedNow());
    renderWithToasts();
    await saveLength("2,00");
    expect(bedNow()).toMatchObject({ height: 20 });
    expect(bedNow().cells).toHaveLength(1);
    expect(bedNow().cells[0].spanY).toBe(6);
    expect(bedNow().paths).toEqual(["11-2"]);
    expect(screen.getByText("planner.bedResizeClipped")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "common.undo" }));
    expect(bedNow()).toEqual(before);
  });

  it("undo also drops config keys added by the same save (environment change)", async () => {
    seed([{ ...freeBed, cells: [sticking], paths: [] }]);
    const before = structuredClone(bedNow());
    renderWithToasts();
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.editBed" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("radio", { name: "planner.environmentTypes.greenhouse" }));
    const length = within(dialog).getByLabelText("planner.heightM");
    await userEvent.clear(length);
    await userEvent.type(length, "2,00");
    await userEvent.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(bedNow().greenhouseConfig).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "common.undo" }));
    expect(bedNow()).toEqual(before);
    expect(bedNow()).not.toHaveProperty("greenhouseConfig");
  });

  it("the toast undo does nothing after later edits and shows a hint", async () => {
    seed([{ ...freeBed, cells: [sticking], paths: [] }]);
    renderWithToasts();
    await saveLength("2,00");
    useStore.getState().updateBed("g1", "b1", { name: "Später geändert" });
    const after = structuredClone(bedNow());
    await userEvent.click(screen.getByRole("button", { name: "common.undo" }));
    expect(bedNow()).toEqual(after);
    expect(screen.getByText("planner.bedResizeUndoStale")).toBeInTheDocument();
  });

  it("enlarging shows no clip toast and leaves blocks alone", async () => {
    renderWithToasts();
    await saveLength("3,00");
    expect(bedNow()).toMatchObject({ height: 30, cells: [cabbageBlock] });
    expect(screen.queryByText("planner.bedResizeClipped")).not.toBeInTheDocument();
  });
});

describe("bedResizeClipped text (real locales)", () => {
  const cases: Record<string, string[]> = {
    // "angepasst": shortened rows and singles moved in at the new edge alike.
    de: ["1 Block angepasst, 1 entfernt", "3 Blöcke angepasst, 2 entfernt", "1 entfernt", "2 Blöcke angepasst"],
    en: ["1 block adjusted, 1 removed", "3 blocks adjusted, 2 removed", "1 removed", "2 blocks adjusted"],
    es: ["1 bloque ajustado, 1 eliminado", "3 bloques ajustados, 2 eliminados", "1 eliminado", "2 bloques ajustados"],
    fr: ["1 bloc ajusté, 1 supprimé", "3 blocs ajustés, 2 supprimés", "1 supprimé", "2 blocs ajustés"],
  };
  for (const [l, expected] of Object.entries(cases)) {
    it(`reads right in ${l}`, async () => {
      const i18n = i18next.createInstance();
      await i18n.init({ lng: l, fallbackLng: false, resources: { [l]: { translation: JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) } } });
      const msg = (clipped: number, removed: number) => resizeToastText(i18n.t, clipped, removed);
      expect([msg(1, 1), msg(3, 2), msg(0, 1), msg(2, 0)]).toEqual(expected);
    });
  }
});

describe("moving by tap: the tapped cell becomes the centre (anchorMoveTarget)", () => {
  // Zucchini single 80 × 100 cm: 8 × 10 cells.
  const zucchini: CellPlanting = { cellX: 0, cellY: 0, plantId: "zucchini", kind: "single", spanX: 8, spanY: 10, rowDir: "length" };
  beforeEach(() => seed([{ ...freeBed, cells: [zucchini], paths: [] }]));
  const zucchiniNow = () => bedNow().cells[0];

  it("'Verschieben', then a tap: the zucchini's middle lands on the tapped cell", async () => {
    const { blocks, cell } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.moveCell" })[0]);
    await userEvent.click(cell(6, 15)!);
    expect(zucchiniNow()).toMatchObject({ cellX: 2, cellY: 10, spanX: 8, spanY: 10 });
    // Undo puts it back.
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(zucchiniNow()).toEqual(zucchini);
  });

  it("key M, then a tap: the same", async () => {
    const { blocks, cell } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("m");
    await userEvent.click(cell(6, 15)!);
    expect(zucchiniNow()).toMatchObject({ cellX: 2, cellY: 10 });
  });

  it("a tap on the moving planting itself uses the cell under the pointer, not clamped to its rect", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("m");
    // jsdom: the card's box is at 0, 20 px cells. Pointer at cell (5, 14): beyond the rect's row 9.
    fireEvent.click(blocks()[0], { clientX: 105, clientY: 285, detail: 1 });
    expect(zucchiniNow()).toMatchObject({ cellX: 1, cellY: 9 });
  });

  it("a tap near the bed edge snaps the planting flush to the edge (M, then tap)", async () => {
    const { blocks } = renderPlanner();
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("m");
    // Pointer at cell (11, 5): centred there the zucchini would stick out; it lands at (4, 0).
    fireEvent.click(blocks()[0], { clientX: 225, clientY: 105, detail: 1 });
    expect(zucchiniNow()).toMatchObject({ cellX: 4, cellY: 0 });
    expect(screen.queryByText("planner.moveNoFit")).not.toBeInTheDocument();
  });
});

describe("rotate, kind and spacing (inspector)", () => {
  const lettuce: CellPlanting = { cellX: 7, cellY: 3, plantId: "lettuce", kind: "single", spanX: 3, spanY: 3, rowDir: "length" };
  const renderWithToasts = () => {
    const view = render(
      <MemoryRouter initialEntries={["/?bed=b1"]}><ToastProvider><GardenPlanner /></ToastProvider></MemoryRouter>,
    );
    const blocks = () => view.container.querySelectorAll<HTMLElement>("[data-bed-grid] [data-block]");
    return { ...view, blocks };
  };
  const radio = (name: string) => screen.getAllByRole("radio", { name })[0];
  const cabbageNow = () => bedNow().cells.find((c) => c.plantId === "cabbage")!;

  it("rotating a single swaps its sides; Ctrl+Z restores it", async () => {
    seed([{ ...freeBed, cells: [cabbageBlock] }]);
    const { blocks } = renderWithToasts();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.rotate" })[0]);
    expect(cabbageNow()).toMatchObject({ cellX: 2, cellY: 3, spanX: 6, spanY: 5, rowDir: "width" });
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(cabbageNow()).toEqual(cabbageBlock);
  });

  it("rotating without room leaves it and shows the hint", async () => {
    seed([{ ...freeBed, cells: [cabbageBlock, lettuce] }]);
    const { blocks } = renderWithToasts();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getAllByRole("button", { name: "planner.rotate" })[0]);
    expect(cabbageNow()).toEqual(cabbageBlock);
    expect(await screen.findByText("planner.rotateNoFit")).toBeInTheDocument();
  });

  it("single → row at the top-left (N-S, width from the row spacing); Ctrl+Z restores it", async () => {
    seed([{ ...freeBed, cells: [cabbageBlock] }]);
    const { blocks } = renderWithToasts();
    await userEvent.click(blocks()[0]);
    await userEvent.click(radio("planner.kindRow"));
    expect(cabbageNow()).toMatchObject({ cellX: 2, cellY: 3, kind: "row", rowDir: "length", spanX: 6, spanY: 10 });
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(cabbageNow()).toEqual(cabbageBlock);
  });

  it("single → row without room: unchanged, hint 'Als Reihe …'", async () => {
    // Set too tight (40 cm wide) with the lettuce right beside it: not even one station of a row fits.
    const tight: CellPlanting = { ...cabbageBlock, spanX: 4 };
    seed([{ ...freeBed, cells: [tight, { ...lettuce, cellX: 6 }] }]);
    const { blocks } = renderWithToasts();
    await userEvent.click(blocks()[0]);
    await userEvent.click(radio("planner.kindRow"));
    expect(cabbageNow()).toEqual(tight);
    expect(await screen.findByText("planner.kindNoFitRow")).toBeInTheDocument();
  });

  it("row → single without room: unchanged, hint 'Als Einzelpflanze …'", async () => {
    // Potato row 40 cm long; as a single it is 40 × 70 cm and would reach the lettuce at row 7.
    const shortRow: CellPlanting = { ...potatoRow, cellY: 0, spanY: 4 };
    seed([{ ...freeBed, cells: [shortRow, { ...lettuce, cellX: 2, cellY: 6 }] }]);
    const { blocks } = renderWithToasts();
    await userEvent.click(blocks()[0]);
    await userEvent.click(radio("planner.kindSingle"));
    expect(bedNow().cells[0]).toEqual(shortRow);
    expect(await screen.findByText("planner.kindNoFitSingle")).toBeInTheDocument();
  });

  it("the clump switch goes through the spacing handler: the row gets the station width; Ctrl+Z restores it", async () => {
    seed([{ ...freeBed, cells: [potatoRow] }]);
    // The station fields need the plant's multisow switch.
    useStore.setState({ customPlants: [{ ...plants.find((p) => p.id === "potato")!, multisow: true }] });
    const { blocks } = renderWithToasts();
    await userEvent.click(blocks()[0]);
    await userEvent.click(screen.getByRole("checkbox", { name: "planner.clump" }));
    // Station spacing 30 × 30 cm (default): the row is 3 cells wide now.
    expect(bedNow().cells[0]).toMatchObject({ perStation: 2, stationSpacingCm: 30, spanX: 3, spanY: 5 });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(bedNow().cells[0]).toEqual(potatoRow);
  });
});
