import { test, expect, type Page } from "@playwright/test";

/** Today, calendar and harvest follow the calendar year; only the planner already works on next year's plan. */

const bed = (cells: unknown[]) => ({ id: "b1", name: "Beet 1", x: 0, y: 0, width: 13, height: 26, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed", cells });
const cell = (plantId: string, cellY: number, over = {}) => ({ cellX: 0, cellY, plantId, kind: "single", spanX: 6, spanY: 6, rowDir: "length", ...over });
const cabbage = cell("cabbage", 0, { plantedDate: "2026-09-10" });

async function seed(page: Page, now: string, path: string) {
  await page.clock.setFixedTime(new Date(now));
  await page.goto("/");
  await page.evaluate(({ plan, old }) => {
    const at = "2026-12-12T08:00:00.000Z";
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "de",
        gardens: [{ id: "g", name: "E2E Garten", season: "2027", beds: [plan], createdAt: at, updatedAt: at }],
        activeGardenId: "g",
        seasonArchives: [{ season: "2026", gardenId: "g", gardenName: "E2E Garten", beds: [old], archivedAt: at }],
        harvests: [
          { id: "h", gardenId: "g", bedId: "b1", plantId: "zucchini", date: "2026-07-25", weightGrams: 3000 },
          { id: "i", gardenId: "g", bedId: "b1", plantId: "corn", date: "2025-09-01", weightGrams: 9000 },
        ],
        tasks: [], journalEntries: [], weatherHistory: [], customPlants: [], expenses: [], seeds: [],
        soilTests: [], amendments: [], pests: [], waterEntries: [], animals: [], animalProducts: [], feedEntries: [],
        healthEvents: [], pantryItems: [],
        weatherApiKey: "", locationLat: null, locationLon: null, locationName: "",
        lastFrostDate: "2026-05-18", gridCellSizeCm: 30, backendUrl: null, theme: "light", advancedFeatures: true,
        alerts: { frostAlertEnabled: true, frostThresholdC: 2, wateringReminders: true, greenhouseAlerts: true, weeklyDigest: true },
      },
      version: 3,
    }));
  }, { plan: bed([cell("cucumber", 8)]), old: bed([cabbage]) });
  await page.goto(`/#${path}`);
  await page.reload();
}
const picker = (page: Page) => page.getByLabel("Saison wählen");
const row = (page: Page, name: string) => page.getByRole("img", { name: new RegExp(`^${name}: `) });

test("in December the calendar shows this season and can look at the plan", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "2026-12-14T12:00:00", "/calendar");
  await expect(picker(page)).toHaveValue("2026");
  await expect(page.getByRole("heading", { name: "Saisonübersicht 2026" })).toBeVisible();
  await expect(row(page, "Weißkohl")).toBeVisible();
  await expect(row(page, "Gurke")).toHaveCount(0);
  await picker(page).selectOption({ label: "2027 (geplant)" });
  await expect(page.getByRole("heading", { name: "Saisonübersicht 2027" })).toBeVisible();
  await expect(row(page, "Gurke")).toBeVisible();
  await expect(row(page, "Weißkohl")).toHaveCount(0);
  await page.goBack();
  await expect(picker(page)).toHaveValue("2026");
});

test("phone: the planned season is a list by month", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, "2026-12-14T12:00:00", "/calendar?season=2027");
  await expect(page.getByRole("heading", { name: /April 2027/ })).toBeVisible();
  await expect(page.getByText("Jetzt dran")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("today keeps to the running season and opens its bed there", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "2026-12-14T12:00:00", "/");
  await expect(page.getByText(/Saison 2026/).first()).toBeVisible();
  await page.getByRole("link", { name: /^Beet 1/ }).click();
  await expect(page).toHaveURL(/season=2026&bed=b1/);
});

test("the harvest log shows one season", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "2026-12-14T12:00:00", "/harvest");
  const log = page.getByRole("region", { name: "Protokoll" });
  await expect(log.getByText("Zucchini")).toBeVisible();
  await expect(log.getByText("Mais")).toHaveCount(0);
  await picker(page).selectOption("2025");
  await expect(log.getByText("Mais")).toBeVisible();
});

test("on 1 January the harvest log starts a new season and leads back to the last", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "2026-12-31T20:00:00", "/harvest");
  const log = page.getByRole("region", { name: "Protokoll" });
  await expect(log.getByText("Zucchini")).toBeVisible();
  await page.clock.setFixedTime(new Date("2027-01-01T09:00:00"));
  await page.reload();
  await expect(page.getByText("2027 noch keine Ernte erfasst")).toBeVisible();
  await page.getByRole("button", { name: "Zur Saison 2026" }).click();
  await expect(log.getByText("Zucchini")).toBeVisible();
});
