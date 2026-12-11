import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * The plant list on a large screen switches between tiles and a sortable table; the
 * browser remembers the choice. Below 1024 px there are always tiles and no switch.
 */

const demoState = JSON.parse(readFileSync(new URL("./fixtures/demo-state.json", import.meta.url), "utf8")) as Record<string, unknown>;

async function seed(page: Page) {
  await page.route(/open-meteo\.com|openweathermap\.org/, (r) => r.abort());
  await page.addInitScript((state) => {
    if (sessionStorage.getItem("__seeded")) return;
    sessionStorage.setItem("__seeded", "1");
    localStorage.clear();
    localStorage.setItem("gardener-storage", JSON.stringify({ state: { ...state, locale: "de" }, version: 4 }));
  }, demoState);
}

test.describe("plant table", () => {
  test("desktop: switch to the table, sort by spacing, open a plant; phone: tiles only", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page);
    await page.goto("/#/plants");
    await page.getByRole("radio", { name: "Tabelle" }).click();
    const table = page.getByRole("table");
    await expect(table).toBeVisible();

    const spacing = table.getByRole("columnheader", { name: /Pflanzabstand/ });
    await spacing.getByRole("button").click();
    await expect(spacing).toHaveAttribute("aria-sort", "ascending");
    // Smallest spacing first: garden cress, 3 cm.
    const first = table.getByRole("row").nth(1);
    await expect(first).toContainText("Gartenkresse");
    await expect(first).toContainText("3 cm");

    // The browser remembers the table.
    await page.reload();
    await expect(page.getByRole("table")).toBeVisible();

    // Only the table body scrolls: search, filters and column headers stay in view.
    const scroller = page.getByTestId("plant-table-scroll");
    await scroller.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.locator("main").evaluate((el) => el.scrollTop)).toBe(0);
    for (const el of [
      page.getByRole("searchbox", { name: "Pflanzen durchsuchen" }),
      page.getByRole("columnheader", { name: /Pflanzabstand/ }),
    ]) await expect(el).toBeInViewport();
    const header = await page.getByRole("columnheader", { name: /Pflanzabstand/ }).boundingBox();
    const box = await scroller.boundingBox();
    expect(Math.abs(header!.y - box!.y)).toBeLessThan(3);
    await scroller.evaluate((el) => el.scrollTo({ top: 0 }));

    await page.getByRole("table").getByRole("button", { name: "Erbse", exact: true }).click();
    await expect(page).toHaveURL(/plant=pea/);

    // A phone: tiles, no switch, no table, even with the table remembered.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/plants");
    await expect(page.getByRole("radiogroup", { name: "Ansicht" })).toBeHidden();
    await expect(page.getByRole("table")).toBeHidden();
    await expect(page.getByRole("button", { name: /Erbse/ }).first()).toBeVisible();
  });
});
