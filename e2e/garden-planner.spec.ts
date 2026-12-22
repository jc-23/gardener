import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const state = {
      state: {
        locale: "en",
        gardens: [{
          id: "test-garden",
          name: "E2E Garden",
          season: "2026",
          beds: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }],
        activeGardenId: "test-garden",
        tasks: [],
        harvests: [],
        journalEntries: [],
        weatherHistory: [],
        customPlants: [],
        expenses: [],
        seeds: [],
        soilTests: [],
        amendments: [],
        pests: [],
        waterEntries: [],
        animals: [],
        animalProducts: [],
        feedEntries: [],
        healthEvents: [],
        pantryItems: [],
        seasonArchives: [],
        weatherApiKey: "",
        locationLat: null,
        locationLon: null,
        locationName: "",
        lastFrostDate: "2026-05-15",
        gridCellSizeCm: 30,
        backendUrl: null,
        theme: "system",
        alerts: {
          frostAlertEnabled: true,
          frostThresholdC: 2,
          wateringReminders: true,
          greenhouseAlerts: true,
          weeklyDigest: true,
        },
      },
      version: 3,
    };
    localStorage.setItem("gardener-storage", JSON.stringify(state));
  });
  await page.reload();
});

test("dashboard shows the today view", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/E2E Garden/)).toBeVisible();
});

test("can navigate to planner and create a bed", async ({ page }) => {
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  await expect(page.getByText("E2E Garden").first()).toBeVisible();

  await page.getByRole("button", { name: /Add bed/i }).first().click();
  // Wait for modal
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").locator("input").first().fill("Tomato Bed");
  await page.getByRole("dialog").getByRole("button", { name: /^Save$/i }).click();

  // A new bed opens straight in the editor
  await expect(page.getByRole("heading", { name: "Tomato Bed" })).toBeVisible();
});

test("planner overview: four beds per row on wide screens, three below", async ({ page }) => {
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem("gardener-storage")!);
    stored.state.gardens[0].beds = Array.from({ length: 5 }, (_, i) => ({
      id: `bed-${i}`, name: `Bed ${i + 1}`, x: 0, y: 0, width: 4, height: 16, cells: [], environmentType: "outdoor_bed",
    }));
    localStorage.setItem("gardener-storage", JSON.stringify(stored));
  });
  const rowTops = async () => {
    const cards = page.getByRole("region", { name: "Beds" }).locator("article");
    await expect(cards).toHaveCount(5);
    return Promise.all((await cards.all()).map(async (c) => Math.round((await c.boundingBox())!.y)));
  };

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.reload();
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  let tops = await rowTops();
  expect(new Set(tops.slice(0, 4)).size).toBe(1);
  expect(tops[4]).toBeGreaterThan(tops[0]);

  await page.setViewportSize({ width: 1280, height: 800 });
  tops = await rowTops();
  expect(new Set(tops.slice(0, 3)).size).toBe(1);
  expect(tops[3]).toBeGreaterThan(tops[0]);
});

test("planner overview: a much wider bed takes two columns, its miniature keeps the scale", async ({ page }) => {
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem("gardener-storage")!);
    stored.state.gardens[0].beds = [6, 6, 16, 6].map((width, i) => ({
      id: `bed-${i}`, name: `Bed ${i + 1}`, x: 0, y: 0, width, height: 6, cells: [], environmentType: "outdoor_bed",
    }));
    localStorage.setItem("gardener-storage", JSON.stringify(stored));
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.reload();
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  const cards = page.getByRole("region", { name: "Beds" }).locator("article");
  await expect(cards).toHaveCount(4);
  const box = async (i: number) => (await cards.nth(i).boundingBox())!;
  const [narrow, wide] = [await box(0), await box(2)];
  // Two columns and the gap between them.
  expect(wide.width).toBeGreaterThan(narrow.width * 2);
  // The miniature's cells are as big as a narrow bed's (in one card they would shrink): 16 cells against 6.
  const miniWidth = async (i: number) => (await cards.nth(i).locator("[aria-hidden=true].inline-grid").first().boundingBox())!.width;
  expect(await miniWidth(2)).toBeGreaterThan((await miniWidth(0)) * 2.5);
});

test("planner overview: beds longer than wide stay in one column, four per row without gaps", async ({ page }) => {
  // Eight beds (free beds, 10-cm cells): Beet 4 is only 80 cm wide.
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem("gardener-storage")!);
    stored.state.gardens[0].beds = [[14, 26], [13, 26], [18, 18], [8, 18], [16, 48], [12, 48], [16, 48], [12, 48]].map(([width, height], i) => ({
      id: `bed-${i}`, name: `Bed ${i + 1}`, x: 0, y: 0, width, height, layout: "free", cellSizeCm: 10, cells: [], environmentType: "outdoor_bed",
    }));
    localStorage.setItem("gardener-storage", JSON.stringify(stored));
  });
  await page.setViewportSize({ width: 2560, height: 1300 });
  await page.reload();
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  const cards = page.getByRole("region", { name: "Beds" }).locator("article");
  await expect(cards).toHaveCount(8);
  const boxes = await Promise.all((await cards.all()).map(async (c) => (await c.boundingBox())!));
  const tops = boxes.map((b) => Math.round(b.y));
  expect(new Set(tops.slice(0, 4)).size).toBe(1);
  expect(new Set(tops.slice(4)).size).toBe(1);
  // Every card one column wide.
  expect(Math.max(...boxes.map((b) => b.width)) - Math.min(...boxes.map((b) => b.width))).toBeLessThan(2);
});

test("planner: choose a plant, place it, then inspect the cell", async ({ page }) => {
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  await page.getByRole("button", { name: /Add bed/i }).first().click();
  await page.getByRole("dialog").locator("input").first().fill("Herb Bed");
  await page.getByRole("dialog").getByRole("button", { name: /^Save$/i }).click();
  await expect(page.getByRole("heading", { name: "Herb Bed" })).toBeVisible();

  // Tapping an empty cell without a chosen plant does not plant anything
  await page.locator('[data-x="0"][data-y="0"]').click();
  await expect(page.locator("[data-planted]")).toHaveCount(0);

  // Explicitly choose a plant from the palette → placement mode
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Search plants…").fill("basil");
  await palette.getByRole("button", { name: /Basil/ }).first().click();
  await expect(page.getByText(/Placing Basil/).first()).toBeVisible();

  await page.locator('[data-x="0"][data-y="0"]').click();
  await expect(page.locator("[data-planted]")).toHaveCount(1);

  // Leave placement mode, then a planted cell opens the inspector instead of planting
  await page.getByRole("button", { name: /^Done$/ }).click();
  await page.locator("[data-planted]").first().click();
  await expect(page.getByRole("region", { name: /Planting: Basil/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Log harvest/ })).toBeVisible();
});

test("can navigate to plant database and search", async ({ page }) => {
  await page.getByRole("link", { name: /^Plants$/ }).first().click();

  // Wait for plant list to load
  await expect(page.getByRole("heading", { level: 1, name: "Plants", exact: true })).toBeVisible();

  // Search
  await page.getByPlaceholder("Search plants…").fill("basil");
  await expect(page.getByText("Basil").first()).toBeVisible();
});

test("can navigate to harvest log", async ({ page }) => {
  await page.getByRole("link", { name: /^Harvest$/ }).first().click();
  await expect(page.getByText(/No harvests/i)).toBeVisible();
});

test("can navigate to settings", async ({ page }) => {
  await page.getByRole("link", { name: /^Settings$/ }).first().click();
  await expect(page.getByText("Language", { exact: true })).toBeVisible();
  await expect(page.getByText("Theme", { exact: true })).toBeVisible();
});

test("can navigate to settings and see language options", async ({ page }) => {
  // Language is now changed in settings, not top bar
  await page.getByRole("link", { name: /^Settings$/ }).first().click();
  await expect(page.getByText("Deutsch")).toBeVisible();
  await expect(page.getByText("English")).toBeVisible();
  await expect(page.getByText("Español")).toBeVisible();
  await expect(page.getByText("Français")).toBeVisible();
});

test("planner overview: a tap anywhere on the bed card opens the bed, also on the planted miniature", async ({ page }) => {
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  await page.getByRole("button", { name: /Add bed/i }).first().click();
  await page.getByRole("dialog").locator("input").first().fill("Veg Bed");
  await page.getByRole("dialog").getByRole("button", { name: /^Save$/i }).click();
  await expect(page.locator("[data-bed-grid]")).toBeVisible();
  // Back to the overview, fill every cell through the card's menu.
  await page.getByRole("button", { name: /back|all beds/i }).first().click();
  const card = page.locator("article").filter({ hasText: "Veg Bed" });
  await card.getByRole("button", { name: /actions/i }).click();
  await page.getByRole("menuitem", { name: /Smart plant suggestions/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Fill bed$/ }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  // Click right on a planted cell of the miniature (a real mouse click at its centre, no forcing).
  const planted = card.locator("[aria-hidden='true'] span:has(svg), [aria-hidden='true'] span:has(img)").first();
  await expect(planted).toBeVisible();
  const box = (await planted.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("[data-bed-grid]")).toBeVisible();
});
