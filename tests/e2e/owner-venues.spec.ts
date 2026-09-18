import { expect, test } from "@playwright/test";

test.describe("owner venues", () => {
  test("keeps my venues behind login for visitors", async ({ page }) => {
    await page.goto("/mis-canchas", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Mis canchas/i).first()).toBeVisible();
    await expect(page.locator("body")).toContainText(/Conecta|Continuar con Google|Supabase no esta configurado/i);
    await expect(page.getByText(/Panel de canchas/i)).toHaveCount(0);
  });

  test("rejects owner venue edits without a session", async ({ request }) => {
    const response = await request.patch("/api/my/venues/00000000-0000-0000-0000-000000000000", {
      data: {
        fieldModes: ["5v5"],
        formatPrices: { "5v5": 10000 },
        name: "Cancha QA",
        neighborhood: "QA"
      }
    });

    expect([401, 503]).toContain(response.status());
  });
});
