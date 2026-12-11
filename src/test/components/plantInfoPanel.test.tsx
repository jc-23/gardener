import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import de from "../../../public/locales/de/translation.json";
import { PlantInfoPanel } from "@/components/planner/PlantInfoPanel";
import { formatDate, formatDateRange } from "@/lib/format";
import { useStore } from "@/store";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";

const catalog = plantsData as unknown as Plant[];
const byId = (id: string): Plant => {
  const p = catalog.find((x) => x.id === id);
  if (!p) throw new Error(`plant ${id} missing`);
  return p;
};
const beet: Plant = { ...byId("beetroot"), harvestDaysMin: 80, harvestDaysMax: 150 };
const NOW = new Date(2026, 5, 1, 12);
// Testing Library collapses the non-breaking spaces of formatDate in the DOM text.
const short = (d: Date) => formatDate(d, "short", { locale: "de", now: NOW }).replace(/\s+/g, " ");
const range = (a: Date, b: Date) => formatDateRange(a, b, { locale: "de", now: NOW }).replace(/\s+/g, " ");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  if (!i18n.isInitialized) await i18n.use(initReactI18next).init({ lng: "de", fallbackLng: "de", resources: { de: { translation: de } }, interpolation: { escapeValue: false } });
  useStore.setState({ lastFrostDate: "2026-05-18" });
});
afterEach(() => vi.useRealTimers());

describe("PlantInfoPanel planting date", () => {
  it("with a planting date shows planted and the harvest range", () => {
    render(<PlantInfoPanel plant={beet} plantedDate="2026-05-20" />);
    expect(screen.getByText(de.planner.planted)).toBeInTheDocument();
    expect(screen.getByText(short(new Date(2026, 4, 20)))).toBeInTheDocument();
    expect(screen.getByText(de.planner.harvestReady)).toBeInTheDocument();
    expect(screen.getByText(range(new Date(2026, 7, 8), new Date(2026, 9, 17)))).toBeInTheDocument();
    expect(screen.queryByText(de.planner.harvestAfter)).not.toBeInTheDocument();
  });

  it("without a planting date keeps the days", () => {
    render(<PlantInfoPanel plant={beet} />);
    expect(screen.getByText(de.planner.harvestAfter)).toBeInTheDocument();
    expect(screen.queryByText(de.planner.harvestReady)).not.toBeInTheDocument();
  });

  it("a continuous cropper ends with the autumn frost", () => {
    // Tomato (harvest ends with the first frost): 60 days min -> 19 Jul; first frost = 18 May + 150 days = 15 Oct.
    // (With harvest-until-frost chard has harvestEndsAtFrost false and ends with its own days.)
    render(<PlantInfoPanel plant={byId("tomato")} plantedDate="2026-05-20" />);
    expect(screen.getByText(range(new Date(2026, 6, 19), new Date(2026, 9, 15)))).toBeInTheDocument();
  });

  it("a clearing date before the end ends the harvest range (crop sequence)", () => {
    // Tomato would run to the autumn frost (15 Oct); cleared on 25 Jul it ends there. (Not chard: in deploy it is
    // hardy at harvest and ends with its own days.)
    render(<PlantInfoPanel plant={byId("tomato")} plantedDate="2026-05-20" planting={{ clearedDate: "2026-07-25" }} />);
    expect(screen.getByText(range(new Date(2026, 6, 19), new Date(2026, 6, 25)))).toBeInTheDocument();
  });

  it("a clearing date after the end changes nothing", () => {
    render(<PlantInfoPanel plant={beet} plantedDate="2026-05-20" planting={{ clearedDate: "2026-11-30" }} />);
    expect(screen.getByText(range(new Date(2026, 7, 8), new Date(2026, 9, 17)))).toBeInTheDocument();
  });

  it("cleared before the harvest starts: the days, no range", () => {
    render(<PlantInfoPanel plant={beet} plantedDate="2026-05-20" planting={{ clearedDate: "2026-07-01" }} />);
    expect(screen.getByText(de.planner.harvestAfter)).toBeInTheDocument();
    expect(screen.queryByText(de.planner.harvestReady)).not.toBeInTheDocument();
  });

  it("a perennial keeps the days", () => {
    render(<PlantInfoPanel plant={byId("asparagus")} plantedDate="2026-05-20" />);
    expect(screen.getByText(de.planner.harvestAfter)).toBeInTheDocument();
    expect(screen.queryByText(de.planner.harvestReady)).not.toBeInTheDocument();
  });

  it("a planting date from last year shows that range", () => {
    render(<PlantInfoPanel plant={beet} plantedDate="2025-05-20" />);
    const text = range(new Date(2025, 7, 8), new Date(2025, 9, 17));
    expect(text).toContain("2025");
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
