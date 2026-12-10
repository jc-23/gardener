import { test, expect, type Page } from "@playwright/test";

/**
 * Crop sequences (advanced features): potatoes in a free bed, cleared on 20 July, kale after them
 * through "Nachkultur …". The section bar shows the change in July, the potatoes leave hatched with the
 * kale as a badge, and from August only the kale stands. The plan survives a reload.
 */

const freeBed = {
  id: "b4", name: "Beet 4", x: 0, y: 0, width: 12, height: 12, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed",
  cells: [{ cellX: 1, cellY: 1, plantId: "potato", kind: "single", rowDir: "length", spanX: 6, spanY: 6, plantedDate: "2026-04-10" }],
};

async function seed(page: Page, bed: object = freeBed, bedId = "b4") {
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
  }, bed);
  await page.goto(`/#/planner?bed=${bedId}`);
  await page.reload();
}

const sections = (page: Page) => page.getByRole("group", { name: "Abschnitte des Jahres" });
const stored = (page: Page) => page.evaluate(() =>
  JSON.parse(localStorage.getItem("gardener-storage")!).state.gardens[0].beds[0].cells as { plantId: string; plantedDate?: string; clearedDate?: string }[]);

test("potatoes until 20 July, kale after them", async ({ page }) => {
  await seed(page);
  // No crop sequence yet: no section bar, the potatoes are shown as before.
  await expect(sections(page)).toHaveCount(0);
  await page.locator("[data-bed-grid] [data-block]").first().click();

  const inspector = page.getByRole("region", { name: /Pflanzung: Kartoffel/ });
  await inspector.getByLabel(/Räumdatum/).fill("2026-07-20");
  await inspector.getByRole("button", { name: "Nachkultur …" }).click();
  await expect(page.getByText("Nachkultur zu Kartoffel")).toBeVisible();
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

test("dragging the shown kale moves the kale, not the potatoes under it", async ({ page }) => {
  const grid = {
    id: "g5", name: "Beet 5", x: 0, y: 0, width: 4, height: 2, environmentType: "outdoor_bed",
    cells: [
      { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
      { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" },
    ],
  };
  await seed(page, grid, "g5");
  // The last section (autumn) shows the kale on (0, 0).
  await sections(page).getByRole("button").last().click();
  const from = page.locator('[data-bed-grid] button[data-x="0"][data-y="0"]').first();
  const to = page.locator('[data-bed-grid] button[data-x="2"][data-y="0"]').first();
  await expect(from).toHaveAttribute("aria-label", /^Grünkohl/);
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await stored(page)).map((c) => [c.plantId, (c as { cellX?: number }).cellX])).toEqual([
    ["potato", 0],
    ["kale", 2],
  ]);
});

test("a plant from the palette lands on a cell that is busy only in another section", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const grid = {
    id: "g6", name: "Beet 6", x: 0, y: 0, width: 4, height: 2, environmentType: "outdoor_bed",
    cells: [
      { cellX: 0, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
      { cellX: 0, cellY: 0, plantId: "kale", plantedDate: "2026-07-20", clearedDate: "2027-02-15" },
      // Potatoes until 20 July: the cell looks empty in autumn.
      { cellX: 1, cellY: 0, plantId: "potato", plantedDate: "2026-04-10", clearedDate: "2026-07-20" },
    ],
  };
  await seed(page, grid, "g6");
  await sections(page).getByRole("button").last().click();
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Pflanzen suchen …").fill("Feldsalat");
  const item = palette.getByRole("button", { name: /Feldsalat/ }).first();
  const ib = (await item.boundingBox())!;
  // Grid beds collide by the 48 px drag image, which starts at the item's left edge: grab it there.
  await page.mouse.move(ib.x + 24, ib.y + ib.height / 2);
  await page.mouse.down();
  await page.mouse.move(ib.x - 16, ib.y + ib.height / 2, { steps: 5 });
  // The placing bar appears at drag start and shifts the grid: aim only now.
  await expect(page.getByText("Feldsalat setzen").first()).toBeVisible();
  const target = (await page.locator('[data-bed-grid] button[data-x="1"][data-y="0"]').first().boundingBox())!;
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByText(/schon bepflanzt/)).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).filter((c) => (c as { cellX?: number }).cellX === 1).map((c) => c.plantId)).toEqual(["potato", "lambs_lettuce"]);
});
