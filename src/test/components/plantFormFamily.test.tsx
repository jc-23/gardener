import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CustomPlantForm } from "@/components/plants/CustomPlantForm";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";
import type { Plant } from "@/types/plant";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import de from "../../../public/locales/de/translation.json";

// A custom plant saved before the family was required (e.g. Palmkohl, Rhabarber).
const noFamily: Plant = {
  id: "custom-r", displayName: "Rhabarber", category: "vegetable", icon: "🌱",
  sowIndoorsWeeks: null, sowOutdoorsWeeks: 0, transplantWeeks: null, harvestDaysMin: 60, harvestDaysMax: 90,
  spacingCm: 120, rowSpacingCm: 150, sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [], color: "#6b7280",
};

function renderForm(plant?: Plant) {
  render(<ToastProvider><CustomPlantForm open onClose={vi.fn()} plant={plant} /></ToastProvider>);
}

const family = () => screen.getByLabelText(/^plants\.form\.family/);
const save = () => screen.getByRole("button", { name: "common.save" });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
  useStore.setState({ customPlants: [] });
});

describe("CustomPlantForm family", () => {
  it("offers Other as a family and is not optional", () => {
    renderForm();
    expect(screen.getByRole("option", { name: "planner.families.other" })).toBeInTheDocument();
    expect(family()).toHaveValue("");
    expect(screen.queryByText("common.optional")).toBeNull();
  });

  it("requires a family for a new plant", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText("plants.customName"), "Zapallito");
    await user.selectOptions(screen.getByLabelText("plants.form.category"), "vegetable");
    await user.click(screen.getByRole("radio", { name: "plants.form.sowDirect" }));
    await user.selectOptions(screen.getByLabelText("plants.form.sowWhen"), "0");
    await user.type(screen.getByLabelText("plants.form.harvestMin"), "45");
    await user.type(screen.getByLabelText("plants.form.spacingCm"), "80");
    await user.click(screen.getByRole("radio", { name: "plants.sun.full" }));
    await user.click(screen.getByRole("radio", { name: "plants.water.high" }));
    expect(save()).toBeDisabled();
    expect(screen.getByText(/common\.stillMissing/)).toBeInTheDocument();
    await user.selectOptions(family(), "other");
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(useStore.getState().customPlants[0].family).toBe("other");
  });

  it("names the family in the hint when it is the only field left", async () => {
    // Real German texts: without them the hint is only its key, without the field names.
    const i18n = i18next.createInstance();
    await i18n.init({ lng: "de", resources: { de: { translation: de } }, interpolation: { escapeValue: false } });
    render(<I18nextProvider i18n={i18n}><ToastProvider><CustomPlantForm open onClose={vi.fn()} plant={noFamily} /></ToastProvider></I18nextProvider>);
    expect(screen.getByText(de.common.stillMissing.replace("{{fields}}", "Pflanzenfamilie"))).toBeInTheDocument();
  });

  it("asks for the family of a custom plant saved without one", async () => {
    const user = userEvent.setup();
    useStore.setState({ customPlants: [noFamily] });
    renderForm(noFamily);
    expect(family()).toHaveValue("");
    expect(save()).toBeDisabled();
    await user.selectOptions(family(), "solanaceae");
    await user.click(save());
    expect(useStore.getState().customPlants[0].family).toBe("solanaceae");
  });
});
