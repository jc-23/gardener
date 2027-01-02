import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { CellInspector } from "@/components/planner/CellInspector";
import plants from "@/data/plants.json";
import type { Bed, CellPlanting, Planting } from "@/types/garden";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import { withPlantings } from "@/lib/plantings";
import { i18n, stubBrowser } from "./siteTestUtils";

/**
 * The inspector's "Per square" fact reads like the counts (plant-counts §3.6): lettuce has a
 * square-foot spacing (4 per 30 cm square) while growing, older history without a count keeps
 * the plain spacing it was forecast with (1), and a planting cleared by this build carries 4.
 */
const lettuce = (plants as Plant[]).find((p) => p.id === "lettuce")!;
const cell: CellPlanting = { cellX: 0, cellY: 0, plantId: "lettuce", plantingId: "let" };

function renderFor(over: Partial<Planting>) {
  const planting: Planting = { id: "let", plantId: "lettuce", cells: ["0-0"], status: "cleared", plantedDate: "2025-04-01", clearedDate: "2025-07-01", updatedAt: "2025-07-01T00:00:00.000Z", ...over };
  const bed = withPlantings({ id: "b", name: "Bed", x: 0, y: 0, width: 2, height: 2, environmentType: "outdoor_bed", cells: [], plantings: [], layout: "squares", cellSizeCm: 30 } as Bed, [planting]);
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <CellInspector
          gardenId="g" bed={bed} cellX={0} cellY={0} cell={cell} plant={lettuce} editable={false}
          frostProtectionWeeks={0} conflictPartners={[]}
          onClose={() => {}} onPlantMore={() => {}} onRemove={() => {}} onUpdate={() => {}}
        />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe("CellInspector: per-square fact of a past cell", () => {
  beforeEach(() => {
    stubBrowser();
    useStore.setState({ gridCellSizeCm: 30 });
  });

  it("older history without a count shows the history default", () => {
    renderFor({});
    expect(screen.getByText("Per square: 1")).toBeTruthy();
  });

  it("a planting cleared with its frozen density shows the square-foot default", () => {
    renderFor({ count: { plants: 4, cells: 1, plantId: "lettuce" } });
    expect(screen.getByText("Per square: 4")).toBeTruthy();
  });

  it("a planned cell shows the square-foot default", () => {
    renderFor({ status: "planned", plannedDate: "2027-04-01", clearedDate: undefined, plantedDate: undefined });
    expect(screen.getByText("Per square: 4")).toBeTruthy();
  });
});
