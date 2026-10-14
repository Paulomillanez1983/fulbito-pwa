import { expect, test } from "@playwright/test";

// El admin se diseno para escritorio y en celular habia rotulos con `nowrap`,
// alturas fijas y grillas mas anchas que la pantalla. Estos tests miden el
// desborde real en un viewport de telefono en vez de confiar en el CSS.
const PHONE = { width: 375, height: 812 };

/**
 * El torneo publico que se mide. Por defecto el de produccion —que es donde hay datos y donde el defecto
 * se ve—, y se puede medir otro sin tocar el archivo:
 *
 *   TORNEO_PUBLICO=/t/mi-torneo npx playwright test tests/e2e/mobile-layout.spec.ts
 */
const TORNEO_PUBLICO = process.env.TORNEO_PUBLICO || "/t/provincial-selecciones-sub-13-2026";

/**
 * Lo que NO cuenta como desborde: estar adentro de algo que se desliza a lo ancho.
 *
 * Medido el 2026-10-05: esta medicion marcaba ocho elementos como desbordados en la pantalla de
 * profesores —los chips de filtro (`professor-chip`)— y los chips no son un defecto. La fila se
 * desliza a proposito, y el CSS lo dice con todas las letras: `.professor-chips { overflow-x: auto }`
 * y un comentario que aclara "se desliza, no se corta". Un hijo de un contenedor que se desliza
 * SIEMPRE sobresale del ancho visible: es como funciona, no como se rompe.
 *
 * Sin esto la prueba no podia pasar nunca, y peor: marcaba como error una decision de diseño, asi que
 * su resultado no decia nada. Un elemento que se sale de un contenedor QUE NO SE DESLIZA si es un
 * desborde de verdad, y eso es lo que sigue midiendo.
 */
const overflowReport = (selector: string) => {
  const root = document.querySelector(selector);
  if (!root) return null;
  const width = window.innerWidth;
  /*
    El ayudante va ADENTRO de esta funcion, y no es un capricho de estilo: `page.evaluate` serializa
    SOLO la funcion que se le pasa, asi que una funcion de afuera no existe del otro lado de la
    frontera del navegador. Medido el 2026-10-05: con el ayudante afuera, la corrida murio con
    `ReferenceError: dentroDeAlgoQueSeDesliza is not defined` y la prueba no llego a medir nada.
  */
  const dentroDeAlgoQueSeDesliza = (node: Element) => {
    let actual = node.parentElement;
    while (actual && actual !== root) {
      const { overflowX } = getComputedStyle(actual);
      if (overflowX === "auto" || overflowX === "scroll") return true;
      actual = actual.parentElement;
    }
    return false;
  };
  return Array.from(root.querySelectorAll("*"))
    .filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.right > width + 1;
    })
    .filter((node) => !dentroDeAlgoQueSeDesliza(node))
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
    /*
      ESTA PRUEBA PEDIA UNA CLASE QUE YA NO EXISTE, Y NUNCA SE NOTO.

      Decia `.professor-register-panel` —el panel plegable con flechita—. El alta de profesor se rehizo
      y esa clase desaparecio; el test de seguridad de `professors-screen` la PROHIBE desde entonces
      ("El alta de profesor es un flujo guiado, ya no un panel plegable"). O sea que dos pruebas
      convivian en verde afirmando cosas opuestas.

      Por que no se noto: en local, sin datos, la app se queda en el shell de arranque, asi que esta
      prueba se SALTABA sola con su motivo — y un salto cuenta como verde. Aparecio recien al correr la
      suite contra produccion, que es donde hay datos y no se saltea. Medido el 2026-10-05.

      Las dos clases de abajo NO son una suposicion: se volcaron del navegador contra produccion, a
      375 px y sin sesion, para saber que se dibuja de verdad en esta pantalla hoy. Si algun dia
      cambian, el volcado es el que manda.
    */
    await expect(page.locator(".professors-directory")).toBeVisible();
    await expect(page.locator(".professors-promo")).toBeVisible();

    expect(await page.evaluate(overflowReport, ".professors-screen-flow")).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("admin gate fits a 375px phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/admin", { waitUntil: "domcontentloaded" });

    // Tercera rama = e2e sin Supabase configurado (no hay `.env.local`): `/admin` dice "Supabase no esta
    // configurado". Mismo criterio que `owner-venues.spec.ts` y `replays-overlay.spec.ts`. El ancho de
    // `.admin-shell` se sigue midiendo abajo, que es lo que esta prueba custodia.
    await expect(
      page.getByText(/Entrar como admin|Conecta tu cuenta de Google|Supabase no esta configurado/i).first()
    ).toBeVisible();
    expect(await page.evaluate(overflowReport, ".admin-shell")).toEqual([]);
  });

  test("public tournament hero fits a 375px phone without horizontal overflow", async ({ page }) => {
    /*
      LA PANTALLA QUE MAS SE COMPARTE ERA LA QUE NADIE MEDIA.

      El encabezado publico del torneo es lo primero que ve alguien que abre un enlace por WhatsApp, y
      esta suite miraba otras dos pantallas (profesores y el portal admin). Medido el 06/10/2026 a 375 px
      en produccion: `body.scrollWidth` 441 contra un viewport de 375, con el titulo de la edicion, el
      nombre del torneo, la descripcion y los datos en `right = 441`; y con `overflow-x: hidden` en
      `html` y `body`, asi que el texto ni se leia ni se podia deslizar. Ese defecto vivio meses con la
      suite en verde, porque ninguna prueba lo miraba.

      Se mide EL ENCABEZADO y no la pagina entera a proposito: la pagina tiene tiras que se deslizan a
      lo ancho (el fixture, los resultados) y ahi un hijo ancho es como funciona, no como se rompe. Es la
      misma regla que ya usa la medicion de profesores.
    */
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.setViewportSize(PHONE);
    await page.goto(TORNEO_PUBLICO, { waitUntil: "domcontentloaded" });

    // Sin datos no hay torneo publico que dibujar: se omite con motivo, como el resto de esta suite.
    const heroe = page.locator(".public-tournament-hero");
    try {
      await expect(heroe).toBeVisible({ timeout: 15000 });
    } catch {
      test.skip(true, "No hay torneo publico en esta base: sin datos no hay encabezado que medir.");
      return;
    }

    // Si el encabezado mide mas que la pantalla, esto devuelve los culpables por su clase.
    expect(await page.evaluate(overflowReport, ".public-tournament-hero")).toEqual([]);
    expect(errors).toEqual([]);
  });
});
