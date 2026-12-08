import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * Any plant can be copied into a new custom plant: the form opens filled with the
 * template's values, and after saving the copy's detail view is shown.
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

test.describe("plant copy", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("copy zucchini as Zapallito", async ({ page }) => {
    await seed(page);
    await page.goto("/#/plants?plant=zucchini");
    const main = page.locator("main");
    await expect(main.getByRole("heading", { name: "Zucchini" })).toBeVisible({ timeout: 10_000 });

    await main.getByRole("button", { name: "Kopieren" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Pflanzabstand (cm)")).toHaveValue("80");
    // The name "Zucchini (Kopie)" is selected: typing replaces it.
    await expect(dialog.getByLabel("Name")).toHaveValue("Zucchini (Kopie)");
    await page.keyboard.type("Zapallito");
    await dialog.getByLabel("Pflanzabstand (cm)").fill("60");
    await dialog.getByRole("button", { name: "Speichern" }).click();

    await expect(main.getByRole("heading", { name: "Zapallito" })).toBeVisible();
    await page.goto("/#/plants");
    await expect(main.getByRole("button", { name: /Zapallito/ })).toBeVisible();
    await expect(main.getByRole("button", { name: /^Zucchini/ })).toBeVisible();
  });
});
