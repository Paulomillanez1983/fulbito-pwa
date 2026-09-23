/**
 * Captura la grafica de la transmision como PNG con fondo transparente, en 1920x1080.
 *
 * Es el mismo archivo que se agrega en OBS como fuente de navegador. Tenerlo como imagen permite
 * ademas componerlo con ffmpeg para probar como se ve una transmision con la marca de Fulbito
 * encima, sin depender de OBS.
 *
 * Uso: node capturar-grafica.mjs <urlDeLaGrafica> <archivoDeSalida>
 */
import { chromium } from "@playwright/test";

const url = process.argv[2];
const salida = process.argv[3] ?? "grafica.png";
if (!url) {
  console.error("Falta la direccion de la grafica.");
  process.exit(1);
}

const browser = await chromium.launch();
const pagina = await browser.newPage({ viewport: { height: 1080, width: 1920 } });
await pagina.goto(url, { waitUntil: "networkidle" });
// La grafica se actualiza sola cada ~12 segundos: se espera a que dibuje.
await pagina.waitForTimeout(6000);
await pagina.screenshot({ omitBackground: true, path: salida });
console.log(`grafica guardada en ${salida}`);
await browser.close();
