import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { PlantDetail } from "@/components/plants/PlantDetail";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";
import plantsData from "@/data/plants.json";

const catalog = plantsData as unknown as Plant[];
const onion = catalog.find((p) => p.id === "onion")!;
const rhubarb: Plant = {
  id: "custom-r", displayName: "Rhabarber", category: "vegetable", icon: "🌱", family: "other",
  sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null,
  harvestDaysMin: 60, harvestDaysMax: 90, spacingCm: 120, rowSpacingCm: 150,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  // Multisowing is offered in the form with the advanced features on.
  useStore.setState({ customPlants: [], advancedFeatures: true });
});

function renderForm(plant?: Plant) {
  render(
    <ToastProvider>
      <CustomPlantForm open onClose={vi.fn()} onDeleted={vi.fn()} plant={plant} />
    </ToastProvider>,
  );
}

const switchBox = () => screen.getByRole("checkbox", { name: "plants.form.multisowOn" });
const perStation = () => screen.queryByLabelText("plants.form.multisowPerStation");
const inRow = () => screen.getByLabelText("plants.form.multisowInRowCm");
const betweenRows = () => screen.getByLabelText("plants.form.multisowBetweenRowsCm");

describe("plant form: multisowing", () => {
  it("catalogue onion: off, values hidden; switching on shows 5 / 30 / 30 and saves only the switch", async () => {
    const user = userEvent.setup();
    renderForm(onion);
    expect(switchBox()).not.toBeChecked();
    expect(perStation()).toBeNull();
    await user.click(switchBox());
    expect(perStation()).toHaveValue("5");
    expect(inRow()).toHaveValue("30");
    expect(betweenRows()).toHaveValue("30");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: "onion", multisow: true, multisowPerStation: 5, multisowInRowCm: 30, multisowBetweenRowsCm: 30 });
  });

  it("an edited onion opens with the switch on; reset to catalogue removes it", async () => {
    const user = userEvent.setup();
    const edited = { ...onion, multisow: true };
    useStore.setState({ customPlants: [edited] });
    renderForm(edited);
    expect(switchBox()).toBeChecked();
    await user.click(screen.getByRole("button", { name: "plants.resetCatalog" }));
    const buttons = await screen.findAllByRole("button", { name: "plants.resetCatalog" });
    await user.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(useStore.getState().customPlants).toEqual([]));
  });

  it("custom plant: switching on shows 2 / 30 / 30; 1 per station is saved as 2", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [rhubarb] });
    renderForm(rhubarb);
    await user.click(switchBox());
    expect(perStation()).toHaveValue("2");
    expect(inRow()).toHaveValue("30");
    await user.clear(perStation()!);
    await user.type(perStation()!, "1");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants[0]).toMatchObject({ multisow: true, multisowPerStation: 2 });
  });
});

describe("plant form: station spacing on leaving the field", () => {
  it("empty or 0 falls back to the plant's value, over 500 shows 500", async () => {
    renderForm(catalog.find((p) => p.id === "pea"));
    await userEvent.click(switchBox());
    await userEvent.clear(betweenRows());
    await userEvent.type(betweenRows(), "0");
    await userEvent.tab();
    expect(betweenRows()).toHaveValue("75");
    await userEvent.clear(inRow());
    await userEvent.type(inRow(), "900");
    await userEvent.tab();
    expect(inRow()).toHaveValue("500");
  });
});

describe("plant detail: multisowing", () => {
  const renderDetail = (plant: Plant) => render(
    <MemoryRouter>
      <PlantDetail plant={plant} onBack={vi.fn()} onSelectPlant={vi.fn()} onEdit={vi.fn()} />
    </MemoryRouter>,
  );

  it("switch on: the spacing tile has a station part (plants per station, spacing) and a single-plant part", () => {
    renderDetail({ ...onion, multisow: true });
    expect(screen.getByText("plants.detail.spacingTitle")).toBeInTheDocument();
    const station = screen.getByRole("group", { name: "plants.detail.stationPlanting" });
    expect(within(station).getByText("plants.detail.perStation").nextSibling).toHaveTextContent("5");
    expect(within(station).getByText("plants.detail.inRow").nextSibling).toHaveTextContent("30 common.cm");
    expect(within(station).getByText("plants.detail.betweenRows").nextSibling).toHaveTextContent("30 common.cm");
    const single = screen.getByRole("group", { name: "plants.detail.singlePlanting" });
    expect(within(single).getByText("plants.detail.inRow").nextSibling).toHaveTextContent("10 common.cm");
    expect(within(single).getByText("plants.detail.betweenRows").nextSibling).toHaveTextContent("30 common.cm");
  });

  it("switch off: the same tile with only the single-plant spacing, no part headings", () => {
    renderDetail(onion);
    expect(screen.getByText("plants.detail.spacingTitle")).toBeInTheDocument();
    expect(screen.getByText("plants.detail.inRow").nextSibling).toHaveTextContent("10 common.cm");
    expect(screen.getByText("plants.detail.betweenRows").nextSibling).toHaveTextContent("30 common.cm");
    expect(screen.queryByText("plants.detail.stationPlanting")).toBeNull();
    expect(screen.queryByText("plants.detail.singlePlanting")).toBeNull();
    expect(screen.queryByText("plants.detail.perStation")).toBeNull();
  });
});
