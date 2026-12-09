import { test, expect, type Page } from "@playwright/test";

/**
 * Crop sequences (advanced features): potatoes in a free bed, cleared on 20 July, kale after them
 * through "Danach …". The section bar shows the change in July, the potatoes leave hatched with the
 * kale as a badge, and from August only the kale stands. The plan survives a reload.
 */

async function seed(page: Page) {
  await page.goto("/");
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const bed = {
      id: "b4", name: "Beet 4", x: 0, y: 0, width: 12, height: 12, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed",
      cells: [{ cellX: 1, cellY: 1, plantId: "potato", kind: "single", rowDir: "length", spanX: 6, spanY: 6, plantedDate: "2026-04-10" }],
    };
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
  });
  await page.goto("/#/planner?bed=b4");
  await page.reload();
}

const sections = (page: Page) => page.getByRole("group", { name: "Abschnitte des Jahres" });
const stored = (page: Page) => page.evaluate(() =>
  JSON.parse(localStorage.getItem("gardener-storage")!).state.gardens[0].beds[0].cells as { plantId: string; plantedDate?: string; clearedDate?: string }[]);

test("potatoes until 20 July, kale after them", async ({ page }) => {
  await seed(page);
  await sections(page).getByRole("button", { name: /Kartoffel/ }).click();
  await page.locator("[data-bed-grid] [data-block]").first().click();

  const inspector = page.getByRole("region", { name: /Pflanzung: Kartoffel/ });
  await inspector.getByLabel(/Räumen/).fill("2026-07-20");
  await inspector.getByRole("button", { name: "Danach …" }).click();
  await expect(page.getByText("Pflanze für danach wählen")).toBeVisible();
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Pflanzen suchen …").fill("Grünkohl");
  await palette.getByRole("button", { name: /Grünkohl/ }).first().click();

  await expect.poll(() => stored(page)).toEqual([
    expect.objectContaining({ plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" }),
    expect.objectContaining({ plantId: "kale", plantedDate: "2026-07-20" }),
  ]);

  // July is the change: the potatoes fill hatched, the kale is a badge.
  const july = sections(page).getByRole("button", { name: /Jul.*Wechsel/ });
  await july.click();
  await expect(page.locator("[data-bed-grid] [data-block][data-leaving='true']")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Grünkohl ab 20\.07\./ })).toBeVisible();

  // After the reload the plan is still there; from August only kale stands.
  await page.reload();
  await sections(page).getByRole("button", { name: /Grünkohl/ }).first().click();
  await expect(page.locator("[data-bed-grid] [data-block]")).toHaveCount(1);
  await expect(page.locator("[data-bed-grid] [data-block]")).toHaveAttribute("aria-label", /^Grünkohl/);
});
