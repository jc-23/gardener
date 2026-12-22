import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { GuildPicker } from "@/components/planner/GuildPicker";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, Garden } from "@/types/garden";

const catalogue = plantsData as unknown as Plant[];
// Every plant sown in stations, so whatever auto fill picks must come as a station.
const allStations = catalogue.map((p) => ({ ...p, multisow: true }));

const gridBed: Bed = { id: "b2", name: "Raster", x: 0, y: 0, width: 4, height: 4, cells: [], environmentType: "outdoor_bed" };

function seed(customPlants: Plant[]) {
  const garden: Garden = { id: "g1", name: "Garten", beds: [gridBed], season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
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

describe("grid bed: auto fill and guilds follow the multisow switch", () => {
  it("auto fill gives every cell of a plant sown in stations its plants per station", async () => {
    seed(allStations);
    render(<MemoryRouter initialEntries={["/?bed=b2"]}><GardenPlanner /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.autoFill" }));
    await userEvent.click(screen.getByRole("button", { name: "planner.autoFillApply" }));
    expect(cellsNow().length).toBeGreaterThan(0);
    for (const c of cellsNow()) expect(c.perStation ?? 1).toBeGreaterThanOrEqual(2);
  });

  it("auto fill without the switch places plain cells", async () => {
    seed([]);
    render(<MemoryRouter initialEntries={["/?bed=b2"]}><GardenPlanner /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.autoFill" }));
    await userEvent.click(screen.getByRole("button", { name: "planner.autoFillApply" }));
    expect(cellsNow().length).toBeGreaterThan(0);
    for (const c of cellsNow()) expect(c.perStation).toBeUndefined();
  });

  it("a guild places the pole bean with its 5 per station when the switch is on", async () => {
    seed([{ ...catalogue.find((p) => p.id === "bean")!, multisow: true }]);
    render(<MemoryRouter><GuildPicker gardenId="g1" bedId="b2" bedWidth={4} bedHeight={4} /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: /guilds\.threeSisters\.name/ }));
    const beans = cellsNow().filter((c) => c.plantId === "bean");
    expect(beans.length).toBeGreaterThan(0);
    for (const b of beans) expect(b.perStation).toBe(5);
    for (const c of cellsNow().filter((c) => c.plantId !== "bean")) expect(c.perStation).toBeUndefined();
  });
});
