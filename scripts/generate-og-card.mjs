/**
 * Genera la tarjeta de vista previa del enlace: `public/og-fulbito-arena-v2.jpg`.
 *
 * Se arma desde `scripts/og-card.html`, que usa los activos reales de la app (su icono, su
 * nombre y su paleta). El navegador la dibuja y despues el PNG se pasa a JPEG: la misma imagen
 * en PNG pesa ~420 KB y WhatsApp descarta las vistas previas pesadas (el limite practico es
 * 300 KB), asi que el archivo que se publica es JPEG.
 *
 * ---------------------------------------------------------------------------
 * DOS COSAS QUE ESTE SCRIPT APRENDIO A HACER SOLO, y las dos son por el mismo motivo: una imagen
 * no falla con error, falla en silencio y se descubre tarde.
 *
 * 1. EL DOMINIO NO ESTA ESCRITO EN LA PLANTILLA. Se lee de `lib/site.ts` y se inyecta. La version
 *    anterior tenia `fulbito-pwa.vercel.app` escrito a mano y siguio diciendo eso despues de que
 *    el dominio propio empezo a andar: la tarjeta se veia impecable y mandaba a la direccion vieja.
 *    Si `lib/site.ts` no se puede leer, esto CORTA en vez de generar una tarjeta con un hueco.
 *
 * 2. EL NOMBRE DEL ARCHIVO LLEVA VERSION. Las redes guardan la vista previa por direccion: con el
 *    mismo nombre, el enlace sigue mostrando la imagen vieja aunque el archivo cambie. Para que el
 *    arreglo se vea hay que cambiar la direccion, y por eso el archivo es `-v2`. Si algun dia hay
 *    que rehacer la tarjeta, se sube a `-v3` y se actualizan las referencias (el test de vista
 *    previa las recorre todas).
 *
 * Uso: `node scripts/generate-og-card.mjs`
 */
import { createRequire } from "node:module";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..");

const NOMBRE = "og-fulbito-arena-v2.jpg";

/** El dominio sale de `lib/site.ts`: es la unica direccion publica que declara el proyecto. */
function dominioPublico() {
  const fuente = readFileSync(join(raiz, "lib", "site.ts"), "utf8");
  const declarado = fuente.match(/export const siteUrl = "([^"]+)"/)?.[1];
  if (!declarado) {
    throw new Error(
      "no se pudo leer `siteUrl` de lib/site.ts. No se genera la tarjeta: es preferible no " +
        "tener imagen nueva que tener una que diga cualquier cosa."
    );
  }
  return declarado.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

const dominio = dominioPublico();
console.log(`dominio impreso en la tarjeta: ${dominio}`);

const conDominio = readFileSync(join(aqui, "og-card.html"), "utf8").replaceAll("__DOMINIO__", dominio);
if (conDominio.includes("__DOMINIO__")) {
  throw new Error("quedo un __DOMINIO__ sin reemplazar en la plantilla");
}

/* El HTML tiene que quedar al lado de la plantilla porque referencia `../public/...` de forma
   relativa. Se borra al terminar, salga bien o mal. */
const intermedio = join(aqui, ".og-card.generado.html");
writeFileSync(intermedio, conDominio, "utf8");

let png;
try {
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
  await pagina.goto(`file:///${intermedio.replace(/\\/g, "/")}`);
  // Los gradientes y el icono necesitan un instante para pintarse.
  await pagina.waitForTimeout(400);
  png = await pagina.screenshot();
  await navegador.close();
} finally {
  rmSync(intermedio, { force: true });
}

const destino = join(raiz, "public", NOMBRE);
const info = await sharp(png).jpeg({ mozjpeg: true, quality: 92 }).toFile(destino);
console.log(`${NOMBRE}: ${info.width}x${info.height} · ${Math.round(info.size / 1024)} KB`);
if (info.width !== 1200 || info.height !== 630) {
  throw new Error(`la tarjeta tiene que ser 1200x630 y salio ${info.width}x${info.height}`);
}
if (info.size > 300 * 1024) {
  throw new Error(`la tarjeta pesa ${Math.round(info.size / 1024)} KB y WhatsApp corta arriba de 300 KB`);
}
