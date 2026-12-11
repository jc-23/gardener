import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";

const melon: Plant = {
  id: "custom-m", displayName: "Melone", category: "fruit", family: "cucurbitaceae", icon: "🌱",
  sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null,
  harvestDaysMin: 60, harvestDaysMax: 90, spacingCm: 80, rowSpacingCm: 90,
  sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};

function renderForm(plant?: Plant) {
  if (plant) useStore.setState({ customPlants: [plant] });
  render(
    <ToastProvider>
      <CustomPlantForm open onClose={vi.fn()} plant={plant} />
    </ToastProvider>,
  );
}

const sowWhen = () => screen.getByLabelText("plants.form.sowWhen");
const dateField = () => screen.getByLabelText("plants.form.customDateLabel");
const save = () => screen.getByRole("button", { name: "common.save" });
const saved = () => useStore.getState().customPlants[0];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
  useStore.setState({ customPlants: [], lastFrostDate: "2026-05-18" });
});

describe("CustomPlantForm custom timing date", () => {
  it("offers a custom date in the timing list", () => {
    renderForm(melon);
    expect(screen.getByRole("option", { name: "plants.form.customDate" })).toBeInTheDocument();
  });

  it("a typed date stores weeks from the frost", async () => {
    const user = userEvent.setup();
    renderForm(melon);
    await user.selectOptions(sowWhen(), "custom");
    await user.clear(dateField());
    await user.type(dateField(), "10.03.");
    expect(screen.getByText("plants.form.customDateHint")).toBeInTheDocument();
    await user.click(save());
    expect(saved().sowOutdoorsWeeks).toBe(-10);
  });

  it("a stored value outside the list opens as a custom date", () => {
    renderForm({ ...melon, sowOutdoorsWeeks: -10 });
    expect(sowWhen()).toHaveValue("custom");
    expect(dateField()).toHaveValue("09.03.");
  });

  it("an invalid date blocks saving", async () => {
    const user = userEvent.setup();
    renderForm(melon);
    await user.selectOptions(sowWhen(), "custom");
    await user.clear(dateField());
    await user.type(dateField(), "31.04.");
    expect(screen.getByText("plants.form.customDateError")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("back to a week clears the custom date", async () => {
    const user = userEvent.setup();
    renderForm(melon);
    await user.selectOptions(sowWhen(), "custom");
    await user.clear(dateField());
    await user.type(dateField(), "31.04.");
    await user.selectOptions(sowWhen(), "-4");
    expect(screen.queryByText("plants.form.customDateError")).toBeNull();
    await user.click(save());
    expect(saved().sowOutdoorsWeeks).toBe(-4);
  });

  it("far dates are capped", async () => {
    const user = userEvent.setup();
    renderForm(melon);
    await user.selectOptions(sowWhen(), "custom");
    await user.clear(dateField());
    await user.type(dateField(), "31.12.");
    await user.click(save());
    expect(saved().sowOutdoorsWeeks).toBe(26);
  });

  it("works for raising indoors too", async () => {
    const user = userEvent.setup();
    renderForm({ ...melon, sowOutdoorsWeeks: null, sowIndoorsWeeks: -6, transplantWeeks: 2 });
    await user.selectOptions(screen.getByLabelText("plants.form.indoorsWhen"), "custom");
    await user.clear(dateField());
    await user.type(dateField(), "15.02.");
    await user.click(save());
    expect(saved()).toMatchObject({ sowIndoorsWeeks: -13, transplantWeeks: 2 });
  });
});
