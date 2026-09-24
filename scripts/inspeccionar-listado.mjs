/**
 * Mira el listado de profes como lo ve ALGUIEN QUE NO TIENE PERFIL, y lo mide.
 *
 * POR QUE UNA SESION LIMPIA: el usuario pidio mirar el listado "como alguien sin perfil de profe", y
 * tiene razon — con perfil propio la pantalla arranca con el panel del profe y el directorio queda
 * mas abajo. Para ver lo que ve cualquiera hace falta entrar sin sesion.
 *
 * POR QUE CON LAS MEDIDAS DEL TELEFONO: el problema que reporto ("la foto sale muy grande, no entran
 * suficientes profes") solo se ve al ancho real. Se emula el aparato medido con `adb shell wm size` y
 * `wm density`: 1080x2340 a densidad 450, o sea 384 px de ancho en CSS y 2,8125 de densidad.
 *
 * SE INTENTO HACERLO DENTRO DEL CHROME DEL TELEFONO Y NO SE PUEDE: por CDP, Android Chrome rechaza
 * abrir una pestana nueva ("Could not create a Target"), asi que no hay contexto aislado ahi. Las dos
 * alternativas eran usar SU pestana —que lo sacaria de donde esta y ademas entraria con su sesion— o
 * esto. Se eligio esto, y la captura del aparato se saca aparte, sin tocarlo, para comparar.
 *
 * Uso: node scripts/inspeccionar-listado.mjs
 */
import { chromium, devices } from "playwright";
import { mkdirSync } from "node:fs";

const ANCHO_CSS = 384;
const ALTO_CSS = 832;
const DPR = 450 / 160;
const URL_APP = "https://fulbitoarena.com.ar/app?start=professors";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36";

mkdirSync("../capturas", { recursive: true });

const navegador = await chromium.launch();
const contexto = await navegador.newContext({
  viewport: { width: ANCHO_CSS, height: ALTO_CSS },
  deviceScaleFactor: DPR,
  hasTouch: true,
  isMobile: true,
  userAgent: UA_ANDROID
});

const pagina = await contexto.newPage();
console.log(`navengando a ${URL_APP} (sin sesion, ${ANCHO_CSS}x${ALTO_CSS} @${DPR.toFixed(4)})`);
await pagina.goto(URL_APP, { waitUntil: "domcontentloaded", timeout: 90000 });

/* La pantalla arranca con un loader y despues entra el directorio: se espera a que haya fotos de
   verdad en vez de a un tiempo fijo. */
await pagina.waitForTimeout(9000);

const medidas = await pagina.evaluate(() => {
  const caja = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { ancho: Math.round(r.width), alto: Math.round(r.height) };
  };
  const clases = (el) => (el?.className || "").toString().slice(0, 90);

  /* Las filas del directorio: se buscan por las clases que usa la pantalla. */
  const tarjetas = [...document.querySelectorAll("article, li, div")].filter((el) =>
    /professor-(row|item|mini|lista|result)/i.test(clases(el))
  );

  const enlaces = [...document.querySelectorAll("a[href*='wa.me'], a[href*='whatsapp'], a[href*='instagram']")].map(
    (a) => ({
      tipo: a.href.includes("wa.me") || a.href.includes("whatsapp") ? "whatsapp" : "instagram",
      texto: (a.textContent || "").trim().slice(0, 30),
      caja: caja(a)
    })
  );

  const imagenes = [...document.querySelectorAll("img")].map((i) => ({
    clase: clases(i) || clases(i.parentElement),
    caja: caja(i),
    src: (i.currentSrc || i.src || "").slice(0, 70)
  }));

  return {
    viewport: { ancho: window.innerWidth, alto: window.innerHeight },
    altoTotalDeLaPagina: document.documentElement.scrollHeight,
    cuantasTarjetas: tarjetas.length,
    primeraTarjeta: tarjetas[0] ? { clase: clases(tarjetas[0]), caja: caja(tarjetas[0]) } : null,
    segundasCincoTarjetas: tarjetas.slice(1, 6).map((t) => ({ clase: clases(t), caja: caja(t) })),
    enlacesDeContacto: enlaces.slice(0, 8),
    imagenes: imagenes.slice(0, 8),
    hayPalabraDePaginacion: /(pagina|página|ver m[áa]s|siguiente|anterior|1 de \d)/i.test(document.body.innerText),
    botones: [...document.querySelectorAll("button, a")].map((b) => (b.textContent || "").trim()).filter(Boolean).slice(0, 30),
    textoDeLaPantalla: document.body.innerText.slice(0, 900)
  };
});

console.log(JSON.stringify(medidas, null, 2));

await pagina.screenshot({ path: "../capturas/listado-viewport.png" });
await pagina.screenshot({ path: "../capturas/listado-completo.png", fullPage: true });
console.log("capturas: capturas/listado-viewport.png  y  capturas/listado-completo.png");

void devices;
await contexto.close();
await navegador.close();
