import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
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
