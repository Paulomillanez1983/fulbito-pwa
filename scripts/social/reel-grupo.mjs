#!/usr/bin/env node
/**
 * EL GRUPO · reel de chat (22/12/2026)
 *
 *   node scripts/social/reel-grupo.mjs --guion contenido/guiones/2026-12-24.json \
 *     --red ig --salida reel-2026-12-24-chat --fecha 2026-12-24 [--audio pista.m4a --audio-inicio 12]
 *
 * QUÉ ES. El primer formato de la fábrica que no es una foto con texto: una pantalla de chat de
 * WhatsApp del grupo del torneo. Los mensajes entran con "escribiendo…", la respuesta trae la
 * captura del fixture y el cierre es el remate de esa red.
 *
 * POR QUÉ. La revisión del 21/12 mostró que los 8 modelos existentes son el mismo molde (foto IA +
 * texto + logo + URL): 62 días, alcance promedio 2,9 cuentas, 0 likes. Un chat se lee como algo que
 * le pasa a alguien, no como un aviso; no gasta fotos de IA y se arma con tipografía.
 *
 * CÓMO. Cuadro por cuadro (30 por segundo): SVG → JPEG con sharp → ffmpeg. La música entra por
 * `--audio` igual que en `reel.mjs`. No usa voz: el chat es texto.
 *
 * LO QUE NO ES. La captura del fixture es un dibujo (tres filas con horas y equipos inventados): no
 * es una captura real de la app.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { REMATES, dialogoDelGrupo } from "./guiones.mjs";

sharp.cache(false);
sharp.concurrency(1);

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const salidaReels = join(raiz, "contenido", "reels");
const cuadros = join(salidaReels, "_cuadros_grupo");
mkdirSync(salidaReels, { recursive: true });

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const RUTA_GUION = valor("guion");
if (!RUTA_GUION || !existsSync(RUTA_GUION)) {
  console.error("reel-grupo: falta --guion (el JSON que escribe generar.mjs en contenido/guiones/)");
  process.exit(2);
}
const guion = JSON.parse(readFileSync(RUTA_GUION, "utf8"));
const RED = valor("red", "ig");
const NOMBRE = valor("salida", `reel-grupo-${Date.now()}`);

/* Un remate distinto por red: el planificador ya repartió las claves en `guion.remates`. */
const claveRemate = guion.remates?.[RED] ?? guion.remate;
const remate = REMATES.find((r) => r.clave === claveRemate) ?? REMATES[0];
const dlg = dialogoDelGrupo({ ...guion, cta: remate.texto });

const ANCHO = 1080;
const ALTO = 1920;
const FPS = 30;
const FUENTE = "'Segoe UI',system-ui,-apple-system,sans-serif";

const escapar = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ===== tiempos ============================================================== */
let t = 0.3;
const beats = [];
for (const m of dlg.mensajes) {
  if (m.de === "tarjeta") {
    beats.push({ tipo: "tarjeta", inicio: t });
    t += 1.9;
  } else {
    const tipeo = 0.55;
    const lectura = 0.45 + Math.min(1.0, String(m.texto).length * 0.014);
    beats.push({ tipo: "msg", de: m.de, texto: m.texto, inicio: t, tipeo });
    t += tipeo + lectura;
  }
}
const CIERRE = t + 0.25;
const DURACION = Math.ceil((CIERRE + 1.9) * 10) / 10;
const TOTAL = Math.round(DURACION * FPS);

/* ===== tipografía y layout =================================================== */
const FUENTE_TAM = 38;
const LINEA = 50;
const PAD = 26;
const MAX_CARACTERES = 30;

function envolver(texto, maximo = MAX_CARACTERES) {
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

function altoBurbuja(lineas) {
  return PAD + lineas.length * LINEA + PAD - 6;
}

function anchoBurbuja(lineas) {
  const mayor = Math.max(...lineas.map((l) => l.length));
  return Math.min(ANCHO - 2 * 30, Math.max(170, mayor * FUENTE_TAM * 0.51 + 2 * PAD));
}

/* Posiciones: se calculan una vez para todos los cuadros (el layout no cambia, sólo aparece). */
const piezas = [];
let y = 214;
for (const b of beats) {
  if (b.tipo === "tarjeta") {
    piezas.push({ ...b, y, ancho: 566, alto: 372 });
    y += 372 + 24;
  } else {
    const lineas = envolver(b.texto);
    const ancho = anchoBurbuja(lineas);
    const alto = altoBurbuja(lineas);
    piezas.push({ ...b, lineas, y, ancho, alto });
    y += alto + 22;
  }
}

const suave = (t, desde, cuanto = 0.22) => Math.max(0, Math.min(1, (t - desde) / cuanto));

function burbuja(p, t) {
  if (t < p.inicio) return "";
  const x = p.de === "yo" ? ANCHO - 34 - p.ancho : 34;
  const relleno = p.de === "yo" ? "#005c4b" : "#202c33";
  const e = suave(t, p.inicio);
  const desplazamiento = (1 - e) * 14;
  if (t < p.inicio + p.tipeo) {
    /* "escribiendo…": tres puntos que suben por turno, del lado que va a contestar. */
    const punto = (k) => {
      const fase = (t * 2.4 + k * 0.22) % 1;
      const sube = fase < 0.5 ? Math.sin(fase * Math.PI * 2) * 6 : 0;
      return `<circle cx="${x + (p.de === "yo" ? 40 : 40) + k * 26}" cy="${p.y + 55 - Math.abs(sube)}" r="9" fill="#8696a0"/>`;
    };
    return `<rect x="${x}" y="${p.y}" width="128" height="92" rx="26" fill="${relleno}"/>${punto(0)}${punto(1)}${punto(2)}`;
  }
  const textos = p.lineas
    .map(
      (linea, i) =>
        `<text x="${x + PAD}" y="${p.y + 20 + LINEA * (i + 0.82)}" font-family="${FUENTE}" font-size="${FUENTE_TAM}" fill="#e9edef">${escapar(linea)}</text>`
    )
    .join("");
  return `<g opacity="${e.toFixed(3)}" transform="translate(0 ${desplazamiento.toFixed(1)})"><rect x="${x}" y="${p.y}" width="${p.ancho}" height="${p.alto}" rx="26" fill="${relleno}"/>${textos}</g>`;
}

function tarjeta(p, t) {
  if (t < p.inicio) return "";
  const x = ANCHO - 34 - p.ancho;
  const e = suave(t, p.inicio);
  const filas = [
    ["20:00", "Los Pibes", "La Banda"],
    ["21:00", "Los de Siempre", "Los Pibes"],
    ["22:00", "La Banda", "Los de Siempre"]
  ];
  const cuerpo = filas
    .map(
      (f, i) => `
    <rect x="${x + 24}" y="${p.y + 98 + i * 72}" width="${p.ancho - 48}" height="62" rx="12" fill="#1c2b26"/>
    <text x="${x + 40}" y="${p.y + 139 + i * 72}" font-family="${FUENTE}" font-size="26" font-weight="700" fill="#ffd166">${f[0]}</text>
    <text x="${x + 120}" y="${p.y + 139 + i * 72}" font-family="${FUENTE}" font-size="26" fill="#ffffff">${escapar(f[1])} vs ${escapar(f[2])}</text>`
    )
    .join("");
  return `<g opacity="${e.toFixed(3)}">
    <rect x="${x}" y="${p.y}" width="${p.ancho}" height="${p.alto}" rx="26" fill="#005c4b"/>
    <rect x="${x + 24}" y="${p.y + 22}" width="${p.ancho - 48}" height="318" rx="18" fill="#101a17"/>
    <text x="${x + 44}" y="${p.y + 76}" font-family="${FUENTE}" font-size="34" font-weight="700" fill="#ffffff">Fixture · Fecha 3</text>
    ${cuerpo}
  </g>`;
}

function cuadro(t) {
  const mensajes = piezas.map((p) => (p.tipo === "tarjeta" ? tarjeta(p, t) : burbuja(p, t))).join("");
  const eCierre = suave(t, CIERRE - 0.15, 0.3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">
  <defs>
    <linearGradient id="pie" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b141a" stop-opacity="0"/>
      <stop offset="0.55" stop-color="#0b141a" stop-opacity="0.96"/>
      <stop offset="1" stop-color="#0b141a" stop-opacity="1"/>
    </linearGradient>
  </defs>
  <rect width="${ANCHO}" height="${ALTO}" fill="#0b141a"/>
  <rect width="${ANCHO}" height="160" fill="#1f2c34"/>
  <circle cx="76" cy="80" r="40" fill="#128c7e"/>
  <text x="76" y="93" text-anchor="middle" font-family="${FUENTE}" font-size="36" font-weight="700" fill="#ffffff">T</text>
  <text x="136" y="74" font-family="${FUENTE}" font-size="36" font-weight="700" fill="#e9edef">${escapar(dlg.grupo)}</text>
  <text x="136" y="116" font-family="${FUENTE}" font-size="25" fill="#8696a0">${escapar(dlg.sub)}</text>
  <text x="${ANCHO - 34}" y="88" text-anchor="end" font-family="${FUENTE}" font-size="24" font-weight="700" letter-spacing="4" fill="#ffd166">${escapar(guion.serie ?? "EL GRUPO")}</text>
  ${mensajes}
  <g opacity="${eCierre.toFixed(3)}">
    <rect x="0" y="${ALTO - 430}" width="${ANCHO}" height="430" fill="url(#pie)"/>
    <text x="64" y="${ALTO - 214}" font-family="${FUENTE}" font-size="58" font-weight="700" fill="#ffffff">Organizá tu torneo gratis</text>
    <rect x="64" y="${ALTO - 160}" width="470" height="80" rx="40" fill="#ffffff"/>
    <text x="94" y="${ALTO - 108}" font-family="${FUENTE}" font-size="36" font-weight="700" fill="#0e1b16">fulbitoarena.com.ar</text>
    <text x="64" y="${ALTO - 44}" font-family="${FUENTE}" font-size="26" fill="#8696a0">Fulbito Arena · fixture, tabla y pases</text>
  </g>
  <rect x="0" y="0" width="${ANCHO}" height="160" fill="none"/>
</svg>`;
}

/* ===== render =============================================================== */
if (existsSync(cuadros)) rmSync(cuadros, { recursive: true, force: true });
mkdirSync(cuadros, { recursive: true });

for (let i = 0; i < TOTAL; i += 1) {
  const svg = cuadro(i / FPS);
  const archivo = join(cuadros, `${String(i).padStart(4, "0")}.jpg`);
  await sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toFile(archivo);
}
console.log(`El grupo: ${TOTAL} cuadros (${DURACION}s) · ${RED} · guion ${guion.firma ?? "-"}`);

const audio = valor("audio", null);
const audioInicio = Math.max(0, Number(valor("audio-inicio", "0")) || 0);
const hayMusica = Boolean(audio && existsSync(audio));

const video = join(salidaReels, `${NOMBRE}.mp4`);
const comunes = ["-y", "-framerate", String(FPS), "-i", join(cuadros, "%04d.jpg")];
const salidaVideo = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "high", "-crf", "20", "-movflags", "+faststart"];

if (hayMusica) {
  execFileSync(
    "ffmpeg",
    [
      ...comunes,
      ...(audioInicio > 0 ? ["-ss", String(audioInicio)] : []),
      "-i", audio,
      ...salidaVideo,
      "-af", `volume=-2.5dB,afade=t=in:st=0:d=0.25,afade=t=out:st=${Math.max(0, DURACION - 0.8).toFixed(2)}:d=0.8`,
      "-c:a", "aac", "-b:a", "128k",
      "-shortest", video
    ],
    { stdio: "pipe", timeout: 420000 }
  );
} else {
  execFileSync("ffmpeg", [...comunes, ...salidaVideo, video], { stdio: "pipe", timeout: 420000 });
}
rmSync(cuadros, { recursive: true, force: true });

writeFileSync(
  join(salidaReels, `${NOMBRE}.json`),
  JSON.stringify(
    {
      fecha: guion.fecha ?? valor("fecha", null),
      estilo: "chat",
      serie: guion.serie ?? "EL GRUPO",
      red: RED,
      duracion: DURACION,
      fps: FPS,
      cuadros: TOTAL,
      personaje: guion.personaje ?? null,
      situacion: guion.situacion ?? null,
      angulo: guion.angulo ?? null,
      firma: guion.firma ?? null,
      gancho: guion.gancho ?? null,
      cuerpo: guion.cuerpo ?? null,
      remate: remate.clave,
      mensajes: dlg.mensajes.length,
      conMusica: hayMusica
    },
    null,
    1
  )
);
console.log(`Reel EL GRUPO armado: ${NOMBRE}.mp4 (${DURACION}s${hayMusica ? "" : ", sin música"})`);
