/**
 * PLACAS DE MARCA PARA CARRUSEL (21/10/2026).
 *
 * El carrusel necesita más de una imagen. La primera es la pieza con foto; las siguientes son placas
 * de marca, sin foto, que sostienen el argumento: una con el beneficio y otra con el llamado.
 *
 * Van sin foto a propósito: después de una imagen fuerte, una placa limpia baja el ruido y hace que
 * el texto se lea. Y se leen enteras incluso en miniatura.
 */

import { readFileSync } from "node:fs";
import { extname } from "node:path";

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };
const FUENTE = "'Arial Black','Segoe UI',system-ui,sans-serif";
const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const incrustar = (ruta) => `data:${MIME[extname(ruta).toLowerCase()] ?? "image/png"};base64,${readFileSync(ruta).toString("base64")}`;

function envolver(texto, maximo) {
  const lineas = [];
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

/**
 * @param {{ texto: string, etiqueta?: string, pie?: string, logo: string, acento?: string }} datos
 */
export function placaDeMarca(datos) {
  const ancho = 1080;
  const alto = 1350;
  const margen = 84;
  const acento = datos.acento ?? "#ffd23f";

  const tamano = 86;
  const lineas = envolver(datos.texto, Math.floor((ancho - margen * 2) / (tamano * 0.56))).slice(0, 5);
  const bloque = lineas.length * tamano * 1.04;
  const inicio = (alto - bloque) / 2 + tamano * 0.8;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">
  <defs>
    <linearGradient id="fondo" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#0e2a1b"/>
      <stop offset="1" stop-color="#06120c"/>
    </linearGradient>
  </defs>

  <rect width="${ancho}" height="${alto}" fill="url(#fondo)"/>
  <g opacity="0.07" stroke="${acento}" stroke-width="6" fill="none">
    <rect x="-120" y="760" width="${ancho + 240}" height="820" rx="8"/>
    <circle cx="${ancho / 2}" cy="1170" r="150"/>
  </g>

  <image href="${incrustar(datos.logo)}" x="${margen}" y="${margen}" width="104" height="104"/>

  ${datos.etiqueta
    ? `<text x="${margen}" y="${inicio - 96}" fill="${acento}" font-family="${FUENTE}" font-size="26" font-weight="900" letter-spacing="3.4">${escapar(datos.etiqueta)}</text>`
    : ""}

  ${lineas
    .map(
      (linea, i) =>
        `<text x="${margen}" y="${inicio + i * tamano * 1.04}" fill="#ffffff" font-family="${FUENTE}" font-size="${tamano}" font-weight="900" letter-spacing="-1.4">${escapar(linea)}</text>`
    )
    .join("\n")}

  ${datos.pie
    ? `<text x="${margen}" y="${alto - 150}" fill="#ffffff" opacity="0.78" font-family="'Segoe UI',system-ui,sans-serif" font-size="30" font-weight="600">${escapar(datos.pie)}</text>`
    : ""}

  <text x="${margen}" y="${alto - 84}" fill="${acento}" font-family="${FUENTE}" font-size="28" font-weight="900" letter-spacing="1">fulbitoarena.com.ar</text>
</svg>`;
}

/**
 * PLACA DE CITA (21/10/2026).
 *
 * La frase va grande, con comillas tipográficas, autor y contexto. La fuente chica al pie no es un
 * adorno: es lo que hace que la cita se pueda creer y repetir.
 */
export function placaCita(datos) {
  const ancho = 1080;
  const alto = 1350;
  const margen = 84;
  const acento = "#ffd23f";

  const tamano = 62;
  const lineas = envolver(datos.texto, Math.floor((ancho - margen * 2) / (tamano * 0.54))).slice(0, 6);
  const bloque = lineas.length * tamano * 1.22;
  const inicio = (alto - bloque) / 2 + 40;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">
  <defs>
    <linearGradient id="fondo" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#0f2a1c"/>
      <stop offset="1" stop-color="#050d09"/>
    </linearGradient>
  </defs>
  <rect width="${ancho}" height="${alto}" fill="url(#fondo)"/>

  <text x="${margen - 8}" y="${inicio - 120}" fill="${acento}" opacity="0.28" font-family="Georgia,serif" font-size="220" font-weight="700">“</text>

  ${lineas
    .map(
      (linea, i) =>
        `<text x="${margen}" y="${inicio + i * tamano * 1.22}" fill="#ffffff" font-family="Georgia,'Times New Roman',serif" font-size="${tamano}" font-weight="400" letter-spacing="-0.5">${escapar(linea)}</text>`
    )
    .join("\n")}

  <rect x="${margen}" y="${inicio + bloque + 42}" width="96" height="5" rx="2.5" fill="${acento}"/>

  <text x="${margen}" y="${inicio + bloque + 108}" fill="${acento}" font-family="${FUENTE}" font-size="34" font-weight="900">${escapar(datos.autor)}</text>
  <text x="${margen}" y="${inicio + bloque + 152}" fill="#ffffff" opacity="0.72" font-family="'Segoe UI',system-ui,sans-serif" font-size="26" font-weight="600">${escapar(datos.contexto ?? "")}</text>
  <text x="${margen}" y="${inicio + bloque + 190}" fill="#ffffff" opacity="0.45" font-family="'Segoe UI',system-ui,sans-serif" font-size="20">${escapar(datos.fuente ?? "")}</text>

  <image href="${incrustar(datos.logo)}" x="${ancho - margen - 76}" y="${alto - margen - 60}" width="76" height="76"/>
  <text x="${margen}" y="${alto - margen + 6}" fill="${acento}" font-family="${FUENTE}" font-size="26" font-weight="900">fulbitoarena.com.ar</text>
</svg>`;
}
