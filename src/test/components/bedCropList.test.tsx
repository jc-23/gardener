import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BedCropList } from "@/components/planner/BedCropList";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { useStore } from "@/store";
import type { Section } from "@/lib/sequence";

vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  return { ...actual, useTranslation: () => ({ t: (k: string, o?: object) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: "de" } }) };
});

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
const names: Record<string, string> = { tomato: "Tomate", lambs_lettuce: "Feldsalat" };
const block = (y: number, over: Partial<CellPlanting>): CellPlanting => ({ cellX: 0, cellY: y, plantId: "tomato", spanX: 6, spanY: 6, rowDir: "length", ...over });
const bed = (cells: CellPlanting[]): Bed => ({ id: "b", name: "B", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 6, 15, 12));
  useStore.setState({ lastFrostDate: "2026-05-18", gridCellSizeCm: 30 });
});
afterEach(() => vi.useRealTimers());

const show = (b: Bed, year?: number, onSelectCell = () => {}, extra: Partial<Parameters<typeof BedCropList>[0]> = {}) =>
  render(<BedCropList bed={b} plantMap={plantMap} getPlantName={(id) => names[id] ?? id} onSelectCell={onSelectCell} year={year} {...extra} />);
const rows = () => screen.getAllByRole("listitem");

describe("BedCropList", () => {
  it("names each row by plant and variety", () => {
    show(bed([block(0, { variety: "Ochsenherz", plantedDate: "2026-05-20" }), block(10, {})]));
    const texts = rows().map((li) => li.querySelector("[data-crop-name]")!.textContent);
    expect(texts).toContain("Tomate Ochsenherz");
    expect(texts).toContain("Tomate");
  });

  it("draws a year bar per row: raising, standing, harvest and today", () => {
    show(bed([block(0, { variety: "Ochsenherz", plantedDate: "2026-05-20" })]), 2026);
    const [li] = rows();
    expect(li.querySelector("[data-raising]")).not.toBeNull();
    expect(li.querySelector("[data-stand]")).not.toBeNull();
    expect(li.querySelector("[data-harvest]")).not.toBeNull();
    expect(li.querySelector("[data-today]")).not.toBeNull();
    expect(li.querySelector("[data-runs-on]")).toBeNull();
  });

  it("marks no today in another year and an arrow for a crop into the next year", () => {
    show(bed([block(0, { plantId: "lambs_lettuce", plantedDate: "2027-11-01" })]), 2027);
    const [li] = rows();
    expect(li.querySelector("[data-today]")).toBeNull();
    expect(li.querySelector("[data-runs-on]")).not.toBeNull();
  });

  it("a cleared crop: its harvest ends on that day and is over at once", () => {
    // Today is 15 July; potatoes of 1 April are ready from June on.
    show(bed([block(0, { plantId: "potato", plantedDate: "2026-04-01", clearedDate: "2026-07-10" })]), 2026);
    expect(rows()[0].textContent).toContain("planner.cropListHarvestOver");
    expect(rows()[0].textContent).toMatch(/Jul/);
    expect(rows()[0].textContent).not.toMatch(/Aug/);
  });

  it("cleared before the harvest: no harvest in the text, dated or not", () => {
    show(bed([
      block(0, { plantId: "potato", plantedDate: "2026-04-01", clearedDate: "2026-05-01" }),
      block(10, { plantId: "carrot", clearedDate: "2026-02-01" }),
    ]), 2026);
    for (const li of rows()) expect(li.textContent).not.toContain("cropListHarvest");
  });

  it("divides every bar into months: 11 lines at the real month starts", () => {
    show(bed([block(0, { plantedDate: "2026-05-20" }), block(10, { variety: "Ochsenherz" })]), 2026);
    for (const li of rows()) {
      const lines = li.querySelectorAll<HTMLElement>("[data-month-line]");
      expect(lines).toHaveLength(11);
      // 1 Feb = 31 of 365 days
      expect(parseFloat(lines[0].style.left)).toBeCloseTo((31 / 365) * 100, 3);
    }
  });

  it("a tooltip on each part names its span", () => {
    show(bed([block(0, { plantedDate: "2026-05-21", clearedDate: "2026-07-25" })]), 2026);
    const [li] = rows();
    const stand = li.querySelector<HTMLElement>("[data-stand]")!;
    expect(stand.title).toMatch(/^planner\.cropListTip\.stand /);
    expect(stand.title).toMatch(/21\.[^"]*25\./);
    expect(li.querySelector<HTMLElement>("[data-harvest]")!.title).toMatch(/^planner\.cropListTip\.harvest /);
    expect(li.querySelector<HTMLElement>("[data-raising]")!.title).toMatch(/^planner\.cropListTip\.raising /);
    expect(li.querySelector<HTMLElement>("[data-today]")!.title).toMatch(/^planner\.cropListTip\.today /);
  });

  it("a perennial without an end says from when it stands", () => {
    show(bed([block(0, { plantId: "asparagus", plantedDate: "2026-04-20" })]), 2026);
    expect(rows()[0].querySelector<HTMLElement>("[data-stand]")!.title).toMatch(/^planner\.cropListTip\.standOpen /);
  });

  it("has a month header and a legend", () => {
    show(bed([block(0, {})]));
    expect(document.querySelectorAll("[data-month]")).toHaveLength(12);
    for (const k of ["raising", "stand", "harvest", "today"]) expect(screen.getByText(`planner.cropListLegend.${k}`)).toBeDefined();
  });

  it("selects the row's first planting", () => {
    const onSelect = vi.fn();
    show(bed([block(20, { variety: "Ochsenherz" }), block(30, { variety: "Ochsenherz" })]), undefined, onSelect);
    fireEvent.click(rows()[0].querySelector("button")!);
    expect(onSelect).toHaveBeenCalledWith({ x: 0, y: 20 });
  });
});

describe("BedCropList with a crop sequence", () => {
  const section = { from: 4, to: 6 } as unknown as Section;

  it("the chosen section is blue, not green, and its months are marked", () => {
    show(bed([block(0, { plantedDate: "2026-05-20" })]), 2026, () => {}, { section, onSelectMonth: () => {} });
    const frame = document.querySelector<HTMLElement>("[data-section]")!;
    expect(frame.className).toMatch(/border-sky-/);
    expect(frame.className).not.toMatch(/garden/);
    expect(document.querySelectorAll("[data-month][data-in-section]")).toHaveLength(3);
  });

  it("frames the chosen section over every bar", () => {
    show(bed([block(0, { plantedDate: "2026-05-20" }), block(10, { variety: "Ochsenherz" })]), 2026, () => {}, { section, onSelectMonth: () => {} });
    const frames = document.querySelectorAll<HTMLElement>("[data-section]");
    expect(frames).toHaveLength(2);
    expect(frames[0].style.left).toBe(`${(4 / 12) * 100}%`);
    expect(frames[0].style.width).toBe(`${(3 / 12) * 100}%`);
  });

  it("a month picks its section", () => {
    const onSelectMonth = vi.fn();
    show(bed([block(0, {})]), 2026, () => {}, { section, onSelectMonth });
    fireEvent.click(screen.getByRole("button", { name: "Juni" }));
    expect(onSelectMonth).toHaveBeenCalledWith(5);
  });

  it("without a sequence the months are plain and nothing is framed", () => {
    show(bed([block(0, {})]), 2026);
    expect(screen.queryByRole("button", { name: "Juni" })).toBeNull();
    expect(document.querySelector("[data-section]")).toBeNull();
  });
});

describe("a past season", () => {
  it("no today line and no „Ernte vorbei“: the year is over as a whole", () => {
    vi.setSystemTime(new Date(2027, 5, 1, 12));
    const { container } = show(bed([block(0, { plantedDate: "2026-05-20", clearedDate: "2026-09-01" })]), 2026, undefined, { past: true });
    expect(container.querySelector("[data-today]")).toBeNull();
    expect(screen.queryByText(/cropListLegend.today/)).toBeNull();
    expect(screen.queryByText(/cropListHarvestOver|cropListHarvestLate/)).toBeNull();
    expect(screen.getByText(/planner.cropListHarvest /)).toBeInTheDocument();
    expect(screen.queryByText(/cropListUndated/)).toBeNull();
  });
  it("without a planting date it says that the times are the usual ones", () => {
    show(bed([block(0, {})]), 2025, undefined, { past: true });
    expect(screen.getByText(/planner.cropListUndated/)).toBeInTheDocument();
  });
  it("the season being planned says neither", () => {
    show(bed([block(0, {})]), 2026);
    expect(screen.queryByText(/planner.cropListUndated/)).toBeNull();
  });
});
