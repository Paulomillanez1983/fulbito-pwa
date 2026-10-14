import { expect, test } from "@playwright/test";

test.describe("Fulbito public smoke", () => {
  test("loads the home experience without client errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (/Failed to load resource: the server responded with a status of 5\d\d/i.test(text)) return;
      errors.push(text);
    });

    await page.goto("/?qa=smoke", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Fulbito Arena/i).first()).toBeVisible();
    await expect(page.locator("body")).toContainText(/Amistoso|Torneo|Entrar|Google/i);
    expect(errors).toEqual([]);
  });

  test("keeps the mobile start entries visible and first-run help collapsed", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.addInitScript(() => {
      window.localStorage.removeItem("fulbito:first-run-tutorial:v1");
    });
    await page.goto("/?qa=mobile-start", { waitUntil: "domcontentloaded" });

    // La grilla de tarjetas reemplazo a la fila de acciones del inicio. Lo que se
    // cuida es lo mismo de antes: que las dos entradas que abren el partido y el
    // torneo esten a la vista en un telefono, y que la barra de abajo este.
    await expect(page.locator(".hero-mode-cards, .start-mobile-priority").first()).toBeVisible();
    await expect(page.locator(".hero-mode-card", { hasText: "Amistoso" }).first()).toBeVisible();
    await expect(page.locator(".hero-mode-card", { hasText: "Torneos" }).first()).toBeVisible();
    await expect(page.locator(".game-tabbar")).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page.locator(".first-run-tutorial__panel.is-expanded")).toHaveCount(0);
  });

  test("keeps the venues entry on the stable root route", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (/Failed to load resource: the server responded with a status of 5\d\d/i.test(text)) return;
      errors.push(text);
    });

    await page.goto("/?start=venues", { waitUntil: "domcontentloaded" });
    // NO usar `getByText(/Fulbito Arena/i).first()` aca. La cortina de arranque TAMBIEN dice "Fulbito
    // Arena" y sigue en el DOM (oculta) despues de arrancar, asi que hay 3 coincidencias y `.first()`
    // resuelve a la de la cortina. MEDIDO el 14/10/2026: a 384x749 esa primera coincidencia da
    // `isVisible() === false` incluso con la app YA arrancada (la barra estaba visible a los 28.711
    // ms), mientras que a 1280x800 da `true`. O sea que la asercion dependia del ORDEN DEL DOM, que
    // cambia con el ancho. Por eso fallaba solo el proyecto mobile.
    // Se espera a que la app termine de arrancar y se mira una coincidencia VISIBLE.
    await expect(page.locator(".game-tabbar").first()).toBeVisible();
    await expect(page.getByText(/Fulbito Arena/i).filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator(".is-venue-tab").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("serves PWA manifest and service worker", async ({ page, request }) => {
    await page.goto("/?qa=pwa", { waitUntil: "domcontentloaded" });

    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBeTruthy();
    await expect.poll(async () => (await manifest.json()).name).toContain("Fulbito");

    const serviceWorker = await request.get("/sw.js");
    expect(serviceWorker.ok()).toBeTruthy();
    await expect.poll(async () => await serviceWorker.text()).toContain("push");
  });

  test("keeps admin private when visitor is not logged in", async ({ page }) => {
    await page.goto("/admin", { waitUntil: "domcontentloaded" });
    // La tercera rama es la de un e2e SIN Supabase configurado (no hay `.env.local`): ahi `/admin` dice
    // "Supabase no esta configurado" y la puerta real ni se alcanza. Es el mismo criterio que ya usan
    // `owner-venues.spec.ts` y `replays-overlay.spec.ts`. Lo que esta prueba custodia -que /admin no
    // muestre el panel- lo sigue verificando la linea de abajo, que corre en todos los casos.
    await expect(
      page.getByText(/Entrar como admin|Conecta tu cuenta de Google|Supabase no esta configurado/i).first()
    ).toBeVisible();
    // Se buscan los nombres REALES de las secciones (los de `components/admin-shell-nav.tsx`), no
    // subcadenas sueltas. El regex anterior (`Revisar pagos`) matcheaba por casualidad la frase "para
    // revisar pagos manuales" del aviso de "no configurado", asi que no estaba custodiando nada: la
    // barra se dibujaba igual y la prueba pasaba. Ahora si detecta lo que dice cuidar.
    // OJO con la lista: se ponen SOLO los nombres exclusivos del panel. `Torneos`, `Canchas` y
    // `Tiendas` aparecen en los metadatos publicos del sitio ("Torneos barriales..."), asi que
    // incluirlos haria fallar la prueba por el SEO del sitio y no por una fuga del panel. Estos
    // cuatro se midieron: en el HTML crudo de /admin daban 2, 1, 1 y 1; con la barra acotada dan 0.
    await expect(page.getByText(/Resumen y pagos|Precios|Publicidad|Profesores/i)).toHaveCount(0);
  });
});
