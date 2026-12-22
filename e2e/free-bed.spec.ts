import { test, expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * Free beds: a bed measured in cm on a 10 cm grid, plantings as single plants or rows.
 * Desktop: palette drop (single centred on the cell, row starting there), rotate,
 * extend a row by its end handle, a second row beside it, move by drag, paths.
 * Phone: tap to place a row, length and plant count in the inspector, paths by two taps.
 * Preview: the footprint follows the mouse and a palette drag; on a phone the first tap
 * shows it, the second sets.
 */

const BED = "Freibeet";

/**
 * Onion as in the design example: 10 × 20 cm (the catalogue has 10 × 30), stored
 * like an edit through "Katalogpflanzen anpassen" (custom plant with the catalogue id).
 */
const catalogue = JSON.parse(readFileSync(new URL("../src/data/plants.json", import.meta.url), "utf8")) as { id: string }[];
const onion10x20 = { ...catalogue.find((p) => p.id === "onion"), rowSpacingCm: 20 };

async function seed(page: Page, theme: "light" | "dark" = "light") {
  await page.goto("/");
  await page.evaluate(({ theme, onion }) => {
    const now = new Date().toISOString();
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "de",
        gardens: [{ id: "g", name: "E2E Garten", season: "2026", beds: [], createdAt: now, updatedAt: now }],
        activeGardenId: "g",
        tasks: [], harvests: [], journalEntries: [], weatherHistory: [], customPlants: [onion], expenses: [], seeds: [],
        soilTests: [], amendments: [], pests: [], waterEntries: [], animals: [], animalProducts: [], feedEntries: [],
        healthEvents: [], pantryItems: [], seasonArchives: [],
        weatherApiKey: "", locationLat: null, locationLon: null, locationName: "",
        lastFrostDate: "2026-04-30", gridCellSizeCm: 30, backendUrl: null, theme, advancedFeatures: true,
        alerts: { frostAlertEnabled: true, frostThresholdC: 2, wateringReminders: true, greenhouseAlerts: true, weeklyDigest: true },
      },
      version: 3,
    }));
  }, { theme, onion: onion10x20 });
  await page.goto("/#/planner");
  await page.reload();
}

/** The stored free bed (the only bed of the garden). */
type StoredBed = {
  width: number; height: number; layout?: string; paths?: string[];
  cells: { cellX: number; cellY: number; plantId: string; kind?: string; spanX?: number; spanY?: number; rowDir?: string; perStation?: number }[];
};
const storedBed = (page: Page) => page.evaluate(() =>
  JSON.parse(localStorage.getItem("gardener-storage")!).state.gardens[0].beds[0]) as Promise<StoredBed>;

/** Creates a free bed 1,60 m wide and 2,50 m long through the bed dialog. */
async function createFreeBed(page: Page) {
  await page.getByRole("button", { name: "Beet hinzufügen" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(BED);
  await dialog.getByRole("radio", { name: "Frei", exact: true }).click();
  await dialog.getByLabel("Breite (m)").fill("1,6");
  await dialog.getByLabel("Länge (m)").fill("2,5");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name: BED })).toBeVisible();
  await expect(page.locator("[data-bed-grid]")).toBeVisible();
  await expect.poll(async () => {
    const b = await storedBed(page);
    return [b.layout, b.width, b.height];
  }).toEqual(["free", 16, 25]);
}

const cell = (page: Page, x: number, y: number) =>
  page.locator(`[data-bed-grid] [data-x="${x}"][data-y="${y}"]:not([data-block])`);

async function centre(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Presses the mouse at `from`, moves to `to` in steps and releases. */
async function mouseDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

async function openPathMode(page: Page, tap = false) {
  const actions = page.getByRole("button", { name: `Aktionen für ${BED}` }).first();
  const item = page.getByRole("menuitem", { name: "Wege zeichnen" });
  if (tap) { await actions.tap(); await item.tap(); } else { await actions.click(); await item.click(); }
}

/** Drags a palette item (found by search text) onto a bed cell with the mouse. */
async function dragFromPalette(
  page: Page, search: string, name: RegExp, label: string, to: { x: number; y: number }, beforeDrop?: () => Promise<void>,
) {
  const palette = page.locator("aside");
  await palette.getByPlaceholder("Pflanzen suchen …").fill(search);
  const item = palette.getByRole("button", { name }).first();
  // Grab far right of the icon: in a free bed the drop takes the cell under the pointer.
  const ib = (await item.boundingBox())!;
  const o = { x: ib.x + ib.width - 16, y: ib.y + ib.height / 2 };
  await page.mouse.move(o.x, o.y);
  await page.mouse.down();
  await page.mouse.move(o.x - 40, o.y, { steps: 5 });
  // The placing bar appears at drag start and shifts the grid: aim only now.
  await expect(page.getByText(label).first()).toBeVisible();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await beforeDrop?.();
  await page.mouse.up();
}

test.describe("free bed on the desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("single and rows: drop, rotate, extend, second row beside, move, path rectangle, shrink with undo", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const cellPx = (await cell(page, 0, 0).boundingBox())!.width;
    const plantings = page.locator("[data-bed-grid] [data-block]");

    // Cucumber (40 × 100 cm): one single plant, centred on the cell under the pointer.
    await dragFromPalette(page, "Gurke", /Gurke/, "Gurke setzen", await centre(cell(page, 6, 6)));
    const cucumber = plantings.first();
    await expect(plantings).toHaveCount(1);
    await expect(cucumber).toHaveAttribute("data-kind", "single");
    await expect(cucumber).toHaveAccessibleName(/Gurke, Einzeln/);
    const c0 = (await storedBed(page)).cells[0];
    expect(c0).toMatchObject({ plantId: "cucumber", spanX: 4, spanY: 10 });
    // Centred: the pointer cell (6,6) lies in the middle of the 4 × 10 rect.
    expect(c0.cellX).toBeLessThanOrEqual(6);
    expect(c0.cellX + 4).toBeGreaterThan(6);
    expect(c0.cellY).toBeLessThanOrEqual(6);
    expect(c0.cellY + 10).toBeGreaterThan(6);
    await page.keyboard.press("Escape");

    // Select it and turn it with the button on the card: sides swapped.
    await cucumber.click();
    await expect(cucumber).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Drehen" }).first().click();
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ spanX: 10, spanY: 4 });
    await page.keyboard.press("Escape");

    // Potato (35 × 70 cm): first a single (4 × 7 cells) centred on the dropped cell (3,15),
    // then "Reihe" in the inspector turns it into a row at the same top-left corner.
    await dragFromPalette(page, "Kartoffel", /Kartoffel/, "Kartoffel setzen", await centre(cell(page, 3, 15)));
    await expect(plantings).toHaveCount(2);
    expect((await storedBed(page)).cells.find((c) => c.plantId === "potato")).toMatchObject({ kind: "single", cellX: 1, cellY: 12, spanX: 4, spanY: 7 });
    await page.keyboard.press("Escape");
    await page.locator("[data-bed-grid] [data-block][data-kind='single']").last().click();
    await page.getByRole("radio", { name: "Reihe" }).first().click();
    await expect.poll(async () => (await storedBed(page)).cells.find((c) => c.plantId === "potato")!.kind).toBe("row");
    const row1 = plantings.filter({ has: page.locator("[data-tile]") }).first();
    await expect(row1).toHaveAttribute("data-kind", "row");
    await expect(row1).toHaveAccessibleName(/Kartoffel, Reihe, \d+ Pflanzen/);
    const r1 = (await storedBed(page)).cells.find((c) => c.plantId === "potato")!;
    // 70 cm wide from the single's corner, running along the bed.
    expect(r1).toMatchObject({ cellX: 1, cellY: 12, spanX: 7, rowDir: "length" });
    const plantsBefore = await row1.locator("[data-tile]").count();
    await page.keyboard.press("Escape");

    // Pull it up at the south end by 3 cells (100 → 130 cm): more plants.
    await row1.click();
    await expect(row1).toHaveAttribute("aria-pressed", "true");
    const south = page.getByRole("button", { name: "Größe ändern: unterer Rand" });
    const s = await centre(south);
    await mouseDrag(page, s, { x: s.x, y: s.y + cellPx * 3 });
    await expect.poll(async () => (await storedBed(page)).cells.find((c) => c.plantId === "potato")!.spanY).toBe(r1.spanY! + 3);
    expect(await row1.locator("[data-tile]").count()).toBeGreaterThan(plantsBefore);
    await page.keyboard.press("Escape");

    // A second potato directly beside the first row, turned into a row as well: no overlap, no conflict.
    await dragFromPalette(page, "Kartoffel", /Kartoffel/, "Kartoffel setzen", await centre(cell(page, 10, 15)));
    await expect(plantings).toHaveCount(3);
    await page.keyboard.press("Escape");
    await page.locator("[data-bed-grid] [data-block][data-kind='single']").last().click();
    await page.getByRole("radio", { name: "Reihe" }).first().click();
    await expect.poll(async () => (await storedBed(page)).cells.filter((c) => c.kind === "row").length).toBe(2);
    const rows = (await storedBed(page)).cells.filter((c) => c.plantId === "potato");
    expect(rows.map((c) => c.cellX).sort()).toEqual([1, 8]);
    await expect(page.locator("[data-bed-grid] [data-kind='row'][data-conflict], [data-bed-grid] [data-too-tight]")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Move the first row 3 cells north by dragging it (free ground between it and the cucumber).
    const moved = plantings.filter({ has: page.locator("[data-tile]") }).first();
    const before = (await storedBed(page)).cells.find((c) => c.plantId === "potato" && c.cellX === 1)!;
    const mb = await centre(moved);
    await mouseDrag(page, mb, { x: mb.x, y: mb.y - cellPx * 3 });
    await expect.poll(async () => (await storedBed(page)).cells.find((c) => c.plantId === "potato" && c.cellX === 1)!.cellY).toBe(before.cellY - 3);
    await page.keyboard.press("Escape");

    // Path rectangle across the south end (free ground): drag (0,23) → (11,24) = 12 × 2 path cells.
    await openPathMode(page);
    // With 24 px cells the south end may reach below the window: bring it into view first.
    await cell(page, 11, 24).scrollIntoViewIfNeeded();
    const p0 = await centre(cell(page, 0, 23));
    const p1 = await centre(cell(page, 11, 24));
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    await page.mouse.move(p1.x, p1.y, { steps: 12 });
    await expect(page.locator("[data-path-rect]")).toBeVisible();
    await page.mouse.up();
    await expect(page.locator("[data-path-rect]")).toHaveCount(0);
    await expect.poll(async () => (await storedBed(page)).paths?.length).toBe(24);
    await page.getByRole("button", { name: "Fertig" }).first().click();

    // Shrink the bed to 1,00 m long: plantings are cut or dropped, the toast offers undo and restores all.
    const full = await storedBed(page);
    await page.getByRole("button", { name: `Aktionen für ${BED}` }).first().click();
    await page.getByRole("menuitem", { name: "Beet bearbeiten" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Länge (m)").fill("1");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect.poll(async () => (await storedBed(page)).height).toBe(10);
    const toast = page.getByRole("status").filter({ hasText: /gekürzt|entfernt/ });
    await expect(toast).toBeVisible();
    await toast.getByRole("button", { name: "Rückgängig" }).click();
    await expect.poll(async () => (await storedBed(page)).height).toBe(25);
    const restored = await storedBed(page);
    expect(restored.cells).toEqual(full.cells);
    expect(restored.paths).toHaveLength(24);
  });

  test("zucchini: the preview shows its footprint under the mouse and while dragging; the click sets it there", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const preview = page.locator("[data-bed-grid] [data-preview]");
    const zucchini = () => storedBed(page).then((b) => b.cells.filter((c) => c.plantId === "zucchini"));

    // Chosen in the palette (80 × 100 cm: 8 × 10 cells), then aimed with the mouse.
    const palette = page.locator("aside");
    await palette.getByPlaceholder("Pflanzen suchen …").fill("Zucchini");
    await palette.getByRole("button", { name: /Zucchini/ }).first().click();
    await expect(page.getByText("Zucchini setzen").first()).toBeVisible();
    const at = await centre(cell(page, 8, 5));
    await page.mouse.move(at.x, at.y);
    await expect(preview).toHaveAttribute("data-fits", "true");
    const pb = (await preview.boundingBox())!;
    const cb = (await cell(page, 4, 0).boundingBox())!;
    // The preview's top-left is the planting's: x 4, y 0.
    expect(Math.abs(pb.x - cb.x)).toBeLessThan(3);
    expect(Math.abs(pb.y - cb.y)).toBeLessThan(3);
    await page.mouse.click(at.x, at.y);
    await expect.poll(zucchini).toEqual([expect.objectContaining({ cellX: 4, cellY: 0, spanX: 8, spanY: 10 })]);

    // Just below it the footprint would overlap: red, and a click sets nothing.
    const close = await centre(cell(page, 8, 12));
    await page.mouse.move(close.x, close.y);
    await expect(preview).toHaveAttribute("data-fits", "false");
    await page.mouse.click(close.x, close.y);
    await expect(page.getByText("Hier ist kein Platz für diese Pflanze.")).toBeVisible();
    expect(await zucchini()).toHaveLength(1);
    // Leaving the bed drops the preview.
    await page.mouse.move(5, 5);
    await expect(preview).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Dragged from the palette: the same preview under the pointer, the drop sets it there.
    await dragFromPalette(page, "Zucchini", /Zucchini/, "Zucchini setzen", await centre(cell(page, 8, 18)), async () => {
      await expect(preview).toHaveAttribute("data-fits", "true");
    });
    await expect.poll(zucchini).toEqual([
      expect.objectContaining({ cellX: 4, cellY: 0 }),
      expect.objectContaining({ cellX: 4, cellY: 13, spanX: 8, spanY: 10 }),
    ]);
    await expect(preview).toHaveCount(0);
  });

  test("at the bed edge a planting snaps into the bed: dropped in the corner, moved with M to the far edge", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    // Cucumber 4 × 10 cells dropped on the corner cell: centred it would stick out, it lies flush in the corner.
    await dragFromPalette(page, "Gurke", /Gurke/, "Gurke setzen", await centre(cell(page, 0, 0)));
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ cellX: 0, cellY: 0, spanX: 4, spanY: 10 });
    await page.keyboard.press("Escape");
    // Select, M, then a click near the east edge (16 cells wide): flush with it at x 12.
    const cucumber = page.locator("[data-bed-grid] [data-block]").first();
    await cucumber.click();
    await page.keyboard.press("m");
    await cell(page, 15, 12).click();
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ cellX: 12, cellY: 7, spanX: 4, spanY: 10 });
    await expect(page.getByText(/passt hier nicht hin/)).toHaveCount(0);
  });

  test("copy and paste: Ctrl+C on a row, Ctrl+V, two clicks set two identical rows, Escape ends", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    // A carrot row with a variety and a note, written straight into the store.
    const bedId = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("gardener-storage")!);
      const bed = data.state.gardens[0].beds[0];
      bed.cells = [{ cellX: 1, cellY: 1, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8, variety: "Nantaise", notes: "dünn säen" }];
      localStorage.setItem("gardener-storage", JSON.stringify(data));
      return bed.id as string;
    });
    await page.goto(`/#/planner?bed=${bedId}`);
    await page.reload();
    await page.locator("[data-bed-grid] [data-block]").first().click();
    await page.keyboard.press("Control+c");
    await expect(page.getByText("Karotte kopiert")).toBeVisible();
    await page.keyboard.press("Control+v");
    await expect(page.getByText("Kopie von Karotte einfügen").first()).toBeVisible();
    await cell(page, 6, 2).click();
    await cell(page, 11, 12).click();
    await page.keyboard.press("Escape");
    await cell(page, 8, 20).click();
    const fields = { plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8, variety: "Nantaise", notes: "dünn säen" };
    await expect.poll(async () => (await storedBed(page)).cells).toEqual([
      { ...fields, cellX: 1, cellY: 1 },
      { ...fields, cellX: 5, cellY: 2 },
      { ...fields, cellX: 10, cellY: 12 },
    ]);
  });

  test("the shape is chosen before placing: a row across, two clicks set two, the arrow shows its direction", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const palette = page.locator("aside");
    await palette.getByPlaceholder("Pflanzen suchen …").fill("Kartoffel");
    await palette.getByRole("button", { name: /Kartoffel/ }).first().click();
    const settings = palette.locator("[data-place-settings]");
    await settings.getByRole("radio", { name: "Reihe" }).click();
    await settings.getByRole("radio", { name: "Quer" }).click();
    await settings.getByLabel("Länge (cm)").fill("160");
    await settings.getByLabel("Länge (cm)").press("Enter");
    const grid = page.locator("[data-bed-grid]");
    await cell(page, 5, 4).hover();
    await expect(grid.locator("[data-preview] [data-row-arrow='width']")).toBeVisible();
    await cell(page, 5, 4).click();
    await cell(page, 5, 14).click();
    const { cells } = await storedBed(page);
    expect(cells).toHaveLength(2);
    for (const c of cells) expect(c).toMatchObject({ plantId: "potato", kind: "row", rowDir: "width", cellX: 0, spanX: 16, spanY: 7 });
    await page.keyboard.press("Escape");
    await expect(grid.locator("[data-row-arrow]")).toHaveCount(0);
    await grid.locator("[data-block]").first().click();
    await expect(grid.locator("[data-block] [data-row-arrow='width']")).toBeVisible();
  });

  test("right-click menu: move a row, copy it and paste it on an empty spot, remove the copy", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const bedId = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("gardener-storage")!);
      const bed = data.state.gardens[0].beds[0];
      bed.cells = [{ cellX: 1, cellY: 1, plantId: "carrot", kind: "row", rowDir: "length", spanX: 3, spanY: 8 }];
      localStorage.setItem("gardener-storage", JSON.stringify(data));
      return bed.id as string;
    });
    await page.goto(`/#/planner?bed=${bedId}`);
    await page.reload();
    const block = page.locator("[data-bed-grid] [data-block]");
    const menu = page.getByRole("menu");
    // Move: the next click is the target (a row starts there along its direction).
    await block.first().click({ button: "right" });
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: /Verschieben/ }).click();
    await expect(menu).toBeHidden();
    await cell(page, 9, 2).click();
    await expect.poll(async () => (await storedBed(page)).cells.map((c) => [c.cellX, c.cellY])).toEqual([[8, 2]]);
    // Copy, then a right click on an empty spot pastes there.
    await block.first().click({ button: "right" });
    await menu.getByRole("menuitem", { name: /Kopieren/ }).click();
    await expect(page.getByText("Karotte kopiert")).toBeVisible();
    await cell(page, 3, 14).click({ button: "right" });
    await menu.getByRole("menuitem", { name: /Hier einfügen/ }).click();
    await expect.poll(async () => (await storedBed(page)).cells.length).toBe(2);
    // Remove the copy through its menu.
    await block.nth(1).click({ button: "right" });
    await menu.getByRole("menuitem", { name: /Entfernen/ }).click();
    await expect.poll(async () => (await storedBed(page)).cells.map((c) => [c.cellX, c.cellY])).toEqual([[8, 2]]);
  });

  /** Resizes the stored free bed and puts `cells` in it, then opens it. */
  async function reshapeBed(page: Page, width: number, height: number, cells: object[]) {
    const bedId = await page.evaluate(({ width, height, cells }) => {
      const data = JSON.parse(localStorage.getItem("gardener-storage")!);
      const bed = data.state.gardens[0].beds[0];
      Object.assign(bed, { width, height, cells });
      localStorage.setItem("gardener-storage", JSON.stringify(data));
      return bed.id as string;
    }, { width, height, cells });
    await page.goto(`/#/planner?bed=${bedId}`);
    await page.reload();
  }

  async function pickPumpkin(page: Page) {
    const palette = page.locator("aside");
    await palette.getByPlaceholder("Pflanzen suchen …").fill("Kürbis");
    await palette.getByRole("button", { name: /^Kürbis/ }).first().click();
    await expect(page.getByText("Kürbis setzen").first()).toBeVisible();
  }

  test("too tight: a pumpkin goes into a 90 cm gap with ⚠; R turns it across", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const bean = (x: number, w: number) => ({ cellX: x, cellY: 0, plantId: "bean", kind: "single", rowDir: "length", spanX: w, spanY: 25 });
    await reshapeBed(page, 16, 25, [bean(0, 3), bean(12, 4)]);
    await pickPumpkin(page);
    await cell(page, 7, 12).click();
    await expect.poll(async () => (await storedBed(page)).cells[2]).toMatchObject({ plantId: "pumpkin", cellX: 3, spanX: 9, spanY: 20 });
    await expect(page.locator('[data-bed-grid] [data-block][data-too-tight="true"]')).toHaveCount(1);

    // A bed 2,5 m wide and 1,2 m long: the pumpkin only fits across.
    await reshapeBed(page, 25, 12, []);
    await pickPumpkin(page);
    await cell(page, 12, 6).hover();
    await expect(page.locator('[data-preview][data-fits="false"]')).toHaveCount(1);
    await page.keyboard.press("r");
    await expect(page.locator('[data-preview][data-fits="true"]')).toHaveCount(1);
    await cell(page, 12, 6).click();
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ plantId: "pumpkin", rowDir: "width", spanX: 20, spanY: 10 });
  });

  test("dragging works like moving with M: too tight into a narrow gap, keeps that size in the open, R turns", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const bean = (x: number, w: number) => ({ cellX: x, cellY: 0, plantId: "bean", kind: "single", rowDir: "length", spanX: w, spanY: 25 });
    const pumpkin = { cellX: 16, cellY: 0, plantId: "pumpkin", kind: "single", rowDir: "length", spanX: 10, spanY: 20 };
    await reshapeBed(page, 30, 25, [bean(0, 3), bean(12, 4), pumpkin]);
    const drag = async (x: number, y: number, to: { x: number; y: number }, beforeDrop?: () => Promise<void>) => {
      const from = await centre(page.locator(`[data-bed-grid] [data-block][data-x="${x}"][data-y="${y}"]`));
      const target = await centre(cell(page, to.x, to.y));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(target.x, target.y, { steps: 12 });
      await beforeDrop?.();
      await page.mouse.up();
    };

    // A 90 cm gap for a pumpkin that needs 100 cm: the preview is yellow, it lands 90 cm wide with ⚠.
    await drag(16, 0, { x: 7, y: 10 }, async () => {
      await expect(page.locator('[data-preview][data-fits="true"][data-tight="true"]')).toHaveCount(1);
      // Only the grid preview (= the result): no second preview at the pointer that could disagree with it.
      await expect(page.locator("[data-drag-preview]")).toHaveCount(0);
    });
    await expect.poll(async () => (await storedBed(page)).cells[2]).toMatchObject({ cellX: 3, spanX: 9, spanY: 20 });
    await expect(page.locator('[data-bed-grid] [data-block][data-too-tight="true"]')).toHaveCount(1);

    // Into the open: it keeps its size (still 90 cm, still ⚠).
    const tight = (await storedBed(page)).cells[2];
    await drag(tight.cellX, tight.cellY, { x: 21, y: 10 });
    await expect.poll(async () => (await storedBed(page)).cells[2]).toMatchObject({ spanX: 9, spanY: 20 });
    await expect(page.locator('[data-bed-grid] [data-block][data-too-tight="true"]')).toHaveCount(1);

    // R while dragging turns it (an empty bed: 2 m across fit).
    await reshapeBed(page, 30, 25, [pumpkin]);
    await drag(16, 0, { x: 15, y: 15 }, async () => { await page.keyboard.press("r"); });
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ rowDir: "width", spanX: 20, spanY: 10 });

    // Released outside the bed: nothing changes.
    const before = (await storedBed(page)).cells[0];
    const from = await centre(page.locator(`[data-bed-grid] [data-block][data-x="${before.cellX}"][data-y="${before.cellY}"]`));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, 5, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => (await storedBed(page)).cells[0]).toEqual(before);
  });

  test("size by hand: Breite 40 goes too tight; the east handle pulls it wider, also above what it needs", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const kohl = { cellX: 3, cellY: 5, plantId: "cabbage", kind: "single", rowDir: "length", spanX: 5, spanY: 6 };
    await reshapeBed(page, 16, 25, [kohl]);
    const block = () => page.locator("[data-bed-grid] [data-block]").first();
    await block().click();
    const width = page.getByLabel(/^Breite \(cm\)/).first();
    await width.fill("40");
    await width.press("Enter");
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ spanX: 4, spanY: 6 });
    await expect(page.locator('[data-bed-grid] [data-block][data-too-tight="true"]')).toHaveCount(1);

    const cellPx = (await cell(page, 0, 0).boundingBox())!.width;
    const handle = await centre(page.getByRole("button", { name: "Größe ändern: rechter Rand" }));
    await page.mouse.move(handle.x, handle.y);
    await page.mouse.down();
    await page.mouse.move(handle.x + cellPx * 4, handle.y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ spanX: 8, spanY: 6 });
    await expect(page.locator('[data-bed-grid] [data-block][data-too-tight="true"]')).toHaveCount(0);
  });

  test("palette drag: the preview shows exactly where the drop lands, also after scrolling during the drag", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 600 });
    await seed(page);
    await createFreeBed(page);
    const preview = page.locator("[data-bed-grid] [data-preview]");
    const palette = page.locator("aside");
    await palette.getByPlaceholder("Pflanzen suchen …").fill("Zucchini");
    const item = palette.getByRole("button", { name: /Zucchini/ }).first();
    const ib = (await item.boundingBox())!;
    const o = { x: ib.x + ib.width - 16, y: ib.y + ib.height / 2 };
    await page.mouse.move(o.x, o.y);
    await page.mouse.down();
    await page.mouse.move(o.x - 40, o.y, { steps: 5 });
    await expect(page.getByText("Zucchini setzen").first()).toBeVisible();
    // The app shell scrolls an inner element, not the window: scroll the grid's scrolling ancestor.
    const scrolled = await page.locator("[data-bed-grid]").evaluate((el) => {
      let p: HTMLElement | null = el.parentElement;
      while (p && !(p.scrollHeight > p.clientHeight && /(auto|scroll)/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
      const box = p ?? document.scrollingElement as HTMLElement;
      box.scrollBy(0, 200);
      return box.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);
    // Clear of dnd-kit's auto-scroll zone at the window edge.
    const target = await centre(cell(page, 8, 12));
    await page.mouse.move(target.x, target.y, { steps: 12 });
    await expect(preview).toBeVisible();
    // Stable for a moment (no flicker while the pointer rests).
    const pb = (await preview.boundingBox())!;
    await page.waitForTimeout(300);
    const again = (await preview.boundingBox())!;
    expect(again).toEqual(pb);
    await page.mouse.up();
    // The new planting covers exactly the previewed cells (its visible part).
    const placed = page.locator("[data-bed-grid] [data-block]");
    await expect(placed).toHaveCount(1);
    const bb = (await placed.boundingBox())!;
    expect(Math.abs(bb.x - pb.x)).toBeLessThan(3);
    expect(Math.abs(bb.y - pb.y)).toBeLessThan(3);
    expect(Math.abs(bb.width - pb.width)).toBeLessThan(3);
    expect(Math.abs(bb.height - pb.height)).toBeLessThan(3);
  });

  test("grid bed: a palette drop still lands on the aimed cell (unchanged)", async ({ page }) => {
    await seed(page);
    await page.getByRole("button", { name: "Beet hinzufügen" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Rasterbeet");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("heading", { name: "Rasterbeet" })).toBeVisible();
    const palette = page.locator("aside");
    await palette.getByPlaceholder("Pflanzen suchen …").fill("Zwiebel");
    const onion = palette.getByRole("button", { name: /Zwiebel/ }).first();
    // Grabbed at the icon, as before: dnd-kit's tile overlaps the aimed cell most.
    const ob = (await onion.boundingBox())!;
    const o = { x: ob.x + 24, y: ob.y + ob.height / 2 };
    await page.mouse.move(o.x, o.y);
    await page.mouse.down();
    await page.mouse.move(o.x - 40, o.y, { steps: 5 });
    await expect(page.getByText("Zwiebel setzen").first()).toBeVisible();
    const drop = await centre(page.locator('[data-bed-grid] [data-x="1"][data-y="2"]'));
    await page.mouse.move(drop.x, drop.y, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => (await storedBed(page)).cells).toEqual([expect.objectContaining({ cellX: 1, cellY: 2, plantId: "onion" })]);
    const stored = await storedBed(page);
    expect(stored.layout).toBeUndefined();
    expect(stored.cells[0].spanX).toBeUndefined();
  });
});

test.describe("free bed on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the closed sheet names the shape; opened, it sets a row before placing", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const sheet = page.locator("[data-planner-sheet]");
    await sheet.getByRole("button").first().tap();
    await sheet.getByPlaceholder("Pflanzen suchen …").fill("Kartoffel");
    await sheet.getByRole("button", { name: /Kartoffel/ }).first().tap();
    await expect(sheet.locator("[data-sheet-meta]")).toHaveText("Einzeln · 40 × 70 cm");
    await sheet.getByRole("button").first().tap();
    await sheet.getByRole("radio", { name: "Reihe" }).tap();
    await sheet.getByRole("radio", { name: "Quer" }).tap();
    await sheet.getByRole("button").first().tap();
    await expect(sheet.locator("[data-sheet-meta]")).toHaveText("Reihe · Quer · 100 cm");
    await cell(page, 2, 4).tap();
    await cell(page, 2, 4).tap();
    await expect.poll(async () => (await storedBed(page)).cells[0]).toMatchObject({ kind: "row", rowDir: "width", spanX: 10, spanY: 7 });
  });

  test("tap to place a single, turn it into a row and set its length in the inspector, paths by two taps", async ({ page }) => {
    await seed(page);
    await createFreeBed(page);
    const sheet = page.locator("[data-planner-sheet]");

    // Choose potato in the sheet, then tap a cell: the preview of a single centred there;
    // a second tap inside it sets it.
    await sheet.getByRole("button", { name: /Pflanze wählen/ }).tap();
    await sheet.getByPlaceholder("Pflanzen suchen …").fill("Kartoffel");
    await sheet.getByRole("button", { name: /Kartoffel/ }).first().tap();
    await expect(page.getByText("Kartoffel setzen").first()).toBeVisible();
    await cell(page, 5, 3).tap();
    const preview = page.locator("[data-bed-grid] [data-preview]");
    await expect(preview).toHaveAttribute("data-fits", "true");
    await expect(page.getByText("Tippe nochmal zum Setzen.")).toBeVisible();
    expect((await storedBed(page)).cells).toEqual([]);
    // Single 4 × 7 centred on (5,3): x 3–6, y 0–6.
    await cell(page, 5, 5).tap();
    await expect(preview).toHaveCount(0);
    const row = page.locator("[data-bed-grid] [data-block]");
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute("data-kind", "single");
    expect((await storedBed(page)).cells[0]).toMatchObject({ cellX: 3, cellY: 0, plantId: "potato", kind: "single", spanX: 4, spanY: 7 });
    await page.getByRole("button", { name: "Fertig" }).first().tap();

    // Tap it, open the details, switch to "Reihe" (1 m long: 2 plants).
    await row.tap();
    await expect(row).toHaveAttribute("aria-pressed", "true");
    await sheet.getByText("Details, Sorte & Notizen").tap();
    await sheet.getByRole("radio", { name: "Reihe" }).tap();
    await expect(row).toHaveAttribute("data-kind", "row");
    // The count stands in the sheet header, after the size: "… cm · 2 Pflanzen".
    await expect(sheet.getByText(/ · 2 Pflanzen$/)).toBeVisible();
    const length = sheet.getByLabel("Länge (cm)");
    await length.fill("100");
    await length.press("Enter");
    await expect.poll(async () => (await storedBed(page)).cells[0].spanY).toBe(10);
    await expect(row).toHaveAccessibleName(/Kartoffel, Reihe, \d+ Pflanzen/);

    // Paths: two taps on opposite corners make a 12 × 2 rectangle.
    await page.keyboard.press("Escape");
    await openPathMode(page, true);
    // The plant sheet is still open and leaves only a sliver of the bed below the sticky mode bar; close it first.
    const pickSheet = page.locator("[data-planner-sheet] button[aria-expanded]").last();
    if (await pickSheet.getAttribute("aria-expanded") === "true") await pickSheet.tap();
    await cell(page, 0, 20).tap();
    await expect(page.locator("[data-path-corner]")).toBeVisible();
    await cell(page, 11, 21).tap();
    await expect(page.locator("[data-path-corner]")).toHaveCount(0);
    await expect.poll(async () => (await storedBed(page)).paths?.length).toBe(24);
    const paths = (await storedBed(page)).paths!;
    expect(paths).toContain("0-20");
    expect(paths).toContain("11-21");
    // The row is untouched.
    expect((await storedBed(page)).cells[0]).toMatchObject({ cellX: 3, cellY: 0, kind: "row", spanY: 10 });
  });
});

test.describe("free bed on a full HD screen", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  async function createBed(page: Page, width: string, length: string) {
    await page.getByRole("button", { name: "Beet hinzufügen" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(BED);
    await dialog.getByRole("radio", { name: "Frei", exact: true }).click();
    await dialog.getByLabel("Breite (m)").fill(width);
    await dialog.getByLabel("Länge (m)").fill(length);
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator("[data-bed-grid]")).toBeVisible();
  }

  test("the divider gives the bed more room and keeps it after reload; double-click resets", async ({ page }) => {
    await seed(page);
    await createBed(page, "1,2", "4,8");
    const cellWidth = async () => (await cell(page, 0, 0).boundingBox())!.width;
    const w0 = await cellWidth();
    const divider = page.getByRole("separator", { name: "Breite des Beets" });
    const d = (await divider.boundingBox())!;
    await mouseDrag(page, { x: d.x + d.width / 2, y: d.y + 200 }, { x: d.x + d.width / 2 + 400, y: d.y + 200 });
    await expect.poll(cellWidth).toBeGreaterThan(w0 * 1.5);
    const widened = await cellWidth();

    await page.reload();
    await expect(page.locator("[data-bed-grid]")).toBeVisible();
    await expect.poll(cellWidth).toBe(widened);

    await divider.dblclick();
    await expect.poll(async () => Math.abs((await cellWidth()) - w0)).toBeLessThanOrEqual(1);
  });

  test("after the widest split a smaller window still leaves the figures 16rem", async ({ page }) => {
    await seed(page);
    await createBed(page, "1,2", "4,8");
    const divider = page.getByRole("separator", { name: "Breite des Beets" });
    await divider.focus();
    await page.keyboard.press("End");
    await page.setViewportSize({ width: 1500, height: 1080 });
    await expect(divider).toBeVisible();
    await expect.poll(async () => (await divider.locator("..").boundingBox())!.width).toBeGreaterThanOrEqual(255);
  });

  test("a stored share below 20 % is clamped in the layout too", async ({ page }) => {
    await seed(page);
    await createBed(page, "1,2", "4,8");
    await page.evaluate(() => localStorage.setItem("gardener-bed-split", "5"));
    await page.reload();
    const divider = page.getByRole("separator", { name: "Breite des Beets" });
    await expect(divider).toHaveAttribute("aria-valuenow", "20");
    // 5 % would leave 12 px cells; 20 % of the card gives about 17 px.
    await expect.poll(async () => (await cell(page, 0, 0).boundingBox())!.width).toBeGreaterThanOrEqual(15);
  });

  test("on a narrow window a stored share changes nothing", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 1080 });
    await seed(page);
    await createBed(page, "1,2", "4,8");
    const width = async () => (await cell(page, 0, 0).boundingBox())!.width;
    const plain = await width();
    await page.evaluate(() => localStorage.setItem("gardener-bed-split", "80"));
    await page.reload();
    await expect(page.locator("[data-bed-grid]")).toBeVisible();
    await expect(page.getByRole("separator", { name: "Breite des Beets" })).toBeHidden();
    await expect.poll(width).toBe(plain);
  });

  test("a bed wider than long has no divider", async ({ page }) => {
    await seed(page);
    await createBed(page, "4", "1");
    await expect(page.getByRole("separator", { name: "Breite des Beets" })).toHaveCount(0);
  });

  test("a long free bed shows 24 px cells and the page scrolls instead of shrinking it", async ({ page }) => {
    await seed(page);
    await page.getByRole("button", { name: "Beet hinzufügen" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(BED);
    await dialog.getByRole("radio", { name: "Frei", exact: true }).click();
    await dialog.getByLabel("Breite (m)").fill("1,2");
    await dialog.getByLabel("Länge (m)").fill("4,8");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.locator("[data-bed-grid]")).toBeVisible();
    await expect.poll(async () => { const b = await storedBed(page); return [b.layout, b.width, b.height]; }).toEqual(["free", 12, 48]);

    const box = (await cell(page, 0, 0).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(24);
    const grid = (await page.locator("[data-bed-grid] > *").first().boundingBox())!;
    expect(grid.height).toBeGreaterThan(1080);
  });
});
