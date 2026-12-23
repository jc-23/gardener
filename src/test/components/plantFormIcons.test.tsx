import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen as page, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { ToastProvider } from "@/components/ui/Toast";
import { PLANT_SVG_IDS } from "@/components/ui/PlantIcon";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";

const own = (icon: string): Plant => ({
  id: "custom-z", displayName: "Zapallito", category: "vegetable", icon, family: "cucurbitaceae",
  sowIndoorsWeeks: -4, sowOutdoorsWeeks: null, transplantWeeks: 2, harvestDaysMin: 45, harvestDaysMax: 65,
  spacingCm: 80, rowSpacingCm: 100, sunRequirement: "full", waterNeed: "high", companions: [], antagonists: [], color: "#6b7280",
});

// Queries inside the symbol picker (the form has other radio groups: sun, water, sowing).
const screen = {
  getAllByRole: (role: "radio", opts?: { name: string }) => within(page.getByRole("radiogroup", { name: /^plants\.customIcon/ })).getAllByRole(role, opts),
  getByRole: (role: "radio" | "button", opts: { name: string }) =>
    role === "radio" ? within(page.getByRole("radiogroup", { name: /^plants\.customIcon/ })).getByRole(role, opts) : page.getByRole(role, opts),
};

function renderForm(plant?: Plant) {
  render(<ToastProvider><CustomPlantForm open onClose={vi.fn()} plant={plant} /></ToastProvider>);
}

// The Modal renders through <dialog>, which jsdom knows but does not implement.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ customPlants: [] });
});

describe("CustomPlantForm symbols", () => {
  it("starts with the 16 tiles and a button for all symbols", () => {
    renderForm();
    expect(screen.getAllByRole("radio")).toHaveLength(16);
    expect(screen.getByRole("button", { name: "plants.form.iconsAll" })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows every catalogue symbol after a click", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "plants.form.iconsAll" }));
    expect(screen.getAllByRole("radio")).toHaveLength(PLANT_SVG_IDS.length + 1);
    expect(screen.getByRole("button", { name: "plants.form.iconsFewer" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("radio", { name: "plants.form.iconNeutral" })).toHaveLength(1);
    await user.click(screen.getByRole("radio", { name: "zucchini" }));
    expect(screen.getByRole("radio", { name: "zucchini" })).toHaveAttribute("aria-checked", "true");
  });

  it("starts open when the chosen symbol is not among the 16", () => {
    renderForm(own("zucchini"));
    expect(screen.getByRole("radio", { name: "zucchini" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "plants.form.iconsFewer" })).toBeInTheDocument();
  });

  it("keeps an old emoji symbol first and chosen", async () => {
    const user = userEvent.setup();
    renderForm(own("🥬"));
    expect(screen.getAllByRole("radio")[0]).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: "plants.form.iconsAll" }));
    expect(screen.getAllByRole("radio")[0]).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByRole("radio")).toHaveLength(PLANT_SVG_IDS.length + 2);
  });
});

describe("CustomPlantForm symbols, review fixes", () => {
  it("keeps a chosen symbol from the full list visible after collapsing", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "plants.form.iconsAll" }));
    await user.click(screen.getByRole("radio", { name: "zucchini" }));
    await user.click(screen.getByRole("button", { name: "plants.form.iconsFewer" }));
    expect(screen.getAllByRole("radio")).toHaveLength(16);
    expect(screen.getByRole("radio", { name: "zucchini" })).toHaveAttribute("aria-checked", "true");
  });

  it("names an old emoji symbol by itself, so only the sprout is Neutral", async () => {
    const user = userEvent.setup();
    renderForm(own("🥬"));
    await user.click(screen.getByRole("button", { name: "plants.form.iconsAll" }));
    expect(screen.getByRole("radio", { name: "🥬" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByRole("radio", { name: "plants.form.iconNeutral" })).toHaveLength(1);
  });
});

describe("CustomPlantForm symbols, small fixes", () => {
  it("points the toggle at the symbol group", () => {
    renderForm();
    const group = page.getByRole("radiogroup", { name: /^plants\.customIcon/ });
    expect(screen.getByRole("button", { name: "plants.form.iconsAll" })).toHaveAttribute("aria-controls", group.id);
    expect(group.id).not.toBe("");
  });

  it("scrolls the collapsed row to the chosen symbol again after collapsing", async () => {
    const user = userEvent.setup();
    // jsdom has no layout: pretend the row overflows, so the scroll is attempted.
    const sw = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(1000);
    const cw = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    const scrollTo = vi.fn();
    HTMLElement.prototype.scrollTo = scrollTo as unknown as HTMLElement["scrollTo"];
    renderForm();
    await user.click(screen.getByRole("button", { name: "plants.form.iconsAll" }));
    await user.click(screen.getByRole("radio", { name: "sunflower" }));
    scrollTo.mockClear();
    await user.click(screen.getByRole("button", { name: "plants.form.iconsFewer" }));
    expect(scrollTo).toHaveBeenCalled();
    sw.mockRestore();
    cw.mockRestore();
  });
});
