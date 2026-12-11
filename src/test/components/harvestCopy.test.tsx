import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useStore } from "@/store";
import { HarvestLog } from "@/components/harvest/HarvestLog";
import { todayISO } from "@/lib/format";
import type { HarvestEntry } from "@/types/harvest";

const template: HarvestEntry = {
  id: "h1", gardenId: "", bedId: "", plantId: "zucchini", date: "2026-08-01",
  weightGrams: 1500, quality: 4, notes: "Gelb",
};

const renderPage = () => render(<MemoryRouter><HarvestLog /></MemoryRouter>);
const dialog = () => screen.getByRole("dialog");
const field = (name: string) => within(dialog()).getByRole("textbox", { name: new RegExp(name) }) as HTMLInputElement;
const copyFromMenu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "common.moreActions" }));
  await user.click(screen.getByRole("menuitem", { name: "common.copy" }));
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ harvests: [template], gardens: [] });
});

describe("Ernte kopieren", () => {
  it("opens the add dialog with the template's values, today's date and an empty amount", async () => {
    const user = userEvent.setup();
    renderPage();
    await copyFromMenu(user);

    expect(within(dialog()).getByText("harvest.add")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "common.delete" })).toBeNull();
    expect(field("harvest.weightIn").value).toBe("");
    expect(field("harvest.notes").value).toBe("Gelb");
    expect(within(dialog()).queryByRole("textbox", { name: /harvest.count/ })).toBeNull();

    await user.type(field("harvest.weightIn"), "2");
    await user.click(within(dialog()).getByRole("button", { name: "common.save" }));

    const harvests = useStore.getState().harvests;
    expect(harvests).toHaveLength(2);
    expect(harvests[0]).toEqual(template);
    const { id, ...copy } = harvests[1];
    expect(id).not.toBe("h1");
    expect(copy).toEqual({
      gardenId: "", bedId: "", plantId: "zucchini", date: todayISO(),
      weightGrams: 2000, count: undefined, quality: 4, notes: "Gelb",
    });
  });

  it("keeps the count field open but empty when the template has a count", async () => {
    useStore.setState({ harvests: [{ ...template, weightGrams: undefined, count: 7 }] });
    const user = userEvent.setup();
    renderPage();
    await copyFromMenu(user);
    expect(field("harvest.count").value).toBe("");
  });

  it("copies the edit form and leaves the template as saved", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "common.moreActions" }));
    await user.click(screen.getByRole("menuitem", { name: "common.edit" }));
    await user.clear(field("harvest.notes"));
    await user.type(field("harvest.notes"), "Grün");
    await user.click(within(dialog()).getByRole("button", { name: "common.copy" }));

    expect(within(dialog()).getByText("harvest.add")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "common.delete" })).toBeNull();
    expect(field("harvest.weightIn").value).toBe("");
    await user.type(field("harvest.weightIn"), "0,5");
    await user.click(within(dialog()).getByRole("button", { name: "common.save" }));

    const harvests = useStore.getState().harvests;
    expect(harvests).toHaveLength(2);
    expect(harvests[0]).toEqual(template);
    expect(harvests[1]).toMatchObject({ plantId: "zucchini", notes: "Grün", weightGrams: 500, date: todayISO(), quality: 4 });
  });

  it("adds nothing when the copy is cancelled", async () => {
    const user = userEvent.setup();
    renderPage();
    await copyFromMenu(user);
    await user.click(within(dialog()).getByRole("button", { name: "common.cancel" }));
    expect(useStore.getState().harvests).toEqual([template]);
  });
});
