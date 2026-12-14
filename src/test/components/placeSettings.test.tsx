import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const free = (id: string, width: number, height: number, cells: CellPlanting[] = []): Bed => ({
  id, name: id, x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, cells, paths: [], environmentType: "outdoor_bed",
});
const gridBed: Bed = { id: "g", name: "Raster", x: 0, y: 1, width: 4, height: 3, cells: [], environmentType: "outdoor_bed" };
const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  const garden: Garden = { id: "g1", name: "Garten", beds: [free("big", 30, 30), free("narrow", 8, 30), gridBed], season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures: true });
});

function renderPlanner(bedId: string, placePlantId?: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}`, state: placePlantId ? { placePlantId } : null }]}>
      <ToastProvider><GardenPlanner /></ToastProvider>
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]:not([data-block])`)!;
  // Touch (no fine pointer in jsdom): the first tap previews, the second sets.
  const tap = async (x: number, y: number) => {
    await userEvent.click(cell(x, y));
    await userEvent.click(cell(x, y));
  };
  const settings = () => view.container.querySelector<HTMLElement>("aside [data-place-settings]");
  const radio = (name: string) => within(settings()!).getByRole("radio", { name });
  const preview = () => grid().querySelector<HTMLElement>("[data-preview]");
  return { ...view, grid, cell, tap, settings, radio, preview };
}
const pick = async (id: string) => {
  const search = screen.getAllByLabelText("plants.search")[0];
  await userEvent.clear(search);
  await userEvent.type(search, id);
  const list = screen.getAllByLabelText("palette.listLabel")[0];
  await userEvent.click((await within(list).findAllByRole("button", { name: new RegExp(id, "i") }))[0]);
};

describe("place settings", () => {
  it("a row across is chosen first and set like that, its preview shows the direction", async () => {
    const { radio, cell, tap, preview, grid } = renderPlanner("big", "potato");
    await userEvent.click(radio("planner.kindRow"));
    await userEvent.click(radio("planner.dirWidth"));
    await userEvent.click(cell(3, 10));
    expect(preview()!.querySelector("[data-row-arrow]")).toHaveAttribute("data-row-arrow", "width");
    const shown = preview()!.style.cssText;
    await userEvent.click(cell(3, 10));
    const placed = bedNow("big").cells[0];
    expect(placed).toMatchObject({ plantId: "potato", kind: "row", rowDir: "width", spanX: 10, spanY: 7 });
    expect(shown).toContain(`${placed.cellX + 1} / span 10`);
    // The bed stays calm: no arrow on a row that is not selected.
    expect(grid().querySelector("[data-block] [data-row-arrow]")).toBeNull();
    // More of the same without setting anything again.
    await tap(3, 20);
    expect(bedNow("big").cells[1]).toMatchObject({ kind: "row", rowDir: "width", spanX: 10 });
  });

  it("R and the direction switch are one setting", async () => {
    const { radio } = renderPlanner("big", "potato");
    await userEvent.click(radio("planner.kindRow"));
    expect(radio("planner.dirLength")).toBeChecked();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("r");
    expect(radio("planner.dirWidth")).toBeChecked();
    expect(screen.getByRole("button", { name: "planner.rotatePreview" })).toHaveAttribute("aria-pressed", "true");
  });

  it("length and width are set as typed; the next plant keeps only kind, direction and length", async () => {
    const { radio, settings, tap } = renderPlanner("big", "potato");
    await userEvent.click(radio("planner.kindRow"));
    const length = within(settings()!).getByLabelText("planner.rowLength");
    await userEvent.clear(length);
    await userEvent.type(length, "150{Enter}");
    const width = within(settings()!).getByLabelText("planner.blockWidth");
    await userEvent.clear(width);
    await userEvent.type(width, "90{Enter}");
    await tap(5, 5);
    expect(bedNow("big").cells[0]).toMatchObject({ rowDir: "length", spanX: 9, spanY: 15 });
    await pick("garlic");
    expect(radio("planner.kindRow")).toBeChecked();
    await tap(20, 5);
    expect(bedNow("big").cells[1]).toMatchObject({ plantId: "garlic", kind: "row", rowDir: "length", spanX: 3, spanY: 15 });
  });

  it("a long row turned in a narrow bed ends at its edge and gets its length back", async () => {
    const { radio, settings } = renderPlanner("narrow", "potato");
    await userEvent.click(radio("planner.kindRow"));
    const length = () => within(settings()!).getByLabelText("planner.rowLength");
    await userEvent.clear(length());
    await userEvent.type(length(), "200{Enter}");
    await userEvent.click(radio("planner.dirWidth"));
    expect(length()).toHaveValue(80);
    await userEvent.click(radio("planner.dirLength"));
    expect(length()).toHaveValue(200);
  });

  it("another bed starts with a single again", async () => {
    const { radio } = renderPlanner("big", "potato");
    await userEvent.click(radio("planner.kindRow"));
    await userEvent.click(screen.getByRole("button", { name: "planner.allBeds" }));
    await userEvent.click(screen.getAllByRole("button", { name: /narrow/ })[0]);
    await pick("potato");
    expect(radio("planner.kindSingle")).toBeChecked();
  });

  it("turning is off for a square single", async () => {
    renderPlanner("big", "lettuce");
    expect(screen.getByRole("button", { name: "planner.rotatePreview" })).toBeDisabled();
  });

  it("none in a grid bed, for a pasted copy or a plant group", async () => {
    const grid = renderPlanner("g", "tomato");
    expect(grid.settings()).toBeNull();
    grid.unmount();
    const { tap, settings, grid: bedGrid } = renderPlanner("big", "potato");
    await tap(5, 5);
    await userEvent.click(bedGrid().querySelector<HTMLElement>("[data-block]")!);
    await userEvent.keyboard("{Control>}c{/Control}{Control>}v{/Control}");
    expect(settings()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getAllByRole("button", { name: /planner\.group\.milpa/ })[0]);
    expect(settings()).toBeNull();
  });

  it("the row length survives a change made while it is cut to a narrow bed", async () => {
    const { radio, settings } = renderPlanner("narrow", "potato");
    const field = (name: string) => within(settings()!).getByLabelText(name);
    await userEvent.click(radio("planner.kindRow"));
    await userEvent.clear(field("planner.rowLength"));
    await userEvent.type(field("planner.rowLength"), "200{Enter}");
    await userEvent.click(radio("planner.dirWidth"));
    await userEvent.clear(field("planner.blockWidth"));
    await userEvent.type(field("planner.blockWidth"), "60{Enter}");
    expect(field("planner.rowLength")).toHaveValue(80);
    await userEvent.click(radio("planner.dirLength"));
    expect(field("planner.rowLength")).toHaveValue(200);
    expect(field("planner.blockWidth")).toHaveValue(60);
  });

  it("a single at the south edge stays selected when the row moves up; undo selects it again", async () => {
    const { tap, grid, container } = renderPlanner("big", "potato");
    await tap(5, 27);
    const before = bedNow("big").cells[0];
    await userEvent.click(grid().querySelector<HTMLElement>("[data-block]")!);
    const aside = container.querySelector<HTMLElement>("aside")!;
    await userEvent.click(within(aside).getByRole("radio", { name: "planner.kindRow" }));
    expect(bedNow("big").cells[0].cellY).toBeLessThan(before.cellY);
    expect(grid().querySelector("[data-block]")).toHaveAttribute("aria-pressed", "true");
    expect(within(aside).getByRole("radio", { name: "planner.kindRow" })).toBeChecked();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow("big").cells[0]).toEqual(before);
    expect(grid().querySelector("[data-block]")).toHaveAttribute("aria-pressed", "true");
  });

  it("the selected row shows its direction", async () => {
    const { radio, tap, grid } = renderPlanner("big", "potato");
    await userEvent.click(radio("planner.kindRow"));
    await tap(5, 5);
    await userEvent.click(grid().querySelector<HTMLElement>("[data-block]")!);
    expect(grid().querySelector("[data-block] [data-row-arrow]")).toHaveAttribute("data-row-arrow", "length");
  });
});
