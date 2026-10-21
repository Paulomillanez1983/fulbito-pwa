/**
 * PIEZAS CON FOTO HIPERREALISTA — TRES DISPOSICIONES (21/10/2026).
 *
 * La foto la genera un modelo de imagen: escenas de fútbol amateur, sin marcas y con el tercio
 * inferior en sombra. Acá se compone: foto a sangre, degradé para que el texto se lea, logo, sticker
 * y titular.
 *
 * TRES DISPOSICIONES, porque el mismo formato todos los días aburre:
 *   "abajo"  — titular al pie, el clásico. La foto manda.
 *   "arriba" — titular arriba, el sticker abajo. Cambia el ritmo de lectura.
 *   "bloque" — banda sólida al pie con el texto adentro. Más editorial, más contraste.
 *
 * ZONA SEGURA: Instagram puede publicar 1:1 aunque subas 4:5, así que logo, titular, llamado y firma
 * viven dentro de los 1080x1080 centrales.
 */

import { readFileSync } from "node:fs";
import { extname } from "node:path";

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const FUENTE = "'Arial Black','Segoe UI',system-ui,sans-serif";

const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function incrustar(ruta) {
  const tipo = MIME[extname(ruta).toLowerCase()] ?? "image/jpeg";
  return `data:${tipo};base64,${readFileSync(ruta).toString("base64")}`;
}

function envolver(texto, maximo) {
  const lineas = [];
  /* Accepta saltos reales y también la secuencia literal \n que llega por consola. */
  for (const bloque of String(texto).replace(/\\n/g, "\n").split("\n")) {
    let actual = "";
    for (const palabra of bloque.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (prueba.length > maximo && actual) {
        lineas.push(actual);
        actual = palabra;
      } else {
        actual = prueba;
      }
    }
    if (actual) lineas.push(actual);
  }
  return lineas;
}

export function dibujarFoto(datos) {
  const historia = datos.formato === "historia";
  const ancho = 1080;
  const alto = historia ? 1920 : 1350;
  const margen = 64;
  const layout = datos.layout ?? "abajo";
  /* Modos para video: "soloFoto" deja la imagen limpia; "soloTexto" deja el texto con transparencia
     para superponerlo animado con ffmpeg. */
  const modo = datos.modo ?? "completo";
  const conFoto = modo !== "soloTexto";
  const conTexto = modo !== "soloFoto";

  const foto = incrustar(datos.fondo);
  const logo = incrustar(datos.logo);

  const titularTamano = historia ? 92 : 84;
  const lineas = envolver(datos.titular, Math.floor((ancho - margen * 2) / (titularTamano * 0.56))).slice(0, 3);
  const interlineado = titularTamano * 1.02;

  const banda = (alto - 1080) / 2;
  const baseCta = alto - banda - 150;

  /* Posiciones según disposición. */
  let primeraLinea;
  let yKicker;
  let ySticker;
  let bloqueFondo = "";

  if (layout === "arriba") {
    /* Debajo del logo: si no, el kicker queda tapado por la marca. */
    primeraLinea = banda + 336;
    yKicker = primeraLinea - 104;
    ySticker = baseCta - 190;
  } else if (layout === "bloque") {
    const altoBloque = 470;
    const inicio = alto - banda - altoBloque - 96;
    primeraLinea = inicio + 168;
    yKicker = primeraLinea - 100;
    ySticker = inicio - 96;
    bloqueFondo = `<rect x="0" y="${inicio}" width="${ancho}" height="${altoBloque}"
      fill="#06110c" opacity="0.93"/>
      <rect x="${margen}" y="${inicio + 22}" width="${ancho - margen * 2}" height="5" rx="2.5" fill="#ffd23f"/>`;
  } else {
    const ultimaLinea = baseCta - 52;
    primeraLinea = ultimaLinea - (lineas.length - 1) * interlineado;
    yKicker = primeraLinea - 100;
    ySticker = yKicker - 116;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${escapar(datos.titular.replace(/\n/g, " "))}">
  <defs>
    <linearGradient id="velo" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="${layout === "arriba" ? 0.72 : 0.42}"/>
      <stop offset="0.28" stop-color="#000" stop-opacity="${layout === "arriba" ? 0.35 : 0}"/>
      <stop offset="0.55" stop-color="#000" stop-opacity="0.2"/>
      <stop offset="0.78" stop-color="#000" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.92"/>
    </linearGradient>
  </defs>

  ${conFoto ? `<image href="${foto}" x="0" y="0" width="${ancho}" height="${alto}" preserveAspectRatio="xMidYMid slice"/>
  <rect width="${ancho}" height="${alto}" fill="url(#velo)"/>` : ""}
  ${bloqueFondo}

  ${conTexto ? `<image href="${logo}" x="${margen}" y="${banda + 36}" width="${historia ? 130 : 112}" height="${historia ? 130 : 112}"/>` : ""}

  ${conTexto && datos.sticker
    ? `<g transform="translate(${margen + 6} ${ySticker}) rotate(-3.5)">
         <rect width="${Math.min(600, datos.sticker.length * 30 + 56)}" height="72" rx="10" fill="#ffd23f"/>
         <text x="28" y="49" fill="#101010" font-family="${FUENTE}" font-size="33" font-weight="900" letter-spacing="0.5">${escapar(datos.sticker)}</text>
       </g>`
    : ""}

  ${conTexto ? `<text x="${margen}" y="${yKicker}" fill="#ffd23f" font-family="${FUENTE}" font-size="27" font-weight="900" letter-spacing="3.4">${escapar(datos.kicker)}</text>` : ""}

  ${conTexto ? lineas
    .map(
      (linea, i) =>
        `<text x="${margen}" y="${primeraLinea + i * interlineado}" fill="#ffffff" font-family="${FUENTE}" font-size="${titularTamano}" font-weight="900" letter-spacing="-1.6">${escapar(linea)}</text>`
    )
    .join("\n") : ""}

  ${conTexto ? `<g>
    <rect x="${margen}" y="${baseCta}" width="${ancho - margen * 2}" height="88" rx="44" fill="#ffd23f"/>
    <text x="${ancho / 2}" y="${baseCta + 57}" fill="#101010" font-family="${FUENTE}" font-size="30" font-weight="900" text-anchor="middle">${escapar(datos.cta)}</text>
  </g>` : ""}

  ${conTexto ? `<text x="${margen}" y="${alto - banda - 34}" fill="#ffffff" opacity="0.8" font-family="'Segoe UI',system-ui,sans-serif" font-size="24" font-weight="600">fulbitoarena.com.ar · @fulbitoarena</text>` : ""}
</svg>`;
}
