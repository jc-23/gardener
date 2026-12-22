import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContextMenu } from "@/components/ui/ContextMenu";
import type { MenuItem } from "@/components/ui/Menu";

const items = (onMove = vi.fn(), onRemove = vi.fn()): Array<MenuItem | "separator"> => [
  { label: "Verschieben", shortcut: "M", onSelect: onMove },
  { label: "Danach …", disabled: true, title: "Erst ein Pflanzdatum", onSelect: () => {} },
  { label: "Kopieren", shortcut: "Strg+C", onSelect: () => {} },
  "separator",
  { label: "Entfernen", shortcut: "Entf", danger: true, onSelect: onRemove },
];

const flush = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

describe("ContextMenu", () => {
  let width: PropertyDescriptor | undefined, height: PropertyDescriptor | undefined;
  beforeEach(() => {
    width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return this.getAttribute("role") === "menu" ? 200 : 0; } });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get() { return this.getAttribute("role") === "menu" ? 150 : 0; } });
    Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 800 });
    window.innerHeight = 600;
  });
  afterEach(() => {
    if (width) Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
    if (height) Object.defineProperty(HTMLElement.prototype, "offsetHeight", height);
  });

  it("renders nothing while closed", () => {
    render(<ContextMenu label="Aktionen" items={items()} at={null} onClose={() => {}} />);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens at the point with the first enabled item focused", async () => {
    render(<ContextMenu label="Aktionen" items={items()} at={{ x: 100, y: 120 }} onClose={() => {}} />);
    const menu = screen.getByRole("menu", { name: "Aktionen" });
    expect(menu.style.left).toBe("100px");
    expect(menu.style.top).toBe("120px");
    await flush();
    expect(screen.getByRole("menuitem", { name: /Verschieben/ })).toHaveFocus();
  });

  it("stays inside the window near its bottom right corner", () => {
    render(<ContextMenu label="Aktionen" items={items()} at={{ x: 790, y: 590 }} onClose={() => {}} />);
    const menu = screen.getByRole("menu");
    expect(parseInt(menu.style.left)).toBeLessThanOrEqual(592);
    expect(parseInt(menu.style.top)).toBeLessThanOrEqual(442);
    expect(parseInt(menu.style.left)).toBeGreaterThanOrEqual(8);
  });

  it("arrow keys skip disabled items; Home and End jump", async () => {
    render(<ContextMenu label="Aktionen" items={items()} at={{ x: 10, y: 10 }} onClose={() => {}} />);
    await flush();
    const item = (name: RegExp) => screen.getByRole("menuitem", { name });
    await userEvent.keyboard("{ArrowDown}");
    expect(item(/Kopieren/)).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(item(/Entfernen/)).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(item(/Verschieben/)).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(item(/Entfernen/)).toHaveFocus();
  });

  it("shows shortcuts and the reason of a disabled item", () => {
    render(<ContextMenu label="Aktionen" items={items()} at={{ x: 10, y: 10 }} onClose={() => {}} />);
    expect(screen.getByRole("menuitem", { name: /Verschieben/ })).toHaveTextContent("M");
    expect(screen.getByRole("menuitem", { name: /Kopieren/ })).toHaveTextContent("Strg+C");
    const after = screen.getByRole("menuitem", { name: /Danach/ });
    expect(after).toBeDisabled();
    expect(after).toHaveAttribute("title", "Erst ein Pflanzdatum");
  });

  it("a chosen item runs once and closes the menu", async () => {
    const onClose = vi.fn(), onRemove = vi.fn();
    render(<ContextMenu label="Aktionen" items={items(vi.fn(), onRemove)} at={{ x: 10, y: 10 }} onClose={onClose} />);
    await userEvent.click(screen.getByRole("menuitem", { name: /Entfernen/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape, a click outside and scrolling", async () => {
    const onClose = vi.fn();
    render(<><button type="button">draußen</button><ContextMenu label="Aktionen" items={items()} at={{ x: 10, y: 10 }} onClose={onClose} /></>);
    await flush();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(screen.getByRole("button", { name: "draußen" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.scroll(window);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("gives focus back to where it was after Escape", async () => {
    const { rerender } = render(<><button type="button">vorher</button><ContextMenu label="Aktionen" items={items()} at={null} onClose={() => {}} /></>);
    screen.getByRole("button", { name: "vorher" }).focus();
    const onClose = vi.fn();
    rerender(<><button type="button">vorher</button><ContextMenu label="Aktionen" items={items()} at={{ x: 10, y: 10 }} onClose={onClose} /></>);
    await flush();
    await userEvent.keyboard("{Escape}");
    rerender(<><button type="button">vorher</button><ContextMenu label="Aktionen" items={items()} at={null} onClose={onClose} /></>);
    expect(screen.getByRole("button", { name: "vorher" })).toHaveFocus();
  });
});
