import { test, expect, type Page } from "@playwright/test";

/**
 * A milpa group (advanced features) in Beet 6, 120 × 500 cm: placed from the palette, pulled to 500 cm,
 * corn variety "Cinema", 24 corn · 72 beans · 3 squash. Dated and cleared, lamb's lettuce follows it on the
 * same ground; the group's date cannot be emptied while a crop follows (review focus 4).
 */

const beet6 = { id: "b6", name: "Beet 6", x: 0, y: 0, width: 12, height: 50, layout: "free", cellSizeCm: 10, paths: [], environmentType: "outdoor_bed", cells: [] };

async function seed(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1000 });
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
  }, beet6);
  await page.goto("/#/planner?bed=b6");
  await page.reload();
}

type Stored = { plantId: string; kind?: string; spanY?: number; plantedDate?: string; clearedDate?: string; group?: { members: { role: string; variety?: string }[] } };
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("gardener-storage")!).state.gardens[0].beds[0].cells as Stored[]);

test("Beet 6 as one milpa group, with a crop after it", async ({ page }) => {
  await seed(page);
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Pflanzen suchen …").fill("Drei Schwestern");
  await palette.getByRole("button", { name: "Milpa-Beet" }).click();
  await page.locator('[data-bed-grid] [data-x="6"][data-y="0"]:not([data-block])').first().click();
  await expect.poll(async () => (await stored(page)).map((c) => [c.kind, c.plantId])).toEqual([["group", "corn"]]);

  await page.locator("[data-bed-grid] [data-block]").first().click();
  const inspector = page.getByRole("region", { name: /Milpa-Beet/ }).first();
  const length = inspector.getByLabel("Länge (cm)");
  await length.fill("500");
  await length.press("Enter");
  await inspector.getByRole("group", { name: "Mais" }).getByLabel("Sorte").fill("Cinema");
  await expect(inspector.locator("h2 + p")).toHaveText("Beet 6 · 120 × 500 cm · Mais 24 · Buschbohne 72 · Kürbis 3");
  await expect(page.locator("[data-bed-grid] [data-block] [data-name-tag]")).toHaveText(/^Milpa-Beet · Cinema/);

  // Dated and cleared: lamb's lettuce after it on the same ground.
  await inspector.getByLabel("Pflanzdatum").fill("2026-05-18");
  await inspector.getByLabel(/Räumdatum/).fill("2026-09-30");
  await inspector.getByRole("button", { name: "Nachkultur …" }).click();
  await palette.getByPlaceholder("Pflanzen suchen …").fill("Feldsalat");
  await palette.getByRole("button", { name: /Feldsalat/ }).first().click();
  await expect.poll(async () => (await stored(page)).map((c) => [c.plantId, c.kind ?? "", c.plantedDate, c.clearedDate ?? ""])).toEqual([
    ["corn", "group", "2026-05-18", "2026-09-30"],
    ["lambs_lettuce", expect.any(String), "2026-09-30", expect.any(String)],
  ]);
  const [group] = await stored(page);
  expect(group.spanY).toBe(50);
  expect(group.group!.members[0]).toMatchObject({ role: "corn", variety: "Cinema" });

  // The group's date stays while a crop follows it.
  await page.reload();
  await page.getByRole("group", { name: "Abschnitte des Jahres" }).getByRole("button", { name: /Mais|Milpa/ }).first().click();
  await page.locator("[data-bed-grid] [data-block]").first().click();
  const again = page.getByRole("region", { name: /Milpa-Beet/ }).first();
  await again.getByLabel("Pflanzdatum").fill("");
  await again.getByLabel("Pflanzdatum").press("Enter");
  await expect(again.getByText("Das Pflanzdatum wird für die Abfolge gebraucht")).toBeVisible();
  expect((await stored(page))[0].plantedDate).toBe("2026-05-18");
});
