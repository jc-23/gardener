import { test, expect, type Page } from "@playwright/test";

/** A long free bed (120 × 1500 cm, long enough to scroll on every branch): its side pane ("Im Beet" with the year bars) stays in view while the page scrolls. */

const cells = [
  { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", spanX: 6, spanY: 10, rowDir: "length", plantedDate: "2026-05-20" },
  { cellX: 6, cellY: 0, plantId: "tomato", variety: "Berner Rose", spanX: 6, spanY: 10, rowDir: "length" },
  { cellX: 0, cellY: 20, plantId: "basil", spanX: 12, spanY: 6, rowDir: "length" },
];
const beet = { id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 150, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed", cells };

async function seed(page: Page, bedData: { id: string } & Record<string, unknown> = beet) {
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
  }, bedData);
  await page.goto(`/#/planner?bed=${bedData.id}`);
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

test("with a crop sequence the crop list picks the section and the year strip gives way", async ({ page }) => {
  // Lettuce until June, then tomatoes on the same ground: a crop sequence.
  const seq = { ...beet, id: "b7", name: "Beet 7", cells: [
    { cellX: 0, cellY: 0, plantId: "lettuce", spanX: 12, spanY: 10, rowDir: "length", plantedDate: "2026-04-01", clearedDate: "2026-06-10" },
    { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", spanX: 12, spanY: 10, rowDir: "length", plantedDate: "2026-06-15" },
  ] };
  await seed(page, seq);
  const sections = page.getByRole("group", { name: "Abschnitte des Jahres" });
  await expect(sections).toBeVisible();
  // Wide window, tall bed: the side pane's list holds the year, the strip under the bed is gone.
  await expect(page.getByRole("group", { name: "Jahresstreifen" })).toBeHidden();
  await expect(page.locator("[data-crop-name]", { hasText: "Tomate Ochsenherz" })).toBeVisible();
  const pressed = () => sections.getByRole("button", { pressed: true }).textContent();
  await page.getByRole("button", { name: "April", exact: true }).click();
  const spring = await pressed();
  await page.getByRole("button", { name: "August", exact: true }).click();
  expect(await pressed()).not.toBe(spring);
});

for (const [id, width, height] of [["b8", 30, 30], ["b9", 43, 12]] as const) {
  test(`a ${width * 10} × ${height * 10} cm bed gets the side pane too: bed, crop list, inspector side by side`, async ({ page }) => {
    const bed = { ...beet, id, name: `Beet ${id}`, width, height, cells: [
      { cellX: 0, cellY: 0, plantId: "tomato", variety: "Ochsenherz", spanX: 10, spanY: 6, rowDir: "length", plantedDate: "2026-05-20" },
    ] };
    await seed(page, bed);
    const pane = page.locator("[data-side-pane]");
    await expect(pane.getByRole("heading", { name: "Im Beet" })).toBeVisible();
    await expect(pane.locator("[data-crop-name]", { hasText: "Tomate Ochsenherz" })).toBeVisible();
    // The pane sits right of the bed, not under it.
    const grid = (await page.locator("[data-bed-grid]").boundingBox())!;
    const side = (await pane.boundingBox())!;
    expect(side.x).toBeGreaterThanOrEqual(grid.x + grid.width - 1);
    expect(side.y).toBeLessThan(grid.y + grid.height);
  });
}
