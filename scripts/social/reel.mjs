#!/usr/bin/env node
/**
 * REEL CUADRO POR CUADRO (21/10/2026)
 *
 *   node scripts/social/reel.mjs --foto public/assets/ia/mujeres-festejo.jpg \
 *     --kicker "PARA EL QUE ORGANIZA" --titular "Cerrá el año\ncon la final" \
 *     --sticker "GRATIS" --cta "Publicá tu torneo" --salida reel-cierre
 *
 * POR QUÉ FRAME A FRAME
 *
 * La versión anterior eran dos capas fijas con un fundido: se veía a plantilla. Un reel que retiene
 * necesita ritmo —el texto no entra todo junto, el sticker aparece con un golpe, el cierre respira—
 * y eso solo se controla dibujando cada cuadro.
 *
 * La foto se pre-renderiza con zoom progresivo; encima se compone la capa de texto de ese instante.
 * 30 cuadros por segundo, 8 segundos: 240 cuadros.
 *
 * GUION
 *   0,0–0,7  la foto aparece desde negro y empieza el zoom
 *   0,5–1,4  entra el kicker
 *   1,3–3,2  entran los titulares, uno por línea, con desplazamiento
 *   3,0–3,6  el sticker golpea con rebote
 *   4,2–4,8  el botón respira
 *   5,0–5,6  se oscurece y entra el logo al centro
 *   5,6–7,4  se escribe fulbitoarena.com.ar, letra por letra
 *   7,4–8,0  cierre limpio con el logo
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const salida = join(raiz, "contenido", "reels");
const cuadros = join(salida, "_cuadros");
mkdirSync(salida, { recursive: true });
mkdirSync(cuadros, { recursive: true });

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const FPS = 30;
const DURACION = Number(valor("duracion", "8"));
const TOTAL = FPS * DURACION;
const ANCHO = 1080;
const ALTO = 1920;
const MARGEN = 78;

const FOTO = valor("foto", join(raiz, "public", "assets", "ia", "mujeres-festejo.jpg"));
const LOGO = join(raiz, "public", "assets", "logo-fulbito-transparente.png");
const KICKER = valor("kicker", "PARA EL QUE ORGANIZA");
const TITULAR = (valor("titular", "Cerrá el año\\ncon la final") ?? "").replace(/\\n/g, "\n");
const STICKER = valor("sticker", "GRATIS");
const CTA = valor("cta", "Publicá tu torneo");
const SITIO = valor("sitio", "fulbitoarena.com.ar");
const nombre = valor("salida", `reel-${Date.now()}`);
const audio = valor("audio", null);

const FUENTE = "'Arial Black','Segoe UI',system-ui,sans-serif";
const ACENTO = "#ffd23f";

const acotar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
/** Ventana normalizada: 0 antes de `ini`, 1 después de `fin`. */
const ventana = (t, ini, fin) => acotar((t - ini) / (fin - ini));

const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function envolver(texto, maximo) {
  const lineas = [];
  for (const bloque of String(texto).split("\n")) {
    let actual = "";
    for (const palabra of bloque.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (prueba.length > maximo && actual) {
        lineas.push(actual);
        actual = palabra;
      } else actual = prueba;
    }
    if (actual) lineas.push(actual);
  }
  return lineas;
}

const logoBase64 = `data:image/png;base64,${readFileSync(LOGO).toString("base64")}`;
const lineas = envolver(TITULAR, Math.floor((ANCHO - MARGEN * 2) / (84 * 0.56))).slice(0, 3);

/** Capa de texto del instante t (fondo transparente). */
function capaTexto(t) {
  const piezas = [];

  /* Kicker */
  const k = easeOutCubic(ventana(t, 0.5, 1.4));
  if (k > 0) {
    piezas.push(
      `<text x="${MARGEN}" y="${760 - (1 - k) * 24}" opacity="${k}" fill="${ACENTO}" font-family="${FUENTE}" font-size="30" font-weight="900" letter-spacing="4">${escapar(KICKER)}</text>`
    );
  }

  /* Titulares, uno por línea */
  lineas.forEach((linea, i) => {
    const ini = 1.3 + i * 0.42;
    const p = easeOutCubic(ventana(t, ini, ini + 0.7));
    if (p > 0) {
      piezas.push(
        `<text x="${MARGEN}" y="${860 + i * 92 - (1 - p) * 46}" opacity="${p}" fill="#ffffff" font-family="${FUENTE}" font-size="84" font-weight="900" letter-spacing="-1.6">${escapar(linea)}</text>`
      );
      /* Subrayado que crece bajo la última palabra de la primera línea */
      if (i === 0) {
        piezas.push(
          `<rect x="${MARGEN}" y="${884}" width="${260 * p}" height="8" rx="4" fill="${ACENTO}"/>`
        );
      }
    }
  });

  /* Sticker con golpe */
  const s = easeOutBack(ventana(t, 3.0, 3.6));
  if (s > 0) {
    const anchoSticker = Math.min(620, STICKER.length * 31 + 60);
    piezas.push(
      `<g transform="translate(${MARGEN + 4} ${1240}) rotate(-3.5) scale(${s})">
        <rect width="${anchoSticker}" height="82" rx="12" fill="${ACENTO}"/>
        <text x="30" y="56" fill="#101010" font-family="${FUENTE}" font-size="38" font-weight="900">${escapar(STICKER)}</text>
      </g>`
    );
  }

  /* Botón que respira (palpitación suave) */
  const b = easeOutCubic(ventana(t, 4.2, 4.8));
  if (b > 0) {
    const pulso = 1 + Math.sin((t - 4.2) * 3.2) * 0.012 * b;
    piezas.push(
      `<g transform="translate(${ANCHO / 2} ${1490}) scale(${pulso}) translate(${-ANCHO / 2} ${-1490})" opacity="${b}">
        <rect x="${MARGEN}" y="1440" width="${ANCHO - MARGEN * 2}" height="96" rx="48" fill="${ACENTO}"/>
        <text x="${ANCHO / 2}" y="1503" fill="#101010" font-family="${FUENTE}" font-size="32" font-weight="900" text-anchor="middle">${escapar(CTA)}</text>
      </g>`
    );
  }

  /* Cierre: oscurece, entra el logo y se escribe la dirección */
  const cierre = easeOutCubic(ventana(t, 5.0, 5.7));
  if (cierre > 0) {
    /* Opaco: si deja pasar la foto y el titular anterior, el cierre se lee sucio. */
    piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.975 * cierre}"/>`);
    const logoEscala = 0.7 + 0.3 * cierre;
    piezas.push(
      `<image href="${logoBase64}" x="${ANCHO / 2 - 80 * logoEscala}" y="${ALTO / 2 - 330 * logoEscala}" width="${160 * logoEscala}" height="${160 * logoEscala}" opacity="${cierre}"/>`
    );

    const escritas = Math.floor(acotar((t - 5.6) / 1.8) * SITIO.length);
    const texto = SITIO.slice(0, escritas);
    piezas.push(
      `<text x="${ANCHO / 2}" y="${ALTO / 2 - 20}" fill="#ffffff" font-family="${FUENTE}" font-size="58" font-weight="900" text-anchor="middle" letter-spacing="-1">${escapar(texto)}</text>`
    );
    /* Cursor que titila mientras escribe */
    if (escritas > 0 && escritas < SITIO.length && Math.floor(t * 6) % 2 === 0) {
      const anchoTexto = texto.length * 31;
      piezas.push(
        `<rect x="${ANCHO / 2 + anchoTexto / 2 + 8}" y="${ALTO / 2 - 66}" width="6" height="56" fill="${ACENTO}"/>`
      );
    }
    const subrayado = acotar((t - 5.9) / 1.2);
    piezas.push(
      `<rect x="${ANCHO / 2 - 200 * subrayado}" y="${ALTO / 2 + 16}" width="${400 * subrayado}" height="6" rx="3" fill="${ACENTO}" opacity="0.9"/>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">${piezas.join("\n")}</svg>`;
}

/* Foto base, encuadrada a 9:16. */
const fotoBase = await sharp(FOTO).resize(ANCHO, ALTO, { fit: "cover", position: "attention" }).toBuffer();

/* Render de los 240 cuadros. */
for (let i = 0; i < TOTAL; i += 1) {
  const t = i / FPS;

  /* Zoom progresivo con arranque suave. */
  const progreso = easeOutCubic(acotar(t / DURACION));
  const escala = 1 + 0.07 * progreso;
  const anchoZoom = Math.round(ANCHO * escala);
  const altoZoom = Math.round(ALTO * escala);

  const fondo = await sharp(fotoBase)
    .resize(anchoZoom, altoZoom, { fit: "cover" })
    .extract({
      left: Math.round((anchoZoom - ANCHO) / 2),
      top: Math.round((altoZoom - ALTO) * 0.35),
      width: ANCHO,
      height: ALTO
    })
    .toBuffer();

  /* Velo para que el texto se lea sobre cualquier foto. */
  const velo = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.35"/><stop offset="0.35" stop-color="#000" stop-opacity="0.05"/><stop offset="0.62" stop-color="#000" stop-opacity="0.35"/><stop offset="1" stop-color="#000" stop-opacity="0.92"/></linearGradient></defs><rect width="${ANCHO}" height="${ALTO}" fill="url(#v)"/></svg>`
  );

  const texto = Buffer.from(capaTexto(t));

  await sharp(fondo)
    .composite([
      { input: velo, top: 0, left: 0 },
      { input: await sharp(texto).png().toBuffer(), top: 0, left: 0 }
    ])
    .png()
    .toFile(join(cuadros, `${String(i).padStart(4, "0")}.png`));
}

const video = join(salida, `${nombre}.mp4`);
execFileSync(
  "ffmpeg",
  [
    "-y",
    "-framerate", String(FPS),
    "-i", join(cuadros, "%04d.png"),
    ...(audio && existsSync(audio) ? ["-i", audio] : []),
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-profile:v", "high",
    "-crf", "20",
    "-movflags", "+faststart",
    ...(audio && existsSync(audio) ? ["-c:a", "aac", "-b:a", "128k", "-shortest"] : []),
    video
  ],
  { stdio: "pipe" }
);

rmSync(cuadros, { recursive: true, force: true });

writeFileSync(
  join(salida, `${nombre}.json`),
  JSON.stringify({ video: `contenido/reels/${nombre}.mp4`, duracion: DURACION, fps: FPS, titular: TITULAR }, null, 2),
  "utf8"
);

console.log(`ok · contenido/reels/${nombre}.mp4 · ${DURACION}s · ${TOTAL} cuadros`);
