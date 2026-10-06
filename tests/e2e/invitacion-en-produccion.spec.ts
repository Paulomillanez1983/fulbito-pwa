import { test, expect, type Page } from "@playwright/test";

/*
  EL INVITADO: alguien que recibe un enlace por WhatsApp y NO tiene la app ni sesion.

  POR QUE ESTA PRUEBA EXISTE. Es el recorrido que mas se rompe y el que nadie miraba. El propio
  codigo lo documenta en `lib/invitacion-pendiente.ts`: "quien recibe una invitacion por WhatsApp
  casi nunca tiene la app instalada ni cuenta", y el caso que mas falla es que la instale y la abra
  DESDE EL ICONO, donde el telefono abre la direccion de arranque y la invitacion se pierde aunque
  el enlace siga en el chat.

  ESTA PRUEBA NO ESCRIBE NADA. Abre enlaces publicos por diseno (son enlaces para compartir), en un
  contexto SIN COOKIES, y solo lee. No completa formularios ni pulsa nada que cree datos.

  SOLO CORRE CONTRA PRODUCCION. Localmente no hay datos ni enlaces reales, asi que se saltea con su
  motivo en vez de dar un verde que no significa nada.

  TRES COSAS QUE COSTARON TIEMPO Y QUEDAN ESCRITAS PARA QUE NO VUELVAN A COSTARLO:

  1. "Entrar a la invitacion" es un ENLACE (<a>), no un boton. Pedirlo como boton hace fallar la
     prueba en falso. Se pide como enlace.

  2. LA APP TARDA EN ASENTARSE, y hay que esperarla. Medido el 06/10/2026 en tres corridas: 694 ms,
     596 ms y 943 ms. Antes de asentarse se ve la pantalla de ARRANQUE, que es otra pantalla y no la
     invitacion, asi que la prueba tiene que esperar el asentamiento en vez de leer el primer dibujado.
     Leer el primer dibujado fue mi error la primera vez: dio un fallo que parecia un flujo roto y no
     lo era.

     (Ese arranque decia "RESTAURANDO SESION · VOLVIENDO A TU JUGADA · Tu sesion sigue activa", que es
     FALSO para un invitado sin sesion — ver DEFECTOS-VERIFICADOS-2026-10-06.md. Se corrigio el
     06/10/2026: el arranque empieza neutro, sin afirmar nada, y solo afirma una sesion quien de verdad
     la tiene. El caso "el HTML servido al invitado no le afirma una sesion que no tiene", mas abajo, es
     el que lo custodia — y tambien `lib/arranque-honesto.ts` con sus dos pruebas.)

  3. Los tokens de invitacion VENCEN (los de torneo, el 29/10/2026). Cada caso comprueba que el token
     siga resolviendo y, si vencio, se saltea CON MOTIVO. Un enlace vencido no es una regresion.

  Los enlaces sin token (`?join=` y `?team=`) no vencen: son los que usa el boton
  "Invitar un delantero por WhatsApp", el camino de invitacion mas visible de la app.
*/

const BASE = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3210";
const ES_PRODUCCION = BASE.includes("fulbitoarena.com.ar");

const INVITACION_PLANTEL = process.env.INVITACION_PLANTEL || "/i/64eca9f83e1b42ce92232304dc5a3fa4";
const INVITACION_TORNEO = process.env.INVITACION_TORNEO || "/i/c04509463dad4638b751ee409f396594";
const CODIGO_INVALIDO = "/i/prueba";
const FALTA_UN_DELANTERO = "/?join=prueba-ko-8-muojamwi&team=barrio-norte-sub-15&puesto=delantero";

/** Espera a que la app se asiente y devuelve el texto final. Ver el punto 2 del encabezado. */
async function textoAsentado(pagina: Page, debeDecir: RegExp, queEs: string) {
  await expect
    .poll(
      async () => (await pagina.locator("body").innerText()).replace(/\s+/g, " "),
      { timeout: 15000, message: `La app nunca llego a mostrar ${queEs} (se quedo en el arranque)` }
    )
    .toMatch(debeDecir);
  return (await pagina.locator("body").innerText()).replace(/\s+/g, " ");
}

test.describe("El invitado recibe una invitacion y no tiene la app", () => {
  test.skip(!ES_PRODUCCION, "Es una prueba contra produccion: localmente no hay datos ni enlaces reales.");

  test("la invitacion al plantel se le muestra al invitado, completa y sin sesion", async ({ browser }) => {
    // Contexto nuevo: cero cookies, cero sesion. Un invitado de verdad.
    const contexto = await browser.newContext();
    const pagina = await contexto.newPage();

    const respuesta = await pagina.goto(INVITACION_PLANTEL, { waitUntil: "load" });
    expect(respuesta?.status(), "el enlace de invitacion tiene que responder").toBe(200);

    // SI EL TOKEN VENCIO, se saltea con motivo: no es una regresion.
    const ogTitle = await pagina.locator('meta[property="og:title"]').getAttribute("content");
    test.skip(
      !ogTitle || !/sumate a/i.test(ogTitle),
      `El token ya no resuelve (og:title = "${ogTitle}"). Los tokens vencen: hay que leer uno nuevo del panel.`
    );

    // 1. El invitado tiene que ENTENDER que lo invitaron, sin haber iniciado sesion.
    const cuerpo = await textoAsentado(pagina, /te invitaron/i, "que lo invitaron");
    expect(cuerpo).toMatch(/te invitaron/i);

    // 2. Y tiene que ofrecerle un camino claro, no dejarlo en una pantalla muerta.
    //    OJO: es un ENLACE, no un boton (punto 1 del encabezado).
    await expect(
      pagina.getByRole("link", { name: /entrar a la invitaci/i }),
      "el invitado necesita un camino visible para entrar"
    ).toBeVisible();

    await contexto.close();
  });

  test("un codigo invalido NO se hace pasar por una invitacion valida", async ({ browser }) => {
    // El control negativo. Sin esto, una prueba que solo mira "dice que me invitaron" pasaria con
    // una pantalla que invita a cualquiera, incluso con un codigo inventado.
    const contexto = await browser.newContext();
    const pagina = await contexto.newPage();

    const respuesta = await pagina.goto(CODIGO_INVALIDO, { waitUntil: "load" });
    expect(respuesta?.status()).toBe(200);

    const ogTitle = await pagina.locator('meta[property="og:title"]').getAttribute("content");
    expect(ogTitle, "un codigo invalido no puede prometer una invitacion").not.toMatch(/sumate a/i);

    const cuerpo = (await pagina.locator("body").innerText()).replace(/\s+/g, " ");
    expect(cuerpo, "no puede decir que lo invitaron si el codigo no existe").not.toMatch(/te invitaron/i);

    await contexto.close();
  });

  test("la invitacion al torneo tambien se le muestra al invitado", async ({ browser }) => {
    const contexto = await browser.newContext();
    const pagina = await contexto.newPage();

    const respuesta = await pagina.goto(INVITACION_TORNEO, { waitUntil: "load" });
    expect(respuesta?.status()).toBe(200);

    const ogTitle = await pagina.locator('meta[property="og:title"]').getAttribute("content");
    test.skip(
      !ogTitle || !/sumate a/i.test(ogTitle),
      `El token de torneo ya no resuelve (og:title = "${ogTitle}"). Vencia el 29/10/2026.`
    );

    await expect(pagina.getByRole("link", { name: /entrar a la invitaci/i })).toBeVisible();
    await contexto.close();
  });

  test("LA MAS IMPORTANTE: la invitacion queda guardada y sobrevive a instalar la app", async ({ browser }) => {
    /*
      Este es el caso que el codigo marca como el mas probable: el invitado instala la app y la abre
      DESDE EL ICONO. El telefono abre la direccion de arranque, no el enlace, y el chat queda atras.
      Si la invitacion no quedo guardada en el telefono, se pierde.

      Por eso se comprueba lo unico que decide si se pierde o no: que quede guardada, con el codigo.
    */
    const contexto = await browser.newContext();
    const pagina = await contexto.newPage();

    const respuesta = await pagina.goto(FALTA_UN_DELANTERO, { waitUntil: "load" });
    expect(respuesta?.status()).toBe(200);

    // 1. Tiene que explicarle que pasa despues de entrar, no dejarlo adivinando.
    const cuerpo = await textoAsentado(pagina, /invitaci[oó]n recibida/i, "la invitacion recibida");
    expect(cuerpo, "tiene que explicar que pasa al entrar").toMatch(/invitaci[oó]n recibida|entra para ficharte/i);
    // 2. Y tiene que advertirle que primero entra con Google.
    expect(cuerpo, "tiene que decirle como entrar").toMatch(/google/i);

    // 3. LO QUE DECIDE TODO: que la invitacion quede guardada, con el codigo.
    const guardado = await pagina.evaluate(() => {
      const clave = Object.keys(localStorage).find((k) => k.includes("invitacion-pendiente"));
      return clave ? { clave, valor: localStorage.getItem(clave) } : null;
    });

    expect(guardado, "la invitacion TIENE que quedar guardada o se pierde al instalar la app").not.toBeNull();
    expect(guardado!.valor, "el codigo de la invitacion tiene que estar adentro").toContain("prueba-ko-8-muojamwi");
    expect(guardado!.valor, "y el equipo tambien").toContain("barrio-norte-sub-15");

    await contexto.close();
  });

  test("las placas de vista previa existen de verdad y no se confunden", async ({ request }) => {
    /*
      Una placa que existe no es una placa que se lee. Y una placa generica cuando el codigo es
      invalido es peor que no tener placa: promete una invitacion que no existe.
    */
    const placas = [`${INVITACION_PLANTEL}/og.webp`, `${INVITACION_TORNEO}/og.webp`, "/og/puesto-delantero.jpg"];
    for (const placa of placas) {
      const r = await request.get(placa);
      expect(r.status(), `${placa} tiene que responder`).toBe(200);
      expect(r.headers()["content-type"], `${placa} tiene que ser una imagen`).toMatch(/^image\//);
      /*
        EL TAMANO SE MIDE EN EL CUERPO, NO EN LA CABECERA. La placa se sirve en `chunked`, asi que
        NO manda `content-length`: leer esa cabecera da 0 y hace fallar la prueba en falso. Ya me
        paso: crei que la placa estaba vacia y estaba perfecta (33 KB medidos aparte).
      */
      expect((await r.body()).length, `${placa} no puede estar vacia`).toBeGreaterThan(2000);
    }

    // El control: la placa del codigo invalido NO puede ser igual a la de una invitacion real.
    const valida = await request.get(`${INVITACION_PLANTEL}/og.webp`);
    const invalida = await request.get(`${CODIGO_INVALIDO}/og.webp`);
    expect(invalida.status()).toBe(200);
    expect(
      Buffer.compare(await valida.body(), await invalida.body()),
      "la placa de un codigo invalido no puede ser identica a la de una invitacion real"
    ).not.toBe(0);
  });

  test("el HTML servido al invitado no le afirma una sesion que no tiene", async ({ request }) => {
    /*
      LO PRIMERO QUE VE CADA INVITADO, Y ERA FALSO.

      Medido el 06/10/2026 en produccion, sin sesion: el HTML servido de `/?join=...` —el enlace que usa
      el boton "Invitar un delantero por WhatsApp"— decia "RESTAURANDO SESION · VOLVIENDO A TU JUGADA ·
      Tu sesion sigue activa". A alguien que nunca inicio sesion.

      Se pide el HTML CRUDO, sin JavaScript, porque eso es lo que lee un buscador, el previsualizador de
      WhatsApp, o un telefono recien instalado — y es el unico lugar donde este texto se veia. La pantalla
      de arranque es el respaldo que se sirve mientras baja el modulo de la app.

      El arreglo (06/10/2026): el arranque empieza NEUTRO, sin afirmar nada, y solo afirma una sesion
      quien de verdad la tiene (se comprueba leyendo la cookie, despues de montar). El porque largo esta
      en `lib/arranque-honesto.ts`.
    */
    const respuesta = await request.get(FALTA_UN_DELANTERO);
    expect(respuesta.ok()).toBeTruthy();
    const html = await respuesta.text();

    expect(html, "volvio a afirmarle una sesion a quien no la tiene").not.toMatch(/sigue activa/i);
    expect(html, "volvio el texto de restaurar sesion").not.toMatch(/restaurando/i);
    // Y lo que si dice: el arranque neutro, que describe lo que esta pasando sin prometer nada.
    expect(html, "se perdio el arranque neutro").toMatch(/Estamos abriendo Fulbito/);
  });
});
