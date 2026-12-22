import { test, expect, type Page } from "@playwright/test";

/**
 * Crop rotation for this year: with last season archived the card says what is due on each bed, and placing
 * a brassica where kale stood last year reports the family break in the mode bar.
 */
const bed = (cells: unknown[]) => ({ id: "b", name: "Beet 7", x: 0, y: 0, width: 16, height: 25, layout: "free", cellSizeCm: 10, cells, environmentType: "outdoor_bed" });

async function seed(page: Page, todayCells: unknown[] = []) {
  await page.goto("/");
  await page.evaluate(({ today, before }) => {
    const now = new Date().toISOString();
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "de",
        gardens: [{ id: "g", name: "E2E Garten", season: "2027", beds: [today], createdAt: now, updatedAt: now }],
        activeGardenId: "g",
        tasks: [], harvests: [], journalEntries: [], weatherHistory: [], customPlants: [], expenses: [], seeds: [],
        soilTests: [], amendments: [], pests: [], waterEntries: [], animals: [], animalProducts: [], feedEntries: [],
        healthEvents: [], pantryItems: [],
        seasonArchives: [{ season: "2026", gardenId: "g", gardenName: "E2E Garten", beds: [before], archivedAt: "2027-01-02T10:00:00.000Z" }],
        weatherApiKey: "", locationLat: null, locationLon: null, locationName: "",
        lastFrostDate: "2026-05-18", gridCellSizeCm: 30, backendUrl: null, theme: "light", advancedFeatures: true,
        alerts: { frostAlertEnabled: true, frostThresholdC: 2, wateringReminders: true, greenhouseAlerts: true, weeklyDigest: true },
      },
      version: 3,
    }));
  }, { today: bed(todayCells), before: bed([{ cellX: 0, cellY: 0, spanX: 16, spanY: 10, kind: "single", plantId: "kale" }, { cellX: 0, cellY: 12, spanX: 16, spanY: 13, kind: "single", plantId: "potato" }]) });
  await page.goto("/#/planner");
  await page.reload();
}

test.describe("crop rotation this year", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("card shows what is due; kale on last year's kale reports the break", async ({ page }) => {
    await seed(page);
    await expect(page.getByText("2027 dran:").first()).toBeVisible();

    await page.goto("/#/planner?bed=b");
    await expect(page.locator("[data-bed-grid]")).toBeVisible();
    await expect(page.getByTestId("bed-rotation")).toContainText("Fruchtfolge 2027");

    const palette = page.locator("aside");
    await palette.getByPlaceholder("Pflanzen suchen …").fill("Grünkohl");
    await palette.getByRole("button", { name: /Grünkohl/ }).first().click();
    // Brassicas hold the whole bed: the mode bar warns as soon as kale is chosen, before any click.
    await expect(page.getByText(/Kreuzblütler standen hier 2026 – Grünkohl frühestens wieder 2030/).first()).toBeVisible();
    const target = page.locator('[data-bed-grid] [data-x="8"][data-y="4"]:not([data-block])');
    const box = (await target.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    // After placing, the mode bar reports the break (brassicas 4 years: 2026 → not before 2030).
    await expect(page.getByText(/Kreuzblütler standen hier 2026 – Grünkohl frühestens wieder 2030/).first()).toBeVisible();
  });

  test("a strawberry past its standing time carries ⚠ as soon as the bed opens", async ({ page }) => {
    await seed(page, [{ cellX: 2, cellY: 14, spanX: 3, spanY: 3, kind: "single", plantId: "strawberry", plantedDate: "2024-06-01" }]);
    await page.goto("/#/planner?bed=b");
    const block = page.locator('[data-block][data-x="2"][data-y="14"]');
    await expect(block).toHaveAttribute("data-conflict", "true");
    await expect(block).toHaveAttribute("aria-label", /Standzeit 3 Jahre abgelaufen \(gepflanzt 2024\)/);
    await block.click();
    await expect(page.getByTestId("standing-year").first()).toContainText("Standzeit 3 Jahre abgelaufen");
  });
});

