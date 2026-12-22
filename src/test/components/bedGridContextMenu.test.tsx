import { describe, it, expect, beforeAll, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { DndContext } from "@dnd-kit/core";
import type { i18n as I18n } from "i18next";
import { EditableBedGrid } from "@/components/planner/BedGrid";
import type { Bed } from "@/types/garden";
import { gridPlantMap, realI18n } from "./freeBedGridHarness";

let i18n: I18n;
beforeAll(async () => { i18n = await realI18n("de"); });

const gridBed: Bed = {
  id: "g", name: "Raster", x: 0, y: 0, width: 4, height: 4, environmentType: "outdoor_bed",
  cells: [{ cellX: 2, cellY: 3, plantId: "kale" }],
};
const freeBed: Bed = {
  id: "f", name: "Frei", x: 0, y: 0, width: 10, height: 10, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed",
  cells: [{ cellX: 4, cellY: 4, kind: "single", spanX: 2, spanY: 2, plantId: "kale" }],
};

function show(bed: Bed, onContextMenuAt: (x: number, y: number, cx: number, cy: number) => boolean, finePointer = true) {
  const view = render(
    <I18nextProvider i18n={i18n}>
      <DndContext>
        <EditableBedGrid bed={bed} plantMap={gridPlantMap} getPlantName={(id) => i18n.t(`plants.catalog.${id}.name`)} mode="inspect"
          conflicts={new Map()} selectedKey={null} zoom={1} onActivate={() => {}} finePointer={finePointer}
          onContextMenuAt={onContextMenuAt} />
      </DndContext>
    </I18nextProvider>,
  );
  const at = (x: number, y: number) => view.container.querySelector<HTMLElement>(`[data-bed-grid] [data-x="${x}"][data-y="${y}"]`)!;
  return { ...view, at };
}

describe("right click in the bed grid", () => {
  it("grid bed: reports the cell and the pointer; the planner decides about the browser menu", () => {
    const handler = vi.fn(() => true);
    const { at } = show(gridBed, handler);
    const taken = fireEvent.contextMenu(at(2, 3), { clientX: 50, clientY: 60 });
    expect(handler).toHaveBeenCalledWith(2, 3, 50, 60);
    expect(taken).toBe(false); // default prevented
    handler.mockReturnValue(false);
    expect(fireEvent.contextMenu(at(0, 0), { clientX: 1, clientY: 2 })).toBe(true);
    expect(handler).toHaveBeenLastCalledWith(0, 0, 1, 2);
  });

  it("free bed: a block reports its cell, an empty spot its own", () => {
    const handler = vi.fn(() => true);
    const { container, at } = show(freeBed, handler);
    const block = container.querySelector<HTMLElement>("[data-block]")!;
    fireEvent.contextMenu(block, { clientX: 5, clientY: 5 });
    expect(handler).toHaveBeenLastCalledWith(4, 4, 5, 5);
    fireEvent.contextMenu(at(0, 1), { clientX: 7, clientY: 8 });
    expect(handler).toHaveBeenLastCalledWith(0, 1, 7, 8);
  });

  it("touch: nothing reported, the browser keeps its default", () => {
    const handler = vi.fn(() => true);
    const { at } = show(gridBed, handler, false);
    expect(fireEvent.contextMenu(at(2, 3))).toBe(true);
    expect(handler).not.toHaveBeenCalled();
  });
});
