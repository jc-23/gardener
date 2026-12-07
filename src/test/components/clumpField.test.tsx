import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClumpField } from "@/components/planner/ClumpField";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { CellPlanting } from "@/types/garden";

const onion = (plantsData as unknown as Plant[]).find((p) => p.id === "onion")!;
const withSwitch: Plant = { ...onion, multisow: true, multisowPerStation: 5, multisowInRowCm: 30, multisowBetweenRowsCm: 30 };
const withoutSwitch: Plant = { ...onion, multisow: false };
const single: CellPlanting = { cellX: 0, cellY: 0, plantId: "onion", kind: "single", spanX: 3, spanY: 3 };
const clump: CellPlanting = { ...single, perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };
const PRESET = { perStation: 5, stationSpacingCm: 30, stationRowSpacingCm: 30 };

const setup = (cell: CellPlanting, plant: Plant, free = true) => {
  const onChange = vi.fn();
  render(<ClumpField cell={cell} plant={plant} free={free} onChange={onChange} />);
  return onChange;
};

describe("ClumpField", () => {
  it("switch off and no clump: nothing is offered", () => {
    setup(single, withoutSwitch);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("clump on: checked, summary shown, the fields are collapsed until 'Anpassen'", async () => {
    setup(clump, withSwitch);
    expect(screen.getByRole("checkbox", { name: "planner.clump" })).toBeChecked();
    expect(screen.getByText("planner.clumpSummary")).toBeInTheDocument();
    expect(screen.getByText("planner.clumpAdjust").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByLabelText("planner.perStation")).not.toBeVisible();
    await userEvent.click(screen.getByText("planner.clumpAdjust"));
    expect(screen.getByLabelText("planner.perStation")).toBeVisible();
  });

  it("an existing clump of a plant with the switch off is offered and checked; unchecking clears it", async () => {
    const onChange = setup(clump, withoutSwitch);
    const box = screen.getByRole("checkbox", { name: "planner.clump" });
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(onChange).toHaveBeenCalledWith({ perStation: undefined, stationSpacingCm: undefined, stationRowSpacingCm: undefined });
  });

  it("grid bed: unchecking clears only plants per station", async () => {
    const onChange = setup({ cellX: 0, cellY: 0, plantId: "onion", perStation: 5 }, withSwitch, false);
    await userEvent.click(screen.getByRole("checkbox", { name: "planner.clump" }));
    expect(onChange).toHaveBeenCalledWith({ perStation: undefined });
  });

  it("checking applies the plant's preset", async () => {
    const onChange = setup(single, withSwitch);
    const box = screen.getByRole("checkbox", { name: "planner.clump" });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(PRESET);
  });

  it("values that differ from the preset say 'angepasst'; the reset button takes the preset", async () => {
    const onChange = setup({ ...clump, stationSpacingCm: 25 }, withSwitch);
    expect(screen.getByText(/planner\.clumpAdjusted/)).toBeInTheDocument();
    await userEvent.click(screen.getByText("planner.clumpAdjust"));
    await userEvent.click(screen.getByRole("button", { name: "planner.clumpReset" }));
    expect(onChange).toHaveBeenCalledWith(PRESET);
  });

  it("values equal to the preset: no 'angepasst'", () => {
    setup(clump, withSwitch);
    expect(screen.queryByText(/planner\.clumpAdjusted/)).not.toBeInTheDocument();
  });

  it("grid bed: under 'Anpassen' only plants per station", async () => {
    setup({ cellX: 0, cellY: 0, plantId: "onion", perStation: 5 }, withSwitch, false);
    expect(screen.getByText("planner.clumpSummaryGrid")).toBeInTheDocument();
    await userEvent.click(screen.getByText("planner.clumpAdjust"));
    expect(screen.getByLabelText("planner.perStation")).toBeVisible();
    expect(screen.queryByLabelText("planner.stationInRow")).not.toBeInTheDocument();
  });

  it("commits clamped field values", async () => {
    const onChange = setup(clump, withSwitch);
    await userEvent.click(screen.getByText("planner.clumpAdjust"));
    const field = screen.getByLabelText("planner.stationInRow");
    await userEvent.clear(field);
    await userEvent.type(field, "900{Enter}");
    expect(onChange).toHaveBeenCalledWith({ stationSpacingCm: 500 });
  });
});
