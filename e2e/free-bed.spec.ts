import { test, expect, type Page } from "./clock";

// Free beds (docs/design/plant-counts-and-free-beds.md §7.3) from phone to desktop: the whole bed is drawn to scale
// inside its card, in the editor, the overview and Heute. Geometry, not class names.

const block = (x: number, y: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)}-${y + Math.floor(i / w)}`);

async function openPlanner(page: Page, url: string) {
  const now = new Date().toISOString();
  const p = (id: string, plantId: string, cells: string[]) => ({ id, plantId, cells, status: "growing", plannedDate: "2026-04-10", plantedDate: "2026-04-10", updatedAt: now });
  const plantings = [p("g1", "garlic", block(0, 0, 12, 2)), p("g2", "garlic", block(0, 2, 12, 2)), p("k", "kale", block(0, 5, 6, 6)), p("t", "tomato", block(4, 14, 5, 8))];
  // The rows the plantings project to: a bed stored with other rows was changed by an older build.
  const cells = plantings.flatMap((pl) => pl.cells.map((k) => {
    const [cellX, cellY] = k.split("-").map(Number);
    return { cellX, cellY, plantId: pl.plantId, plantedDate: pl.plantedDate, plantingId: pl.id };
  }));
  const bed = {
    id: "b1", name: "Bed 1", x: 0, y: 0, width: 12, height: 48, layout: "free", cellSizeCm: 10, environmentType: "outdoor_bed", cells, plantings, paths: block(0, 47, 12, 1),
  };
  await page.goto("/");
  await page.evaluate(([bed, now]) => {
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "en", unitSystem: "metric", gardens: [{ id: "g", name: "G", season: "2026", createdAt: now, updatedAt: now, beds: [bed] }], activeGardenId: "g",
        lastFrostDate: "2026-05-15", gridCellSizeCm: 30, onboardingDone: true, hasCompletedOnboarding: true,
      },
      version: 8,
    }));
  }, [bed, now] as const);
  await page.goto(url);
  await page.reload();
}

for (const { width, height, touch } of [{ width: 390, height: 844, touch: true }, { width: 1440, height: 900, touch: false }]) {
  test.describe(`free bed at ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: touch, hasTouch: touch });

    test("editor: one named shape per planting, the bed to scale and fully visible", async ({ page }) => {
      await openPlanner(page, "/#/planner?bed=b1");
      const svg = page.locator("[data-bed-grid] [data-free-bed]");
      await expect(svg).toBeVisible();
      await expect(svg.locator("[data-planting]")).toHaveCount(4);
      await expect(page.getByRole("img", { name: /^Garlic, 1\.2 × 0\.2\sm/ })).toHaveCount(2);
      const box = (await svg.boundingBox())!;
      expect(box.height / box.width).toBeCloseTo(4, 1);
      expect(box.height).toBeLessThan(height);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      // Nothing to place or edit: no palette, no sheet, no cells.
      await expect(page.locator("[data-planner-sheet], [data-x]")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });

    test("overview and Heute draw it inside their cards", async ({ page }) => {
      for (const url of ["/#/planner", "/#/"]) {
        await openPlanner(page, url);
        const svg = page.locator("[data-free-bed]").first();
        await expect(svg).toBeVisible();
        const box = (await svg.boundingBox())!;
        expect(box.height / box.width).toBeCloseTo(4, 1);
        expect(box.height).toBeLessThan(420);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    });
  });
}
