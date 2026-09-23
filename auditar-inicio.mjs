/**
 * Herramienta local: saca una foto de la PANTALLA DE ARRANQUE de "transmitir desde el telefono".
 *
 * Por que existe: esa pantalla es la que ve la persona antes de tocar el boton, y es la que lleva la
 * marca (la pelota, el titulo y el nombre del canal). Con esta foto se puede revisar como quedo sin
 * tener que transmitir de verdad.
 *
 * Uso: node auditar-inicio.mjs <base> <idPartido> [anchoxalto]
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { mkdirSync } from "node:fs";

import { chromium } from "@playwright/test";

const [base, id, pantalla, puente] = process.argv.slice(2);
if (!base || !id) {
  console.error("Faltan argumentos: base, idPartido");
  process.exit(1);
}

mkdirSync("capturas-grafica", { recursive: true });

const medidas = /^(\d+)x(\d+)$/.exec(pantalla ?? "");
const browser = await chromium.launch();
const contexto = await browser.newContext({
  ...(medidas ? { viewport: { width: Number(medidas[1]), height: Number(medidas[2]) } } : {})
});
const pagina = await contexto.newPage();

// Con `puente` se entra por el camino de prueba (el mismo que usa la herramienta de transmision): asi la
// pantalla de arranque se puede revisar sin tener una sesion abierta.
const direccion = `${base}/transmitir/${id}${puente ? `?puente=${encodeURIComponent(puente)}` : ""}`;
await pagina.goto(direccion, { waitUntil: "load", timeout: 180000 });
// Que se alcance a ver la marca y la tarjeta del partido antes de la foto.
await pagina.waitForTimeout(2500);

// Sin sesion la pagina puede mostrar el aviso de permiso en vez de la pantalla de arranque: se informa
// cual de las dos salio, sin cortar la prueba (si no, no queda ni la foto).
const leer = async (selector) =>
  pagina
    .locator(selector)
    .first()
    .textContent({ timeout: 5000 })
    .catch(() => "(no esta)");

console.log("titulo:", await leer("h1"));
console.log("canal:", await leer(".enviar__marca-texto strong"));

const destino = `capturas-grafica/inicio-${pantalla ?? "escritorio"}.png`;
await pagina.screenshot({ path: destino });
console.log("captura:", destino);

await browser.close();
