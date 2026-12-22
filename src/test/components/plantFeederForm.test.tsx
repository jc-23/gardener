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
const byId = (id: string) => catalog.find((p) => p.id === id)!;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ customPlants: [], gardens: [], harvests: [], seeds: [] });
});

function renderForm(plant?: Plant) {
  return render(
    <ToastProvider>
      <CustomPlantForm open onClose={vi.fn()} onDeleted={vi.fn()} plant={plant} />
    </ToastProvider>,
  );
}
const feeder = () => screen.getByRole("combobox", { name: "plants.form.feeder" }) as HTMLSelectElement;

describe("plant form: nutrient demand", () => {
  it("catalogue radish set to medium stores only that change", async () => {
    const user = userEvent.setup();
    const radish = byId("radish");
    renderForm(radish);
    expect(feeder().value).toBe("light");
    await user.selectOptions(feeder(), "medium");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants).toEqual([{ ...radish, family: "brassicaceae", feeder: "medium" }]);
  });

  it("an unchanged catalogue plant stores no feeder change", async () => {
    const user = userEvent.setup();
    const radish = byId("radish");
    renderForm(radish);
    await user.click(screen.getByRole("button", { name: "common.save" }));
    const saved = useStore.getState().customPlants;
    expect(saved.every((p) => p.feeder === radish.feeder)).toBe(true);
  });

  it("a custom plant without own value follows its family; an explicit choice is stored", async () => {
    const user = userEvent.setup();
    const own: Plant = { ...byId("tomato"), id: "custom-chili", displayName: "Chili", family: "solanaceae", feeder: undefined };
    useStore.setState({ customPlants: [own] });
    renderForm(own);
    expect(feeder().value).toBe("");
    await user.selectOptions(feeder(), "heavy");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    expect(useStore.getState().customPlants.find((p) => p.id === "custom-chili")?.feeder).toBe("heavy");
  });
});

describe("plant detail: nutrient demand and break", () => {
  function renderDetail(plant: Plant) {
    return render(
      <MemoryRouter>
        <ToastProvider>
          <PlantDetail plant={plant} onBack={() => {}} onSelectPlant={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );
  }

  it("kale shows its demand and the brassica break", () => {
    renderDetail(byId("kale"));
    expect(screen.getByTestId("plant-rotation")).toHaveTextContent("plants.detail.feeder");
    expect(screen.getByTestId("plant-rotation")).toHaveTextContent("plants.detail.pause");
  });

  it("corn has no break", () => {
    renderDetail(byId("corn"));
    expect(screen.getByTestId("plant-rotation")).toHaveTextContent("plants.detail.noPause");
  });

  it("rhubarb takes no part in the rotation", () => {
    renderDetail(byId("rhubarb"));
    expect(screen.getByTestId("plant-rotation")).toHaveTextContent("plants.detail.perennialNoRotation");
  });

  it("shows the standing time for plants that stay, none for annuals", () => {
    const { unmount } = renderDetail(byId("strawberry"));
    expect(screen.getByTestId("plant-standing")).toHaveTextContent("plants.detail.standingYears");
    expect(screen.getByTestId("plant-standing")).toHaveTextContent("plants.detail.firstHarvest");
    unmount();
    const second = renderDetail(byId("rhubarb"));
    expect(screen.getByTestId("plant-standing")).toHaveTextContent("plants.detail.standingPermanent");
    second.unmount();
    renderDetail(byId("kale"));
    expect(screen.queryByTestId("plant-standing")).toBeNull();
  });
});
