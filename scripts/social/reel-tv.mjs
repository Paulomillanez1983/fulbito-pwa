#!/usr/bin/env node
/**
 * EL CORTE 16:9 PARA LA TELE · CUATRO ESCENAS (23/10/2026)
 *
 *   node scripts/social/reel-tv.mjs --foto public/assets/ia/x.jpg [--foto2 y.jpg --foto3 z.jpg] \
 *     --titular "..." --kicker "PARA EL CLUB" --beneficio "..." --sticker "GRATIS" --salida reel-tv-x \
 *     [--audio pista.m4a --audio-inicio 12] [--duracion 14]
 *
 * POR QUÉ SE REESCRIBIÓ
 *
 * La versión anterior usaba UNA sola foto durante los 14 s: un zoom del 6% y un bloque de texto que
 * quedaba armado a los 3 s. Medido, daba un solo cambio de escena en 14 s — se veía congelado, y en
 * YouTube eso es retención cero. El generador (generar.mjs) ya pasaba --foto2 y --foto3, pero acá
 * nunca se leían.
 *
 * Ahora la pieza son cuatro escenas de un cuarto de la duración cada una, con cámara propia y
 * transición de barrido lateral con flash entre ellas:
 *
 *   S1 gancho    foto 1, golpe de entrada 1,14 → 1,00 y después deriva hasta 1,06.
 *                Kicker y titular entran palabra por palabra, con golpe de escala por línea.
 *   S2 beneficio foto 2, paneo lateral lento. El beneficio se descubre con máscara de izquierda a
 *                derecha y el sello entra con golpe al final.
 *   S3 dato      foto 3, zoom out 1,08 → 1,00 y la tipografía sube desde abajo, línea por línea.
 *   S4 cierre    foto 1 desenfocada, el fondo se oscurece y entran logo, sitio y CTA.
 *
 * El último cuadro es exactamente el primero (la cola de 0,45 s se disuelve sobre el cuadro 0 ya
 * compuesto): el bucle del feed cierra sin salto.
 *
 * RENDIMIENTO
 *
 * Cada foto se escala UNA vez por escena al tamaño máximo de cámara (1,20×) y los cuadros se sacan
 * recortando esa copia: 420 cuadros de 1920×1080 en menos de lo que tardaba la versión de una foto.
 * Además, si dos cuadros seguidos piden el mismo recorte (el zoom lento lo hace todo el tiempo) se
 * reutiliza el fondo ya calculado. El JPEG de salida es el mismo de antes (calidad 92).
 *
 * Es un archivo separado a propósito: el render vertical (reel.mjs) tiene su propia vida.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { planDeSonido, filtroMezcla, sonidosDelDia } from "./sonido.mjs";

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
const DURACION = Math.min(60, Math.max(6, Number(valor("duracion", "14")) || 14));
const TOTAL = Math.round(DURACION * FPS);
const MARGEN = 120;
/* Cuatro escenas, un cuarto cada una: 3,5 s por escena con la duración de fábrica. */
const ESCENAS = 4;
const CUADROS_ESCENA = Math.round(TOTAL / ESCENAS);
/* Tope de cámara: la copia grande por escena se escala a 1,20× y de ahí se recorta. */
const ZOOM_TOPE = 1.2;

const FOTO = valor("foto");
/* Fallback en cascada: sin foto2 se usa la primera, sin foto3 se usa la segunda. */
const FOTO2 = valor("foto2");
const FOTO3 = valor("foto3");

const TITULAR = valor("titular", "Fulbito Arena");
const KICKER = valor("kicker", "FULBITO ARENA");
const BENEFICIO = valor("beneficio", "");
const STICKER = valor("sticker", "");
const CTA = valor("cta", "");
/* El generador manda los tres beneficios del pilar separados por barra: S2 y S3 usan dos distintos. */
const BENEFICIOS = (valor("beneficios", "") || "")
  .split("|")
  .map((b) => b.trim())
  .filter(Boolean);
const SALIDA = valor("salida", "reel-tv");
const AUDIO = valor("audio", null);
const VOZ = valor("voz", null) ?? valor("locucion", null);
/* Diseño sonoro del corte de tele (24/10/2026). Sin carpeta, el audio queda como estaba. */
const SONIDOS_DIR = valor("sonidos", null);
/* Fecha de la pieza: rota la biblioteca de efectos, igual que en el vertical (26/10/2026). */
const FECHA = valor("fecha", null);
/* Clave de rotación de sonido: fecha + red (27/10/2026). La tele es la quinta pantalla y también
   tiene que sonar distinto que el vertical del mismo día. */
const RED = valor("red", "tv");
let AUDIO_INICIO = Math.max(0, Number(valor("audio-inicio", "0")) || 0);

const ACENTO = "#f5c542";
const FUENTE = "'Arial Black','Arial Bold',Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const HUMO = "#06120c";

if (!FOTO || !existsSync(FOTO)) {
  console.error("Falta --foto.");
  process.exit(1);
}

/** Una ruta que exista, o el respaldo. Nunca deja una escena sin plano. */
const fotoValida = (ruta, respaldo) => (ruta && existsSync(ruta) ? ruta : respaldo);

const F1 = FOTO;
const F2 = fotoValida(FOTO2, F1);
const F3 = fotoValida(FOTO3, F2);

const TEXTO_BENEFICIO = BENEFICIOS[0] || BENEFICIO || "";
const TEXTO_DATO = BENEFICIOS[1] || BENEFICIOS[0] || BENEFICIO || STICKER || "";
const TEXTO_CTA = CTA || "Organizá tu torneo gratis";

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
const easeOutCubic = (v) => {
  const t = acotar(v);
  return 1 - Math.pow(1 - t, 3);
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

/* ===== MEDIDA DE TEXTO =====
 * El revelado palabra por palabra necesita saber dónde termina cada palabra, y acá no hay motor de
 * fuentes a mano: sharp no mide texto. Con estos anchos relativos (Arial Black) el borde del recorte
 * cae en el espacio entre palabras, nunca en mitad de una letra. */
const ANCHO_CHAR = {
  " ": 0.3,
  I: 0.38, J: 0.58, L: 0.56, M: 0.94, W: 1.0, T: 0.66, F: 0.6, E: 0.62, S: 0.64, A: 0.7, V: 0.74,
  Y: 0.7, K: 0.7, X: 0.68, Z: 0.62, Ñ: 0.72, G: 0.72, O: 0.74, Q: 0.74, D: 0.72, B: 0.68, P: 0.66,
  R: 0.7, U: 0.72, C: 0.68,
  i: 0.3, l: 0.3, j: 0.32, m: 0.92, w: 0.9, "í": 0.3, "ì": 0.3, "ï": 0.3,
  ".": 0.32, ",": 0.32, ":": 0.32, ";": 0.32, "¡": 0.36, "!": 0.36, "¿": 0.44, "?": 0.44,
  "·": 0.34, "-": 0.4, "\u2019": 0.3, "\u201c": 0.4, "\u201d": 0.4, "\u2014": 0.6,
  "á": 0.58, "é": 0.58, "ó": 0.58, "ú": 0.58, "ñ": 0.6, "ü": 0.58,
  0: 0.66, 1: 0.5, 2: 0.62, 3: 0.62, 4: 0.66, 5: 0.62, 6: 0.62, 7: 0.6, 8: 0.62, 9: 0.62
};

function anchoTexto(texto, tam) {
  let w = 0;
  for (const c of String(texto)) {
    if (ANCHO_CHAR[c] != null) w += ANCHO_CHAR[c];
    else if (c === c.toUpperCase() && c !== c.toLowerCase()) w += 0.68;
    else w += 0.56;
  }
  return w * tam;
}

/* ===== GUION ===== */
const lineasGancho = envolver(TITULAR, 18).slice(0, 3);
const lineasBeneficio = envolver(TEXTO_BENEFICIO || TITULAR, 30).slice(0, 3);
const lineasDato = envolver(TEXTO_DATO || TITULAR, 18).slice(0, 3);

/* Cuándo entra cada palabra del gancho. Es un contador global para que el texto corra de corrido
   entre líneas y no se detenga al final de cada una. */
/* El titular se arma a lo largo de 1,5 s, no en medio segundo: si termina antes, la escena se
   queda quieta los otros dos segundos y vuelve el problema que se está arreglando. */
const PALABRAS_GANCHO = lineasGancho.reduce((n, l) => n + l.split(" ").length, 0);
const PASO_PALABRA = Math.min(0.22, 1.5 / Math.max(1, PALABRAS_GANCHO));
let relojPalabra = 0;
const tiemposPalabra = lineasGancho.map((linea) =>
  linea.split(" ").map(() => {
    const t = 0.16 + relojPalabra * PASO_PALABRA;
    relojPalabra += 1;
    return t;
  })
);

/* ===== CAPAS FIJAS =====
 * El degradé, la barra y el logo no cambian entre cuadros: se rasterizan una vez. */
const VELO_IZQ = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><defs><linearGradient id="v" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.9"/><stop offset="0.42" stop-color="#000" stop-opacity="0.62"/><stop offset="0.72" stop-color="#000" stop-opacity="0.16"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs><rect width="${ANCHO}" height="${ALTO}" fill="url(#v)"/></svg>`
);
const VELO_CENTRO = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><defs><radialGradient id="r" cx="0.62" cy="0.5" r="0.75"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.6" stop-color="#000" stop-opacity="0.72"/><stop offset="1" stop-color="#000" stop-opacity="0.9"/></radialGradient></defs><rect width="${ANCHO}" height="${ALTO}" fill="url(#r)"/></svg>`
);

function barra(t) {
  const avance = acotar(t / DURACION);
  return `<rect x="0" y="${ALTO - 8}" width="${ANCHO}" height="8" fill="#ffffff" opacity="0.15"/><rect x="0" y="${ALTO - 8}" width="${Math.round(ANCHO * avance)}" height="8" fill="${ACENTO}"/>`;
}

/** Marca chica abajo a la derecha, igual que antes. */
function marcaChica(t) {
  const marca = easeOutCubic(ventana(t, 0.5, 1.1));
  const piezas = [];
  if (LOGO_B64) {
    piezas.push(
      /* El logo sube (23/10/2026): con la URL debajo, el círculo se montaba encima del texto. */
      `<image x="${ANCHO - MARGEN - 116}" y="${ALTO - MARGEN - 158}" width="116" height="116" href="data:image/png;base64,${LOGO_B64}" opacity="${marca}"/>`
    );
  }
  piezas.push(
    `<text x="${ANCHO - MARGEN}" y="${ALTO - MARGEN + 8}" fill="#ffffff" font-family="${FUENTE}" font-size="24" text-anchor="end" opacity="${0.8 * marca}" letter-spacing="1">${escapar(SITIO)}</text>`
  );
  return piezas.join("\n");
}

/* ===== S1 · GANCHO ===== */
function escenaGancho(local, dur) {
  const piezas = [];
  const entraK = easeOutCubic(ventana(local, 0.06, 0.42));
  piezas.push(
    `<text x="${MARGEN}" y="${306 + (1 - entraK) * 26}" fill="${ACENTO}" font-family="${FUENTE}" font-size="32" letter-spacing="7" opacity="${entraK}">${escapar(KICKER)}</text>`
  );
  piezas.push(
    `<rect x="${MARGEN}" y="${330}" width="${Math.round(140 * entraK)}" height="5" fill="${ACENTO}" opacity="${0.9 * entraK}"/>`
  );

  const tam = lineasGancho.length > 2 ? 88 : 104;
  const base = 470;
  lineasGancho.forEach((linea, i) => {
    const palabras = linea.split(" ");
    let visibles = 0;
    palabras.forEach((_, j) => {
      if (local >= tiemposPalabra[i][j]) visibles = j + 1;
    });
    const golpe = 1.05 - 0.05 * easeOutCubic(ventana(local, tiemposPalabra[i][0] ?? 0, (tiemposPalabra[i][0] ?? 0) + 0.24));
    const y = base + i * tam * 1.06;

    if (!visibles) {
      /* Todavía no hay palabra de esta línea: se deja el alto reservado pero no se dibuja nada. */
      piezas.push(
        `<text x="${MARGEN}" y="${y}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" opacity="0">${escapar(linea)}</text>`
      );
      return;
    }

    const visto = palabras.slice(0, visibles).join(" ");
    /* Sin clip (23/10/2026). La revelación ya la hace `visto`: se dibujan solo las palabras que
       entraron. El clip sobraba y además cortaba a mitad de palabra ("El equipo paga u") porque
       el ancho de Arial Black se estima con una tabla de proporciones que queda corta. Menos
       maquinaria y no se puede cortar. */
    piezas.push(
      `<text x="${MARGEN}" y="${y}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" transform="translate(${MARGEN} ${y}) scale(${golpe.toFixed(4)}) translate(${-MARGEN} ${-y})">${escapar(visto)}</text>`
    );
  });

  return piezas.join("\n");
}

/* ===== S2 · BENEFICIO ===== */
function escenaBeneficio(local, dur) {
  const piezas = [];
  const tam = lineasBeneficio.length > 2 ? 70 : 82;
  const base = 400;
  const alto = lineasBeneficio.length * tam * 1.14;
  const anchoMax = Math.max(...lineasBeneficio.map((l) => anchoTexto(l, tam)));

  /* La máscara se abre de izquierda a derecha: primero se lee, después se ve el resto. */
  const abre = easeOutCubic(ventana(local, 0.1, 1.15));
  piezas.push(
    `<defs><clipPath id="cb"><rect x="${MARGEN - 16}" y="${base - tam * 1.05}" width="${Math.round((anchoMax * 1.3 + 140) * abre)}" height="${Math.round(alto + tam * 0.9)}"/></clipPath></defs>`
  );
  const texto = lineasBeneficio
    .map(
      (linea, i) =>
        `<text x="${MARGEN}" y="${base + i * tam * 1.14}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}">${escapar(linea)}</text>`
    )
    .join("\n");
  piezas.push(`<g clip-path="url(#cb)">${texto}</g>`);

  if (STICKER) {
    const sello = easeOutCubic(ventana(local, 1.45, 1.85));
    const ancho = 70 + STICKER.length * 26;
    piezas.push(
      `<g transform="translate(${MARGEN + 8} ${base + alto + 92}) scale(${(0.9 + 0.1 * sello + 0.03 * Math.sin(local * 6) * sello).toFixed(4)})" opacity="${sello}"><rect x="-10" y="-52" width="${ancho}" height="80" rx="12" fill="${ACENTO}"/><text x="18" y="-2" fill="#0a1a12" font-family="${FUENTE}" font-size="38">${escapar(STICKER)}</text></g>`
    );
  }

  return piezas.join("\n");
}

/* ===== S3 · DATO ===== */
function escenaDato(local, dur) {
  const piezas = [];
  const entraK = easeOutCubic(ventana(local, 0.02, 0.35));
  piezas.push(
    `<text x="${MARGEN}" y="${300}" fill="${ACENTO}" font-family="${FUENTE}" font-size="30" letter-spacing="7" opacity="${entraK}">EL DATO</text>`
  );

  const tam = lineasDato.length > 2 ? 78 : 94;
  const base = 470;
  lineasDato.forEach((linea, i) => {
    const ini = 0.06 + i * 0.09;
    const p = easeOutCubic(ventana(local, ini, ini + 0.5));
    const y = base + i * tam * 1.12 + (1 - p) * 120;
    piezas.push(
      `<text x="${MARGEN}" y="${y}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" opacity="${p}">${escapar(linea)}</text>`
    );
  });

  const sube = easeOutCubic(ventana(local, 0.3, 0.95));
  const baseLinea = base + lineasDato.length * tam * 1.12 + 26;
  piezas.push(
    `<rect x="${MARGEN}" y="${baseLinea + (1 - sube) * 90}" width="${Math.round(260 * sube)}" height="6" fill="${ACENTO}" opacity="${sube}"/>`
  );

  return piezas.join("\n");
}

/* ===== S4 · CIERRE ===== */
function escenaCierre(local, dur) {
  const piezas = [];
  /* El fondo se apaga: la foto desenfocada queda de textura, no de imagen. */
  const apaga = easeOutCubic(ventana(local, 0, 0.55));
  piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="${HUMO}" opacity="${0.55 * apaga}"/>`);

  const entra = easeOutCubic(ventana(local, 0.05, 0.5));
  const escala = 0.9 + 0.1 * easeOutCubic(ventana(local, 0.05, 0.65));
  const lado = 300;
  if (LOGO_B64) {
    piezas.push(
      `<image x="${(ANCHO - lado * escala) / 2}" y="${ALTO / 2 - 250}" width="${lado * escala}" height="${lado * escala}" href="data:image/png;base64,${LOGO_B64}" opacity="${entra}"/>`
    );
  }

  piezas.push(
    `<text x="${ANCHO / 2}" y="${ALTO / 2 + 150}" fill="#ffffff" font-family="${FUENTE}" font-size="58" text-anchor="middle" letter-spacing="1" opacity="${entra}">${escapar(SITIO)}</text>`
  );

  const cta = easeOutCubic(ventana(local, 0.35, 0.85));
  piezas.push(
    `<text x="${ANCHO / 2}" y="${ALTO / 2 + 222}" fill="${ACENTO}" font-family="${SERIF}" font-size="40" text-anchor="middle" opacity="${cta}">${escapar(TEXTO_CTA)}</text>`
  );

  return piezas.join("\n");
}

/** La capa de texto del instante: escena + tiempo local, más barra y marca. */
function capaTexto(t, escena, local, dur, conMarca) {
  let cuerpo;
  if (escena === 0) cuerpo = escenaGancho(local, dur);
  else if (escena === 1) cuerpo = escenaBeneficio(local, dur);
  else if (escena === 2) cuerpo = escenaDato(local, dur);
  else cuerpo = escenaCierre(local, dur);

  const piezas = [cuerpo];
  if (conMarca) piezas.push(marcaChica(t));
  piezas.push(barra(t));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}">${piezas.join("\n")}</svg>`;
}

/* ===== CÁMARA =====
 * Cada escena tiene su movimiento. `escala` es el recorte sobre la copia grande: 1 = plano entero,
 * 1,14 = un 14% más cerca. `despX` es el corrimiento lateral en píxeles del encuadre. */
function camara(escena, local, dur) {
  const avance = acotar(local / dur);
  if (escena === 0) {
    /* Golpe de entrada 1,14 → 1,00 en 0,45 s, y después la cámara sigue empujando hasta 1,06. */
    return { escala: 1.14 - 0.14 * easeOutCubic(acotar(local / 0.45)) + 0.06 * avance, despX: 0 };
  }
  if (escena === 1) {
    /* Paneo lateral lento: el plano se desplaza mientras el texto se descubre. */
    return { escala: 1.06 - 0.02 * avance, despX: -88 + 176 * suave(avance) };
  }
  if (escena === 2) {
    /* Zoom out 1,08 → 1,00 con una deriva mínima hacia la izquierda. */
    return { escala: 1.08 - 0.08 * avance, despX: 26 - 52 * avance };
  }
  /* Cierre: respiración lenta sobre la foto desenfocada. */
  return { escala: 1.02 + 0.04 * avance, despX: 0 };
}

/* ===== BARRIDO ENTRE ESCENAS =====
 * Nada de corte seco: dos cuadros de salida, dos de entrada y un flash blanco de tres cuadros justo
 * en el empalme. El barrido corre el encuadre 150 px, que a 1920 de ancho se lee como latigazo. */
const CORTES = Array.from({ length: ESCENAS - 1 }, (_, k) => (k + 1) * CUADROS_ESCENA);

function barrido(i) {
  for (const b of CORTES) {
    const d = i - b;
    if (d === -2) return { despX: 62, flash: 0 };
    if (d === -1) return { despX: 150, flash: 0.1 };
    if (d === 0) return { despX: -150, flash: 0.78 };
    if (d === 1) return { despX: -74, flash: 0.36 };
    if (d === 2) return { despX: -22, flash: 0.12 };
  }
  return { despX: 0, flash: 0 };
}

if (!existsSync(LOGO)) console.log("aviso: no hay logo en public/assets/logo-fulbito-transparente.png, se omite.");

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

/* ===== COPIAS GRANDES =====
 * Una por escena, al tope de cámara. Después cada cuadro es un recorte de estas: nunca se vuelve a
 * decodificar ni a escalar la foto original. */
const GRANDE_ANCHO = Math.round(ANCHO * ZOOM_TOPE);
const GRANDE_ALTO = Math.round(ALTO * ZOOM_TOPE);
const copiaGrande = async (ruta) =>
  await sharp(ruta).resize(GRANDE_ANCHO, GRANDE_ALTO, { fit: "cover", position: "attention" }).toBuffer();

const grande1 = await copiaGrande(F1);
const grande2 = F2 === F1 ? grande1 : await copiaGrande(F2);
const grande3 = F3 === F2 ? grande2 : await copiaGrande(F3);
/* El cierre usa la primera desenfocada: se desenfoca una vez, no en cada cuadro. */
const grandeCierre = await sharp(grande1).blur(22).toBuffer();
const GRANDES = [grande1, grande2, grande3, grandeCierre];

const COLA = Math.round(0.45 * FPS);

/** Compone un cuadro. Devuelve el JPEG en memoria (se guarda afuera, así el cuadro 0 sirve de loop). */
let fondoPrevio = null;
let clavePrevia = "";

async function componer(i, conCola) {
  const t = i / FPS;
  const escena = Math.min(ESCENAS - 1, Math.floor(i / CUADROS_ESCENA));
  const local = (i - escena * CUADROS_ESCENA) / FPS;
  const dur = CUADROS_ESCENA / FPS;

  const { escala, despX } = camara(escena, local, dur);
  const { despX: sacudida, flash } = barrido(i);

  const cw = Math.round(ANCHO * acotar(escala, 1, ZOOM_TOPE));
  const ch = Math.round(ALTO * acotar(escala, 1, ZOOM_TOPE));
  const izquierda = Math.round(acotar((GRANDE_ANCHO - cw) / 2 + despX + sacudida, 0, GRANDE_ANCHO - cw));
  const arriba = Math.round(acotar((GRANDE_ALTO - ch) / 2, 0, GRANDE_ALTO - ch));

  const clave = `${escena}:${cw}:${ch}:${izquierda}:${arriba}`;
  let fondo;
  if (clave === clavePrevia && fondoPrevio) {
    /* El zoom lento repite recorte en cuadros consecutivos: se reutiliza el que ya está calculado. */
    fondo = fondoPrevio;
  } else {
    fondo = await sharp(GRANDES[escena])
      .extract({ left: izquierda, top: arriba, width: cw, height: ch })
      .resize(ANCHO, ALTO, { fit: "fill" })
      .toBuffer();
    fondoPrevio = fondo;
    clavePrevia = clave;
  }

  const piezas = [capaTexto(t, escena, local, dur, escena < 3)];
  if (flash > 0.01) {
    piezas.push(
      `<rect width="${ANCHO}" height="${ALTO}" fill="#ffffff" opacity="${(0.62 * flash).toFixed(3)}"/>`
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}">${piezas.join("\n")}</svg>`;

  const capas = [
    { input: escena === 3 ? VELO_CENTRO : VELO_IZQ, top: 0, left: 0 },
    { input: await sharp(Buffer.from(svg)).png().toBuffer(), top: 0, left: 0 }
  ];

  if (conCola && i >= TOTAL - COLA && primerCuadro) {
    const avanceCola = (i - (TOTAL - COLA)) / COLA;
    capas.push({
      input: await sharp(primerCuadro).ensureAlpha(Math.min(1, avanceCola)).png().toBuffer(),
      top: 0,
      left: 0
    });
  }

  return await sharp(fondo).composite(capas).jpeg({ quality: 92 }).toBuffer();
}

/* El cuadro 0 se compone primero y se guarda: es el destino de la cola de bucle, así el último
   cuadro del video es exactamente el primero y la repetición no tiene costura. */
let primerCuadro = await componer(0, false);
writeFileSync(join(cuadros, "0000.jpg"), primerCuadro);

for (let i = 1; i < TOTAL; i += 1) {
  const buf = await componer(i, true);
  writeFileSync(join(cuadros, `${String(i).padStart(4, "0")}.jpg`), buf);
}

const salida = join(raiz, "contenido", "reels", `${SALIDA}.mp4`);
/* Mezcla del 16:9: misma consola que los verticales, con las escenas como puntos de golpe. */
const efectosSonido = SONIDOS_DIR
  ? planDeSonido({ duracion: DURACION, escenas: ESCENAS, disponibles: await sonidosDelDia({ carpeta: SONIDOS_DIR, fecha: FECHA }), fecha: FECHA, red: RED })
  : [];
/* Trazabilidad: deja en el log qué efecto entró y en qué segundo, para poder auditarlo. Con el nombre
   del archivo se ve en el log si la variedad está funcionando o si siempre entra el mismo sonido. */
if (efectosSonido.length) {
  console.log(
    `Diseño sonoro: ${efectosSonido.map((e) => `${e.tipo}@${e.t.toFixed(2)}s ${e.archivo.split(/[\\/]/).pop()}`).join(" · ")}`
  );
}

const hayVoz = VOZ && existsSync(VOZ);
const hayMusica = AUDIO && existsSync(AUDIO);
const indiceVoz = hayVoz ? (hayMusica ? 2 : 1) : null;
const entradasAudio = [
  ...(hayMusica ? [AUDIO] : []),
  ...(hayVoz ? [VOZ] : []),
  ...efectosSonido.map((e) => e.archivo)
];

const filtroAudio =
  entradasAudio.length
    ? filtroMezcla({
        entradas: entradasAudio,
        efectos: efectosSonido,
        duracion: DURACION,
        desde: 1,
        indiceVoz
      })
    : null;

const ffmpeg = [
  "-y",
  "-loglevel",
  "error",
  "-framerate",
  String(FPS),
  "-i",
  join(cuadros, "%04d.jpg"),
  ...(hayMusica ? ["-ss", String(AUDIO_INICIO), "-i", AUDIO] : []),
  ...(hayVoz ? ["-i", VOZ] : []),
  ...efectosSonido.flatMap((e) => ["-i", e.archivo]),
  "-c:v",
  "libx264",
  "-preset",
  "medium",
  "-crf",
  "20",
  "-pix_fmt",
  "yuv420p",
  "-movflags",
  "+faststart",
  ...(filtroAudio
    ? [
        "-filter_complex",
        filtroAudio,
        "-map",
        "0:v",
        "-map",
        "[aout]",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-shortest"
      ]
    : hayMusica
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
  JSON.stringify(
    {
      video: `contenido/reels/${SALIDA}.mp4`,
      formato: "16:9",
      duracion: DURACION,
      escenas: ESCENAS,
      sonidos: efectosSonido.map((e) => `${e.tipo}@${e.t.toFixed(2)}s`),
      cuadros: TOTAL,
      titular: TITULAR,
      kicker: KICKER,
      beneficio: TEXTO_BENEFICIO || null,
      fotos: [F1, F2, F3].map((f) => f.split(/[\\/]/).pop())
    },
    null,
    2
  ),
  "utf8"
);

console.log(`ok · contenido/reels/${SALIDA}.mp4 · 16:9 · ${DURACION}s · ${ESCENAS} escenas · ${TOTAL} cuadros`);


