import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { useStore } from "@/store";
import { i18n, stubBrowser } from "./siteTestUtils";

// "ß" folds to "ss", so an index found in folded text runs ahead of the raw one.
const body = `${"Straße ".repeat(15)}am Ende kroch ein Regenwurm vorbei.`;

beforeEach(() => {
  stubBrowser();
  useStore.setState({
    journalEntries: [{ id: "j1", gardenId: "g1", date: "2026-06-01", title: "Rundgang", text: body }],
    tasks: [], animals: [],
  });
});

const renderPalette = () => render(
  <I18nextProvider i18n={i18n}>
    <MemoryRouter><CommandPalette open onClose={() => {}} /></MemoryRouter>
  </I18nextProvider>,
);

describe("command palette with folded letters", () => {
  it("cuts the journal snippet around the matched word after many ß", async () => {
    const user = userEvent.setup();
    renderPalette();
    await user.type(screen.getByRole("combobox"), "regenwurm");
    const word = await screen.findByText("Regenwurm", { selector: "span" });
    expect(word.parentElement?.textContent).toMatch(/kroch ein Regenwurm vorbei/);
  });

  it("bolds a match typed without ß", async () => {
    const user = userEvent.setup();
    useStore.setState({ journalEntries: [{ id: "j2", gardenId: "g1", date: "2026-06-01", title: "Großmann besucht", text: "" }] });
    renderPalette();
    await user.type(screen.getByRole("combobox"), "grossmann");
    expect((await screen.findByText("Großmann", { selector: "span" })).className).toMatch(/font-bold/);
  });
});
