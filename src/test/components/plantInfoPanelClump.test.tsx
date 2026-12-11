import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlantInfoPanel } from "@/components/planner/PlantInfoPanel";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const onion = (plantsData as unknown as Plant[]).find((p) => p.id === "onion")!;

describe("PlantInfoPanel clump facts", () => {
  it("free bed clump replaces the spacing line", () => {
    render(<PlantInfoPanel plant={onion} free planting={{ perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 }} />);
    expect(screen.getByText("planner.clumpFacts")).toBeInTheDocument();
    expect(screen.queryByText("planner.spacing")).not.toBeInTheDocument();
  });

  it("free bed clump without cm uses the default", () => {
    render(<PlantInfoPanel plant={onion} free planting={{ perStation: 5 }} />);
    expect(screen.getByText("planner.clumpFacts")).toBeInTheDocument();
  });

  it("grid bed clump shows the grid line", () => {
    render(<PlantInfoPanel plant={onion} planting={{ perStation: 5 }} />);
    expect(screen.getByText("planner.clumpFactsGrid")).toBeInTheDocument();
    expect(screen.queryByText("planner.spacing")).not.toBeInTheDocument();
  });

  it("no clump or no planting keeps the spacing line", () => {
    const { rerender } = render(<PlantInfoPanel plant={onion} free planting={{}} />);
    expect(screen.getByText("planner.spacing")).toBeInTheDocument();
    rerender(<PlantInfoPanel plant={onion} />);
    expect(screen.getByText("planner.spacing")).toBeInTheDocument();
    expect(screen.queryByText("planner.clumpFacts")).not.toBeInTheDocument();
  });
});
