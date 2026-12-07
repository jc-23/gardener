import { describe, it, expect, vi } from "vitest";
import { createRef } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { BedSplitHandle } from "@/components/planner/BedSplitHandle";

function setup(value = 50) {
  const containerRef = createRef<HTMLDivElement>();
  const onChange = vi.fn();
  const onPreview = vi.fn();
  const onReset = vi.fn();
  render(
    <div ref={containerRef}>
      <BedSplitHandle value={value} min={20} max={80} onChange={onChange} onPreview={onPreview} onReset={onReset} containerRef={containerRef} />
    </div>,
  );
  containerRef.current!.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, height: 500, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => ({}) });
  return { handle: screen.getByRole("separator", { name: "planner.bedSplit" }), onChange, onPreview, onReset };
}

describe("BedSplitHandle", () => {
  it("is a vertical separator with its value", () => {
    const { handle } = setup();
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    expect(handle).toHaveAttribute("aria-valuenow", "50");
    expect(handle).toHaveAttribute("aria-valuemin", "20");
    expect(handle).toHaveAttribute("aria-valuemax", "80");
    expect(handle).toHaveAttribute("aria-valuetext", "50 %");
  });

  it("arrows move by 5 %, Home and End go to the limits", () => {
    const { handle, onChange } = setup();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "Home" });
    fireEvent.keyDown(handle, { key: "End" });
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([55, 45, 20, 80]);
  });

  it("Delete and double-click reset", () => {
    const { handle, onReset } = setup();
    fireEvent.keyDown(handle, { key: "Delete" });
    fireEvent.doubleClick(handle);
    expect(onReset).toHaveBeenCalledTimes(2);
  });

  it("dragging previews the share and stores it once on release, within the limits", () => {
    const { handle, onChange, onPreview } = setup();
    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1, button: 0 });
    fireEvent.pointerMove(handle, { clientX: 700, pointerId: 1 });
    expect(onPreview).toHaveBeenLastCalledWith(70);
    fireEvent.pointerMove(handle, { clientX: 950, pointerId: 1 });
    expect(onPreview).toHaveBeenLastCalledWith(80);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { clientX: 950, pointerId: 1 });
    expect(onChange.mock.calls).toEqual([[80]]);
    onPreview.mockClear();
    fireEvent.pointerMove(handle, { clientX: 300, pointerId: 1 });
    expect(onPreview).not.toHaveBeenCalled();
  });

  it("a lost pointer capture ends the drag: hovering later moves nothing", () => {
    const { handle, onChange, onPreview } = setup();
    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1, button: 0 });
    fireEvent.pointerMove(handle, { clientX: 600, pointerId: 1 });
    fireEvent.lostPointerCapture(handle, { pointerId: 1 });
    expect(onChange.mock.calls).toEqual([[60]]); // what was shown is kept
    fireEvent.pointerMove(handle, { clientX: 700, pointerId: 1 });
    expect(onPreview).toHaveBeenCalledTimes(1);
  });
});
