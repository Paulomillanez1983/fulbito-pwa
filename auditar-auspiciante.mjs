/**
 * Herramienta local: prueba EN VIVO que el auspiciante salga dentro del video.
 *
 * Sale al aire contra el puente local y espera al primer auspiciante (sale a los 45 segundos de estar
 * al aire), asi se puede ver en una foto como sale de verdad: la placa, el logo y el nombre.
 *
 * Uso: node auditar-auspiciante.mjs <base> <puenteWhip> <idPartido> <auspiciante> [segundos]
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { mkdirSync } from "node:fs";

import { chromium } from "@playwright/test";

const [base, puente, id, auspiciante, esperar] = process.argv.slice(2);
if (!base || !puente || !id) {
  console.error("Faltan argumentos: base, puenteWhip, idPartido");
  process.exit(1);
}

mkdirSync("capturas-grafica", { recursive: true });

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required"
  ]
});
const contexto = await browser.newContext({
  permissions: ["camera", "microphone"],
  viewport: { width: 420, height: 860 }
});
const pagina = await contexto.newPage();

const direccion =
  `${base}/transmitir/${id}?puente=${encodeURIComponent(puente)}` +
  (auspiciante ? `&auspiciantes=${encodeURIComponent(auspiciante)}` : "");

await pagina.goto(direccion, { waitUntil: "load", timeout: 180000 });
await pagina.getByRole("button", { name: /Empezar a transmitir/ }).click();

// Se espera a que este al aire y a que salga el primer auspiciante.
await pagina.waitForTimeout(12000);
const alAire = await pagina.locator(".enviar__mando").count();
console.log(`al aire: ${alAire > 0 ? "si" : "no"}`);
console.log("marcador:", await pagina.locator(".enviar__tanteador").first().textContent());

await pagina.waitForTimeout(Number(esperar ?? 52) * 1000);
await pagina.screenshot({ path: "capturas-grafica/vivo-pantalla.png" });
console.log("captura de la pantalla: capturas-grafica/vivo-pantalla.png");

// Se deja al aire unos segundos mas para poder sacar un fotograma del video que sale al puente.
await pagina.waitForTimeout(9000);
await browser.close();
