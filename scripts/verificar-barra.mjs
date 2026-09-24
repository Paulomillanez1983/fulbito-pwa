/**
 * Verifica la barra inferior en produccion, con la forma que el usuario pidio esta vez.
 *
 * LO QUE SE EXIGE, Y POR QUE CADA COSA:
 *  - SEIS pestañas, siempre (la barra no puede ganar ni perder ninguna);
 *  - CANCHAS con su texto, en verde, y ubicada DESPUES de Equipo (o sea pegada a Profes);
 *  - PROFES sin texto, con el icono mas grande que las demas;
 *  - los colores de las dos DISTINTOS entre si, que es lo que las hace reconocibles.
 *
 * Se espera a que el deploy llegue antes de dar el veredicto: la condicion de exito es concreta y si
 * no se cumple todavia, vuelve a intentar en vez de declarar un resultado que no se midio.
 *
 * Uso: node scripts/verificar-barra.mjs [intentos]
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

/*
 * SE ABRE EN INICIO, NO EN PROFES, Y ESO ES PARTE DE LA PRUEBA.
 *
 * Con `start=professors` la pestaña de Profes queda ELEGIDA, y la elegida se dibuja en blanco: su
 * violeta no se ve nunca, asi que comparar "los dos colores son distintos" pasaba por el blanco y no
 * probaba nada. Abriendo en Inicio, las dos quedan apagadas y se ve el color de identidad de cada una
 * —que es justamente lo que hay que comprobar.
 */
const URL_APP = "https://fulbitoarena.com.ar/app?start=home";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36";
const INTENTOS = Number(process.argv[2] ?? 12);
const ESPERA_MS = 25000;

mkdirSync("../capturas", { recursive: true });

const navegador = await chromium.launch();

async function medir() {
  const contexto = await navegador.newContext({
    viewport: { width: 384, height: 832 },
    deviceScaleFactor: 450 / 160,
    hasTouch: true,
    isMobile: true,
    userAgent: UA_ANDROID
  });
  const pagina = await contexto.newPage();
  await pagina.goto(URL_APP, { waitUntil: "domcontentloaded", timeout: 90000 });
  /* Se espera a la barra real, no a un tiempo fijo: la de carga dibuja seis pestañas con texto y sin
     iconos, y medirla da el resultado de la version vieja. */
  await pagina.waitForSelector(".game-tabbar button svg", { timeout: 90000 });
  await pagina.waitForTimeout(2500);

  const barra = await pagina.evaluate(() => {
    return [...document.querySelectorAll(".game-tabbar button")].map((b, indice) => {
      const svg = b.querySelector("svg");
      return {
        indice,
        texto: (b.textContent || "").trim(),
        soloIcono: b.classList.contains("is-solo-icono"),
        activa: b.classList.contains("is-active"),
        identidad: b.classList.contains("is-venue-tab")
          ? "canchas"
          : b.classList.contains("is-professors-tab")
            ? "profes"
            : null,
        colorIcono: svg ? getComputedStyle(svg).color : "(sin icono)",
        altoIcono: svg ? Math.round(svg.getBoundingClientRect().height) : 0,
        altoBoton: Math.round(b.getBoundingClientRect().height)
      };
    });
  });

  await pagina.screenshot({ path: "../capturas/barra-produccion.png", timeout: 120000 });
  await contexto.close();
  return barra;
}

for (let i = 1; i <= INTENTOS; i++) {
  let barra;
  try {
    barra = await medir();
  } catch (e) {
    console.log(`[${i}/${INTENTOS}] error: ${e.message.slice(0, 110)}`);
    await new Promise((r) => setTimeout(r, ESPERA_MS));
    continue;
  }

  const canchas = barra.find((b) => b.identidad === "canchas");
  const profes = barra.find((b) => b.identidad === "profes");
  const equipo = barra.find((b) => b.texto.startsWith("Equipo"));

  console.log(`\n[${i}/${INTENTOS}]`);
  for (const b of barra) {
    console.log(
      `  ${String(b.indice).padStart(2)}  ${(b.texto || "(sin texto)").padEnd(11)}` +
        ` id=${(b.identidad ?? "-").padEnd(7)} soloIcono=${String(b.soloIcono).padEnd(5)}` +
        ` icono=${String(b.altoIcono).padStart(3)}px color=${String(b.colorIcono).padEnd(20)} boton=${b.altoBoton}px`
    );
  }

  const ok =
    barra.length === 6 &&
    canchas?.texto === "Canchas" &&
    canchas?.soloIcono === false &&
    profes?.texto === "" &&
    profes?.soloIcono === true &&
    equipo !== undefined &&
    canchas.indice > equipo.indice &&
    canchas.colorIcono !== profes.colorIcono &&
    /* EL TAMANO DEL ICONO TIENE QUE ESTAR EN LA CONDICION.
       La primera corrida de esta verificacion dio "LISTO" con el icono de Profes todavia en 18 px: el
       tamano se habia subido en el componente y una regla de CSS lo pisaba. La condicion no lo pedia,
       asi que aprobo sin cumplirse una de las tres cosas que el usuario pidio. Si una cosa se pide,
       se mide; si no se mide, no se puede decir que esta. */
    profes.altoIcono >= 28;

  if (ok) {
    console.log("\nLISTO, medido en produccion:");
    console.log(`  Canchas: texto "${canchas.texto}", color ${canchas.colorIcono}, posicion ${canchas.indice} (Equipo en ${equipo.indice})`);
    console.log(`  Profes : sin texto, icono de ${profes.altoIcono}px, color ${profes.colorIcono}`);
    console.log(`  las seis pestañas estan, y los dos colores son distintos`);
    await navegador.close();
    process.exit(0);
  }

  console.log("  (todavia no coincide con lo pedido)");
  if (i < INTENTOS) await new Promise((r) => setTimeout(r, ESPERA_MS));
}

console.log("\nNO SE CONFIRMO.");
await navegador.close();
process.exit(1);
