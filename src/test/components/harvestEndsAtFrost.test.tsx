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
const harvestEnd = () => screen.getByRole("combobox", { name: "plants.form.harvestEnd" }) as HTMLSelectElement;
const bean = catalog.find((p) => p.id === "bean")!;

describe("plant form: harvest end", () => {
  it("catalogue leek: winter-hardy; continuous stores the frost switch, the list keeps it continuous; reset removes it", async () => {
    const user = userEvent.setup();
    const { unmount } = renderForm(leek);
    expect(harvestEnd().value).toBe("hardy");
    await user.selectOptions(harvestEnd(), "continuous");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    // leek is on the catalogue list: only the changed frost switch is stored
    expect(saved).toEqual([{ ...leek, family: "amaryllidaceae", harvestEndsAtFrost: true }]);
    unmount();

    renderForm(saved[0]);
    expect(harvestEnd().value).toBe("continuous");
    await user.click(screen.getByRole("button", { name: "plants.resetCatalog" }));
    const buttons = await screen.findAllByRole("button", { name: "plants.resetCatalog" });
    await user.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(useStore.getState().customPlants).toEqual([]));
  });

  it("catalogue leek set to 'at the frost at the latest' stores both fields", async () => {
    const user = userEvent.setup();
    renderForm(leek);
    await user.selectOptions(harvestEnd(), "frost");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants).toEqual([{ ...leek, family: "amaryllidaceae", harvestEndsAtFrost: true, harvestContinuous: false }]);
  });

  it("catalogue tomato: continuous; set to 'at the frost at the latest' stores only harvestContinuous", async () => {
    const user = userEvent.setup();
    renderForm(tomato);
    expect(harvestEnd().value).toBe("continuous");
    await user.selectOptions(harvestEnd(), "frost");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const [saved] = useStore.getState().customPlants;
    expect(saved.harvestContinuous).toBe(false);
    expect(saved.harvestEndsAtFrost).toBe(tomato.harvestEndsAtFrost);
  });

  it("a new custom plant starts with 'at the frost at the latest'", () => {
    renderForm();
    expect(harvestEnd().value).toBe("frost");
  });

  it("a custom plant marked continuous opens as continuous", () => {
    renderForm({ ...bean, id: "custom-zapallito", displayName: "Zapallito", harvestContinuous: true });
    expect(harvestEnd().value).toBe("continuous");
  });
});

describe("plant detail: harvest tile", () => {
  const renderDetail = (plant: Plant) => render(
    <MemoryRouter>
      <PlantDetail plant={plant} onBack={vi.fn()} onSelectPlant={vi.fn()} onEdit={vi.fn()} />
    </MemoryRouter>,
  );

  it("tomato: says it bears until the first frost", () => {
    renderDetail(tomato);
    expect(screen.getByText("plants.detail.continuousToFrost")).toBeInTheDocument();
    expect(screen.queryByText("plants.detail.endsAtFrost")).toBeNull();
  });

  it("bean: says the harvest ends at the first frost", () => {
    renderDetail(bean);
    expect(screen.getByText("plants.detail.endsAtFrost")).toBeInTheDocument();
  });

  it("leek: says nothing about it", () => {
    renderDetail(leek);
    expect(screen.queryByText("plants.detail.endsAtFrost")).toBeNull();
    expect(screen.queryByText("plants.detail.continuousToFrost")).toBeNull();
  });
});
