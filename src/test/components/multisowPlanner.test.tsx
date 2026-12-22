import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, Garden } from "@/types/garden";

const catalogue = plantsData as unknown as Plant[];
const byId = (id: string) => catalogue.find((p) => p.id === id)!;

const freeBed: Bed = {
  id: "b1", name: "Frei", x: 0, y: 0, width: 12, height: 20, cells: [], layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed",
};
const gridBed: Bed = { id: "b2", name: "Raster", x: 0, y: 1, width: 4, height: 3, cells: [], environmentType: "outdoor_bed" };

function seed(customPlants: Plant[]) {
  const garden: Garden = { id: "g1", name: "Garten", beds: [freeBed, gridBed], season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants });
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
});

function renderPlanner(bedId: string, placePlantId: string) {
  const view = render(
    <MemoryRouter initialEntries={[{ pathname: "/", search: `?bed=${bedId}`, state: { placePlantId } }]}>
      <GardenPlanner />
    </MemoryRouter>,
  );
  const cell = (x: number, y: number) => view.container.querySelector<HTMLElement>(`[data-bed-grid] [data-x="${x}"][data-y="${y}"]`)!;
  return { ...view, cell };
}

describe("placing with the multisow switch", () => {
  it("grid bed: a pole bean with the switch on gets its 5 per station", async () => {
    seed([{ ...byId("bean"), multisow: true }]);
    const { cell } = renderPlanner("b2", "bean");
    await userEvent.click(cell(1, 1));
    expect(bedNow("b2").cells).toEqual([expect.objectContaining({ cellX: 1, cellY: 1, plantId: "bean", perStation: 5 })]);
  });

  it("grid bed: a plant without the switch gets no plants per station (catalogue onion has a preset, switch off)", async () => {
    seed([]);
    const { cell } = renderPlanner("b2", "onion");
    await userEvent.click(cell(1, 1));
    const placed = bedNow("b2").cells.find((c) => c.cellX === 1 && c.cellY === 1)!;
    expect(placed.plantId).toBe("onion");
    expect(placed).not.toHaveProperty("perStation");
  });

  it("free bed: an onion with the switch on is placed as a station of 5, 30 × 30 cm", async () => {
    seed([{ ...byId("onion"), multisow: true }]);
    const { cell } = renderPlanner("b1", "onion");
    // Touch: the first tap previews, the second (inside it) places.
    await userEvent.click(cell(5, 5));
    await userEvent.click(cell(5, 5));
    expect(bedNow("b1").cells).toEqual([expect.objectContaining({ plantId: "onion", kind: "single", perStation: 5, spanX: 3, spanY: 3 })]);
  });
});
