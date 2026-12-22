import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * A catalogue plant can be edited (saved as an override with its id) and reset
 * to the catalogue values from the same dialog.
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

test.describe("catalogue plant editing", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("edit corn spacing, then reset to the catalogue values", async ({ page }) => {
    await seed(page);
    await page.goto("/#/plants?plant=corn");
    const main = page.locator("main");
    // Row spacing in the plant's spacing tile (single planting).
    const rowSpacing = main.locator("dt", { hasText: "Reihenabstand" }).locator("xpath=following-sibling::dd[1]");
    await expect(rowSpacing).toHaveText(/^75\s*cm$/, { timeout: 10_000 });

    await main.getByRole("button", { name: "Bearbeiten" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Pflanzabstand (cm)").fill("20");
    // Corn's 30 × 75 counts as set by hand: the row spacing does not follow.
    await expect(dialog.getByLabel("Reihenabstand (cm)")).toHaveValue("75");
    await dialog.getByLabel("Reihenabstand (cm)").fill("40");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(rowSpacing).toHaveText(/^40\s*cm$/);
    await expect(main.getByRole("heading", { name: "Mais" })).toBeVisible();

    await main.getByRole("button", { name: "Bearbeiten" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Auf Katalogwerte zurücksetzen" }).click();
    // The confirmation is its own dialog with the same action label.
    await page.getByRole("button", { name: "Auf Katalogwerte zurücksetzen" }).last().click();
    await expect(rowSpacing).toHaveText(/^75\s*cm$/);
  });

  test("edit the onion's sowing depth with a decimal comma", async ({ page }) => {
    await seed(page);
    await page.goto("/#/plants?plant=onion");
    const main = page.locator("main");
    await expect(main.getByText("Saattiefe 1 cm")).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText("Pflanztiefe 2 cm")).toBeVisible();

    await main.getByRole("button", { name: "Bearbeiten" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Saattiefe/).fill("1,5");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(main.getByText("Saattiefe 1,5 cm")).toBeVisible();
  });

  test("opening the form does not jump into an empty optional field", async ({ page }) => {
    await seed(page);
    await page.goto("/#/plants?plant=corn");
    const main = page.locator("main");
    await expect(main.getByRole("heading", { name: "Mais" })).toBeVisible({ timeout: 10_000 });
    await main.getByRole("button", { name: "Bearbeiten" }).click();
    // Corn has no planting depth: the empty optional field must not take the focus.
    await expect(page.getByRole("dialog").getByLabel("Name")).toBeFocused();
  });
});
