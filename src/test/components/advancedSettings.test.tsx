import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { ToastProvider } from "@/components/ui/Toast";
import { useStore } from "@/store";

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  useStore.setState({ advancedFeatures: false });
});

describe("settings: advanced features", () => {
  it("the advanced section switches the mode", async () => {
    render(<MemoryRouter><ToastProvider><SettingsPage /></ToastProvider></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "settings.advancedTitle" })).toBeInTheDocument();
    const box = screen.getByRole("checkbox", { name: /settings.advancedToggle/ });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(useStore.getState().advancedFeatures).toBe(true);
    expect(box).toBeChecked();
  });
});
