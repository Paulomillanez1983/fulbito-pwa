/**
 * Maneja la app abierta en el Chrome del telefono, por el depurador de Android.
 *
 * Tocar a ciegas por coordenadas es adivinar. Por aca se lee la pantalla de verdad (el texto
 * y los botones que hay) y se toca el elemento exacto, igual que un usuario.
 *
 * Antes:  adb forward tcp:9222 localabstract:chrome_devtools_remote
 *
 * Uso:
 *   node auditar-telefono.mjs ver
 *   node auditar-telefono.mjs texto                 (texto visible de la pantalla)
 *   node auditar-telefono.mjs tocar "Transmitir"    (toca el primero que coincida)
 *   node auditar-telefono.mjs captura salida.png
 *   node auditar-telefono.mjs evaluar "expresion"   (lee algo puntual del DOM)
 */
import { chromium } from "@playwright/test";

const accion = process.argv[2] ?? "ver";
const argumento = process.argv[3] ?? "";
// Con --url <texto> se elige otra pestaña del telefono (por ejemplo la de YouTube Studio).
const filtroUrl = (process.argv.find((a) => a.startsWith("--url=")) ?? "--url=fulbito").replace("--url=", "");

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const contexts = browser.contexts();
let pagina = null;
for (const contexto of contexts) {
  for (const p of contexto.pages()) {
    const url = p.url();
    if (url.includes(filtroUrl)) pagina = p;
  }
}
if (!pagina) {
  console.log("No encontre la pestana de Fulbito abierta en el telefono.");
  for (const contexto of contexts) for (const p of contexto.pages()) console.log(`  ${p.url()}`);
  await browser.close();
  process.exit(1);
}

/**
 * Una pagina que se esta navegando sola (YouTube Studio redirige varias veces al entrar) destruye
 * el contexto y la lectura falla con "Execution context was destroyed". Se reintenta en vez de
 * darse por vencido: esperar no alcanza porque la redireccion puede venir despues.
 */
async function conReintentos(accion, intentos = 5) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    try {
      return await accion();
    } catch (error) {
      ultimo = error;
      const mensaje = String(error?.message ?? error);
      if (!/Execution context was destroyed|Target closed|navigat/i.test(mensaje)) throw error;
      await new Promise((listo) => setTimeout(listo, 2500));
    }
  }
  throw ultimo;
}

if (accion === "ver") {
  console.log(`pagina: ${pagina.url()}`);
  console.log(`titulo: ${await conReintentos(() => pagina.title())}`);
  const datos = await conReintentos(() => pagina.evaluate(() => {
    const botones = Array.from(document.querySelectorAll("button, a, [role=button]"))
      .map((el) => (el.textContent ?? "").trim().replace(/\s+/g, " "))
      .filter((t) => t.length > 1 && t.length < 60);
    return {
      alto: document.documentElement.scrollHeight,
      ventana: window.innerHeight,
      texto: (document.body.innerText ?? "").slice(0, 2500),
      botones: Array.from(new Set(botones)).slice(0, 60)
    };
  }));
  console.log(`alto de la pagina: ${datos.alto} · alto visible: ${datos.ventana}`);
  console.log("\n--- BOTONES ---");
  for (const b of datos.botones) console.log(`  ${b}`);
  console.log("\n--- TEXTO ---");
  console.log(datos.texto);
}

if (accion === "texto") {
  const texto = await pagina.evaluate(() => document.body.innerText ?? "");
  console.log(texto);
}

if (accion === "evaluar") {
  const valor = await pagina.evaluate(argumento);
  console.log(typeof valor === "string" ? valor : JSON.stringify(valor, null, 2));
}

if (accion === "tocar") {
  const objetivo = pagina.locator(`:is(button, a, [role=button])`, { hasText: argumento }).first();
  const cantidad = await objetivo.count();
  if (!cantidad) {
    console.log(`no encontre ningun boton con "${argumento}"`);
  } else {
    const texto = (await objetivo.textContent())?.trim().replace(/\s+/g, " ");
    await objetivo.scrollIntoViewIfNeeded();
    await objetivo.click({ timeout: 15000 });
    console.log(`toque: ${texto}`);
  }
}

if (accion === "captura") {
  await pagina.screenshot({ path: argumento || "telefono.png", fullPage: false });
  console.log(`captura guardada en ${argumento}`);
}

await browser.close();
