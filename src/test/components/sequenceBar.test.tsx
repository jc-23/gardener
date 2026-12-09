import { describe, it, expect, beforeAll } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import type { i18n as I18n } from "i18next";
import { SequenceBar } from "@/components/planner/SequenceBar";
import { YearStrip } from "@/components/planner/YearStrip";
import { bedSections, showSequence, type Span } from "@/lib/sequence";
import type { Bed, CellPlanting } from "@/types/garden";
import { gridPlantMap, realI18n } from "./freeBedGridHarness";

const d = (iso: string) => new Date(`${iso}T00:00:00`);
const spanOf = (c: CellPlanting): Span => ({ start: c.plantedDate ? d(c.plantedDate) : null, end: c.clearedDate ? d(c.clearedDate) : null });
const at = (x: number, plantId: string, plantedDate?: string, clearedDate?: string): CellPlanting =>
  ({ cellX: x, cellY: 0, plantId, ...(plantedDate && { plantedDate }), ...(clearedDate && { clearedDate }) });
const bed = (cells: CellPlanting[]): Bed => ({ id: "b4", name: "Beet 4", x: 0, y: 0, width: 4, height: 6, cells, environmentType: "outdoor_bed" });
const beet4 = bed([at(0, "potato", "2026-04-10", "2026-07-20"), at(0, "kale", "2026-07-20", "2027-02-15")]);

let i18n: I18n;
beforeAll(async () => { i18n = await realI18n("de"); });
const name = (id: string) => i18n.t(`plants.catalog.${id}.name`);

function Harness({ b }: { b: Bed }) {
  const sections = bedSections(b, spanOf, 2026);
  const [selected, setSelected] = useState(0);
  return (
    <I18nextProvider i18n={i18n}>
      <SequenceBar sections={sections} selected={selected} onSelect={setSelected} getPlantName={name} />
      <YearStrip bed={b} plantMap={gridPlantMap} spanOf={spanOf} year={2026} section={sections[selected]} getPlantName={name}
        onSelectMonth={(m) => setSelected(sections.findIndex((s) => s.from <= m && m <= s.to))} />
    </I18nextProvider>
  );
}

describe("SequenceBar", () => {
  it("Beet 4: four sections with months and crops", () => {
    render(<Harness b={beet4} />);
    const bar = screen.getByRole("group", { name: "Abschnitte des Jahres" });
    const buttons = within(bar).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Jan–Märleer", "Apr–JunKartoffel", "JulWechsel", "Aug–DezGrünkohl"]);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("a click selects a section", async () => {
    render(<Harness b={beet4} />);
    await userEvent.click(screen.getByRole("button", { name: /Wechsel/ }));
    expect(screen.getByRole("button", { name: /Wechsel/ })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("YearStrip", () => {
  it("one row per crop, a click on August selects Aug–Dez", async () => {
    render(<Harness b={beet4} />);
    const strip = screen.getByRole("group", { name: "Jahresstreifen" });
    expect(within(strip).getByText("Kartoffel")).toBeInTheDocument();
    expect(within(strip).getByText("Grünkohl")).toBeInTheDocument();
    // Kale is raised for four weeks before planting out.
    expect(strip.querySelectorAll("[data-raising]")).toHaveLength(1);
    // Stands on into the next year: the bar runs out with an arrow.
    expect(strip.querySelectorAll("[data-runs-on]")).toHaveLength(1);
    await userEvent.click(within(strip).getByRole("button", { name: "August" }));
    expect(screen.getByRole("button", { name: /Aug–Dez/ })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("showSequence", () => {
  it("beds without dates show nothing", () => {
    expect(showSequence(bed([at(0, "potato")]), true)).toBe(false);
  });
  it("a dated bed shows the bar only with advanced features", () => {
    const dated = bed([at(0, "potato", "2026-04-10")]);
    expect(showSequence(dated, true)).toBe(true);
    expect(showSequence(dated, false)).toBe(false);
  });
  it("a bed with a crop sequence always shows it", () => {
    expect(showSequence(beet4, false)).toBe(true);
  });
});
