/**
 * Prueba distintas reglas de encuadre sobre las fotos reales de dos fichas, antes de tocar el codigo.
 *
 * POR QUE: el usuario dijo "me gusta mas la de Paulo que la de Maximo" y las dos placas tienen el
 * mismo diseno — lo unico que cambia es como entra la foto.
 *
 * LO PRIMERO QUE HAY QUE SABER, Y NO SE SUPONE: las dos fotos estan normalizadas a 512x512. O sea que
 * el recorte automatico es EL MISMO para las dos. La diferencia no esta en la regla, esta en que en
 * la foto de Paulo la cara ocupa mucho del cuadro y en la de Maximo ocupa poco: el cuarto se lleva
 * el lugar. Con la regla actual, la placa hereda ese encuadre.
 *
 * LO QUE SE PUEDE HACER, ENTONCES, ES NORMALIZAR EL ENCUADRE: recortar una ventana MAS CHICA que la
 * foto, centrada y tirada hacia arriba. Eso agranda la cara en las dos —a Maximo lo acerca mucho, a
 * Paulo un poco— y hace que la placa se vea parecida sin depender de cuanto ambiente traiga la foto.
 *
 * Se prueba sobre las fotos REALES y se miran los resultados: el encuadre no se adivina.
 *
 * Uso: node scripts/probar-encuadre.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ANCHO = 560;
const ALTO = 630;
const ASPECTO = ANCHO / ALTO;

const crudo = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const env = Object.fromEntries(
  crudo
    .split(/\r?\n/)
    .filter((l) => l && !l.trim().startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

mkdirSync("../capturas", { recursive: true });

const FICHAS = [
  ["paulo", "paulo-millanez-muff0t4z"],
  ["maximo", "maximo-millanez-mufo7qqb"]
];

/* `zoom` = cuanto se achica la ventana de recorte (1 = la foto entera, 1.4 = casi la mitad).
   `desdeArriba` = por donde arranca la ventana en vertical: 0 pegado al techo, 1 pegado al piso.
   Para retratos de personas el sesgo va arriba, porque la cara esta en la parte de arriba del cuadro. */
const REGLAS = [
  { nombre: "actual", zoom: 1, desdeArriba: 0 },
  { nombre: "1.15-arriba", zoom: 1.15, desdeArriba: 0.1 },
  { nombre: "1.25-techo", zoom: 1.25, desdeArriba: 0 },
  { nombre: "1.35-techo", zoom: 1.35, desdeArriba: 0 }
];

for (const [etiqueta, slug] of FICHAS) {
  const consulta = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/professors?slug=eq.${slug}&select=photo_url`,
    {
      headers: {
        apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`
      }
    }
  );
  const [fila] = await consulta.json();
  if (!fila?.photo_url) {
    console.log(`${etiqueta}: sin foto`);
    continue;
  }

  const respuesta = await fetch(fila.photo_url, { signal: AbortSignal.timeout(30000) });
  const original = Buffer.from(await respuesta.arrayBuffer());
  const base = sharp(original).rotate();
  const meta = await base.metadata();
  console.log(`${etiqueta}: original ${meta.width}x${meta.height}`);

  for (const regla of REGLAS) {
    /* La ventana se calcula sobre la foto ORIGINAL y despues se escala al panel. Calcularla asi, y no
       recortando despues de escalar, evita el error que tuvo la primera version de esta prueba:
       recortaba desde el borde izquierdo en vez de centrar, y corria la cara al costado. */
    let alto = Math.round(meta.height / regla.zoom);
    let ancho = Math.round(alto * ASPECTO);
    if (ancho > meta.width) {
      ancho = meta.width;
      alto = Math.round(ancho / ASPECTO);
    }
    const izquierda = Math.round((meta.width - ancho) / 2);
    const arriba = Math.round((meta.height - alto) * regla.desdeArriba);

    const recorte = await sharp(original)
      .rotate()
      .extract({ left: izquierda, top: arriba, width: ancho, height: alto })
      .resize(ANCHO, ALTO, { fit: "cover" })
      .jpeg({ quality: 88 })
      .toBuffer();

    writeFileSync(`../capturas/encuadre-${etiqueta}-${regla.nombre}.jpg`, recorte);
  }
}

console.log("\nlisto: capturas/encuadre-<ficha>-<regla>.jpg");
