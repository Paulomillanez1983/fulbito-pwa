import { expect, test } from "@playwright/test";

test.describe("Fulbito Replays and OBS overlay", () => {
  test("serves the OBS overlay route without client errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (/Failed to load resource: the server responded with a status of 4\d\d/i.test(text)) return;
      errors.push(text);
    });

    await page.goto("/obs/00000000-0000-0000-0000-000000000000", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".obs-overlay-page")).toBeVisible();
    await expect(page.getByText(/Partido no encontrado|Supabase no configurado/i)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
