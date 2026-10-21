#!/usr/bin/env node
/**
 * ACTIVOS DE IDENTIDAD (21/10/2026).
 *
 * La marca ya existe: logo circular con la F y la pelota, verde profundo y amarillo. Lo que falta no
 * es una identidad nueva, es un sistema: foto de perfil legible en chico, portada que explique el
 * producto en un vistazo y portadas de historias destacadas con el mismo lenguaje.
 *
 * Nada de esto reinterpreta el logo: se lo usa tal cual, con aire alrededor.
 */

import sharp from "sharp";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const logo = readFileSync(join(raiz, "public", "assets", "logo-fulbito-transparente.png")).toString("base64");
const salida = join(raiz, "contenido", "identidad");
mkdirSync(salida, { recursive: true });

const VERDE = "#06231a";
const VERDE_2 = "#0b3a2a";
const AMARILLO = "#ffd23f";
const BLANCO = "#ffffff";

const defs = `
  <linearGradient id="fondo" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${VERDE_2}"/>
    <stop offset="1" stop-color="${VERDE}"/>
  </linearGradient>
  <radialGradient id="luz" cx="50%" cy="35%" r="60%">
    <stop offset="0" stop-color="#2f7a52" stop-opacity="0.45"/>
    <stop offset="1" stop-color="#06231a" stop-opacity="0"/>
  </radialGradient>`;

/* Cancha dibujada muy tenue: da textura sin competir con el logo. */
const cancha = (ancho, alto) => `
  <g stroke="${BLANCO}" stroke-opacity="0.07" fill="none" stroke-width="3">
    <rect x="60" y="60" width="${ancho - 120}" height="${alto - 120}"/>
    <line x1="${ancho / 2}" y1="60" x2="${ancho / 2}" y2="${alto - 60}"/>
    <circle cx="${ancho / 2}" cy="${alto / 2}" r="${Math.min(ancho, alto) * 0.14}"/>
  </g>`;

/* 1. FOTO DE PERFIL: el logo con aire, legible a 40 px. */
const avatar = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <defs>${defs}</defs>
  <rect width="1080" height="1080" fill="url(#fondo)"/>
  <rect width="1080" height="1080" fill="url(#luz)"/>
  ${cancha(1080, 1080)}
  <image href="data:image/png;base64,${logo}" x="215" y="215" width="650" height="650"/>
</svg>`;

/* 2. PORTADA DE FACEBOOK: 1640x856, texto a la izquierda y logo a la derecha. */
const portada = `<svg xmlns="http://www.w3.org/2000/svg" width="1640" height="856" viewBox="0 0 1640 856">
  <defs>${defs}</defs>
  <rect width="1640" height="856" fill="url(#fondo)"/>
  <rect width="1640" height="856" fill="url(#luz)"/>
  ${cancha(1640, 856)}
  <text x="96" y="300" fill="${AMARILLO}" font-family="'Arial Black',system-ui,sans-serif" font-size="30" font-weight="900" letter-spacing="4">FÚTBOL AMATEUR, ORDENADO</text>
  <text x="96" y="408" fill="${BLANCO}" font-family="Arial" font-size="88" font-weight="900" letter-spacing="-1">DEL FIXTURE</text>
  <text x="96" y="500" fill="${BLANCO}" font-family="Arial" font-size="88" font-weight="900" letter-spacing="-1">AL TURNO</text>
  <text x="96" y="592" fill="${BLANCO}" font-family="Arial" font-size="88" font-weight="900" letter-spacing="-1">DEL SÁBADO</text>
  <rect x="96" y="626" width="220" height="8" fill="${AMARILLO}"/>
  <text x="96" y="694" fill="${BLANCO}" fill-opacity="0.92" font-family="Arial" font-size="30">Torneos · Equipos · Transmisión · Canchas</text>
  <text x="96" y="752" fill="${AMARILLO}" font-family="Arial" font-size="32" font-weight="900">fulbitoarena.com.ar</text>
  <image href="data:image/png;base64,${logo}" x="1180" y="248" width="340" height="340"/>
</svg>`;

/* 3. PORTADAS DE DESTACADAS: 1080x1920, ícono simple y palabra. */
const destacada = (titulo, icono) => `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>${defs}</defs>
  <rect width="1080" height="1920" fill="url(#fondo)"/>
  <rect width="1080" height="1920" fill="url(#luz)"/>
  ${cancha(1080, 1920)}
  <text x="540" y="880" fill="${AMARILLO}" font-family="system-ui,sans-serif" font-size="160" text-anchor="middle">${icono}</text>
  <text x="540" y="1030" fill="${BLANCO}" font-family="'Arial Black',system-ui,sans-serif" font-size="62" font-weight="900" text-anchor="middle" letter-spacing="1">${titulo}</text>
  <image href="data:image/png;base64,${logo}" x="450" y="1130" width="180" height="180" opacity="0.9"/>
</svg>`;

const piezas = [
  ["avatar-1080.png", avatar, 1080, 1080],
  ["portada-1640x856.png", portada, 1640, 856],
  ["destacada-torneos.png", destacada("TORNEOS", "🏆"), 1080, 1920],
  ["destacada-canchas.png", destacada("CANCHAS", "📍"), 1080, 1920],
  ["destacada-equipos.png", destacada("EQUIPOS", "🛡"), 1080, 1920],
  ["destacada-tv.png", destacada("EN VIVO", "●"), 1080, 1920]
];

for (const [nombre, svg, ancho, alto] of piezas) {
  const destino = join(salida, nombre);
  writeFileSync(join(salida, nombre.replace(".png", ".svg")), svg, "utf8");
  const info = await sharp(Buffer.from(svg)).resize(ancho, alto).png({ compressionLevel: 9 }).toFile(destino);
  console.log(`${nombre.padEnd(28)} ${ancho}x${alto}  ${Math.round(info.size / 1024)} KB`);
}
