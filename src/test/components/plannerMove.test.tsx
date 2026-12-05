import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { DndContext } from "@dnd-kit/core";
import type { ComponentProps } from "react";
import { CellInspector } from "@/components/planner/CellInspector";
import { EditableBedGrid } from "@/components/planner/BedGrid";
import plantsData from "@/data/plants.json";
import type { Plant } from "@/types/plant";
import type { Bed } from "@/types/garden";

const plants = plantsData as unknown as Plant[];
const plantMap = new Map(plants.map((p) => [p.id, p]));

const tomatoCell = { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", plantedDate: "2026-05-01", notes: "3 Pflanzen" };

const testBed: Bed = {
  id: "b1",
  name: "Beet 1",
  x: 0,
  y: 0,
  width: 4,
  height: 3,
  cells: [tomatoCell, { cellX: 1, cellY: 0, plantId: "basil" }],
  paths: ["2-0"],
  environmentType: "outdoor_bed",
};

// The Modal renders through <dialog>, which jsdom knows but does not implement.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  });
});

describe("move building blocks", () => {
  const inspector = (props: Partial<ComponentProps<typeof CellInspector>>) => (
    <MemoryRouter>
      <CellInspector
        gardenId="g1"
        bed={testBed}
        cell={tomatoCell}
        plant={plantMap.get("tomato")!}
        frostProtectionWeeks={0}
        conflictPartners={[]}
        onClose={() => {}}
        onPlantMore={() => {}}
        onRemove={() => {}}
        onUpdate={() => {}}
        onMove={() => {}}
        {...props}
      />
    </MemoryRouter>
  );

  const grid = (props: Partial<ComponentProps<typeof EditableBedGrid>>) =>
    render(
      <DndContext>
        <EditableBedGrid
          bed={testBed}
          plantMap={plantMap}
          getPlantName={(id) => id}
          mode="inspect"
          conflicts={new Map()}
          selectedKey={null}
          zoom={1}
          onActivate={() => {}}
          {...props}
        />
      </DndContext>,
    );

  it("CellInspector offers 'move' in the full and the compact view", async () => {
    const onMove = vi.fn();
    const { rerender } = render(inspector({ onMove }));
    await userEvent.click(screen.getByRole("button", { name: "planner.moveCell" }));
    rerender(inspector({ onMove, compact: true }));
    await userEvent.click(screen.getByRole("button", { name: "planner.moveCell" }));
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it("EditableBedGrid marks the source cell in move mode and still reports taps", async () => {
    const onActivate = vi.fn();
    const { container } = grid({ mode: "move", movingKey: "0-0", onActivate });
    expect(container.querySelector('[data-x="0"][data-y="0"]')).toHaveAttribute("data-moving", "true");
    expect(container.querySelectorAll("[data-moving]")).toHaveLength(1);
    await userEvent.click(container.querySelector('[data-x="3"][data-y="2"]')!);
    expect(onActivate).toHaveBeenCalledWith(3, 2);
  });

  it("EditableBedGrid shows good/bad hints on empty cells in move mode", () => {
    const { container } = grid({ mode: "move", movingKey: "0-0", hints: new Map([["3-2", "bad"], ["3-1", "good"]]) });
    expect(container.querySelector('[data-x="3"][data-y="2"]')).toHaveAttribute("data-hint", "bad");
    expect(container.querySelector('[data-x="3"][data-y="1"]')).toHaveAttribute("data-hint", "good");
  });
});
