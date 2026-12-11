import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * The harvest end is master data: the tomato bears until the first frost, the
 * leek's harvest ignores the frost — until the plant form says otherwise.
 */

const demoState = JSON.parse(readFileSync(new URL("./fixtures/demo-state.json", import.meta.url), "utf8")) as Record<string, unknown>;

async function seed(page: Page) {
  await page.route(/open-meteo\.com|openweathermap\.org/, (r) => r.abort());
  await page.addInitScript((state) => {
    if (sessionStorage.getItem("__seeded")) return;
    sessionStorage.setItem("__seeded", "1");
    localStorage.clear();
    localStorage.setItem("gardener-storage", JSON.stringify({ state, version: 4 }));
  }, demoState);
}

const harvestTile = (page: Page) => page.locator("main div.rounded-xl", { hasText: "Erntereif nach" }).first();

test.describe("harvest ends at the first frost", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("tomato says so, leek only once chosen in the form", async ({ page }) => {
    await seed(page);
    await page.goto("/#/plants?plant=tomato");
    await expect(harvestTile(page)).toContainText("Trägt bis zum ersten Frost", { timeout: 10_000 });

    await page.goto("/#/plants?plant=leek");
    await expect(harvestTile(page)).toBeVisible();
    await expect(harvestTile(page)).not.toContainText("Endet mit dem ersten Frost");
    await expect(harvestTile(page)).not.toContainText("Trägt bis zum ersten Frost");

    await page.locator("main").getByRole("button", { name: "Bearbeiten" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Ernteende" }).selectOption("frost");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(harvestTile(page)).toContainText("Endet mit dem ersten Frost");
  });
});
