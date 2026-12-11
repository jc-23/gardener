import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Advanced mode: a plant's description is edited in the detail view and survives a reload. */

const demoState = JSON.parse(readFileSync(new URL("./fixtures/demo-state.json", import.meta.url), "utf8")) as Record<string, unknown>;

async function seed(page: Page) {
  await page.route(/open-meteo\.com|openweathermap\.org/, (r) => r.abort());
  await page.addInitScript((state) => {
    if (sessionStorage.getItem("__seeded")) return;
    sessionStorage.setItem("__seeded", "1");
    localStorage.clear();
    localStorage.setItem("gardener-storage", JSON.stringify({ state: { ...state, advancedFeatures: true }, version: 5 }));
  }, demoState);
}

test.describe("plant details editing", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("edit the garlic description and keep it after reload", async ({ page }) => {
    await seed(page);
    await page.goto("/#/plants?plant=garlic");
    const main = page.locator("main");
    await expect(main.getByText("Im Herbst pflanzen", { exact: false })).toBeVisible({ timeout: 10_000 });

    await main.getByRole("button", { name: "Beschreibung ändern" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Beschreibung").fill("Im März stecken, im Juli ernten.");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(main.getByText("Im März stecken, im Juli ernten.")).toBeVisible();

    await page.reload();
    await expect(page.locator("main").getByText("Im März stecken, im Juli ernten.")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("main").getByText("Im Herbst pflanzen", { exact: false })).toHaveCount(0);
  });
});
