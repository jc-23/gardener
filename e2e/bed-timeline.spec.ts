import { test, expect, type Page } from "@playwright/test";

/** A long free bed (120 × 1500 cm, long enough to scroll on every branch): its side pane ("Im Beet" with the year bars) stays in view while the page scrolls. */

const cells = [
  { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", spanX: 6, spanY: 10, rowDir: "length", plantedDate: "2026-05-20" },
  { cellX: 6, cellY: 0, plantId: "tomato", variety: "Berner Rose", spanX: 6, spanY: 10, rowDir: "length" },
  { cellX: 0, cellY: 20, plantId: "basil", spanX: 12, spanY: 6, rowDir: "length" },
];
const beet = { id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 150, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed", cells };

async function seed(page: Page) {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/");
  await page.evaluate((bed) => {
    const now = new Date().toISOString();
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "de",
        gardens: [{ id: "g", name: "E2E Garten", season: "2026", beds: [bed], createdAt: now, updatedAt: now }],
        activeGardenId: "g",
        tasks: [], harvests: [], journalEntries: [], weatherHistory: [], customPlants: [], expenses: [], seeds: [],
        soilTests: [], amendments: [], pests: [], waterEntries: [], animals: [], animalProducts: [], feedEntries: [],
        healthEvents: [], pantryItems: [], seasonArchives: [],
        weatherApiKey: "", locationLat: null, locationLon: null, locationName: "",
        lastFrostDate: "2026-05-18", gridCellSizeCm: 30, backendUrl: null, theme: "light", advancedFeatures: true,
        alerts: { frostAlertEnabled: true, frostThresholdC: 2, wateringReminders: true, greenhouseAlerts: true, weeklyDigest: true },
      },
      version: 3,
    }));
  }, beet);
  await page.goto("/#/planner?bed=b6");
  await page.reload();
}

test("the bed's side pane with the crop list stays in view while scrolling", async ({ page }) => {
  await seed(page);
  const heading = page.getByRole("heading", { name: "Im Beet" });
  await expect(heading).toBeInViewport();
  await expect(page.getByText("Tomate Ochsenherz")).toBeVisible();
  const main = page.locator("#main");
  // Past the bed's header the pane sticks under the mode bar: further scrolling no longer moves it.
  await main.evaluate((m) => m.scrollBy(0, 400));
  await page.waitForTimeout(150);
  const stuck = (await heading.boundingBox())!.y;
  await main.evaluate((m) => m.scrollBy(0, 400));
  await page.waitForTimeout(150);
  expect(await main.evaluate((m) => m.scrollTop)).toBeGreaterThanOrEqual(700);
  await expect(heading).toBeInViewport();
  expect(Math.abs((await heading.boundingBox())!.y - stuck)).toBeLessThan(2);
});
