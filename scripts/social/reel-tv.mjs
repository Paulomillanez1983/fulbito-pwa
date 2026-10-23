#!/usr/bin/env node
/**
 * EL CORTE 16:9 PARA LA TELE (23/10/2026)
 *
 *   node scripts/social/reel-tv.mjs --foto public/assets/ia/x.jpg --titular "..." \
 *     --kicker "PARA EL CLUB" --beneficio "..." --sticker "GRATIS" --salida reel-tv-x \
 *     [--audio pista.m4a --audio-inicio 12] [--duracion 14]
 *
 * El vertical no se puede recortar a horizontal sin decapitar a la gente. Así que este es un corte
 * propio: foto a sangre, bloque de texto a la izquierda y marca abajo a la derecha, que es como se
 * lee un aviso en una pantalla de living.
 *
 * Es un archivo separado a propósito: el render vertical (reel.mjs) ya funciona y no se toca.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..", "..");

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const ANCHO = 1920;
const ALTO = 1080;
const FPS = 30;
const DURACION = Number(valor("duracion", "14"));
const TOTAL = Math.round(DURACION * FPS);
const MARGEN = 120;

const FOTO = valor("foto");
const TITULAR = valor("titular", "Fulbito Arena");
const KICKER = valor("kicker", "FULBITO ARENA");
const BENEFICIO = valor("beneficio", "");
const STICKER = valor("sticker", "");
const CTA = valor("cta", "");
const SALIDA = valor("salida", "reel-tv");
const AUDIO = valor("audio", null);
let AUDIO_INICIO = Math.max(0, Number(valor("audio-inicio", "0")) || 0);

const ACENTO = "#f5c542";
const FUENTE = "'Arial Black','Arial Bold',Arial,sans-serif";

if (!FOTO || !existsSync(FOTO)) {
  console.error("Falta --foto.");
  process.exit(1);
}

/* El logo se dibuja chico, abajo a la derecha: en una tele el logo grande no vende, estorba. */
const LOGO = join(raiz, "public", "assets", "logo-fulbito-transparente.png");
const SITIO = "fulbitoarena.com.ar";
/* Se lee una sola vez: convertir el logo a base64 en cada cuadro sería spawnear un proceso 420 veces. */
const LOGO_B64 = existsSync(LOGO) ? readFileSync(LOGO).toString("base64") : null;

const acotar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (v) => {
  const t = acotar(v);
  return t * t * (3 - 2 * t);
};
const ventana = (t, a, b) => acotar((t - a) / Math.max(0.001, b - a));
const escapar = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Corta el texto en líneas parejas, sin partir palabras. */
function envolver(texto, maximo) {
  const palabras = String(texto).replace(/\s+/g, " ").trim().split(" ");
  const lineas = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (prueba.length > maximo && actual) {
      lineas.push(actual);
      actual = p;
    } else {
      actual = prueba;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

const lineasTitular = envolver(TITULAR, 20).slice(0, 3);
const lineasBeneficio = envolver(BENEFICIO || CTA, 46).slice(0, 2);

function capaTexto(t) {
  const piezas = [];
  const entraK = suave(ventana(t, 0.15, 0.55));
  piezas.push(
    `<text x="${MARGEN}" y="330" fill="${ACENTO}" font-family="${FUENTE}" font-size="30" letter-spacing="7" opacity="${entraK}">${escapar(KICKER)}</text>`
  );

  const tam = lineasTitular.length > 2 ? 86 : 100;
  lineasTitular.forEach((linea, i) => {
    const aparece = suave(ventana(t, 0.35 + i * 0.12, 0.75 + i * 0.12));
    piezas.push(
      `<text x="${MARGEN}" y="${430 + i * tam * 1.12 + (1 - aparece) * 24}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" opacity="${aparece}">${escapar(linea)}</text>`
    );
  });

  const baseBeneficio = 430 + lineasTitular.length * tam * 1.12 + 70;
  lineasBeneficio.forEach((linea, i) => {
    const aparece = suave(ventana(t, 1.5 + i * 0.12, 1.9 + i * 0.12));
    piezas.push(
      `<text x="${MARGEN}" y="${baseBeneficio + i * 54}" fill="#e8e8e8" font-family="'Segoe UI',system-ui,sans-serif" font-size="42" opacity="${0.92 * aparece}">${escapar(linea)}</text>`
    );
  });

  if (STICKER) {
    const sello = suave(ventana(t, 2.4, 2.8));
    const ancho = 60 + STICKER.length * 30;
    piezas.push(
      `<g transform="translate(${MARGEN} ${baseBeneficio + 158}) scale(${0.94 + 0.06 * sello})" opacity="${sello}"><rect x="-10" y="-52" width="${ancho}" height="86" rx="12" fill="${ACENTO}"/><text x="20" y="-6" fill="#0a1a12" font-family="${FUENTE}" font-size="40">${escapar(STICKER)}</text></g>`
    );
  }

  /* Marca: abajo a la derecha, sin tapar nada. */
  const marca = suave(ventana(t, 2.8, 3.3));
  if (LOGO_B64) {
    piezas.push(
      `<image x="${ANCHO - MARGEN - 132}" y="${ALTO - MARGEN - 132}" width="132" height="132" href="data:image/png;base64,${LOGO_B64}" opacity="${marca}"/>`
    );
  }
  piezas.push(
    `<text x="${ANCHO - MARGEN}" y="${ALTO - MARGEN + 26}" fill="#ffffff" font-family="${FUENTE}" font-size="30" text-anchor="end" opacity="${0.85 * marca}" letter-spacing="1">${escapar(SITIO)}</text>`
  );

  piezas.push(barra(t));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}">${piezas.join("\n")}</svg>`;
}

function barra(t) {
  const avance = acotar(t / DURACION);
  return `<rect x="0" y="${ALTO - 8}" width="${ANCHO}" height="8" fill="#ffffff" opacity="0.15"/><rect x="0" y="${ALTO - 8}" width="${Math.round(ANCHO * avance)}" height="8" fill="${ACENTO}"/>`;
}

if (!existsSync(LOGO)) console.log("aviso: no hay logo en public/brand/logo.png, se omite.");

/* Audio: si el punto de entrada se pasa del final, ffmpeg devuelve un video vacío. */
if (AUDIO && existsSync(AUDIO)) {
  try {
    const total = Number(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", AUDIO], {
        encoding: "utf8"
      }).trim()
    );
    if (Number.isFinite(total) && total > 0) {
      AUDIO_INICIO = Math.min(AUDIO_INICIO, Math.max(0, Math.floor(total - DURACION - 0.2)));
    }
  } catch {
    /* sin ffprobe se usa el valor recibido */
  }
}

mkdirSync(join(raiz, "contenido", "reels"), { recursive: true });
const cuadros = join(raiz, "contenido", "reels", `_tv-${SALIDA}`);
mkdirSync(cuadros, { recursive: true });

const fotoBase = await sharp(FOTO).resize(ANCHO, ALTO, { fit: "cover", position: "attention" }).toBuffer();

/* Primer cuadro limpio, para el cierre en bucle: el último frame tiene que ser igual al primero. */
const inicioLimpio = await sharp(fotoBase).toBuffer();
const COLA = Math.round(0.45 * FPS);

for (let i = 0; i < TOTAL; i += 1) {
  const t = i / FPS;
  const escala = 1 + 0.06 * suave(acotar(t / DURACION));
  const anchoZoom = Math.round(ANCHO * escala);
  const altoZoom = Math.round(ALTO * escala);

  const fondo = await sharp(fotoBase)
    .resize(anchoZoom, altoZoom, { fit: "cover" })
    .extract({
      left: Math.round((anchoZoom - ANCHO) / 2),
      top: Math.round((altoZoom - ALTO) / 2),
      width: ANCHO,
      height: ALTO
    })
    .toBuffer();

  /* Degradé de izquierda a derecha: el texto vive ahí y la foto sigue visible a la derecha. */
  const velo = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><defs><linearGradient id="v" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.88"/><stop offset="0.45" stop-color="#000" stop-opacity="0.55"/><stop offset="0.75" stop-color="#000" stop-opacity="0.12"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs><rect width="${ANCHO}" height="${ALTO}" fill="url(#v)"/></svg>`
  );

  const capas = [
    { input: velo, top: 0, left: 0 },
    { input: await sharp(Buffer.from(capaTexto(t))).png().toBuffer(), top: 0, left: 0 }
  ];

  if (i >= TOTAL - COLA) {
    const avance = (i - (TOTAL - COLA)) / COLA;
    capas.push({ input: await sharp(inicioLimpio).ensureAlpha(Math.min(1, avance)).png().toBuffer(), top: 0, left: 0 });
  }

  await sharp(fondo)
    .composite(capas)
    .jpeg({ quality: 92 })
    .toFile(join(cuadros, `${String(i).padStart(4, "0")}.jpg`));
}

const salida = join(raiz, "contenido", "reels", `${SALIDA}.mp4`);
const ffmpeg = [
  "-y",
  "-loglevel",
  "error",
  "-framerate",
  String(FPS),
  "-i",
  join(cuadros, "%04d.jpg"),
  ...(AUDIO && existsSync(AUDIO) ? ["-ss", String(AUDIO_INICIO), "-i", AUDIO] : []),
  "-c:v",
  "libx264",
  "-preset",
  "medium",
  "-crf",
  "20",
  "-pix_fmt",
  "yuv420p",
  ...(AUDIO && existsSync(AUDIO)
    ? [
        "-af",
        `volume=-2.5dB,afade=t=in:st=0:d=0.25,afade=t=out:st=${Math.max(0, DURACION - 0.7).toFixed(2)}:d=0.7`,
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-shortest"
      ]
    : []),
  salida
];

execFileSync("ffmpeg", ffmpeg, { stdio: "pipe" });

rmSync(cuadros, { recursive: true, force: true });

writeFileSync(
  join(raiz, "contenido", "reels", `${SALIDA}.json`),
  JSON.stringify({ video: `contenido/reels/${SALIDA}.mp4`, formato: "16:9", duracion: DURACION, cuadros: TOTAL }, null, 2),
  "utf8"
);

console.log(`ok · contenido/reels/${SALIDA}.mp4 · 16:9 · ${DURACION}s · ${TOTAL} cuadros`);
