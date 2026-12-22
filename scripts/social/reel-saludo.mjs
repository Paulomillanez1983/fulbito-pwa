#!/usr/bin/env node
/**
 * REEL DE SALUDO (22/12/2026) · Feliz Navidad · Feliz Año Nuevo
 *
 *   node scripts/social/reel-saludo.mjs --titulo "Feliz Navidad" \
 *     --bajada "Que tengas una linda Navidad, con fútbol y con amigos." \
 *     --foto public/assets/ia/x.jpg --formato vertical --salida reel-2026-12-25-... \
 *     [--voz voz.mp3] [--audio pista.m4a --audio-inicio 10] [--kicker "DE PARTE DE FULBITO ARENA"]
 *
 * QUÉ ES. El video de los dos saludos del año: foto de cancha de noche, tipografía grande, la voz
 * argentina (Edge TTS, `voz.mjs`) y música. Vertical 1080x1920 para Reels/Shorts o 16:9 1920x1080
 * para el video largo de YouTube (`--formato tv`).
 *
 * POR QUÉ EXISTE. La pieza del día usa el motor de siempre (foto + titular + cierre) y este saludo se
 * pide aparte: el 25/12 y el 1/1 a las 00:00, con el calendario de `especiales.mjs`.
 *
 * CÓMO. Cuadro a cuadro (30 fps): la foto se recorta con un zoom lento, encima se compone el texto
 * (SVG) y al final el cierre con el sitio. La voz y la música se mezclan con ffmpeg.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

sharp.cache(false);
sharp.concurrency(1);

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const salidaReels = join(raiz, "contenido", "reels");
const cuadros = join(salidaReels, "_cuadros_saludo");
mkdirSync(salidaReels, { recursive: true });

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const TITULO = valor("titulo", "Feliz Navidad");
const BAJADA = valor("bajada", "");
const KICKER = valor("kicker", "DE PARTE DE FULBITO ARENA");
const FOTO = valor("foto", join(raiz, "public", "assets", "ia", "arco-atardecer.jpg"));
const FORMATO = valor("formato", "vertical") === "tv" ? "tv" : "vertical";
const NOMBRE = valor("salida", `reel-saludo-${Date.now()}`);
const VOZ = valor("voz", null);
const audio = valor("audio", null);
const audioInicio = Math.max(0, Number(valor("audio-inicio", "0")) || 0);

const ANCHO = FORMATO === "tv" ? 1920 : 1080;
const ALTO = FORMATO === "tv" ? 1080 : 1920;
const FPS = 30;
const FUENTE = "'Segoe UI',system-ui,-apple-system,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

const escapar = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const hayVoz = Boolean(VOZ && existsSync(VOZ));
let duracionVoz = 0;
if (hayVoz) {
  try {
    duracionVoz = Number(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", VOZ]).toString().trim()
    );
  } catch {
    duracionVoz = 0;
  }
}
const DURACION = Math.max(9.5, Math.ceil((duracionVoz + 3.2) * 10) / 10);
const TOTAL = Math.round(DURACION * FPS);
const CIERRE = DURACION - 3.0;

const suave = (t, desde, cuanto = 0.35) => Math.max(0, Math.min(1, (t - desde) / cuanto));
const easeOut = (x) => 1 - Math.pow(1 - x, 3);

function envolver(texto, maximo) {
  const palabras = String(texto).split(/\s+/);
  const lineas = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (prueba.length > maximo && actual) {
      lineas.push(actual);
      actual = p;
    } else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/* ===== la foto de fondo, una sola vez, un poco más grande para poder hacer zoom ===== */
if (!existsSync(FOTO)) {
  console.error(`reel-saludo: no existe la foto ${FOTO}`);
  process.exit(2);
}
const GRANDE = 1.1;
const fondoGrande = await sharp(readFileSync(FOTO))
  .resize(Math.round(ANCHO * GRANDE), Math.round(ALTO * GRANDE), { fit: "cover" })
  .jpeg({ quality: 88 })
  .toBuffer();
const fondoMeta = await sharp(fondoGrande).metadata();

const palabraTitulo = String(TITULO).trim().split(/\s+/);
const tamTitulo = FORMATO === "tv" ? 150 : palabraTitulo.length > 2 ? 138 : 168;
const interlinea = tamTitulo * 1.02;
const tamBajada = FORMATO === "tv" ? 44 : 46;
const lineasBajada = BAJADA ? envolver(BAJADA, FORMATO === "tv" ? 52 : 34) : [];
const altoTitulo = palabraTitulo.length * interlinea;
const yCentro = FORMATO === "tv" ? ALTO * 0.42 : ALTO * 0.40;
const yTitulo = yCentro - altoTitulo / 2 + tamTitulo * 0.78;

function capa(t) {
  const apareceKicker = suave(t, 0.45, 0.4);
  const p = easeOut(suave(t, 0.7, 0.5));
  const apareceBajada = suave(t, 1.35, 0.45);
  const eCierre = suave(t, CIERRE + 0.2, 0.4);

  const titulo = palabraTitulo
    .map(
      (palabra, i) =>
        `<text x="${ANCHO / 2}" y="${(yTitulo + i * interlinea).toFixed(1)}" text-anchor="middle" font-family="${SERIF}" font-size="${tamTitulo}" font-weight="700" fill="#ffffff" opacity="${p.toFixed(3)}" transform="translate(${ANCHO / 2} ${yCentro}) scale(${(0.94 + 0.06 * p).toFixed(3)}) translate(${-ANCHO / 2} ${-yCentro})">${escapar(palabra)}</text>`
    )
    .join("");

  const bajada = lineasBajada
    .map(
      (linea, i) =>
        `<text x="${ANCHO / 2}" y="${(yTitulo + altoTitulo + 48 + i * (tamBajada + 12)).toFixed(1)}" text-anchor="middle" font-family="${FUENTE}" font-size="${tamBajada}" fill="#ffffff" fill-opacity="${(0.92 * apareceBajada).toFixed(3)}">${escapar(linea)}</text>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">
  <defs>
    <radialGradient id="sombra" cx="50%" cy="45%" r="75%">
      <stop offset="0" stop-color="#000000" stop-opacity="0.30"/>
      <stop offset="0.55" stop-color="#000000" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.86"/>
    </radialGradient>
  </defs>
  <rect width="${ANCHO}" height="${ALTO}" fill="url(#sombra)"/>
  <text x="${ANCHO / 2}" y="${(yCentro - altoTitulo / 2 - 52).toFixed(1)}" text-anchor="middle" font-family="${FUENTE}" font-size="30" font-weight="700" letter-spacing="7" fill="#ffd166" opacity="${apareceKicker.toFixed(3)}">${escapar(KICKER)}</text>
  ${titulo}
  ${bajada}
  <g opacity="${eCierre.toFixed(3)}">
    <rect x="0" y="${ALTO - 300}" width="${ANCHO}" height="300" fill="#0b141a" fill-opacity="0.72"/>
    <text x="${ANCHO / 2}" y="${ALTO - 178}" text-anchor="middle" font-family="${SERIF}" font-size="${FORMATO === "tv" ? 78 : 62}" fill="#ffffff">${escapar(TITULO)}</text>
    <rect x="${ANCHO / 2 - 240}" y="${ALTO - 132}" width="480" height="72" rx="36" fill="#ffffff"/>
    <text x="${ANCHO / 2}" y="${ALTO - 84}" text-anchor="middle" font-family="${FUENTE}" font-size="34" font-weight="700" fill="#0e1b16">fulbitoarena.com.ar</text>
  </g>
</svg>`;
}

if (existsSync(cuadros)) rmSync(cuadros, { recursive: true, force: true });
mkdirSync(cuadros, { recursive: true });

const gw = fondoMeta.width ?? Math.round(ANCHO * GRANDE);
const gh = fondoMeta.height ?? Math.round(ALTO * GRANDE);

for (let i = 0; i < TOTAL; i += 1) {
  const t = i / FPS;
  const z = 1 + 0.07 * (t / DURACION);
  const cw = Math.round(ANCHO / z);
  const ch = Math.round(ALTO / z);
  const recorte = {
    left: Math.max(0, Math.round((gw - cw) / 2)),
    top: Math.max(0, Math.round((gh - ch) / 2)),
    width: Math.min(cw, gw),
    height: Math.min(ch, gh)
  };
  const fondo = await sharp(fondoGrande).extract(recorte).resize(ANCHO, ALTO).toBuffer();
  const oscuro = suave(t, 0, 0.4) < 1 ? 1 - suave(t, 0, 0.4) : 0; /* arranca desde el negro */
  let cuadro = sharp(fondo).composite([{ input: Buffer.from(capa(t)), top: 0, left: 0 }]);
  if (oscuro > 0.02) {
    cuadro = cuadro.composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><rect width="${ANCHO}" height="${ALTO}" fill="#000000" fill-opacity="${oscuro.toFixed(3)}"/></svg>`) }]);
  }
  await cuadro.jpeg({ quality: 85 }).toFile(join(cuadros, `${String(i).padStart(4, "0")}.jpg`));
}

console.log(`Saludo: ${TITULO} · ${FORMATO} ${ANCHO}x${ALTO} · ${DURACION}s (${TOTAL} cuadros)${hayVoz ? ` · voz ${duracionVoz.toFixed(1)}s` : ""}`);

/* ===== audio: música + voz ===== */
const hayMusica = Boolean(audio && existsSync(audio));
const video = join(salidaReels, `${NOMBRE}.mp4`);
const videoArgs = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "high", "-crf", "20", "-movflags", "+faststart"];
const entradas = ["-y", "-framerate", String(FPS), "-i", join(cuadros, "%04d.jpg")];

if (hayMusica && hayVoz) {
  execFileSync(
    "ffmpeg",
    [
      ...entradas,
      ...(audioInicio > 0 ? ["-ss", String(audioInicio)] : []), "-i", audio,
      "-i", VOZ,
      "-filter_complex",
      `[1:a]volume=0.32,afade=t=in:st=0:d=0.5[m];[2:a]adelay=900|900,volume=1.0[v];[m][v]amix=inputs=2:normalize=0:duration=first,afade=t=out:st=${Math.max(0, DURACION - 0.9).toFixed(2)}:d=0.9[aout]`,
      "-map", "0:v", "-map", "[aout]",
      ...videoArgs, "-c:a", "aac", "-b:a", "160k", "-shortest", video
    ],
    { stdio: "pipe", timeout: 300000 }
  );
} else if (hayMusica || hayVoz) {
  execFileSync(
    "ffmpeg",
    [
      ...entradas,
      hayMusica ? [...(audioInicio > 0 ? ["-ss", String(audioInicio)] : []), "-i", audio] : ["-i", VOZ],
      ...videoArgs,
      "-af", `volume=-3dB,afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(0, DURACION - 0.8).toFixed(2)}:d=0.8`,
      "-c:a", "aac", "-b:a", "144k", "-shortest", video
    ],
    { stdio: "pipe", timeout: 300000 }
  );
} else {
  execFileSync("ffmpeg", [...entradas, ...videoArgs, video], { stdio: "pipe", timeout: 300000 });
}

rmSync(cuadros, { recursive: true, force: true });

writeFileSync(
  join(salidaReels, `${NOMBRE}.json`),
  JSON.stringify(
    {
      fecha: valor("fecha", null),
      estilo: "saludo",
      titulo: TITULO,
      formato: FORMATO,
      duracion: DURACION,
      fps: FPS,
      cuadros: TOTAL,
      conVoz: hayVoz,
      conMusica: hayMusica
    },
    null,
    1
  )
);
console.log(`Reel de saludo armado: ${NOMBRE}.mp4 (${DURACION}s)`);
