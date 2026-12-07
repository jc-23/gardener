import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { PlantDetail } from "@/components/plants/PlantDetail";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";
import plantsData from "@/data/plants.json";

const catalog = plantsData as unknown as Plant[];
const leek = catalog.find((p) => p.id === "leek")!;
const tomato = catalog.find((p) => p.id === "tomato")!;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ customPlants: [] });
});

function renderForm(plant?: Plant) {
  return render(
    <ToastProvider>
      <CustomPlantForm open onClose={vi.fn()} onDeleted={vi.fn()} plant={plant} />
    </ToastProvider>,
  );
}
const frostBox = () => screen.getByRole("checkbox", { name: "plants.form.harvestEndsAtFrost" });

describe("plant form: harvest ends at the first frost", () => {
  it("catalogue leek: off; switched on, only the switch is stored; reset removes it", async () => {
    const user = userEvent.setup();
    const { unmount } = renderForm(leek);
    expect(frostBox()).not.toBeChecked();
    await user.click(frostBox());
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved).toEqual([{ ...leek, family: "amaryllidaceae", harvestEndsAtFrost: true }]);
    unmount();

    renderForm(saved[0]);
    expect(frostBox()).toBeChecked();
    await user.click(screen.getByRole("button", { name: "plants.resetCatalog" }));
    const buttons = await screen.findAllByRole("button", { name: "plants.resetCatalog" });
    await user.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(useStore.getState().customPlants).toEqual([]));
  });

  it("a new custom plant starts with the switch on", () => {
    renderForm();
    expect(frostBox()).toBeChecked();
  });
});

describe("plant detail: harvest tile", () => {
  const renderDetail = (plant: Plant) => render(
    <MemoryRouter>
      <PlantDetail plant={plant} onBack={vi.fn()} onSelectPlant={vi.fn()} onEdit={vi.fn()} />
    </MemoryRouter>,
  );

  it("tomato: says the harvest ends at the first frost", () => {
    renderDetail(tomato);
    expect(screen.getByText("plants.detail.endsAtFrost")).toBeInTheDocument();
  });

  it("leek: says nothing about it", () => {
    renderDetail(leek);
    expect(screen.queryByText("plants.detail.endsAtFrost")).toBeNull();
  });
});
