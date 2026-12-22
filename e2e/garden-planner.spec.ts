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
  // A planner plans: placing leaves the planted date empty until it is picked.
  await expect(page.getByRole("region", { name: /Planting: Basil/ }).getByLabel("Planted date")).toHaveValue("");
});

test("planner: the bed does not move when placing starts or feedback appears", async ({ page }) => {
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  await page.getByRole("button", { name: /Add bed/i }).first().click();
  await page.getByRole("dialog").locator("input").first().fill("Calm Bed");
  await page.getByRole("dialog").getByRole("button", { name: /^Save$/i }).click();
  await expect(page.getByRole("heading", { name: "Calm Bed" })).toBeVisible();

  const cell = page.locator('[data-x="0"][data-y="0"]');
  const top = async () => (await cell.boundingBox())!.y;
  const before = await top();

  // Feedback ("choose a plant first") shows inside the mode bar and does not push the bed down
  await cell.click();
  await expect(page.locator("[data-mode-bar] [data-feedback]")).toBeVisible();
  expect(await top()).toBe(before);

  // Choosing a plant (longer hint with neighbour marks) keeps the bar's height
  await page.keyboard.press("Escape");
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Search plants…").fill("basil");
  await palette.getByRole("button", { name: /Basil/ }).first().click();
  await expect(page.getByText(/Placing Basil/).first()).toBeVisible();
  expect(await top()).toBe(before);
});

test.describe("planner on a phone", () => {
  test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

  test("placing: the mode bar keeps its height and shows name and hint uncut", async ({ page }) => {
    await page.goto("/#/planner");
    await page.getByRole("button", { name: /Add bed/i }).first().tap();
    await page.getByRole("dialog").locator("input").first().fill("Phone Bed");
    await page.getByRole("dialog").getByRole("button", { name: /^Save$/i }).tap();
    await expect(page.getByRole("heading", { name: "Phone Bed" })).toBeVisible();
    const bar = page.locator("[data-mode-bar]");
    const height = (await bar.boundingBox())!.height;

    const sheet = page.locator("[data-planner-sheet]");
    await sheet.locator("button[aria-expanded]").first().tap();
    await sheet.getByPlaceholder("Search plants…").fill("basil");
    await sheet.getByRole("button", { name: /Basil/ }).first().tap();
    await expect(page.getByText(/Placing Basil/).first()).toBeVisible();

    expect((await bar.boundingBox())!.height).toBe(height);
    // Nothing in the bar is cut off: every clamped or truncated text fits its box.
    const cut = await bar.evaluate((el) => [...el.querySelectorAll<HTMLElement>("[data-mode-text], [data-mode-text] *")]
      .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.textContent));
    expect(cut).toEqual([]);
  });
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

test("planner: bed header and mode bar stay on top as one opaque block", async ({ page }) => {
  await page.getByRole("link", { name: /Garden Planner|Planner/i }).first().click();
  await page.getByRole("button", { name: /Add bed/i }).first().click();
  await page.getByRole("dialog").locator("input").first().fill("Long Bed");
  await page.getByRole("dialog").getByRole("button", { name: /^Save$/i }).click();
  await expect(page.getByRole("heading", { name: "Long Bed" })).toBeVisible();

  // One sticky block holds the bed name and the hint, so nothing scrolls between them;
  // it needs a background, or the grid shows through while scrolling.
  const top = page.locator("[data-bed-top]");
  await expect(top.getByRole("heading", { name: "Long Bed" })).toBeVisible();
  await expect(top.getByText(/to inspect it\. To plant/)).toBeVisible();
  const style = await top.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { position: cs.position, background: cs.backgroundColor };
  });
  expect(style.position).toBe("sticky");
  expect(style.background).not.toBe("rgba(0, 0, 0, 0)");
});
