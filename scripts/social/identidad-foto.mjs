#!/usr/bin/env node
/**
 * IDENTIDAD CON FOTO REAL (21/10/2026).
 *
 * Las versiones anteriores eran vectores planos: correctas, pero frías. Acá la base es una fotografía
 * hiperrealista generada y el texto se compone encima, igual que en las publicaciones. El logo no se
 * rediseña: se apoya sobre la foto.
 */

import sharp from "sharp";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const salida = join(raiz, "contenido", "identidad");
mkdirSync(salida, { recursive: true });

const logoBase64 = readFileSync(join(raiz, "public", "assets", "logo-fulbito-transparente.png")).toString("base64");
const fotoPortada = join(raiz, "..", "media-output", "img-mviig7h5-c834bdc9.png");
const fotoPerfil = join(raiz, "..", "media-output", "img-mviiidnu-13975ef4.png");

const AMARILLO = "#ffd23f";
const BLANCO = "#ffffff";

/* PORTADA: foto a sangre, velo a la izquierda para que el texto se lea, logo a la derecha. */
const overlayPortada = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1640" height="856">
  <defs>
    <linearGradient id="velo" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#04150f" stop-opacity="0.94"/>
      <stop offset="0.55" stop-color="#04150f" stop-opacity="0.72"/>
      <stop offset="1" stop-color="#04150f" stop-opacity="0.15"/>
    </linearGradient>
    <linearGradient id="abajo" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.55" stop-color="#04150f" stop-opacity="0"/>
      <stop offset="1" stop-color="#04150f" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="1640" height="856" fill="url(#velo)"/>
  <rect width="1640" height="856" fill="url(#abajo)"/>
  <text x="92" y="288" fill="${AMARILLO}" font-family="Arial" font-size="26" font-weight="900" letter-spacing="4">FÚTBOL AMATEUR, ORDENADO</text>
  <text x="92" y="396" fill="${BLANCO}" font-family="Arial" font-size="86" font-weight="900" letter-spacing="-1">DEL FIXTURE</text>
  <text x="92" y="486" fill="${BLANCO}" font-family="Arial" font-size="86" font-weight="900" letter-spacing="-1">AL TURNO</text>
  <text x="92" y="576" fill="${BLANCO}" font-family="Arial" font-size="86" font-weight="900" letter-spacing="-1">DEL SÁBADO</text>
  <rect x="92" y="612" width="200" height="7" fill="${AMARILLO}"/>
  <text x="92" y="676" fill="${BLANCO}" fill-opacity="0.9" font-family="Arial" font-size="28">Torneos · Equipos · Transmisión · Canchas</text>
  <text x="92" y="722" fill="${AMARILLO}" font-family="Arial" font-size="30" font-weight="900">fulbitoarena.com.ar</text>
  <image href="data:image/png;base64,${logoBase64}" x="1180" y="250" width="330" height="330"/>
</svg>`);

/* PERFIL: la foto del balón, con el logo apoyado abajo al centro. */
const overlayPerfil = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080">
  <defs>
    <linearGradient id="pie" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.45" stop-color="#04150f" stop-opacity="0"/>
      <stop offset="1" stop-color="#04150f" stop-opacity="0.86"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1080" fill="url(#pie)"/>
  <image href="data:image/png;base64,${logoBase64}" x="395" y="96" width="290" height="290"/>
</svg>`);

const portada = await sharp(fotoPortada)
  .resize(1640, 856, { fit: "cover", position: "centre" })
  .composite([{ input: overlayPortada }])
  .jpeg({ quality: 90 })
  .toFile(join(salida, "portada-foto.jpg"));

const perfil = await sharp(fotoPerfil)
  .resize(1080, 1080, { fit: "cover" })
  .composite([{ input: overlayPerfil }])
  .jpeg({ quality: 90 })
  .toFile(join(salida, "perfil-foto.jpg"));

console.log(`portada-foto.jpg  ${portada.width}x${portada.height}  ${Math.round(portada.size / 1024)} KB`);
console.log(`perfil-foto.jpg   ${perfil.width}x${perfil.height}  ${Math.round(perfil.size / 1024)} KB`);
