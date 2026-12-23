import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import i18next, { type i18n as I18n } from "i18next";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { GardenPlanner } from "@/components/planner/GardenPlanner";
import { useStore } from "@/store";
import { newMilpaGroup } from "@/lib/plantGroup";
import type { CellPlanting, Garden } from "@/types/garden";

/** Beet 6 with one milpa group 120 × 150 cm at the top. */
const milpa = (): CellPlanting => ({ cellX: 0, cellY: 0, plantId: "corn", kind: "group", rowDir: "length", spanX: 12, spanY: 50, group: newMilpaGroup() });

function seed(cells: CellPlanting[]) {
  const garden: Garden = {
    id: "g1", name: "Garten", season: "2026", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    beds: [{ id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, cells, paths: [], environmentType: "outdoor_bed" }],
  };
  useStore.setState({ gardens: [garden], activeGardenId: "g1", gridCellSizeCm: 30, customPlants: [], advancedFeatures: true });
}
const groupNow = () => useStore.getState().gardens[0].beds[0].cells[0];
const locale = (l: string) => JSON.parse(readFileSync(`public/locales/${l}/translation.json`, "utf8")) as Record<string, unknown>;
let i18n: I18n;

beforeEach(async () => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
  i18n = i18next.createInstance();
  await i18n.init({ lng: "de", fallbackLng: false, resources: { de: { translation: locale("de") } } });
  seed([milpa()]);
});

async function inspect() {
  const view = render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[{ pathname: "/", search: "?bed=b6" }]}>
        <GardenPlanner />
      </MemoryRouter>
    </I18nextProvider>,
  );
  await userEvent.click(view.container.querySelector<HTMLElement>("[data-bed-grid] [data-block]")!);
  // The desktop inspector comes first (the mobile sheet holds a second one).
  return screen.getAllByRole("region", { name: /Milpa-Beet/ })[0];
}
const member = (box: HTMLElement, legend: RegExp, i = 0) => within(box).getAllByRole("group", { name: legend })[i];
async function setField(field: HTMLElement, value: string) {
  await userEvent.clear(field);
  await userEvent.type(field, `${value}{Enter}`);
}

describe("the inspector of a milpa group", () => {
  it("names the group and the plants of every crop", async () => {
    const box = await inspect();
    expect(box.querySelector("h2")?.textContent).toBe("Milpa-Beet");
    expect(box.querySelector("h2 + p")?.textContent).toBe("Beet 6 · 120 × 500 cm · Mais 24 · Buschbohne 72 · Kürbis 3");
    // Members, not the single planting's kind and variety fields.
    expect(within(box).queryByRole("radio", { name: "Reihe" })).toBeNull();
    expect(member(box, /^Mais/)).toBeInTheDocument();
  });

  it("the bean's variety is stored on its member", async () => {
    const box = await inspect();
    await userEvent.type(within(member(box, /^Bohne/)).getByLabelText("Sorte"), "Neckarkönigin");
    expect(groupNow().group!.members[1]).toMatchObject({ role: "bean", variety: "Neckarkönigin" });
  });

  it("a second squash variety shares the squash places; the last one cannot be removed", async () => {
    const box = await inspect();
    expect(within(member(box, /^Kürbis/)).queryByRole("button", { name: "Entfernen" })).toBeNull();
    await userEvent.click(within(box).getByRole("button", { name: "Weitere Kürbissorte" }));
    expect(groupNow().group!.members.filter((m) => m.role === "squash")).toHaveLength(2);
    expect(within(member(box, /^Kürbis/, 0)).getByText("2 Pflanzen")).toBeInTheDocument();
    expect(within(member(box, /^Kürbis/, 1)).getByText("1 Pflanze")).toBeInTheDocument();
    await userEvent.click(within(member(box, /^Kürbis/, 1)).getByRole("button", { name: "Entfernen" }));
    expect(groupNow().group!.members.filter((m) => m.role === "squash")).toHaveLength(1);
  });

  it("an offset in days; empty means the default", async () => {
    const box = await inspect();
    const delay = within(member(box, /^Bohne/)).getByLabelText(/Versatz/);
    expect(delay).toHaveAttribute("placeholder", "21");
    await setField(delay, "28");
    expect(groupNow().group!.members[1].delayDays).toBe(28);
    await userEvent.clear(delay);
    await userEvent.tab();
    expect(groupNow().group!.members[1].delayDays).toBeUndefined();
  });

  it("2 beans per corn counts 48; ↺ goes back to 72", async () => {
    const box = await inspect();
    await userEvent.click(within(box).getByRole("button", { name: "Anpassen" }));
    await setField(within(box).getByLabelText("Bohnen je Mais"), "2");
    expect(box.querySelector("h2 + p")?.textContent).toContain("Buschbohne 48");
    await userEvent.click(within(box).getByRole("button", { name: "Standardwerte" }));
    expect(box.querySelector("h2 + p")?.textContent).toContain("Buschbohne 72");
    expect(groupNow().group!.settings).toBeUndefined();
  });

  it("70 cm between corn rows does not fit 120 cm: refused with a hint", async () => {
    const box = await inspect();
    await userEvent.click(within(box).getByRole("button", { name: "Anpassen" }));
    await setField(within(box).getByLabelText("Abstand der Maisreihen (cm)"), "70");
    expect(groupNow().group!.settings?.cornRowsCm).toBeUndefined();
    expect(within(box).getByRole("status").textContent).toMatch(/140 × 150 cm/);
  });

  it("↺ on a group made smaller than the standard needs: refused with the hint, nothing changes", async () => {
    // 50 cm between corn rows and a squash every 100 cm fit 100 × 100 cm; the standard needs 120 × 150 cm.
    const settings = { cornRowsCm: 50, squashCm: 100 };
    seed([{ ...milpa(), spanX: 10, spanY: 10, group: { ...newMilpaGroup(), settings } }]);
    const box = await inspect();
    await userEvent.click(within(box).getByRole("button", { name: "Anpassen" }));
    await userEvent.click(within(box).getByRole("button", { name: "Standardwerte" }));
    expect(groupNow().group!.settings).toEqual(settings);
    expect(within(box).getByRole("status").textContent).toMatch(/120 × 150 cm/);
  });

  it("„Mehr davon setzen“ places another group, not plain corn", async () => {
    seed([{ ...milpa(), spanY: 20 }]);
    const box = await inspect();
    await userEvent.click(within(box).getByRole("button", { name: "Mehr davon setzen" }));
    const free = document.querySelector<HTMLElement>('[data-bed-grid] [data-x="6"][data-y="35"]:not([data-block])')!;
    await userEvent.click(free);
    await userEvent.click(free);
    const cells = useStore.getState().gardens[0].beds[0].cells;
    expect(cells).toHaveLength(2);
    expect(cells[1]).toMatchObject({ kind: "group", plantId: "corn" });
  });

  it("review #3: a negative offset becomes 0 (no member before the group's date)", async () => {
    const box = await inspect();
    await setField(within(member(box, /^Bohne/)).getByLabelText(/Versatz/), "-10");
    expect(groupNow().group!.members[1].delayDays).toBe(0);
  });

  it("review #4: another corn plant becomes the group's plant, too", async () => {
    const box = await inspect();
    await userEvent.selectOptions(within(member(box, /^Mais/)).getByLabelText("Pflanze"), "sunflower");
    expect(groupNow().plantId).toBe("sunflower");
    expect(groupNow().group!.members[0].plantId).toBe("sunflower");
  });

  it("review #5: „Mehr davon setzen“ places a group also without advanced features", async () => {
    seed([{ ...milpa(), spanY: 20 }]);
    useStore.setState({ advancedFeatures: false });
    const box = await inspect();
    await userEvent.click(within(box).getByRole("button", { name: "Mehr davon setzen" }));
    const free = document.querySelector<HTMLElement>('[data-bed-grid] [data-x="6"][data-y="35"]:not([data-block])')!;
    await userEvent.click(free);
    await userEvent.click(free);
    expect(useStore.getState().gardens[0].beds[0].cells[1]).toMatchObject({ kind: "group" });
  });
});

