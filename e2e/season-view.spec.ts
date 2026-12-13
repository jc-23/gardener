import { test, expect, type Page } from "@playwright/test";

/** The season picker of the planner: a past season is shown as archived and cannot be changed. */

const bed = (cells: unknown[]) => ({ id: "b2", name: "Beet 2", x: 0, y: 0, width: 13, height: 26, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed", cells });
const zucchini = { cellX: 0, cellY: 0, plantId: "zucchini", variety: "Costates", kind: "single", spanX: 10, spanY: 10, rowDir: "length", plantedDate: "2026-05-20", clearedDate: "2026-09-26", notes: "Sehr ertragreich" };

async function seed(page: Page) {
  await page.goto("/");
  await page.evaluate(({ now, old }) => {
    const at = "2026-12-12T08:00:00.000Z";
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "de",
        gardens: [{ id: "g", name: "E2E Garten", season: "2027", beds: [now], createdAt: at, updatedAt: at }],
        activeGardenId: "g",
        seasonArchives: [{ season: "2026", gardenId: "g", gardenName: "E2E Garten", beds: [old], archivedAt: at }],
        harvests: [{ id: "h", gardenId: "g", bedId: "b2", plantId: "zucchini", date: "2026-07-25", weightGrams: 3000 }],
        tasks: [], journalEntries: [], weatherHistory: [], customPlants: [], expenses: [], seeds: [],
        soilTests: [], amendments: [], pests: [], waterEntries: [], animals: [], animalProducts: [], feedEntries: [],
        healthEvents: [], pantryItems: [],
        weatherApiKey: "", locationLat: null, locationLon: null, locationName: "",
        lastFrostDate: "2026-05-18", gridCellSizeCm: 30, backendUrl: null, theme: "light", advancedFeatures: true,
        alerts: { frostAlertEnabled: true, frostThresholdC: 2, wateringReminders: true, greenhouseAlerts: true, weeklyDigest: true },
      },
      version: 3,
    }));
  }, { now: bed([]), old: bed([zucchini]) });
  await page.goto("/#/planner");
  await page.reload();
}
const stored = (page: Page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem("gardener-storage")!).state;
  return JSON.stringify([s.gardens, s.seasonArchives]);
});

test("look at last year's bed, then back to the running season", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await page.getByLabel("Saison wählen").selectOption("2026");
  await expect(page.getByText("Du siehst die Saison 2026. Nur ansehen.")).toBeVisible();
  await page.getByRole("button", { name: "Beet 2" }).click();
  await expect(page.getByRole("heading", { name: "Ernte 2026" })).toBeVisible();
  const before = await stored(page);
  const block = page.locator("[data-bed-grid] [data-block]").first();
  await block.click();
  const card = page.locator("aside").filter({ hasText: "Zucchini · Costates" });
  await expect(card.getByText("Sehr ertragreich")).toBeVisible();
  await expect(card.getByText("Geräumt")).toBeVisible();
  await page.keyboard.press("Delete");
  const box = (await block.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 160, { steps: 5 });
  await page.mouse.up();
  expect(await stored(page)).toBe(before);
  await page.getByRole("button", { name: "Zurück zu 2027" }).click();
  await expect(page.getByText("Du siehst die Saison")).toHaveCount(0);
  await expect(page).toHaveURL(/bed=b2/);
  await page.goBack();
  await expect(page.getByText("Du siehst die Saison 2026.")).toBeVisible();
});

test("phone: the planting's data open in a sheet, nothing overflows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await expect(page.getByLabel("Saison wählen")).toBeVisible();
  expect(await fits()).toBe(true);
  await page.goto("/#/planner?season=2026&bed=b2");
  await page.locator("[data-bed-grid] [data-block]").first().click();
  await expect(page.locator("[data-season-sheet]").getByText("Sehr ertragreich")).toBeVisible();
  expect(await fits()).toBe(true);
});
