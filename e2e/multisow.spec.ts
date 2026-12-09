import { test, expect, type Page } from "@playwright/test";

/**
 * Multisowing is master data: a plant placed without the switch is a single plant
 * without station fields; switched on in the plant form, it is placed as a station
 * with its preset (onion: 5 per station, 30 × 30 cm).
 */

const BED = "Horstbeet";

async function seed(page: Page) {
  await page.goto("/");
  await page.evaluate(() => {
    const now = new Date().toISOString();
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "de",
        gardens: [{ id: "g", name: "E2E Garten", season: "2026", beds: [], createdAt: now, updatedAt: now }],
        activeGardenId: "g",
        tasks: [], harvests: [], journalEntries: [], weatherHistory: [], customPlants: [], expenses: [], seeds: [],
        soilTests: [], amendments: [], pests: [], waterEntries: [], animals: [], animalProducts: [], feedEntries: [],
        healthEvents: [], pantryItems: [], seasonArchives: [],
        weatherApiKey: "", locationLat: null, locationLon: null, locationName: "",
        lastFrostDate: "2026-04-30", gridCellSizeCm: 30, backendUrl: null, theme: "light", advancedFeatures: true,
        alerts: { frostAlertEnabled: true, frostThresholdC: 2, wateringReminders: true, greenhouseAlerts: true, weeklyDigest: true },
      },
      version: 3,
    }));
  });
  await page.goto("/#/planner");
  await page.reload();
}

type StoredBed = { id: string; cells: { cellX: number; cellY: number; plantId: string; kind?: string; spanX?: number; spanY?: number; perStation?: number; stationSpacingCm?: number; stationRowSpacingCm?: number }[] };
const storedBed = (page: Page) => page.evaluate(() =>
  JSON.parse(localStorage.getItem("gardener-storage")!).state.gardens[0].beds[0]) as Promise<StoredBed>;

const cell = (page: Page, x: number, y: number) =>
  page.locator(`[data-bed-grid] [data-x="${x}"][data-y="${y}"]:not([data-block])`);

async function placeOnion(page: Page, x: number, y: number) {
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Pflanzen suchen …").fill("Zwiebel");
  await palette.getByRole("button", { name: /Zwiebel/ }).first().click();
  await expect(page.getByText("Zwiebel setzen").first()).toBeVisible();
  await cell(page, x, y).click();
  await page.keyboard.press("Escape");
}

test.describe("multisowing from the plant's master data", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("switch on in the plant form, then an onion is placed as a station of 5", async ({ page }) => {
    await seed(page);
    await page.getByRole("button", { name: "Beet hinzufügen" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(BED);
    await dialog.getByRole("radio", { name: "Frei", exact: true }).click();
    await dialog.getByLabel("Breite (m)").fill("1,2");
    await dialog.getByLabel("Länge (m)").fill("2,5");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("heading", { name: BED })).toBeVisible();

    // Switch off (catalogue default): a single plant, no station fields.
    await placeOnion(page, 2, 3);
    expect((await storedBed(page)).cells).toEqual([expect.objectContaining({ plantId: "onion", kind: "single", spanX: 1, spanY: 3 })]);
    expect((await storedBed(page)).cells[0].perStation).toBeUndefined();
    await page.locator("[data-bed-grid] [data-block]").first().click();
    await expect(page.getByRole("checkbox", { name: "Als Horst setzen" })).toHaveCount(0);
    await expect(page.getByLabel("Pflanzen je Horst")).toHaveCount(0);

    // Plant form: "Standardmäßig im Horst säen" shows Dowding's 5 / 30 / 30.
    const bedId = (await storedBed(page)).id;
    await page.goto("/#/plants?plant=onion");
    const main = page.locator("main");
    await main.getByRole("button", { name: "Bearbeiten" }).click();
    const form = page.getByRole("dialog");
    await form.getByRole("checkbox", { name: "Standardmäßig im Horst säen" }).check();
    await expect(form.getByLabel("Pflanzen je Horst")).toHaveValue("5");
    await expect(form.getByLabel("Abstand in der Reihe (cm)")).toHaveValue("30");
    await form.getByRole("button", { name: "Speichern" }).click();
    const stationPart = main.getByRole("group", { name: "Horstpflanzung" });
    await expect(stationPart.locator("dt", { hasText: "Pflanzen je Horst" }).locator("xpath=following-sibling::dd[1]")).toHaveText("5");

    // Back in the bed: the next onion is a station of 5, 30 × 30 cm, with its fields.
    await page.goto(`/#/planner?bed=${bedId}`);
    await expect(page.getByRole("heading", { name: BED })).toBeVisible();
    await placeOnion(page, 7, 10);
    const station = (await storedBed(page)).cells.find((c) => c.perStation !== undefined);
    expect(station).toMatchObject({ plantId: "onion", kind: "single", perStation: 5, spanX: 3, spanY: 3 });
    await page.locator(`[data-bed-grid] [data-block][data-x="${station!.cellX}"][data-y="${station!.cellY}"]`).click();
    const clump = page.getByRole("checkbox", { name: "Als Horst setzen" });
    await expect(clump).toBeChecked();
    await expect(page.getByText("5 Pflanzen je Horst · 30 × 30 cm")).toBeVisible();
    await page.getByRole("button", { name: "Horst anpassen" }).first().click();
    await expect(page.getByLabel("Pflanzen je Horst").first()).toHaveValue("5");

    // Untick: back to a single plant, no station values stored.
    await clump.uncheck();
    await expect(clump).not.toBeChecked();
    const cleared = (await storedBed(page)).cells.find((c) => c.plantId === "onion" && c.cellX === station!.cellX && c.cellY === station!.cellY);
    expect(cleared).toBeDefined();
    expect(cleared!.perStation).toBeUndefined();
    expect(cleared!.stationSpacingCm).toBeUndefined();
    expect(cleared!.stationRowSpacingCm).toBeUndefined();
    // The count stands at the end of the inspector header: "… · 30 × 30 cm · 1 Pflanze".
    await expect(page.getByText(/ · 1 Pflanze$/).first()).toBeVisible();
  });
});
