import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { BedCropList } from "@/components/planner/BedCropList";
import { BedStats } from "@/components/planner/BedStats";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import { useStore } from "@/store";
import type { Bed } from "@/types/garden";
import { newMilpaGroup } from "@/lib/plantGroup";

// Key-echo translations with their values, so counts are visible.
vi.mock("react-i18next", async (orig) => {
  const actual = await orig<typeof import("react-i18next")>();
  return { ...actual, useTranslation: () => ({ t: (k: string, o?: object) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: "de" } }) };
});

const plantMap = new Map((plantsData as unknown as Plant[]).map((p) => [p.id, p]));
const bed: Bed = {
  id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [{ cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group: newMilpaGroup() }],
};

beforeEach(() => {
  useStore.setState({ lastFrostDate: "2027-05-18", gridCellSizeCm: 30 });
});

describe("a milpa group in the bed's lists", () => {
  it("lists corn 24, bean 72, pumpkin 3", () => {
    render(<BedCropList bed={bed} plantMap={plantMap} getPlantName={(id) => id} onSelectCell={() => {}} />);
    for (const [id, n] of [["corn", 24], ["bean", 72], ["pumpkin", 3]] as const) {
      const item = screen.getByText(id).closest("li")!;
      expect(item.textContent).toContain(`planner.cropListCount {"count":${n}}`);
    }
  });

  it("counts three species", () => {
    render(<BedStats bed={bed} plantMap={plantMap} gridCellSizeCm={30} companionPairs={0} conflictPairs={0} />);
    expect(screen.getByText("bedStats.species").parentElement!.textContent).toContain("3");
  });
});
