import { describe, it, expect, beforeAll } from "vitest";
import { render, within, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import type { i18n as I18n } from "i18next";
import { YearStrip } from "@/components/planner/YearStrip";
import { MiniBedGrid } from "@/components/planner/BedGrid";
import { plantingSpan } from "@/lib/sequence";
import { bedSections } from "@/lib/sequence";
import { newMilpaGroup } from "@/lib/plantGroup";
import type { Bed, CellPlanting } from "@/types/garden";
import { gridPlantMap, realI18n, renderFreeGrid } from "./freeBedGridHarness";

let i18n: I18n;
beforeAll(async () => { i18n = await realI18n("de"); });
const name = (id: string) => i18n.t(`plants.catalog.${id}.name`);

const milpa = (over: Partial<CellPlanting> = {}): CellPlanting => {
  const group = newMilpaGroup();
  group.members[0].variety = "Cinema";
  return { cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group, ...over };
};
const bed = (cells: CellPlanting[]): Bed => ({
  id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells,
});

describe("a milpa group in the bed", () => {
  it("draws 24 corn with their beans and 3 squash", () => {
    const { blocks } = renderFreeGrid(i18n, bed([milpa()]));
    const [card] = blocks();
    expect(card.dataset.kind).toBe("group");
    expect(card.querySelectorAll("[data-corn]")).toHaveLength(24);
    expect(card.querySelectorAll("[data-bean]")).toHaveLength(24);
    expect(card.querySelectorAll("[data-squash]")).toHaveLength(3);
  });

  it("names the group and its crops (variety, else the plant)", () => {
    const { blocks } = renderFreeGrid(i18n, bed([milpa()]));
    const [card] = blocks();
    const tag = card.querySelector("[data-name-tag]")!;
    expect(tag.textContent).toBe(`Milpa-Beet · Cinema / ${name("bean")} / ${name("pumpkin")}`);
    expect(card.getAttribute("aria-label")).toContain(`${name("corn")} 24 · ${name("bean")} 72 · ${name("pumpkin")} 3`);
  });

  it("is filled like a single, so the bed grid does not show through", () => {
    const { blocks } = renderFreeGrid(i18n, bed([milpa()]));
    const cls = blocks()[0].className;
    expect(cls).toContain("var(--tint)_22%,white");
    expect(cls).not.toContain("bg-(--tint)/5");
  });

  it("is not marked too tight", () => {
    const { blocks } = renderFreeGrid(i18n, bed([milpa()]));
    expect(blocks()[0].dataset.tooTight).toBeUndefined();
  });

  it("the year strip shows the group as one bar with its crops", () => {
    const dated = milpa({ plantedDate: "2026-05-18" });
    const b = bed([dated]);
    const spanOf = (c: CellPlanting) => plantingSpan(c, gridPlantMap, { lastFrostDate: "2026-05-18", now: new Date(2026, 0, 1), protectionWeeks: 0 });
    render(
      <I18nextProvider i18n={i18n}>
        <YearStrip bed={b} plantMap={gridPlantMap} spanOf={spanOf} year={2026} section={bedSections(b, spanOf, 2026)[0]} getPlantName={name} onSelectMonth={() => {}} />
      </I18nextProvider>,
    );
    const strip = screen.getByRole("group", { name: "Jahresstreifen" });
    expect(within(strip).getByText(/^Milpa-Beet · Cinema/)).toBeInTheDocument();
    // Pumpkin is raised indoors before planting out with the group.
    expect(strip.querySelectorAll("[data-raising]")).toHaveLength(1);
  });
});

describe("a milpa group in the overview miniature", () => {
  it("shows the corn, bean and squash where they stand, not one corn icon", () => {
    const { container } = render(<MiniBedGrid bed={bed([milpa()])} plantMap={gridPlantMap} conflicts={new Map()} />);
    const [block] = container.querySelectorAll<HTMLElement>("[data-block]");
    expect(block.querySelectorAll("[data-corn]")).toHaveLength(24);
    expect(block.querySelectorAll("[data-bean]")).toHaveLength(24);
    expect(block.querySelectorAll("[data-squash]")).toHaveLength(3);
    // The squash sits between the two corn rows (60 cm), centred across the 120 cm bed.
    const corn = [...block.querySelectorAll<HTMLElement>("[data-corn]")].map((e) => parseFloat(e.style.left) + parseFloat(e.style.width) / 2);
    const squash = [...block.querySelectorAll<HTMLElement>("[data-squash]")].map((e) => parseFloat(e.style.left) + parseFloat(e.style.width) / 2);
    const rows = [...new Set(corn)].sort((a, b) => a - b);
    expect(rows).toHaveLength(2);
    for (const s of squash) expect(s).toBeCloseTo((rows[0] + rows[1]) / 2, 5);
  });
});
