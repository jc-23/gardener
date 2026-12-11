import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting, Garden } from "@/types/garden";

const catalogue = plantsData as unknown as Plant[];
const byId = (id: string) => catalogue.find((p) => p.id === id)!;

const freeBed = (cells: CellPlanting[]): Bed => ({
  id: "b1", name: "Frei", x: 0, y: 0, width: 12, height: 20, cells, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
});
const gridBed = (cells: CellPlanting[]): Bed => ({ id: "b2", name: "Raster", x: 0, y: 1, width: 4, height: 3, cells, environmentType: "outdoor_bed" });

function seed(bed: Bed, customPlants: Plant[] = []) {
  const garden: Garden = { id: "g1", name: "Garten", beds: [bed], season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants });
}
const cellsNow = () => useStore.getState().gardens[0].beds[0].cells;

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

function renderPlanner(bedId: string) {
  const view = render(
    <MemoryRouter initialEntries={[`/?bed=${bedId}`]}>
      <GardenPlanner />
    </MemoryRouter>,
  );
  const grid = () => view.container.querySelector<HTMLElement>("[data-bed-grid]")!;
  const cell = (x: number, y: number) => grid().querySelector<HTMLElement>(`[data-x="${x}"][data-y="${y}"]`)!;
  return { ...view, grid, cell };
}

// The clump values sit behind the gear; the desktop inspector comes first (the mobile sheet renders one, too).
const openClump = () => userEvent.click(screen.getAllByRole("button", { name: "planner.clumpAdjust" })[0]);
const perStationField = () => screen.queryAllByLabelText("planner.perStation")[0];

async function setField(field: HTMLElement, value: string) {
  await userEvent.clear(field);
  await userEvent.type(field, `${value}{Enter}`);
}

const zucchini: CellPlanting = { cellX: 0, cellY: 0, plantId: "zucchini", kind: "single", rowDir: "length", spanX: 10, spanY: 10 };
const onion: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "single", rowDir: "length", spanX: 1, spanY: 3 };

describe("free bed inspector: station fields only for plants sown in stations", () => {
  it("zucchini (switch off): no 'plants per station'", async () => {
    seed(freeBed([zucchini]));
    const { cell } = renderPlanner("b1");
    await userEvent.click(cell(0, 0));
    expect(perStationField()).toBeUndefined();
  });

  it("onion with the switch on: the clump switch is there (the fields only once it is on)", async () => {
    seed(freeBed([onion]), [{ ...byId("onion"), multisow: true }]);
    const { cell } = renderPlanner("b1");
    await userEvent.click(cell(0, 0));
    expect(screen.getByRole("checkbox", { name: "planner.clump" })).not.toBeChecked();
    expect(perStationField()).toBeUndefined();
  });

  it("a station already placed keeps its fields when the switch is off", async () => {
    seed(freeBed([{ ...onion, spanX: 3, spanY: 3, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 }]));
    const { cell } = renderPlanner("b1");
    await userEvent.click(cell(0, 0));
    await openClump();
    expect(perStationField()).toHaveValue(5);
    expect(screen.queryAllByLabelText("planner.stationInRow")[0]).toHaveValue(30);
  });
});

describe("grid bed: plants per station", () => {
  it("pole bean with the switch on: the field sets the cell's station, the cell shows ×4; 1 removes it", async () => {
    seed(gridBed([{ cellX: 1, cellY: 1, plantId: "bean", perStation: 5 }]), [{ ...byId("bean"), multisow: true }]);
    const { cell } = renderPlanner("b2");
    expect(cell(1, 1).querySelector("[data-multi]")).toHaveTextContent("×5");
    expect(cell(1, 1)).toHaveAccessibleName(/planner\.stationSingle/);
    await userEvent.click(cell(1, 1));
    await openClump();
    await setField(perStationField()!, "4");
    expect(cellsNow()[0].perStation).toBe(4);
    expect(cell(1, 1).querySelector("[data-multi]")).toHaveTextContent("×4");
    await setField(perStationField()!, "1");
    expect(cellsNow()[0].perStation).toBeUndefined();
    expect(cell(1, 1).querySelector("[data-multi]")).toBeNull();
  });

  it("tomato (switch off): no field", async () => {
    seed(gridBed([{ cellX: 1, cellY: 1, plantId: "tomato" }]));
    const { cell } = renderPlanner("b2");
    await userEvent.click(cell(1, 1));
    expect(perStationField()).toBeUndefined();
  });
});
