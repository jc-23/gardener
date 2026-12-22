import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PlantDetail } from "@/components/plants/PlantDetail";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const catalog = plantsData as Plant[];
const byId = (id: string) => catalog.find((p) => p.id === id)!;

function renderDetail(plant: Plant) {
  render(
    <MemoryRouter>
      <ToastProvider>
        <PlantDetail plant={plant} onBack={() => {}} onSelectPlant={() => {}} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => useStore.setState({ customPlants: [], gardens: [], harvests: [], seeds: [] }));

describe("PlantDetail depths", () => {
  it("garlic shows only its planting depth", () => {
    renderDetail(byId("garlic"));
    expect(screen.getByText("plants.detail.plantDepth")).toBeInTheDocument();
    expect(screen.queryByText("plants.detail.sowDepth")).toBeNull();
  });

  it("onion shows sowing and planting depth in one line", () => {
    renderDetail(byId("onion"));
    expect(screen.getByTestId("plant-depths")).toHaveTextContent("plants.detail.sowDepth · plants.detail.plantDepth");
  });

  it("lettuce shows the light germinator note instead of 0 cm", () => {
    renderDetail(byId("lettuce"));
    expect(screen.getByText("plants.detail.lightGerminator")).toBeInTheDocument();
    expect(screen.queryByText("plants.detail.sowDepth")).toBeNull();
  });

  it("a custom plant without depths has no depth line; foreign values are ignored", () => {
    renderDetail({ ...byId("onion"), id: "custom-x", displayName: "X", sowDepthCm: "2" as unknown as number, plantDepthCm: null });
    expect(screen.queryByTestId("plant-depths")).toBeNull();
  });

});
