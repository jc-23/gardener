import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 10, 12));
});
afterEach(() => vi.useRealTimers());

/** A field that keeps what onChange gives it, like the callers do. */
function Harness({ initial = "", onValue = () => {}, ...rest }: { initial?: string; onValue?: (v: string) => void; min?: string; max?: string; optional?: boolean; display?: "date" | "dayMonth"; defaultYear?: number; after?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DatePicker label="Datum" value={value} onChange={(e) => { onValue(e.target.value); setValue(e.target.value); }} {...rest} />
      <button type="button">weiter</button>
    </>
  );
}
const field = () => screen.getByLabelText(/^Datum/) as HTMLInputElement;

describe("DatePicker: typing", () => {
  it("is a visible text field that shows the date in words until it gets the focus", async () => {
    render(<Harness initial="2026-07-25" />);
    expect(field()).toHaveAttribute("type", "text");
    expect(field().value).toMatch(/^25\.\sJuli\s2026$/);
    await userEvent.click(field());
    expect(field()).toHaveValue("25.07.2026");
  });

  it("typing and Enter takes the date; without a year the year of the value", async () => {
    const onValue = vi.fn();
    render(<Harness initial="2026-07-25" onValue={onValue} />);
    await userEvent.click(field());
    await userEvent.keyboard("{Control>}a{/Control}3.8.{Enter}");
    expect(onValue).toHaveBeenLastCalledWith("2026-08-03");
  });

  it("leaving the field takes the date; an empty field without a value uses this year", async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await userEvent.type(field(), "18.5.");
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(onValue).toHaveBeenLastCalledWith("2026-05-18");
  });

  it("a complete date is taken while typing", async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await userEvent.type(field(), "25.07.20");
    expect(onValue).not.toHaveBeenCalled();
    await userEvent.type(field(), "27");
    expect(onValue).toHaveBeenLastCalledWith("2027-07-25");
  });

  it("correcting in the middle takes nothing before Enter: 15.10. without its 1 is not the 5th", async () => {
    const onValue = vi.fn();
    render(<Harness initial="2026-10-15" onValue={onValue} />);
    await userEvent.click(field());
    field().setSelectionRange(0, 1);
    await userEvent.keyboard("{Delete}");
    expect(field()).toHaveValue("5.10.2026");
    expect(onValue).not.toHaveBeenCalled();
    await userEvent.keyboard("2{Enter}");
    expect(onValue).toHaveBeenCalledTimes(1);
    expect(onValue).toHaveBeenLastCalledWith("2026-10-25");
  });

  it("an empty field without a typed year uses the year it is given", async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} defaultYear={2027} />);
    await userEvent.type(field(), "25.4.{Enter}");
    expect(onValue).toHaveBeenLastCalledWith("2027-04-25");
  });

  it("`after`: without a year the first such day after it, a typed year stays", async () => {
    const onValue = vi.fn();
    const { unmount } = render(<Harness onValue={onValue} defaultYear={2026} after="2026-10-15" />);
    await userEvent.type(field(), "15.7.{Enter}");
    expect(onValue).toHaveBeenLastCalledWith("2027-07-15");
    unmount();
    render(<Harness onValue={onValue} defaultYear={2026} after="2026-10-15" />);
    await userEvent.type(field(), "15.7.26{Enter}");
    expect(onValue).toHaveBeenLastCalledWith("2026-07-15");
  });

  it("an ISO date set on the field is taken at once (as the native field did)", () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    fireEvent.change(field(), { target: { value: "2026-07-20" } });
    expect(onValue).toHaveBeenLastCalledWith("2026-07-20");
  });

  it("Esc brings the value back", async () => {
    const onValue = vi.fn();
    render(<Harness initial="2026-07-25" onValue={onValue} />);
    await userEvent.click(field());
    await userEvent.keyboard("{Control>}a{/Control}1.1.{Escape}");
    expect(field()).toHaveValue("25.07.2026");
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(onValue).not.toHaveBeenCalled();
  });

  it("not a date: an error, nothing changes", async () => {
    const onValue = vi.fn();
    render(<Harness initial="2026-07-25" onValue={onValue} />);
    await userEvent.click(field());
    await userEvent.keyboard("{Control>}a{/Control}31.2.{Enter}");
    expect(onValue).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(field()).toHaveAccessibleDescription("common.dateInvalid");
  });

  it("outside min/max: an error", async () => {
    const onValue = vi.fn();
    render(<Harness max="2026-12-10" onValue={onValue} />);
    await userEvent.type(field(), "11.12.2026");
    await userEvent.keyboard("{Enter}");
    expect(onValue).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute("aria-invalid", "true");
  });

  it("emptying the field clears the date", async () => {
    const onValue = vi.fn();
    render(<Harness initial="2026-07-25" optional onValue={onValue} />);
    await userEvent.clear(field());
    await userEvent.keyboard("{Enter}");
    expect(onValue).toHaveBeenLastCalledWith("");
  });

  it("a yearly date edits as day and month", async () => {
    const onValue = vi.fn();
    render(<Harness initial="2026-05-18" display="dayMonth" onValue={onValue} />);
    await userEvent.click(field());
    expect(field()).toHaveValue("18.05.");
    await userEvent.keyboard("{Control>}a{/Control}20.5.{Enter}");
    expect(onValue).toHaveBeenLastCalledWith("2026-05-20");
  });
});

describe("DatePicker: calendar", () => {
  it("the calendar button opens the native picker, and its choice is taken", async () => {
    const showPicker = vi.fn();
    HTMLInputElement.prototype.showPicker = showPicker;
    const onValue = vi.fn();
    const { container } = render(<Harness onValue={onValue} />);
    await userEvent.click(screen.getByRole("button", { name: "common.datePick" }));
    expect(showPicker).toHaveBeenCalled();
    fireEvent.change(container.querySelector('input[type="date"]')!, { target: { value: "2026-09-01" } });
    expect(onValue).toHaveBeenLastCalledWith("2026-09-01");
  });
});
