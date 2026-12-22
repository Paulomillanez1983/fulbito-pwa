#!/usr/bin/env node
/**
 * PUBLICAR (21/10/2026)
 *
 *   node scripts/social/publicar.mjs                    → prepara la pieza de hoy
 *   node scripts/social/publicar.mjs --fecha 2026-10-24
 *
 * Deja listo para subir: el PNG, el texto y un manifiesto con el estado. No sube nada solo: la subida
 * va por el navegador o por la API cuando esté aprobada.
 *
 * REGLA DURA: una pieza sin logo, sin titular, sin llamado y sin la dirección del sitio NO SALE.
 * Se valida leyendo el SVG antes de convertir. Si falta cualquiera de los cuatro, el proceso corta
 * con error y no genera PNG. Esto existe porque el pedido fue explícito: nunca una imagen sola.
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { revisarPieza } from "./lenguaje.mjs";
import { slugDePieza } from "./slug.mjs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const salida = join(carpeta, "publicar");

const args = process.argv.slice(2);
const valor = (clave, porDefecto = null) => {
  const i = args.indexOf(`--${clave}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

const hoy = new Date();
const fecha =
  valor("fecha") ??
  `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;

const calendario = JSON.parse(readFileSync(join(carpeta, "calendario.json"), "utf8"));
const piezas = calendario.dias?.[fecha];

if (!piezas?.length) {
  console.error(`No hay pieza programada para ${fecha}. Generá una con: npm run contenido -- --desde ${fecha} --cantidad 1`);
  process.exit(1);
}

const pieza = piezas[0];

/* Barrera de lenguaje: si quedó una palabra que Meta asocia a juegos de azar, no se publica. */
const riesgos = revisarPieza(pieza);
if (riesgos.length) {
  console.error(`PIEZA RECHAZADA por lenguaje de riesgo: ${riesgos.join(", ")}`);
  process.exit(1);
}
const rutaSvg = join(raiz, pieza.archivo);

if (!existsSync(rutaSvg)) {
  console.error(`Falta el archivo ${pieza.archivo}`);
  process.exit(1);
}

const svg = readFileSync(rutaSvg, "utf8");

/**
 * Las cuatro marcas que tiene que tener toda pieza. Si falta una, no se publica.
 * El logo se detecta como imagen embebida (el PNG del logo va en base64 dentro del SVG).
 */
const controles = [
  { nombre: "logo", ok: /<image[^>]+href="data:image\/png;base64,/.test(svg) },
  { nombre: "titular", ok: (svg.match(/<text/g) ?? []).length >= 3 },
  { nombre: "llamado", ok: /font-size="3[0-9]"/.test(svg) },
  { nombre: "sitio", ok: svg.includes("fulbitoarena.com.ar") }
];

const faltantes = controles.filter((c) => !c.ok).map((c) => c.nombre);

if (faltantes.length) {
  console.error(`PIEZA RECHAZADA: falta ${faltantes.join(", ")}. No se publica una imagen sin marca ni texto.`);
  process.exit(1);
}

const caption = pieza.pie ?? "";
if (!caption || caption.includes("undefined")) {
  console.error("PIEZA RECHAZADA: el texto tiene un enlace roto.");
  process.exit(1);
}

/* El enlace ya no va en el texto: va en el primer comentario. Si se publica a mano, acá está lo que
   hay que pegar en el comentario. */
const comentario = pieza.comentario ?? (pieza.enlace ? `${pieza.cta}: ${pieza.enlace}` : "");

mkdirSync(salida, { recursive: true });

/* Nombre con identidad (27/10/2026): dos piezas del mismo pilar y ángulo el mismo día ya no comparten
   archivo. Ver `slug.mjs`; los nombres viejos se siguen leyendo. */
const nombreBase = slugDePieza({ ...pieza, fecha });
/* La historia va en 9:16; el resto del feed, en 4:5. Antes todo se estiraba a 1350. */
const esHistoria = (pieza.formatoPublicacion ?? pieza.formato) === "historia";
const ALTO_SALIDA = esHistoria ? 1920 : 1350;
const rutaPng = join(salida, `${nombreBase}.png`);
const rutaTexto = join(salida, `${nombreBase}.txt`);
const rutaComentario = join(salida, `${nombreBase}.comentario.txt`);

await sharp(rutaSvg, { density: 144 }).resize(1080, ALTO_SALIDA, { fit: "cover" }).png({ compressionLevel: 9 }).toFile(rutaPng);

/* Slides 2 y 3: foto limpia, sin texto, para que la publicación se pueda deslizar. Si el archivo no
   está, se publica con una sola imagen: el carrusel es una mejora, no un requisito. */
const slidesExtra = [];
for (const numero of [2, 3, 4]) {
  const rutaExtraSvg = rutaSvg.replace(/\.svg$/, `-${numero}.svg`);
  if (!existsSync(rutaExtraSvg)) continue;
  const destino = join(salida, `${nombreBase}-${numero}.png`);
  await sharp(rutaExtraSvg, { density: 144 }).resize(1080, ALTO_SALIDA, { fit: "cover" }).png({ compressionLevel: 9 }).toFile(destino);
  slidesExtra.push(`${nombreBase}-${numero}.png`);
}

/* PORTADA PROPIA DE FACEBOOK (25/10/2026).
   Facebook publica una sola imagen y no puede llevar el carrusel, así que hasta hoy usaba la primera
   lámina de Instagram: la misma foto en las dos redes. El generador ahora escribe una segunda portada
   con la foto que le tocó a Facebook. Si el archivo no existe —piezas generadas antes de este
   cambio—, Facebook se queda con la portada de siempre y no se rompe nada. */
const rutaFbSvg = rutaSvg.replace(/\.svg$/, "-fb.svg");
const rutaFbPng = join(salida, `${nombreBase}-fb.png`);
let pngFacebook = null;
if (existsSync(rutaFbSvg)) {
  try {
    pngFacebook = `${nombreBase}-fb.png`;
    await sharp(rutaFbSvg, { density: 144 })
      .resize(1080, ALTO_SALIDA, { fit: "cover" })
      .png({ compressionLevel: 9 })
      .toFile(join(salida, pngFacebook));
    console.log(`Portada de Facebook con foto propia: ${pngFacebook}`);
  } catch (error) {
    /* Si esta portada falla, la publicación de Instagram no puede caerse con ella: Facebook usa la
       de siempre y la pieza sale igual. */
    pngFacebook = null;
    console.error(`Sin portada propia de Facebook (${String(error.message).slice(0, 120)}). Usa la de Instagram.`);
  }
} else if (existsSync(rutaFbPng)) {
  /* LA PORTADA YA ESTABA ARMADA (22/12/2026). El `-fb.svg` se descarta a propósito después de
     rasterizarlo (paso "Descartar las imágenes generadas" del workflow), así que en una corrida
     posterior el SVG no está pero el PNG sí. Antes esto ponía `pngFacebook: null` y Facebook perdía
     su foto propia: pasó el 22/12 cuando el cron de GitHub, que llega tarde, volvió a correr
     `publicar.mjs` sobre una fecha ya generada. Si el PNG de esta pieza existe, se sigue usando. */
  pngFacebook = `${nombreBase}-fb.png`;
  console.log(`Portada de Facebook ya armada: ${pngFacebook}`);
}

writeFileSync(rutaTexto, caption, "utf8");
if (comentario) writeFileSync(rutaComentario, comentario, "utf8");

const manifiesto = existsSync(join(salida, "manifiesto.json"))
  ? JSON.parse(readFileSync(join(salida, "manifiesto.json"), "utf8"))
  : { piezas: [] };

manifiesto.piezas = manifiesto.piezas.filter((p) => p.fecha !== fecha);
manifiesto.piezas.push({
  fecha,
  hora: pieza.hora,
  pilar: pieza.pilar,
  titular: pieza.titular,
  png: `contenido/publicar/${nombreBase}.png`,
  pngFacebook: pngFacebook ? `contenido/publicar/${pngFacebook}` : null,
  texto: `contenido/publicar/${nombreBase}.txt`,
  comentario: comentario ? `contenido/publicar/${nombreBase}.comentario.txt` : null,
  estado: "lista para subir",
  controles: controles.map((c) => `${c.nombre}:${c.ok ? "ok" : "falta"}`)
});
writeFileSync(join(salida, "manifiesto.json"), JSON.stringify(manifiesto, null, 2), "utf8");

const { width, height } = await sharp(rutaPng).metadata();
const { size } = statSync(rutaPng);
console.log(`Pieza verificada: logo, titular, llamado y sitio presentes.`);
console.log(`${nombreBase}.png · ${width}x${height} · ${Math.round(size / 1024)} KB`);
console.log(`Texto: ${nombreBase}.txt`);
console.log(`Horario previsto: ${pieza.hora} (${pieza.ventana})`);
