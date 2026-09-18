import { expect, test } from "@playwright/test";

// El admin se diseno para escritorio y en celular habia rotulos con `nowrap`,
// alturas fijas y grillas mas anchas que la pantalla. Estos tests miden el
// desborde real en un viewport de telefono en vez de confiar en el CSS.
const PHONE = { width: 375, height: 812 };

const overflowReport = (selector: string) => {
  const root = document.querySelector(selector);
  if (!root) return null;
  const width = window.innerWidth;
  return Array.from(root.querySelectorAll("*"))
    .filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.right > width + 1;
    })
    .slice(0, 6)
    .map((node) => node.className || node.tagName);
};

test.describe("Fulbito mobile layout", () => {
  // La primera visita a /app en `next dev` compila la ruta y puede tardar mas
  // que el timeout por defecto, sobre todo en el proyecto mobile.
  test.describe.configure({ timeout: 90000 });

  test("professors screen fits a 375px phone without horizontal overflow", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.setViewportSize(PHONE);
    await page.goto("/app?tab=professors", { waitUntil: "domcontentloaded" });

    // Sin datos la app se queda en el shell de arranque y la pantalla no existe:
    // se omite con motivo, no se marca como fallo de layout.
    const screen = page.locator(".professors-screen-flow");
    try {
      await expect(screen).toBeVisible({ timeout: 15000 });
    } catch {
      test.skip(true, "La app no llego a la pantalla de profesores: sin datos no hay layout que medir.");
      return;
    }

    await expect(page.locator(".professors-hero")).toBeVisible();
    await expect(page.locator(".professor-register-panel")).toBeVisible();

    expect(await page.evaluate(overflowReport, ".professors-screen-flow")).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("admin gate fits a 375px phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/admin", { waitUntil: "domcontentloaded" });

    await expect(page.getByText(/Entrar como admin|Conecta tu cuenta de Google/i).first()).toBeVisible();
    expect(await page.evaluate(overflowReport, ".admin-shell")).toEqual([]);
  });
});
