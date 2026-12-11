import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** New catalogue plants: an old browser state with Tobi's own Tagetes comes up as the catalogue plant. */

const demoState = JSON.parse(readFileSync(new URL("./fixtures/demo-state.json", import.meta.url), "utf8")) as Record<string, unknown>;

const tagetes = {
  id: "custom-tagetes", displayName: "Tagetes", category: "flower", icon: "🌼", color: "#f97316", family: "asteraceae",
  sowIndoorsWeeks: -8, sowOutdoorsWeeks: null, transplantWeeks: 0, harvestDaysMin: 60, harvestDaysMax: 150,
  spacingCm: 20, rowSpacingCm: 20, sunRequirement: "full", waterNeed: "medium", companions: [], antagonists: [],
};

async function seed(page: Page) {
  await page.route(/open-meteo\.com|openweathermap\.org/, (r) => r.abort());
  const state = {
    ...demoState,
    advancedFeatures: true,
    customPlants: [tagetes],
    seeds: [{ id: "s-tag", plantId: "custom-tagetes", variety: "Nemagold", quantity: 1, unit: "packets", yearAcquired: 2025 }],
  };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem("__seeded")) return;
    sessionStorage.setItem("__seeded", "1");
    localStorage.clear();
    localStorage.setItem("gardener-storage", JSON.stringify({ state: s, version: 5 }));
  }, state);
}

test.describe("new catalogue plants", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("an old own Tagetes becomes the catalogue plant, Pfefferminze and Borretsch are listed", async ({ page }) => {
    await seed(page);
    await page.goto("/#/seeds");
    const main = page.locator("main");
    await expect(main.getByText("Nemagold").first()).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText("Tagetes").first()).toBeVisible();

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gardener-storage")!));
    expect(stored.version).toBe(6);
    expect(stored.state.seeds[0].plantId).toBe("marigold");
    expect(stored.state.customPlants.map((p: { id: string }) => p.id)).toEqual(["marigold"]);

    await page.goto("/#/plants");
    await expect(main.getByText("Pfefferminze").first()).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText("Borretsch").first()).toBeVisible();
    await expect(main.getByText("Tagetes")).toHaveCount(1);
  });
});
