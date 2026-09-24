/**
 * Prueba la descarga de la placa COMO LA HACE EL NAVEGADOR, con el service worker activo.
 *
 * POR QUE ASI Y NO CON UN PEDIDO HTTP: un pedido HTTP ya decia 200 y JPEG valido, asi que el archivo
 * nunca estuvo roto — el problema esta en la descarga, que es otra cosa. En la app instalada hay un
 * service worker que intercepta los pedidos, y un `respondWith` sobre una descarga puede romperla. Un
 * `fetch` no reproduce nada de eso; un navegador de verdad si.
 *
 * No hace falta sesion: se navega a la app (para que el service worker se registre en ese origen, que
 * es parte de la condicion a reproducir) y despues se inserta un enlace igual al de la placa y se lo
 * toca. Se captura el evento de descarga del navegador, se guarda el archivo y se mira como se llama.
 *
 * Uso: node scripts/probar-descarga-placa.mjs [slug]
 */
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { mkdirSync, statSync } from "node:fs";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const SLUG = process.argv[2] ?? "paulo-millanez-muff0t4z";
const BASE = "https://fulbitoarena.com.ar";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36";

mkdirSync("../capturas", { recursive: true });

const navegador = await chromium.launch();
const contexto = await navegador.newContext({
  acceptDownloads: true,
  deviceScaleFactor: 450 / 160,
  hasTouch: true,
  isMobile: true,
  userAgent: UA_ANDROID,
  viewport: { width: 384, height: 832 }
});
const pagina = await contexto.newPage();

await pagina.goto(`${BASE}/app?start=professors`, { waitUntil: "domcontentloaded", timeout: 90000 });
await pagina.waitForTimeout(6000);

/* Se informa si el service worker llego a controlar la pagina: es la condicion que se quiere
   reproducir, porque es la de la app instalada del usuario. */
const controlada = await pagina.evaluate(() => !!navigator.serviceWorker?.controller);
console.log(`service worker controlando la pagina: ${controlada}`);

/* Se inserta un enlace identico al de la placa: mismo href, mismo atributo download. */
await pagina.evaluate((slug) => {
  const a = document.createElement("a");
  a.id = "placa-de-prueba";
  a.href = `/p/${slug}/tarjeta-estado`;
  a.download = `fulbito-${slug}.jpg`;
  a.textContent = "placa de prueba";
  document.body.appendChild(a);
}, SLUG);

let descarga = null;
let problema = null;
try {
  const [evento] = await Promise.all([
    pagina.waitForEvent("download", { timeout: 60000 }),
    /* Se dispara el clic por codigo y no con `page.click`: ese espera a que el elemento sea
       "accionable" (visible, no tapado) y el enlace de prueba esta suelto al final del documento, asi
       que espera para siempre. Para el evento de descarga alcanza con el clic real del elemento. */
    pagina.evaluate(() => document.getElementById("placa-de-prueba")?.click())
  ]);
  descarga = evento;
} catch (e) {
  problema = e.message.slice(0, 200);
}

if (!descarga) {
  console.log(`\nNO HUBO DESCARGA: ${problema}`);
  await navegador.close();
  process.exit(1);
}

const sugerido = descarga.suggestedFilename();
const destino = `../capturas/placa-descargada-${SLUG}.jpg`;
await descarga.saveAs(destino);

const bytes = statSync(destino).size;
const meta = await sharp(destino).metadata().catch((e) => ({ error: e.message }));

console.log("\n--- resultado de la descarga ---");
console.log(`  nombre sugerido por el navegador: ${sugerido}`);
/* `failure()` devuelve una promesa: sin el await, el informe imprimia "[object Promise]" y parecia
   que la descarga habia fallado cuando en realidad no se estaba mirando el resultado. */
console.log(`  fallo la descarga: ${(await descarga.failure()) ?? "no"}`);
console.log(`  archivo guardado: ${bytes} bytes`);
console.log(`  se puede abrir: ${meta.error ? `NO — ${meta.error}` : `si (${meta.width}x${meta.height}, ${meta.format})`}`);

await navegador.close();
process.exit(meta.error ? 1 : 0);
