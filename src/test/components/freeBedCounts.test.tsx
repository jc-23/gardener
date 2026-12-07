import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GardenMap } from "@/components/dashboard/GardenMap";
import { BedCropList } from "@/components/planner/BedCropList";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import type { Bed, CellPlanting, Garden } from "@/types/garden";
import { realI18n, renderFreeGrid } from "./freeBedGridHarness";

// Show interpolation values, so counts are visible in the text.
// Key-echo translations by default; the editor-grid tests switch to the real locales.
const i18nMode = vi.hoisted(() => ({ real: false }));
vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  const fake = () => ({ t: (k: string, o?: object) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: "de" } });
  return { ...actual, useTranslation: ((...args: Parameters<typeof actual.useTranslation>) => (i18nMode.real ? actual.useTranslation(...args) : fake())) as typeof actual.useTranslation };
});

const freeBed: Bed = {
  id: "free", name: "Free", x: 0, y: 0, width: 25, height: 12, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "onion", spanX: 3, spanY: 10, rowDir: "length" },
    { cellX: 5, cellY: 0, plantId: "cabbage", spanX: 6, spanY: 6, rowDir: "length" },
  ],
};
const garden: Garden = { id: "g", name: "G", season: "2026", createdAt: "", updatedAt: "", beds: [freeBed] };

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  useStore.setState({ gardens: [garden], activeGardenId: "g" });
});

describe("GardenMap plant count", () => {
  it("counts plants of a free bed (11), not blocks (2)", () => {
    render(<MemoryRouter><GardenMap garden={garden} now={new Date("2026-06-01")} harvestReady={[]} frost={null} /></MemoryRouter>);
    expect(screen.getByText(/dashboard\.mapSummary.*"plants":"11"/)).toBeInTheDocument();
    expect(document.querySelector('[title="Free · dashboard.mapPlants {\\"count\\":11}"]')).not.toBeNull();
  });
});

describe("BedCropList plant count", () => {
  const plantMap = new Map((plantsData as unknown as Plant[]).map((p) => [p.id, p]));
  const list = (bed: Bed) => render(<BedCropList bed={bed} plantMap={plantMap} getPlantName={(id) => id} onSelectCell={() => {}} />);

  it("counts the plants of a free bed's blocks (onion 10), not one per block", () => {
    list(freeBed);
    expect(screen.getByText(/planner\.cropListCount \{"count":10\}/)).toBeInTheDocument();
    expect(screen.getByText(/planner\.cropListCount \{"count":1\}/)).toBeInTheDocument();
  });

  it("keeps one plant per cell in a grid bed", () => {
    const grid: Bed = { id: "g", name: "G", x: 0, y: 0, width: 4, height: 3, environmentType: "outdoor_bed", cells: [
      { cellX: 0, cellY: 0, plantId: "onion" }, { cellX: 1, cellY: 0, plantId: "onion" },
    ] };
    list(grid);
    expect(screen.getByText(/planner\.cropListCount \{"count":2\}/)).toBeInTheDocument();
  });
});

describe("free bed editor: plant counts on the cards", () => {
  beforeEach(() => {
    i18nMode.real = true;
  });
  afterEach(() => {
    i18nMode.real = false;
  });
  const bed = (cells: CellPlanting[]): Bed => ({
    id: "fb", name: "Frei", x: 0, y: 0, width: 12, height: 18, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
  });
  const g9: CellPlanting = { cellX: -1, cellY: 5, plantId: "garlic", kind: "row", rowDir: "width", spanX: 14, spanY: 3 };
  const carrots: CellPlanting = { cellX: 0, cellY: 0, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 10 };

  it("names a row with its plant count: 'Knoblauch, Reihe, 9 Pflanzen' (en: 'Garlic, Row, 9 plants')", async () => {
    const de = renderFreeGrid(await realI18n("de"), bed([g9]));
    expect(de.blocks()[0]).toHaveAttribute("aria-label", "Knoblauch, Reihe, 9 Pflanzen");
    de.unmount();
    const en = renderFreeGrid(await realI18n("en"), bed([g9]));
    expect(en.blocks()[0]).toHaveAttribute("aria-label", "Garlic, Row, 9 plants");
  });

  it("counts stations × plants per station on a multisown row (3 × 5 = 15)", async () => {
    const onions: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "row", rowDir: "length", spanX: 3, spanY: 9, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([onions]));
    expect(blocks()[0]).toHaveAttribute("aria-label", "Zwiebel, Reihe, 15 Pflanzen");
  });

  it("a dense row's strip shows the plant count, not 33 tiles", async () => {
    const { blocks } = renderFreeGrid(await realI18n("de"), bed([carrots]));
    expect(blocks()[0].querySelector("[data-strip]")).toHaveTextContent("33 Pflanzen");
    expect(blocks()[0].querySelectorAll("[data-tile]")).toHaveLength(0);
    expect(blocks()[0]).toHaveAttribute("aria-label", "Karotte, Reihe, 33 Pflanzen");
  });
});
