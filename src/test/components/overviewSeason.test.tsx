import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import type { i18n as I18n } from "i18next";
import { BedOverviewCard } from "@/components/planner/BedOverviewCard";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed, CellPlanting } from "@/types/garden";
import { newMilpaGroup } from "@/lib/plantGroup";
import { useStore } from "@/store";
import { realI18n } from "./freeBedGridHarness";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));
let i18n: I18n;
const noop = () => {};

beforeAll(async () => {
  i18n = await realI18n("de");
});

beforeEach(() => {
  // Today lies in the next year: the card follows the season's year, not today (Review Focus 4).
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T12:00:00"));
  useStore.setState({ lastFrostDate: "2026-05-18" });
});
afterEach(() => vi.useRealTimers());

const card = (bed: Bed) =>
  render(
    <I18nextProvider i18n={i18n}>
      <BedOverviewCard bed={bed} plantMap={plantMap} gridCellSizeCm={30} year={2026} onOpen={noop} onEdit={noop} onAutoFill={noop} onDuplicate={noop} onDelete={noop} />
    </I18nextProvider>,
  );

/** Beet 2 in small: zucchini until 15 October, then lamb's lettuce on part of its ground. */
const beet2: Bed = {
  id: "b2", name: "Beet 2", x: 0, y: 0, width: 10, height: 10, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [
    { cellX: 0, cellY: 0, plantId: "zucchini", kind: "single", spanX: 10, spanY: 10, rowDir: "length", plantedDate: "2026-05-21", clearedDate: "2026-10-15" },
    { cellX: 0, cellY: 8, plantId: "lambs_lettuce", kind: "row", spanX: 10, spanY: 2, rowDir: "width", plantedDate: "2026-10-15", clearedDate: "2027-01-31" },
  ],
};

describe("overview card shows the whole season", () => {
  it("the mini view shows the main crop with the following crop as chain", () => {
    const { container } = card(beet2);
    expect(container.querySelectorAll("[data-block]")).toHaveLength(1);
    expect(container.querySelector<HTMLElement>("[data-season-chain]")!.title).toBe("Zucchini 21.05.–15.10. → Feldsalat 15.10.–31.01.");
  });

  it("Beet 1: the potato is the main crop, the lamb's lettuce rows follow once in the title", () => {
    const row = (y: number): CellPlanting => ({ cellX: 0, cellY: y, plantId: "lambs_lettuce", kind: "row", spanX: 10, spanY: 2, rowDir: "width", plantedDate: "2026-09-04" });
    const beet1: Bed = { ...beet2, id: "b1", cells: [
      { cellX: 0, cellY: 0, plantId: "potato", kind: "row", spanX: 10, spanY: 6, rowDir: "width", variety: "Glorietta", plantedDate: "2026-04-24", clearedDate: "2026-07-15" },
      row(0), row(2), row(4),
    ] };
    const { container } = card(beet1);
    const chain = container.querySelector<HTMLElement>("[data-season-chain]")!;
    expect(chain.title).toBe("Kartoffel Glorietta 24.04.–15.07. → Feldsalat ab 04.09.");
    expect([...chain.querySelectorAll("[data-chain-crop]")].map((e) => e.getAttribute("data-chain-crop"))).toEqual(["potato", "lambs_lettuce"]);
  });

  it("a plant group keeps its picture; the crop after it is counted and named in the title", () => {
    const { container } = card({ ...beet2, width: 12, height: 20, cells: [
      { cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 20, group: newMilpaGroup(), plantedDate: "2026-05-18", clearedDate: "2026-10-01" },
      { cellX: 0, cellY: 0, plantId: "lambs_lettuce", kind: "row", spanX: 12, spanY: 2, rowDir: "width", plantedDate: "2026-10-02" },
    ] });
    expect(container.querySelector("[data-squash]")).not.toBeNull();
    const chain = container.querySelector<HTMLElement>("[data-season-chain]")!;
    expect(chain.title).toBe("Milpa-Beet 18.05.–01.10. → Feldsalat ab 02.10.");
    expect(chain.textContent).toBe("→ +1");
  });

  it("the species row counts every crop of the year", () => {
    card(beet2);
    expect(screen.getByText("2 Arten")).toBeTruthy();
  });

  describe("neighbours only conflict when they stand at the same time", () => {
    const at = (x: number, plantId: string, plantedDate: string, clearedDate?: string): CellPlanting => ({ cellX: x, cellY: 0, plantId, plantedDate, ...(clearedDate && { clearedDate }) });
    // The potato's ground gets kale afterwards, so the bed holds a crop sequence.
    const bed = (tomatoFrom: string): Bed => ({
      id: "n", name: "N", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed",
      cells: [at(1, "potato", "2026-04-10", "2026-07-20"), at(1, "kale", "2026-07-20", "2027-02-15"), at(0, "tomato", tomatoFrom, "2026-10-01")],
    });

    it("tomato after the potatoes: no conflict", () => {
      card(bed("2026-07-21"));
      expect(screen.queryByText(/ungünstige/)).toBeNull();
    });

    it("tomato beside the standing potatoes: conflict", () => {
      card(bed("2026-05-20"));
      expect(screen.getByText(/ungünstige/)).toBeTruthy();
    });
  });
});
