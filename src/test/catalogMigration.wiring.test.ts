import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "@/store";
import { applySnapshot } from "@/hooks/useBackendSync";
import { importAllData } from "@/lib/dataImport";
import { buildExportData } from "@/lib/dataExport";
import { importTemplateToStore } from "@/lib/sharing";
import type { Garden } from "@/types/garden";
import type { Plant } from "@/types/plant";

const tagetes: Plant = {
  id: "custom-tagetes", displayName: "Tagetes", category: "flower", icon: "🌼", color: "#f97316",
  sowIndoorsWeeks: -8, sowOutdoorsWeeks: null, transplantWeeks: 0, harvestDaysMin: 60, harvestDaysMax: 120,
  spacingCm: 20, rowSpacingCm: 20, sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [],
};

const garden = (id: string, plantId: string): Garden => ({
  id, name: id, season: "2026",
  beds: [{ id: `${id}-b`, name: "Beet", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed", cells: [{ cellX: 0, cellY: 0, plantId }] }],
} as unknown as Garden);

const cellPlant = (g: Garden | undefined) => g?.beds[0].cells[0]?.plantId;

beforeEach(() => {
  useStore.setState({ gardens: [], customPlants: [], seeds: [], tasks: [], harvests: [], journalEntries: [], pantryItems: [], pests: [], seasonArchives: [] });
});

describe("old custom ids on every load path", () => {
  it("store migration (version 5 → 6) moves them", () => {
    const { migrate, version } = useStore.persist.getOptions();
    expect(version).toBe(6);
    const out = migrate!({ gardens: [garden("g", "custom-tagetes")], customPlants: [tagetes] }, 5) as { gardens: Garden[]; customPlants: Plant[] };
    expect(cellPlant(out.gardens[0])).toBe("marigold");
    expect(out.customPlants.map((p) => p.id)).toEqual(["marigold"]);
  });

  it("a sync pull bringing old ids back moves them again", () => {
    applySnapshot({ gardens: [garden("g", "custom-tagetes")], customPlants: [tagetes] }, "adopt");
    const s = useStore.getState();
    expect(cellPlant(s.gardens[0])).toBe("marigold");
    expect(s.customPlants.map((p) => p.id)).toEqual(["marigold"]);
  });

  it("a sync pull with plantings only uses the own plants already here", () => {
    useStore.setState({ customPlants: [{ ...tagetes, id: "custom-pflücksalat-1", displayName: "Pflücksalat" }] });
    applySnapshot({ gardens: [garden("g", "custom-pflücksalat-1")] }, "adopt");
    const s = useStore.getState();
    expect(cellPlant(s.gardens[0])).toBe("leaf_lettuce");
    expect(s.customPlants.map((p) => p.id)).toEqual(["leaf_lettuce"]);
  });

  it("restoring an old backup (overwrite) moves them", () => {
    useStore.setState({ gardens: [garden("g", "custom-tagetes")], customPlants: [tagetes] });
    const backup = buildExportData();
    useStore.setState({ gardens: [], customPlants: [] });
    expect(importAllData(backup, "overwrite").success).toBe(true);
    const s = useStore.getState();
    expect(cellPlant(s.gardens[0])).toBe("marigold");
    expect(s.customPlants.map((p) => p.id)).toEqual(["marigold"]);
  });

  it("merging an old backup does not bring the old own plant back", () => {
    useStore.setState({ gardens: [garden("old", "custom-tagetes")], customPlants: [tagetes] });
    const backup = buildExportData();
    useStore.setState({ gardens: [garden("new", "marigold")], customPlants: [] });
    expect(importAllData(backup, "merge").success).toBe(true);
    const s = useStore.getState();
    expect(s.gardens.map(cellPlant)).toEqual(["marigold", "marigold"]);
    expect(s.customPlants.some((p) => p.id === "custom-tagetes")).toBe(false);
  });

  it("an old share link with an own-plant id plants the catalogue plant", () => {
    const cells: Array<{ plantId: string }> = [];
    importTemplateToStore(
      { v: 1, name: "Alt", beds: [{ name: "B", w: 4, h: 4, env: "outdoor_bed", cells: [[0, 0, "custom-tagetes"], [1, 0, "custom-zuckermelone"]] }] } as never,
      () => "g", () => {}, (_g, _b, cell) => cells.push(cell),
      () => ({ gardens: [garden("g", "tomato")] }),
    );
    expect(cells.map((c) => c.plantId)).toEqual(["marigold", "melon"]);
  });
});
