import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, Garden } from "@/types/garden";

const catalog = plantsData as unknown as Plant[];
const onion = catalog.find((p) => p.id === "onion")!;
const rhubarb: Plant = {
  id: "custom-r", displayName: "Rhabarber", category: "vegetable", icon: "🌱", family: "other",
  sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null,
  harvestDaysMin: 60, harvestDaysMax: 90, spacingCm: 120, rowSpacingCm: 150,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};
const freeBed: Bed = { id: "f", name: "Frei", x: 0, y: 0, width: 12, height: 25, layout: "free", cellSizeCm: 10, cells: [], paths: [], environmentType: "outdoor_bed" };
const gridBed: Bed = { id: "g", name: "Raster", x: 0, y: 1, width: 4, height: 3, cells: [], environmentType: "outdoor_bed" };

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
  const garden: Garden = { id: "g1", name: "Garten", beds: [gridBed, freeBed], season: "2026", createdAt: "x", updatedAt: "x" };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures: false });
});

async function openNewBed() {
  render(<MemoryRouter initialEntries={["/"]}><ToastProvider><GardenPlanner /></ToastProvider></MemoryRouter>);
  await userEvent.click(screen.getAllByRole("button", { name: "planner.addBed" })[0]);
  return screen.getByRole("dialog");
}

describe("advanced mode: new beds", () => {
  it("without the mode a new bed has no layout choice and is a grid bed", async () => {
    const dialog = await openNewBed();
    expect(within(dialog).queryByRole("radio", { name: "planner.bedLayoutFree" })).not.toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("planner.bedName"), "Neu");
    await userEvent.click(within(dialog).getByRole("button", { name: "common.save" }));
    const created = useStore.getState().gardens[0].beds.at(-1)!;
    expect(created.name).toBe("Neu");
    expect(created).not.toHaveProperty("layout");
  });

  it("with the mode the layout choice is there", async () => {
    useStore.setState({ advancedFeatures: true });
    const dialog = await openNewBed();
    expect(within(dialog).getByRole("radio", { name: "planner.bedLayoutFree" })).toBeInTheDocument();
  });

  it("editing an existing free bed works without the mode", async () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: "/", search: "?bed=f" }]}><ToastProvider><GardenPlanner /></ToastProvider></MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "planner.bedActions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "planner.editBed" }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("planner.bedName");
    await userEvent.clear(name);
    await userEvent.type(name, "Frei Süd");
    await userEvent.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(useStore.getState().gardens[0].beds.find((b) => b.id === "f")).toMatchObject({ name: "Frei Süd", layout: "free", cellSizeCm: 10 });
  });
});

function renderForm(plant?: Plant) {
  render(<ToastProvider><CustomPlantForm open onClose={vi.fn()} onDeleted={vi.fn()} plant={plant} /></ToastProvider>);
}
const multisowBox = () => screen.queryByRole("checkbox", { name: "plants.form.multisowOn" });

describe("advanced mode: plant form", () => {
  it("without the mode the plant form hides multisowing", () => {
    renderForm();
    expect(multisowBox()).not.toBeInTheDocument();
  });

  it("with the mode it is there", () => {
    useStore.setState({ advancedFeatures: true });
    renderForm();
    expect(multisowBox()).toBeInTheDocument();
  });

  it("a plant that sows in clumps shows it anyway", () => {
    const clumped = { ...rhubarb, multisow: true, multisowPerStation: 3 };
    useStore.setState({ customPlants: [clumped] });
    renderForm(clumped);
    expect(multisowBox()).toBeChecked();
  });

  it("saving with the hidden section changes no plant data", async () => {
    useStore.setState({ customPlants: [rhubarb] });
    renderForm(rhubarb);
    const name = screen.getByLabelText(/plants.customName/);
    await userEvent.clear(name);
    await userEvent.type(name, "Rhabarber rot");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants[0];
    expect(saved.displayName).toBe("Rhabarber rot");
    expect(saved).not.toHaveProperty("multisow");
    expect(saved).not.toHaveProperty("multisowPerStation");
  });

  it("a catalogue plant edited without the mode gets no multisowing fields", async () => {
    renderForm(onion);
    const spacing = screen.getByLabelText(/plants.form.spacingCm/);
    await userEvent.clear(spacing);
    await userEvent.type(spacing, "12");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants[0];
    expect(saved).toMatchObject({ id: "onion", spacingCm: 12 });
    expect(saved).not.toHaveProperty("multisow");
  });
});
