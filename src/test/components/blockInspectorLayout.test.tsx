import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { ComponentProps } from "react";
import { CellInspector } from "@/components/planner/CellInspector";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";

// Key-echo translations with the interpolation values, so counts are visible in the text.
vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  const t = (k: string, o?: object) => (o ? `${k} ${JSON.stringify(o)}` : k);
  return { ...actual, useTranslation: () => ({ t, i18n: { language: "de" } }) };
});

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

const clumpRow: CellPlanting = {
  cellX: 0, cellY: 0, plantId: "beetroot", spanX: 3, spanY: 12, rowDir: "length",
  perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30,
};
const single: CellPlanting = { cellX: 6, cellY: 0, plantId: "potato", spanX: 4, spanY: 4, rowDir: "length" };
// 10 × 10 cm for a potato: far too tight.
const tightSingle: CellPlanting = { cellX: 12, cellY: 0, plantId: "potato", spanX: 1, spanY: 1, rowDir: "length" };

const freeBed: Bed = {
  id: "free", name: "Beet 8", x: 0, y: 0, width: 20, height: 14, layout: "free", cellSizeCm: 10,
  environmentType: "outdoor_bed", cells: [clumpRow, single, tightSingle],
};
const gridBed: Bed = {
  id: "grid", name: "Beet 1", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed",
  cells: [{ cellX: 1, cellY: 2, plantId: "beetroot", perStation: 5 }],
};

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const inspector = (bed: Bed, cell: CellPlanting, props: Partial<ComponentProps<typeof CellInspector>> = {}) =>
  render(
    <MemoryRouter>
      <CellInspector
        gardenId="g"
        bed={bed}
        cell={cell}
        plant={plantMap.get(cell.plantId)!}
        frostProtectionWeeks={0}
        conflictPartners={[]}
        onClose={() => {}}
        onPlantMore={() => {}}
        onRemove={() => {}}
        onUpdate={() => {}}
        onMove={() => {}}
        onResizeBlock={() => {}}
        onRotate={() => {}}
        onKind={() => {}}
        onSpacing={() => {}}
        {...props}
      />
    </MemoryRouter>,
  );

const header = (container: HTMLElement) => container.querySelector("section h2 + p")!.textContent!;

describe("block inspector layout", () => {
  it("the header names bed, size and plant count", () => {
    const { container, unmount } = inspector(freeBed, clumpRow);
    expect(header(container)).toMatch(/^Beet 8 · .*planner\.stationRow/);
    unmount();
    const other = inspector(freeBed, single);
    expect(header(other.container)).toMatch(/planner\.blockPlants/);
  });

  it("the block inspector no longer shows the count", () => {
    const { container } = inspector(freeBed, clumpRow);
    const shown = screen.getAllByText(/planner\.stationRow/);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBe(container.querySelector("section h2 + p"));
  });

  it("a too tight planting warns right under the header", () => {
    const { container } = inspector(freeBed, tightSingle);
    const warning = screen.getByText(/planner\.tooTightNeeds/);
    const kind = screen.getByRole("radiogroup", { name: "planner.plantingKind" });
    expect(warning.compareDocumentPosition(kind) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll("section h2").length).toBe(1);
  });

  it("grid beds keep row and column in the header", () => {
    const { container } = inspector(gridBed, gridBed.cells[0]);
    expect(header(container)).toMatch(/planner\.cellPosition/);
    expect(header(container)).not.toMatch(/planner\.(blockPlants|stationSingle|stationRow)/);
  });

  it("the clump gear closes for another planting, also for another plant at the same spot", async () => {
    const { container, rerender } = inspector(freeBed, clumpRow);
    const gear = () => screen.getByRole("button", { name: "planner.clumpAdjust" });
    await userEvent.click(gear());
    expect(gear()).toHaveAttribute("aria-expanded", "true");
    const leek: CellPlanting = { ...clumpRow, plantId: "leek" };
    const withLeek: Bed = { ...freeBed, cells: [leek, single, tightSingle] };
    const leekPlant: Plant = { ...plantMap.get("leek")!, multisow: true, multisowPerStation: 5, multisowInRowCm: 30, multisowBetweenRowsCm: 30 };
    rerender(
      <MemoryRouter>
        <CellInspector
          gardenId="g" bed={withLeek} cell={leek} plant={leekPlant} frostProtectionWeeks={0} conflictPartners={[]}
          onClose={() => {}} onPlantMore={() => {}} onRemove={() => {}} onUpdate={() => {}} onMove={() => {}}
          onResizeBlock={() => {}} onRotate={() => {}} onKind={() => {}} onSpacing={() => {}}
        />
      </MemoryRouter>,
    );
    expect(container.querySelector("section h2")).toHaveTextContent("leek");
    expect(gear()).toHaveAttribute("aria-expanded", "false");
  });
});
