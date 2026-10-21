/**
 * PIEZAS CON FOTO HIPERREALISTA (21/10/2026).
 *
 * La foto la genera un modelo de imagen: escenas de fútbol amateur, sin marcas y con el tercio
 * inferior en sombra. Acá se compone: foto a sangre, degradé para que el texto se lea, logo,
 * sticker con el dato y titular grande.
 *
 * Regla que se mantiene de las versiones anteriores: nada de datos inventados. El sticker dice una
 * condición del producto (GRATIS, SIN COMISIÓN), no un precio de una cancha que no existe.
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
  for (const bloque of String(texto).split("\n")) {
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

  const foto = incrustar(datos.fondo);
  const logo = incrustar(datos.logo);

  const titularTamano = historia ? 92 : 84;
  const lineas = envolver(datos.titular, Math.floor((ancho - margen * 2) / (titularTamano * 0.56))).slice(0, 3);
  const interlineado = titularTamano * 1.02;

  /* ZONA SEGURA: Instagram puede publicar en 1:1 aunque subas 4:5, y recorta el centro. Todo lo
     que no puede perderse —logo, titular, llamado, firma— vive dentro de los 1080x1080 centrales. */
  const banda = (alto - 1080) / 2;
  const baseCta = alto - banda - 150;
  const ultimaLinea = baseCta - 52;
  const primeraLinea = ultimaLinea - (lineas.length - 1) * interlineado;
  /* El titular tiene altura de mayuscula grande: con menos de 90 px de aire, el kicker se le pega
     y se lee como una sola linea corrida. */
  const yKicker = primeraLinea - 100;
  const ySticker = yKicker - 116;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${escapar(datos.titular.replace(/\n/g, " "))}">
  <defs>
    <linearGradient id="velo" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0.42"/>
      <stop offset="0.30" stop-color="#000" stop-opacity="0"/>
      <stop offset="0.52" stop-color="#000" stop-opacity="0.22"/>
      <stop offset="0.72" stop-color="#000" stop-opacity="0.72"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.95"/>
    </linearGradient>
  </defs>

  <image href="${foto}" x="0" y="0" width="${ancho}" height="${alto}" preserveAspectRatio="xMidYMid slice"/>
  <rect width="${ancho}" height="${alto}" fill="url(#velo)"/>

  <image href="${logo}" x="${margen}" y="${banda + 36}" width="${historia ? 130 : 112}" height="${historia ? 130 : 112}"/>

  ${datos.sticker
    ? `<g transform="translate(${margen + 6} ${ySticker}) rotate(-3.5)">
         <rect width="${Math.min(600, datos.sticker.length * 30 + 56)}" height="72" rx="10" fill="#ffd23f"/>
         <text x="28" y="49" fill="#101010" font-family="${FUENTE}" font-size="33" font-weight="900" letter-spacing="0.5">${escapar(datos.sticker)}</text>
       </g>`
    : ""}

  <text x="${margen}" y="${yKicker}" fill="#ffd23f" font-family="${FUENTE}" font-size="27" font-weight="900" letter-spacing="3.4">${escapar(datos.kicker)}</text>

  ${lineas
    .map(
      (linea, i) =>
        `<text x="${margen}" y="${primeraLinea + i * interlineado}" fill="#ffffff" font-family="${FUENTE}" font-size="${titularTamano}" font-weight="900" letter-spacing="-1.6">${escapar(linea)}</text>`
    )
    .join("\n")}

  <g>
    <rect x="${margen}" y="${baseCta}" width="${ancho - margen * 2}" height="88" rx="44" fill="#ffd23f"/>
    <text x="${ancho / 2}" y="${baseCta + 57}" fill="#101010" font-family="${FUENTE}" font-size="30" font-weight="900" text-anchor="middle">${escapar(datos.cta)}</text>
  </g>

  <text x="${margen}" y="${alto - banda - 34}" fill="#ffffff" opacity="0.8" font-family="'Segoe UI',system-ui,sans-serif" font-size="24" font-weight="600">fulbitoarena.com.ar · @fulbitoarena</text>
</svg>`;
}
