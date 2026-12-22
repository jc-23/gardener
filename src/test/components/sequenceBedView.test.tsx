import { describe, it, expect, beforeAll, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { DndContext } from "@dnd-kit/core";
import type { i18n as I18n } from "i18next";
import { EditableBedGrid } from "@/components/planner/BedGrid";
import { layersIn, type Span } from "@/lib/sequence";
import type { Bed, CellPlanting } from "@/types/garden";
import { gridPlantMap, realI18n } from "./freeBedGridHarness";

const d = (iso: string) => new Date(`${iso}T00:00:00`);
const spanOf = (c: CellPlanting): Span => ({ start: c.plantedDate ? d(c.plantedDate) : null, end: c.clearedDate ? d(c.clearedDate) : null });
const JULY = { start: d("2026-07-01"), end: d("2026-08-01") };
const AUTUMN = { start: d("2026-08-01"), end: d("2027-01-01") };

let i18n: I18n;
beforeAll(async () => { i18n = await realI18n("de"); });

function gridBeet4(): Bed {
  const cells: CellPlanting[] = [];
  for (let x = 0; x < 2; x++) {
    cells.push({ cellX: x, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" });
    cells.push({ cellX: x, cellY: 0, plantId: "kale", plantedDate: "2026-07-20" });
  }
  return { id: "b4", name: "Beet 4", x: 0, y: 0, width: 2, height: 1, cells, environmentType: "outdoor_bed" };
}

function freeBeet4(third = false): Bed {
  const block = (c: Partial<CellPlanting>): CellPlanting => ({ cellX: 0, cellY: 0, kind: "single", spanX: 4, spanY: 4, plantId: "x", ...c });
  const cells = [
    block({ plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-10" }),
    block({ plantId: "kale", plantedDate: "2026-07-25" }),
  ];
  if (third) cells.splice(1, 0, block({ plantId: "radish", plantedDate: "2026-07-10", clearedDate: "2026-07-25" }));
  return { id: "f", name: "Frei", x: 0, y: 0, width: 10, height: 10, cells, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed" };
}

function show(bed: Bed, window: { start: Date; end: Date }, change: boolean, onSelectKey = vi.fn(), selectedKey: string | null = null) {
  const view = render(
    <I18nextProvider i18n={i18n}>
      <DndContext>
        <EditableBedGrid bed={bed} plantMap={gridPlantMap} getPlantName={(id) => i18n.t(`plants.catalog.${id}.name`)} mode="inspect"
          conflicts={new Map()} selectedKey={selectedKey} zoom={1} onActivate={() => {}}
          layers={layersIn(bed, window, spanOf, change)} onSelectKey={onSelectKey} />
      </DndContext>
    </I18nextProvider>,
  );
  return { ...view, onSelectKey };
}

describe("grid bed in a section", () => {
  it("July: the potatoes fill hatched, kale sits as a badge, one tag each", () => {
    const { container } = show(gridBeet4(), JULY, true);
    const cells = container.querySelectorAll("[data-planted]");
    expect(cells).toHaveLength(2);
    cells.forEach((c) => expect(c).toHaveAttribute("data-leaving", "true"));
    expect(screen.getAllByText("bis 20.07.")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Grünkohl ab 20.07." })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Grünkohl/ })).toHaveLength(2);
  });

  it("a click on the badge selects the kale", async () => {
    const { onSelectKey } = show(gridBeet4(), JULY, true);
    await userEvent.click(screen.getByRole("button", { name: "Grünkohl ab 20.07." }));
    expect(onSelectKey).toHaveBeenCalledWith("0-0-2026-07-20");
  });

  it("August to December: only kale, no tags, kale cells selectable by their key", () => {
    const { container } = show(gridBeet4(), AUTUMN, false, vi.fn(), "1-0-2026-07-20");
    expect(screen.queryByText(/^(bis|ab) \d/)).toBeNull();
    const cells = container.querySelectorAll("[data-planted]");
    expect(within(cells[0] as HTMLElement).queryByRole("button")).toBeNull();
    expect(cells[1]).toHaveAttribute("aria-pressed", "true");
    expect(cells[0]).toHaveAttribute("aria-label", expect.stringMatching(/^Grünkohl/));
  });
});

describe("grid bed with three crops in a section", () => {
  function gridThree(): Bed {
    const cells: CellPlanting[] = [
      { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-10" },
      { cellX: 0, cellY: 0, plantId: "radish", plantedDate: "2026-07-10", clearedDate: "2026-07-25" },
      { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-25" },
    ];
    return { id: "b3", name: "Beet 3", x: 0, y: 0, width: 1, height: 1, cells, environmentType: "outdoor_bed" };
  }

  it("+1 is a button whose list selects the crop without a badge of its own", async () => {
    const { onSelectKey } = show(gridThree(), JULY, true);
    const badges = screen.getAllByRole("button").filter((b) => b.hasAttribute("data-badge"));
    expect(badges).toHaveLength(1);
    const more = screen.getByRole("button", { name: "1 weitere Kultur" });
    expect(more).toHaveTextContent("+1");
    await userEvent.click(more);
    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(1);
    const other = badges[0].getAttribute("aria-label")!.startsWith("Grünkohl") ? /^Kartoffel/ : /^Grünkohl/;
    expect(items[0]).toHaveAccessibleName(other);
    await userEvent.click(items[0]);
    expect(onSelectKey).toHaveBeenCalledTimes(1);
  });
});

describe("free bed in a section", () => {
  it("July with three crops: the radish fills, the others are badges, +1 on the fill", () => {
    const { container } = show(freeBeet4(true), JULY, true);
    const blocks = container.querySelectorAll("[data-block]");
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toHaveAttribute("aria-label", expect.stringMatching(/^Radieschen/));
    expect(container.querySelectorAll("[data-badge]")).toHaveLength(2);
    expect(screen.getByText("+1")).toBeInTheDocument();
  });

  it("the badge of the kale is outlined dashed at its own ground and selects it", async () => {
    const { container, onSelectKey } = show(freeBeet4(), JULY, true);
    expect(container.querySelectorAll("[data-badge-outline]")).toHaveLength(1);
    // The badge's cell wrapper lets taps through to the planting or cell below; only the badge takes them.
    expect(container.querySelector("[data-badge]")!.parentElement).toHaveClass("pointer-events-none");
    // Potatoes 9 days in July, kale 7: the potatoes fill, kale is the badge.
    await userEvent.click(screen.getByRole("button", { name: "Grünkohl ab 25.07." }));
    expect(onSelectKey).toHaveBeenCalledWith("0-0-2026-07-25");
  });
});

describe("date tag of a row", () => {
  const row = (spanY: number): Bed => ({
    ...freeBeet4(), width: 20, height: 10,
    cells: [{ cellX: 0, cellY: 0, kind: "row", rowDir: "width", spanX: 20, spanY, plantId: "kale", plantedDate: "2026-07-05" },
      { cellX: 0, cellY: 0, kind: "single", spanX: 4, spanY, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-05" }],
  });
  const kaleCard = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-block][data-kind="row"]')!;

  it("sits at the bottom right, away from the name at the top left", () => {
    const { container } = show(row(6), JULY, true);
    const card = kaleCard(container);
    expect(card.querySelector("[data-seq-tag]")).toHaveClass("bottom-0.5", "right-0.5");
    expect(card.querySelector("[data-name-tag]")).not.toHaveTextContent("ab 05.07.");
  });

  it("a flat row writes it behind the name", () => {
    const { container } = show(row(1), JULY, true);
    const card = kaleCard(container);
    expect(card.querySelector("[data-name-tag]")).toHaveTextContent("Grünkohlab 05.07.");
    expect(card.querySelectorAll("[data-seq-tag]")).toHaveLength(1);
  });
});
