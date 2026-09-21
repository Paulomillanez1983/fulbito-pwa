/**
 * Genera la tarjeta de vista previa del enlace: `public/og-fulbito-arena.jpg`.
 *
 * Se arma desde `scripts/og-card.html`, que usa los activos reales de la app (su icono, su
 * nombre y su paleta). El navegador la dibuja y despues el PNG se pasa a JPEG: la misma imagen
 * en PNG pesa ~420 KB y WhatsApp descarta las vistas previas pesadas (el limite practico es
 * 300 KB), asi que el archivo que se publica es JPEG.
 *
 * Uso: `node scripts/generate-og-card.mjs`
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..");

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
await pagina.goto(`file:///${join(aqui, "og-card.html").replace(/\\/g, "/")}`);
// Los gradientes y el icono necesitan un instante para pintarse.
await pagina.waitForTimeout(400);
const png = await pagina.screenshot();
await navegador.close();

const destino = join(raiz, "public", "og-fulbito-arena.jpg");
const info = await sharp(png).jpeg({ mozjpeg: true, quality: 92 }).toFile(destino);
console.log(`og-fulbito-arena.jpg: ${info.width}x${info.height} · ${Math.round(info.size / 1024)} KB`);
if (info.width !== 1200 || info.height !== 630) {
  throw new Error(`la tarjeta tiene que ser 1200x630 y salio ${info.width}x${info.height}`);
}
if (info.size > 300 * 1024) {
  throw new Error(`la tarjeta pesa ${Math.round(info.size / 1024)} KB y WhatsApp corta arriba de 300 KB`);
}
