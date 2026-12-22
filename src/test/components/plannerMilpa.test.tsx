import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Bed, Garden } from "@/types/garden";

const free = (id: string, width: number, height: number): Bed => ({
  id, name: id, x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, cells: [], paths: [], environmentType: "outdoor_bed",
});
const gridBed: Bed = { id: "g", name: "Raster", x: 0, y: 1, width: 4, height: 3, cells: [], environmentType: "outdoor_bed" };

function seed(advancedFeatures: boolean) {
  const garden: Garden = { id: "g1", name: "Garten", beds: [free("b6", 12, 50), gridBed], season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures });
}
const bedNow = (id: string) => useStore.getState().gardens[0].beds.find((b) => b.id === id)!;

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); });
  seed(true);
});

function renderPlanner(bedId: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}` }]}>
      <ToastProvider><GardenPlanner /></ToastProvider>
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]:not([data-block])`)!;
  const tap = async (x: number, y: number) => { await userEvent.click(cell(x, y)); await userEvent.click(cell(x, y)); };
  return { ...view, grid, tap };
}
const groupEntry = () => screen.queryAllByRole("button", { name: /planner\.group\.milpa/ })[0] ?? null;

describe("placing a milpa group from the palette", () => {
  it("without advanced features there is no entry", () => {
    seed(false);
    renderPlanner("b6");
    expect(groupEntry()).toBeNull();
  });

  it("a grid bed has no entry", () => {
    renderPlanner("g");
    expect(groupEntry()).toBeNull();
  });

  it("tap the entry, then the bed: one group 12 × 15 cells", async () => {
    const { tap } = renderPlanner("b6");
    await userEvent.click(groupEntry()!);
    expect(groupEntry()).toHaveAttribute("aria-pressed", "true");
    await tap(6, 10);
    const [c] = bedNow("b6").cells;
    expect(c).toMatchObject({ plantId: "corn", kind: "group", spanX: 12, spanY: 15 });
    expect(c.group?.members.map((m) => m.role)).toEqual(["corn", "bean", "squash"]);
  });

  it("Esc ends placing the group", async () => {
    renderPlanner("b6");
    await userEvent.click(groupEntry()!);
    await userEvent.keyboard("{Escape}");
    expect(groupEntry()).toHaveAttribute("aria-pressed", "false");
  });

  it("the search finds it as Drei Schwestern, Three Sisters and Milpa", async () => {
    renderPlanner("b6");
    const search = screen.getAllByLabelText("plants.search")[0];
    for (const q of ["Drei Schwestern", "three sisters", "milpa"]) {
      await userEvent.clear(search);
      await userEvent.type(search, q);
      const list = screen.getAllByLabelText("palette.listLabel")[0];
      expect(await within(list).findByRole("button", { name: /planner\.group\.milpa/ })).toBeInTheDocument();
    }
    await userEvent.clear(search);
    await userEvent.type(search, "tomato");
    const list = screen.getAllByLabelText("palette.listLabel")[0];
    await waitFor(() => expect(within(list).queryByRole("button", { name: /planner\.group\.milpa/ })).toBeNull());
    expect(within(list).getAllByRole("button", { name: /tomato/i }).length).toBeGreaterThan(0);
  });
});
