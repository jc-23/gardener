import { expect, test } from "./clock";

test("adjusts a catalog plant and resets it to the catalog", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("gardener-storage")) return;
    localStorage.setItem("gardener-storage", JSON.stringify({
      state: {
        locale: "en", unitSystem: "metric", customPlants: [],
        gardens: [{ id: "g1", name: "Garden", season: "2026", beds: [], createdAt: "2026-01-01T00:00:00.000Z" }],
        activeGardenId: "g1",
      },
      version: 3,
    }));
  });
  await page.goto("/#/plants?plant=corn");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Name", { exact: true }).fill("Popcorn");
  await form.getByLabel("Row spacing").fill("60");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();

  // The values hold in the detail view, also after a reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Popcorn", exact: true })).toBeVisible();
  await expect(page.getByText("Row spacing 60 cm")).toBeVisible();
  await expect(page.getByText("Adjusted", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Reset to catalog" }).click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByText("Row spacing 75 cm")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Popcorn", exact: true })).toHaveCount(0);
  await expect(page.getByText("Adjusted", { exact: true })).toHaveCount(0);
});
