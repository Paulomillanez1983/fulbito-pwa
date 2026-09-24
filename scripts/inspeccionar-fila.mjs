/**
 * Baja hasta la fila del listado en la pantalla de Profes y la captura, sin sesion.
 *
 * POR QUE HAY QUE BAJAR A MANO: la pantalla no scrollea el documento, scrollea un contenedor interno.
 * Por eso una captura "de pagina completa" sale igual que la del viewport —mide 832 px, lo mismo que
 * la ventana— y por eso, recien entrando sin perfil, no se ve ni una fila en la primera pantalla: el
 * hero y el bloque de publicidad y el mapa ocupan todo lo que se ve.
 *
 * Uso: node scripts/inspeccionar-fila.mjs
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const URL_APP = "https://fulbitoarena.com.ar/app?start=professors";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36";

mkdirSync("../capturas", { recursive: true });

const navegador = await chromium.launch();
const contexto = await navegador.newContext({
  viewport: { width: 384, height: 832 },
  deviceScaleFactor: 450 / 160,
  hasTouch: true,
  isMobile: true,
  userAgent: UA_ANDROID
});
const pagina = await contexto.newPage();
await pagina.goto(URL_APP, { waitUntil: "domcontentloaded", timeout: 90000 });
await pagina.waitForTimeout(9000);

const fila = pagina.locator(".professor-row").first();
const hayFila = await fila.count();
console.log(`filas encontradas con .professor-row: ${hayFila}`);
if (!hayFila) {
  console.log("no hay filas: se corta para no inventar medidas");
  process.exit(1);
}

/* Antes de bajar, cuanto hay que bajar: es el dato que respalda "la lista esta enterrada". */
const antes = await pagina.evaluate(() => {
  const scroller = [...document.querySelectorAll("div, main, section")].find(
    (el) => el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY)
  );
  const card = document.querySelector(".professor-row");
  return {
    contenedorQueScrollea: scroller ? `${scroller.tagName}.${(scroller.className || "").toString().slice(0, 40)}` : "(ninguno)",
    altoDelContenido: scroller?.scrollHeight ?? null,
    altoVisible: scroller?.clientHeight ?? null,
    dondeEmpiezaLaFila: card ? Math.round(card.getBoundingClientRect().top + (scroller?.scrollTop ?? 0)) : null,
    plieguesHastaLaFila: card && scroller ? +((card.getBoundingClientRect().top + scroller.scrollTop) / scroller.clientHeight).toFixed(2) : null
  };
});
console.log(JSON.stringify(antes, null, 2));

await fila.scrollIntoViewIfNeeded();
await pagina.waitForTimeout(2500);
await pagina.screenshot({ path: "../capturas/listado-fila.png" });

/* La estructura de la fila, para poder rediseñarla con precision y no a ojo. */
const estructura = await pagina.evaluate(() => {
  const card = document.querySelector(".professor-row");
  if (!card) return null;
  const describir = (el, nivel = 0) => {
    const r = el.getBoundingClientRect();
    const sangria = "  ".repeat(nivel);
    const texto = el.children.length === 0 ? (el.textContent || "").trim().slice(0, 40) : "";
    const linea = `${sangria}${el.tagName.toLowerCase()}.${(el.className || "").toString().slice(0, 60)}  ${Math.round(r.width)}x${Math.round(r.height)}${texto ? `  "${texto}"` : ""}`;
    return [linea, ...[...el.children].flatMap((c) => describir(c, nivel + 1))].join("\n");
  };
  return describir(card);
});

console.log("\n--- estructura de la fila ---");
console.log(estructura);
writeFileSync("../capturas/listado-fila.txt", estructura ?? "", "utf8");

await contexto.close();
await navegador.close();
