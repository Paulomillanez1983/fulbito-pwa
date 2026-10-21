#!/usr/bin/env node
/**
 * REEL CON MOVIMIENTO PROPIO (21/10/2026)
 *
 *   node scripts/social/video.mjs --foto public/assets/ia/mujeres-festejo.jpg --titular "..." ...
 *
 * Genera un video vertical de 7 segundos a partir de la misma pieza: la foto se desplaza con un zoom
 * lento y el texto entra después, para que la lectura no compita con el movimiento.
 *
 * POR QUÉ ASÍ
 *
 * La API de Instagram no permite agregar música ni efectos desde afuera: el audio tiene que estar
 * dentro del archivo. Por eso el video se compone acá con ffmpeg —capa de foto + capa de texto con
 * transparencia— y se sube como Reel. La música se agrega con `--audio` si hay un archivo con
 * derechos de uso.
 *
 * Capas:
 *   1. foto recortada 1080x1350, con zoompan (acercamiento lento).
 *   2. texto con alfa, que entra a los 0,4 s deslizándose unos píxeles hacia arriba.
 *   3. audio opcional, recortado a la duración del video.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { dibujarFoto } from "./foto.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const salida = join(raiz, "contenido", "reels");
mkdirSync(salida, { recursive: true });

const args = process.argv.slice(2);
const valor = (clave, porDefecto = null) => {
  const i = args.indexOf(`--${clave}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

const duracion = Number(valor("duracion", "7"));
const fondo = valor("foto", join(raiz, "public", "assets", "ia", "mujeres-festejo.jpg"));
const audio = valor("audio", null);
const nombre = valor("salida", `reel-${Date.now()}`);

const datos = {
  fondo,
  logo: join(raiz, "public", "assets", "logo-fulbito-transparente.png"),
  kicker: valor("kicker", "PARA EL QUE ORGANIZA"),
  /* Los `\\n` que llegan por consola son literales: se convierten en saltos reales. */
  titular: (valor("titular", "Cargá los equipos\\ny el fixture sale solo") ?? "").replace(/\\\\n/g, "\n"),
  sticker: valor("sticker", "GRATIS"),
  cta: valor("cta", "Publicá tu torneo"),
  layout: valor("layout", "abajo"),
  /* Instagram pide 9:16 para Reels. */
  formato: "historia"
};

const capaFoto = join(salida, `${nombre}-foto.png`);
const capaTexto = join(salida, `${nombre}-texto.png`);
const video = join(salida, `${nombre}.mp4`);

/* Capa 1: solo foto. Capa 2: solo texto, con transparencia. */
await sharp(Buffer.from(dibujarFoto({ ...datos, modo: "soloFoto" })), { density: 144 })
  .resize(1080, 1920, { fit: "cover" })
  .png()
  .toFile(capaFoto);

await sharp(Buffer.from(dibujarFoto({ ...datos, modo: "soloTexto" })), { density: 144 })
  .resize(1080, 1920, { fit: "cover" })
  .png()
  .toFile(capaTexto);

const filtros = [
  /* Zoom lento: 1.0 a 1.12 en toda la duración, sin saltos. */
  `[0:v]scale=1350:-1,zoompan=z='min(zoom+0.00045,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${duracion * 30}:s=1080x1920:fps=30[base]`,
  /* El texto entra a los 0,4 s y sube 24 px mientras aparece. */
  `[1:v]format=rgba,fade=in:st=0.4:d=0.9:alpha=1[texto]`,
  `[base][texto]overlay=x=0:y='if(lt(t,0.4),24,0)':enable='gte(t,0.4)'[v]`
].join(";");

const comando = [
  "-y",
  "-loop", "1", "-i", capaFoto,
  "-loop", "1", "-i", capaTexto,
  ...(audio && existsSync(audio) ? ["-i", audio] : []),
  "-filter_complex", filtros,
  "-map", "[v]",
  ...(audio && existsSync(audio) ? ["-map", "2:a", "-c:a", "aac", "-b:a", "128k", "-shortest"] : []),
  "-t", String(duracion),
  "-r", "30",
  "-c:v", "libx264",
  "-pix_fmt", "yuv420p",
  "-profile:v", "high",
  "-movflags", "+faststart",
  video
];

execFileSync("ffmpeg", comando, { stdio: "pipe" });

writeFileSync(
  join(salida, `${nombre}.json`),
  JSON.stringify({ video: `contenido/reels/${nombre}.mp4`, duracion, audio: audio ?? null, datos }, null, 2),
  "utf8"
);

console.log(`ok · contenido/reels/${nombre}.mp4 (${duracion}s${audio && existsSync(audio) ? " con audio" : " sin audio"})`);
