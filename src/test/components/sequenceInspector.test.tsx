import { useStore } from "@/store";
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Bed, CellPlanting } from "@/types/garden";
import { bedNow, renderPlanner, seed, setupPlannerEnv } from "./sequenceHarness";

const potato = (x: number, cleared?: string): CellPlanting => ({ cellX: x, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: cleared });
const kale = (x: number): CellPlanting => ({ cellX: x, cellY: 0, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" });
const bed = (cells: CellPlanting[]): Bed => ({ id: "b", name: "Beet", x: 0, y: 0, width: 2, height: 1, environmentType: "outdoor_bed", cells });
const inspector = () => screen.getAllByRole("region", { name: /planner\.inspectorLabel/ })[0];
const sections = () => screen.getByRole("group", { name: "planner.sequence.sections" });

beforeEach(setupPlannerEnv);

describe("clearing date", () => {
  it("is set in the field, shows the computed end while empty, and ↺ clears it", async () => {
    // A bed without a sequence: no section bar, the potatoes are shown as before.
    seed([bed([potato(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    const box = inspector();
    expect(box.querySelector("[data-computed-end]")).toHaveAttribute("data-date", "2026-08-08");
    fireEvent.change(within(box).getByLabelText(/planner\.sequence\.cleared/), { target: { value: "2026-07-20" } });
    expect(bedNow("b").cells[0].clearedDate).toBe("2026-07-20");
    await userEvent.click(within(inspector()).getByRole("button", { name: "planner.sequence.resetCleared" }));
    expect(bedNow("b").cells[0].clearedDate).toBeUndefined();
  });

  it("cannot be cleared while a following crop stands on the ground", async () => {
    seed([bed([potato(0, "2026-07-20"), kale(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(within(sections()).getByRole("button", { name: /planner\.sequence\.change/ }));
    await userEvent.click(cell(0, 0));
    await userEvent.click(within(inspector()).getByRole("button", { name: "planner.sequence.resetCleared" }));
    expect(bedNow("b").cells[0].clearedDate).toBe("2026-07-20");
    expect(within(inspector()).getByText("planner.sequence.removeFollowerFirst")).toBeInTheDocument();
    // The planting date is needed too.
    fireEvent.change(within(inspector()).getByLabelText("planner.plantedDate"), { target: { value: "" } });
    expect(bedNow("b").cells[0].plantedDate).toBe("2026-04-10");
  });

  it("a planting date equal to another planting on the same corner is refused", async () => {
    seed([bed([potato(0, "2026-07-20"), kale(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0)); // December: the kale
    fireEvent.change(within(inspector()).getByLabelText("planner.plantedDate"), { target: { value: "2026-04-10" } });
    expect(bedNow("b").cells.map((c) => c.plantedDate)).toEqual(["2026-04-10", "2026-07-20"]);
    expect(within(inspector()).getByText("planner.sequence.dateTaken")).toBeInTheDocument();
  });

  it("a refusal goes away when another planting is inspected", async () => {
    seed([bed([potato(0, "2026-07-20"), kale(0), potato(1, "2026-07-20")])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(within(sections()).getByRole("button", { name: /planner\.sequence\.change/ }));
    await userEvent.click(cell(0, 0));
    await userEvent.click(within(inspector()).getByRole("button", { name: "planner.sequence.resetCleared" }));
    expect(within(inspector()).getByText("planner.sequence.removeFollowerFirst")).toBeInTheDocument();
    await userEvent.click(cell(1, 0));
    expect(within(inspector()).queryByText("planner.sequence.removeFollowerFirst")).not.toBeInTheDocument();
  });
});

describe("order and help of the date fields", () => {
  it("typed without a year: planting in the season planned, clearing after the planting", async () => {
    seed([bed([{ cellX: 0, cellY: 0, plantId: "garlic" }])]);
    useStore.setState((s) => ({ gardens: s.gardens.map((g) => ({ ...g, season: "2027" })) }));
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    await userEvent.type(within(inspector()).getByLabelText("planner.plantedDate"), "25.4.{Enter}");
    expect(bedNow("b").cells[0].plantedDate).toBe("2027-04-25");
    await userEvent.type(within(inspector()).getByLabelText(/planner\.sequence\.cleared/), "3.3.{Enter}");
    expect(bedNow("b").cells[0].clearedDate).toBe("2028-03-03");
  });

  it("raising follows the planting date, before the clearing date", async () => {
    seed([bed([potato(0, "2026-07-20"), kale(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    const box = inspector();
    const planted = within(box).getByLabelText("planner.plantedDate");
    const raising = box.querySelector("[data-raising]")!;
    const cleared = within(box).getByLabelText(/planner\.sequence\.cleared/);
    expect(planted.compareDocumentPosition(raising) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(raising.compareDocumentPosition(cleared) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the clearing date explains itself, with the computed end while empty", async () => {
    seed([bed([potato(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    const field = within(inspector()).getByLabelText(/planner\.sequence\.cleared/);
    expect(field).toHaveAccessibleDescription(/planner\.sequence\.clearedHelpComputed/);
    fireEvent.change(field, { target: { value: "2026-07-20" } });
    expect(within(inspector()).getByLabelText(/planner\.sequence\.cleared/)).toHaveAccessibleDescription("planner.sequence.clearedHelp");
  });
});

describe("raising and overlap", () => {
  it("kale planted 20 July is raised from 22 June", async () => {
    seed([bed([potato(0, "2026-07-20"), kale(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    expect(inspector().querySelector("[data-raising]")).toHaveAttribute("data-date", "2026-06-22");
  });

  it("kale planted before the potatoes end stands 19 days with them", async () => {
    seed([bed([potato(0, "2026-08-08"), { ...kale(0), plantedDate: "2026-07-20" }])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    expect(inspector().querySelector("[data-overlap]")).toHaveAttribute("data-days", "19");
  });
});

describe("Danach …", () => {
  it("puts the chosen plant on the same cell after the potatoes; undo restores both", async () => {
    seed([bed([potato(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    await userEvent.click(within(inspector()).getByRole("button", { name: "planner.sequence.after" }));
    expect(screen.getByText("planner.sequence.afterPick")).toBeInTheDocument();
    await userEvent.type(screen.getAllByLabelText("plants.search")[0], "kale");
    const list = screen.getAllByLabelText("palette.listLabel")[0];
    await userEvent.click((await within(list).findAllByRole("button", { name: /kale/i }))[0]);
    expect(bedNow("b").cells.map((c) => [c.plantId, c.plantedDate, c.clearedDate])).toEqual([
      ["potato", "2026-04-10", "2026-08-08"],
      ["kale", "2026-08-08", undefined],
    ]);
    // The section of the new planting is chosen: its kale is shown and inspected.
    expect(within(sections()).getAllByRole("button").find((b) => b.getAttribute("aria-pressed") === "true")).toHaveAccessibleName(/kale/i);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(bedNow("b").cells).toEqual([potato(0)]);
  });

  it("is disabled without a planting date", async () => {
    seed([bed([{ cellX: 0, cellY: 0, plantId: "potato" }, potato(1)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    expect(within(inspector()).getByRole("button", { name: "planner.sequence.after" })).toBeDisabled();
  });

  it("without advanced features: no field, no button", async () => {
    seed([bed([potato(0)])], false);
    const { cell } = renderPlanner("b");
    await userEvent.click(cell(0, 0));
    expect(within(inspector()).queryByLabelText(/planner\.sequence\.cleared/)).toBeNull();
    expect(within(inspector()).queryByRole("button", { name: "planner.sequence.after" })).toBeNull();
  });
});

describe("date order", () => {
  it("a clearing date before the planting date and a planting date past a follower are refused", async () => {
    seed([bed([potato(0, "2026-07-20"), kale(0)])]);
    const { cell } = renderPlanner("b");
    await userEvent.click(within(sections()).getByRole("button", { name: /planner\.sequence\.change/ }));
    await userEvent.click(cell(0, 0));
    fireEvent.change(within(inspector()).getByLabelText(/planner\.sequence\.cleared/), { target: { value: "2026-04-01" } });
    expect(bedNow("b").cells[0].clearedDate).toBe("2026-07-20");
    expect(within(inspector()).getByText("planner.sequence.dateOrder")).toBeInTheDocument();
    fireEvent.change(within(inspector()).getByLabelText("planner.plantedDate"), { target: { value: "2026-07-25" } });
    expect(bedNow("b").cells[0].plantedDate).toBe("2026-04-10");
  });
});

describe("without advanced features", () => {
  it("the planting date of a following crop cannot be cleared", async () => {
    seed([bed([potato(0, "2026-07-20"), { ...kale(0), clearedDate: undefined }])], false);
    const { cell } = renderPlanner("b");
    await userEvent.click(within(sections()).getAllByRole("button", { name: /kale/i })[0]);
    await userEvent.click(cell(0, 0));
    fireEvent.change(within(inspector()).getByLabelText("planner.plantedDate"), { target: { value: "" } });
    expect(bedNow("b").cells[1].plantedDate).toBe("2026-07-20");
  });
});

describe("choosing a following crop ends with", () => {
  const start = async (cell: (x: number, y: number) => HTMLElement) => {
    await userEvent.click(cell(0, 0));
    await userEvent.click(within(inspector()).getByRole("button", { name: "planner.sequence.after" }));
    expect(screen.getByText("planner.sequence.afterPick")).toBeInTheDocument();
  };

  it("Escape", async () => {
    seed([bed([potato(0)])]);
    const { cell } = renderPlanner("b");
    await start(cell);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText("planner.sequence.afterPick")).toBeNull();
  });

  it("selecting another planting", async () => {
    seed([bed([potato(0), potato(1)])]);
    const { cell } = renderPlanner("b");
    await start(cell);
    await userEvent.click(cell(1, 0));
    expect(screen.queryByText("planner.sequence.afterPick")).toBeNull();
  });

  it("leaving the bed: a plant chosen in another bed is not planted into its sequence", async () => {
    seed([bed([potato(0)]), { ...bed([potato(0)]), id: "c", name: "Zweites" }]);
    const { cell } = renderPlanner("b");
    await start(cell);
    await userEvent.click(screen.getByRole("button", { name: "planner.allBeds" }));
    await userEvent.click(screen.getByRole("button", { name: "Zweites" }));
    expect(screen.queryByText("planner.sequence.afterPick")).toBeNull();
  });
});
