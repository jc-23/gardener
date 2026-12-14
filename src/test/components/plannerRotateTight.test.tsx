import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

/** Pumpkin 100 × 200 cm = 10 × 20 cells, upright, top-left at (0, 0). */
const pumpkinBlock: CellPlanting = { cellX: 0, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20, variety: "Hokkaido" };

const free = (id: string, width: number, height: number, cells: CellPlanting[] = []): Bed => ({
  id, name: id, x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, cells, paths: [], environmentType: "outdoor_bed",
});
const gridBed: Bed = { id: "g", name: "Raster", x: 0, y: 1, width: 4, height: 3, cells: [], environmentType: "outdoor_bed" };

function seed(beds: Bed[]) {
  const garden: Garden = { id: "g1", name: "Garten", beds, season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [] });
}
const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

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
  seed([free("big", 30, 30), free("short", 16, 19), free("flat", 25, 12), free("with", 30, 30, [pumpkinBlock]), gridBed]);
});

function renderPlanner(bedId: string, placePlantId?: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}`, state: placePlantId ? { placePlantId } : null }]}>
      <ToastProvider><GardenPlanner /></ToastProvider>
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]:not([data-block])`)!;
  const blocks = () => grid().querySelectorAll<HTMLElement>("[data-block]");
  // Touch (no fine pointer in jsdom): the first tap previews, the second sets.
  const tap = async (x: number, y: number) => {
    await userEvent.click(cell(x, y));
    await userEvent.click(cell(x, y));
  };
  return { ...view, grid, cell, blocks, tap };
}

const pickPumpkin = async () => {
  await userEvent.type(screen.getAllByLabelText("plants.search")[0], "pumpkin");
  const list = screen.getAllByLabelText("palette.listLabel")[0];
  await userEvent.click((await within(list).findAllByRole("button", { name: /pumpkin/i }))[0]);
};

describe("turning before placing", () => {
  it("R turns the preview and the placed planting", async () => {
    const { tap } = renderPlanner("big", "pumpkin");
    await userEvent.keyboard("r");
    await tap(15, 15);
    expect(bedNow("big").cells[0]).toMatchObject({ plantId: "pumpkin", rowDir: "width", spanX: 20, spanY: 10 });
  });

  it("the ↻ button turns on touch; a grid bed has none", async () => {
    const { tap, unmount } = renderPlanner("big", "pumpkin");
    const button = screen.getByRole("button", { name: "planner.rotatePreview" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    await tap(15, 15);
    expect(bedNow("big").cells[0]).toMatchObject({ rowDir: "width" });
    unmount();
    renderPlanner("g", "tomato");
    expect(screen.queryByRole("button", { name: "planner.rotatePreview" })).not.toBeInTheDocument();
  });

  it("the direction stays for the next plant of the same bed", async () => {
    const { tap } = renderPlanner("big", "pumpkin");
    await userEvent.keyboard("r");
    await userEvent.keyboard("{Escape}");
    await pickPumpkin();
    await tap(15, 15);
    expect(bedNow("big").cells[0]).toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });
  });

  it("only turned it fits: red before R, set after", async () => {
    const { tap, cell } = renderPlanner("flat", "pumpkin");
    await userEvent.click(cell(12, 6));
    expect(screen.getAllByText("planner.previewNoFit").length).toBeGreaterThan(0);
    await userEvent.keyboard("r");
    await tap(12, 6);
    expect(bedNow("flat").cells[0]).toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });
  });

  it("R in a text field and Ctrl+R do not turn", async () => {
    const { tap } = renderPlanner("big", "pumpkin");
    await userEvent.type(screen.getAllByLabelText("plants.search")[0], "r");
    await userEvent.keyboard("{Control>}r{/Control}");
    (document.activeElement as HTMLElement | null)?.blur();
    await tap(15, 15);
    expect(bedNow("big").cells[0]).toMatchObject({ rowDir: "length" });
  });
});

describe("turning while moving and pasting", () => {
  it("M, R, tap: turned and moved in one step; Ctrl+Z restores", async () => {
    const { blocks, tap } = renderPlanner("with");
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("m");
    await userEvent.keyboard("r");
    await tap(20, 25);
    expect(bedNow("with").cells).toEqual([{ ...pumpkinBlock, rowDir: "width", cellX: 10, cellY: 20, spanX: 20, spanY: 10 }]);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow("with").cells).toEqual([pumpkinBlock]);
  });

  it("Ctrl+V, R: the copy is pasted turned", async () => {
    const { blocks, tap } = renderPlanner("with");
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("{Control>}c{/Control}{Control>}v{/Control}");
    await userEvent.keyboard("r");
    await tap(20, 25);
    expect(bedNow("with").cells[1]).toEqual({ ...pumpkinBlock, rowDir: "width", cellX: 10, cellY: 20, spanX: 20, spanY: 10 });
  });
});

describe("placing too tight", () => {
  it("10 cm too short: the preview says so, the pumpkin is set smaller with ⚠", async () => {
    const { cell, blocks } = renderPlanner("short", "pumpkin");
    await userEvent.click(cell(8, 9));
    expect(screen.getAllByText(/planner.previewTight/).length).toBeGreaterThan(0);
    await userEvent.click(cell(8, 9));
    expect(bedNow("short").cells[0]).toMatchObject({ spanX: 10, spanY: 19 });
    expect(blocks()[0]).toHaveAttribute("data-too-tight", "true");
  });
});

describe("turning on touch keeps the first tap", () => {
  it("tap (red), ↻: the same spot is shown turned, the next tap there sets it", async () => {
    const { cell } = renderPlanner("flat", "pumpkin");
    await userEvent.click(cell(12, 6));
    expect(screen.getAllByText("planner.previewNoFit").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "planner.rotatePreview" }));
    expect(screen.getAllByText("planner.tapAgain").length).toBeGreaterThan(0);
    await userEvent.click(cell(12, 6));
    expect(bedNow("flat").cells[0]).toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });
  });
});

describe("turning a square planting", () => {
  it("M, R, tap on itself: nothing changes, move mode ends", async () => {
    const square: CellPlanting = { cellX: 0, cellY: 0, plantId: "rosemary", kind: "single", rowDir: "length", spanX: 6, spanY: 6 };
    seed([free("sq", 30, 30, [square])]);
    const { blocks } = renderPlanner("sq");
    await userEvent.click(blocks()[0]);
    await userEvent.keyboard("m");
    await userEvent.keyboard("r");
    // Touch: tap the planting itself twice (preview, then set).
    await userEvent.click(blocks()[0]);
    await userEvent.click(blocks()[0]);
    expect(bedNow("sq").cells).toEqual([square]);
    expect(screen.queryByRole("button", { name: "planner.rotatePreview" })).not.toBeInTheDocument();
  });
});
