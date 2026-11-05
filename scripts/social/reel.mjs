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
import { planDeSonido, filtroMezcla, sonidosDelDia } from "./sonido.mjs";

/* 240 cuadros de 1080x1920 saturan la caché de sharp y el proceso muere por memoria. */
sharp.cache(false);
sharp.concurrency(1);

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
const DURACION_PEDIDA = valor("duracion", null);
const ANCHO = 1080;
const ALTO = 1920;
const MARGEN = 78;

const FOTO = valor("foto", join(raiz, "public", "assets", "ia", "mujeres-festejo.jpg"));
const LOGO = join(raiz, "public", "assets", "logo-fulbito-transparente.png");
const KICKER = valor("kicker", "PARA EL QUE ORGANIZA");
const TITULAR = (valor("titular", "Cerrá el año\\ncon la final") ?? "").replace(/\\n/g, "\n");
const STICKER = valor("sticker", "GRATIS");
/* La letra chica del GRATIS: dice qué es gratis y qué no. Va en la misma pieza, no en otra publicación,
   porque el que lee el sello se queda con esa idea y no vuelve a buscar la aclaración. */
const MODELO = valor("modelo", "");
const CTA = valor("cta", "Publicá tu torneo");
const SITIO = valor("sitio", "fulbitoarena.com.ar");
const nombre = valor("salida", `reel-${Date.now()}`);
const GANCHO = valor("gancho", null);
const AUTOR = valor("autor", null);
const FUENTE_GANCHO = valor("fuente", null);
const VOZ = valor("voz", null) ?? valor("locucion", null);

/* ===== TRES MODELOS, TRES DURACIONES (23/10/2026) =====
 *
 *   impacto     4,4 s  hiper corto: un golpe visual, sin gancho, cierre de medio segundo.
 *   clasico     8,6 s  el de siempre: gancho, producto y cierre. Es el que ya funcionaba.
 *   documental   14 s  dos escenas con corte seco, la segunda respira y el cierre dura tres segundos.
 *
 * Lo que dicen los datos que salieron de 13,5 millones de clips (OpusClip, abril 2026): los ganchos
 * visuales aparecen en el 0,04% de los videos —son el diferencial más barato que hay—, las
 * transiciones duran menos de 0,4 s y los intros más de dos segundos matan la retención. Por eso el
 * impacto no tiene intro y el documental corta en seco en vez de disolver.
 */
const ESTILO = valor("estilo", "clasico");
const BENEFICIO = valor("beneficio", "");
/* Tres beneficios separados por barra: los usa el modelo "tres", uno por tarjeta. */
const BENEFICIOS = valor("beneficios", "");
const FOTO2 = valor("foto2", null);
const FOTO3 = valor("foto3", null);
/* Con gancho, el reel dura dos segundos más: primero el golpe, después el producto. */
const HOOK = GANCHO ? 2.4 : 0;

/* ===== EL CATÁLOGO =====
 * Ocho modelos, no tres. Tres se agotan en una semana; ocho dan dos semanas sin repetir y, como cada
 * uno tiene una estructura distinta (no solo distinto texto), el feed no se lee como plantilla.
 *
 *   impacto     4,4 s  titular + sello + cierre. Sin intro: entra directo.
 *   cartel      5,0 s  sin foto: tipografía sobre color pleno. Corta el ritmo del feed.
 *   dato        5,4 s  una palabra gigante sobre la foto (GRATIS, 3.000, tu categoría).
 *   cita        6,2 s  frase de cancha con autor, fondo oscuro y serif.
 *   banda       7,4 s  foto arriba, banda de color abajo con el beneficio.
 *   clasico     8,6 s  gancho, producto y cierre. El de siempre.
 *   recap      12,0 s  tres fotos en secuencia y cierre largo.
 *   documental 14,0 s  dos escenas con corte seco.
 *
 * `fotos` dice cuántas imágenes necesita: el generador le pasa una, dos o tres según el modelo.
 */
const CATALOGO = {
  impacto: { duracion: 4.4, fotos: 1 },
  cartel: { duracion: 5.0, fotos: 0 },
  dato: { duracion: 5.4, fotos: 1 },
  cita: { duracion: 6.2, fotos: 1 },
  banda: { duracion: 7.4, fotos: 1 },
  clasico: { duracion: GANCHO ? 8.6 : 7.6, fotos: 1 },
  tres: { duracion: 9.4, fotos: 1 },
  documental: { duracion: 14.0, fotos: 2 }
};

const MODELO_REEL = CATALOGO[ESTILO] ?? CATALOGO.clasico;
const DURACION = Number(DURACION_PEDIDA ?? MODELO_REEL.duracion);
/* Momentos del corte seco. */
const CORTE = ESTILO === "documental" ? 7.0 : Infinity;
const CIERRE = ESTILO === "documental" ? 10.6 : Infinity;
/* Cortes del recap: tres fotos, dos empalmes. */
const CORTES_RECAP = ESTILO === "recap" ? [2.2, 4.4] : [];
const TOTAL = FPS * DURACION;
const audio = valor("audio", null);
/* Carpeta de efectos de sonido. Si no se pasa, el motor suena exactamente como antes. */
const SONIDOS_DIR = valor("sonidos", null);
/* Fecha de la pieza: con ella se rota la biblioteca de efectos (26/10/2026). Misma fecha, mismo
   sonido; fecha nueva, otro archivo. Sin fecha, la rotación arranca por el primero. */
const FECHA = valor("fecha", null);
/* CLAVE DE ROTACIÓN DE SONIDO: FECHA + RED (27/10/2026).
   La rotación miraba solo la fecha, así que los cuatro verticales del mismo día —IG, FB, Short y
   TikTok— elegían exactamente los mismos tres efectos. Ahora la clave incluye la red: el mismo día
   suena distinto en cada pantalla. La descarga diaria de Freesound sigue usando la fecha real, para
   no bajar un efecto nuevo por red. */
const RED = valor("red", null);
/* Desde qué segundo arranca la pista. Cambia cada vez para que el mismo tema no suene igual. */
let AUDIO_INICIO = Math.max(0, Number(valor("audio-inicio", "0")) || 0);

/* Si el punto de entrada cae más allá del final de la pista, ffmpeg con -shortest devuelve un video
   de cero segundos. Pasó con dos pruebas. Se recorta el inicio para que siempre quede música. */
function acotarInicioDeAudio() {
  if (!audio || !existsSync(audio)) return;
  try {
    const salida = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audio], {
      encoding: "utf8"
    });
    const total = Number(String(salida).trim());
    if (Number.isFinite(total) && total > 0) {
      const maximo = Math.max(0, total - DURACION - 0.2);
      if (AUDIO_INICIO > maximo) AUDIO_INICIO = Math.max(0, Math.floor(maximo));
    }
  } catch {
    /* sin ffprobe se usa lo que vino por argumento */
  }
}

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


/** Gancho: la frase entra letra por letra sobre fondo oscuro. Es lo que retiene los dos segundos. */
function capaGancho(t) {
  const piezas = [];
  const fondo = easeOutCubic(ventana(t, 0, 0.5));
  piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.85 * fondo}"/>`);

  const salida = 1 - easeOutCubic(ventana(t, 2.3, 2.8));

    /* El gancho aparece por palabras, no letra por letra: deletrear retrasa la comprensión y los
     primeros dos segundos son todo lo que hay. Cada palabra entra con un golpe de escala. */
  const palabras = GANCHO.split(" ");
  const visibles = Math.max(0, Math.min(palabras.length, Math.floor((t - 0.12) / 0.11) + 1));
  const textoVisible = palabras.slice(0, visibles).join(" ");

  const tam = 104;
  const lineas = envolver(textoVisible, Math.floor((ANCHO - MARGEN * 2) / (tam * 0.5))).slice(0, 4);
  const dibujadas = lineas;
  /* Golpe: entra un 12% más grande y se acomoda en 0,3 s. */
  const golpe = 1.12 - 0.12 * easeOutCubic(ventana(t, 0, 0.32));

  const altoTexto = dibujadas.length * tam * 1.18;
  const inicio = ALTO / 2 - altoTexto / 2 + tam * 0.8;

  piezas.push(
    dibujadas
      .map(
        (linea, i) =>
          `<text x="${ANCHO / 2}" y="${inicio + i * tam * 1.18}" fill="#ffffff" font-family="Georgia,'Times New Roman',serif" font-size="${tam}" text-anchor="middle" opacity="${salida}" transform="translate(${ANCHO / 2} ${ALTO / 2}) scale(${golpe}) translate(${-ANCHO / 2} ${-ALTO / 2})">${escapar(linea)}</text>`
      )
      .join("\n")
  );

  if (AUTOR) {
    const aparece = easeOutCubic(ventana(t, 1.9, 2.3));
    piezas.push(
      `<text x="${ANCHO / 2}" y="${inicio + altoTexto + 76}" fill="${ACENTO}" font-family="${FUENTE}" font-size="30" font-weight="900" text-anchor="middle" opacity="${aparece * salida}">${escapar(AUTOR)}</text>`
    );
    if (FUENTE_GANCHO) {
      piezas.push(
        `<text x="${ANCHO / 2}" y="${inicio + altoTexto + 112}" fill="#ffffff" opacity="${0.5 * aparece * salida}" font-family="'Segoe UI',system-ui,sans-serif" font-size="20" text-anchor="middle">${escapar(FUENTE_GANCHO)}</text>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">${piezas.join("\n")}</svg>`;
}

/** Capa de producto: el instante t ya descontado el gancho. */
function capaProducto(t) {
  const piezas = [];

  /* Todo lo anterior se desvanece cuando entra el cierre: taparlo con una capa semitransparente
     dejaba el titular fantasma detrás. */
  const cierreIn = easeOutCubic(ventana(t, 3.2, 3.8));
  const resto = 1 - cierreIn;

  /* Kicker */
  const k = easeOutCubic(ventana(t, 0.08, 0.55));
  if (k > 0) {
    piezas.push(
      `<text x="${MARGEN}" y="${1010 - (1 - k) * 24}" opacity="${k * resto}" fill="${ACENTO}" font-family="${FUENTE}" font-size="30" font-weight="900" letter-spacing="4">${escapar(KICKER)}</text>`
    );
  }

  /* Titulares, uno por línea */
  /* Entrada original (24/10/2026): la prueba de golpes se revirtió porque el cambio no se percibía
     y solo afectaba al titular. Queda como estaba. */
  lineas.forEach((linea, i) => {
    const ini = 0.22 + i * 0.3;
    const p = easeOutCubic(ventana(t, ini, ini + 0.7));
    if (p > 0) {
      piezas.push(
        `<text x="${MARGEN}" y="${1100 + i * 92 - (1 - p) * 46}" opacity="${p * resto}" fill="#ffffff" font-family="${FUENTE}" font-size="84" font-weight="900" letter-spacing="-1.6">${escapar(linea)}</text>`
      );
      /* Subrayado que crece bajo la última palabra de la primera línea */
      if (i === 0) {
        piezas.push(
          `<rect x="${MARGEN}" y="${1124}" width="${260 * p * resto}" height="8" rx="4" fill="${ACENTO}"/>`
        );
      }
    }
  });

  /* Sticker con golpe */
  const s = easeOutBack(ventana(t, 1.25, 1.7));
  if (s > 0) {
    const anchoSticker = Math.min(620, STICKER.length * 31 + 60);
    piezas.push(
      `<g transform="translate(${MARGEN + 4} ${1390}) rotate(-3.5) scale(${s})" opacity="${resto}">
        <rect width="${anchoSticker}" height="82" rx="12" fill="${ACENTO}"/>
        <text x="30" y="56" fill="#101010" font-family="${FUENTE}" font-size="38" font-weight="900">${escapar(STICKER)}</text>
      </g>`
    );
  }

  /* La leyenda del modelo: entra con el sticker, un escalón abajo, en blanco y chica. No compite con
     el titular ni con el botón; está para que nadie se lleve una idea equivocada del sello. */
  if (MODELO && s > 0) {
    piezas.push(
      `<text x="${MARGEN + 8}" y="${1503}" opacity="${0.9 * s * resto}" fill="#ffffff" font-family="'Segoe UI',system-ui,sans-serif" font-size="25" font-weight="600">${escapar(MODELO)}</text>`
    );
  }

  /* Botón que respira (palpitación suave) */
  const b = easeOutCubic(ventana(t, 2.0, 2.4));
  if (b > 0) {
    const pulso = 1 + Math.sin((t - 2.0) * 3.2) * 0.012 * b;
    piezas.push(
      `<g transform="translate(${ANCHO / 2} ${1610}) scale(${pulso}) translate(${-ANCHO / 2} ${-1610})" opacity="${b * resto}">
        <rect x="${MARGEN}" y="1560" width="${ANCHO - MARGEN * 2}" height="96" rx="48" fill="${ACENTO}"/>
        <text x="${ANCHO / 2}" y="1623" fill="#101010" font-family="${FUENTE}" font-size="32" font-weight="900" text-anchor="middle">${escapar(CTA)}</text>
      </g>`
    );
  }

  /* Cierre: oscurece, entra el logo y se escribe la dirección */
  const cierre = easeOutCubic(ventana(t, 5.0, 5.7));
  if (cierre > 0) {
    /* Opaco: si deja pasar la foto y el titular anterior, el cierre se lee sucio. */
    piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.88 * cierre}"/>`);
    const logoEscala = 0.7 + 0.3 * cierre;
    piezas.push(
      `<image href="${logoBase64}" x="${ANCHO / 2 - 80 * logoEscala}" y="${ALTO / 2 - 330 * logoEscala}" width="${160 * logoEscala}" height="${160 * logoEscala}" opacity="${cierre}"/>`
    );

    const escritas = Math.floor(acotar((t - 3.9) / 1.5) * SITIO.length);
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
    const subrayado = acotar((t - 4.1) / 1.0);
    piezas.push(
      `<rect x="${ANCHO / 2 - 200 * subrayado}" y="${ALTO / 2 + 16}" width="${400 * subrayado}" height="6" rx="3" fill="${ACENTO}" opacity="0.9"/>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">${piezas.join("\n")}</svg>`;
}

/* ===== PIEZAS COMPARTIDAS POR LOS MODELOS NUEVOS ===== */

const svgDe = (piezas) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}" viewBox="0 0 ${ANCHO} ${ALTO}">${piezas.join("\n")}</svg>`;

/** Barra fina al pie: le dice al que mira que esto termina. Sube la retención sin tapar nada. */
function barraDeProgreso(t) {
  const avance = acotar(t / DURACION);
  return `<rect x="0" y="${ALTO - 9}" width="${ANCHO}" height="9" fill="#ffffff" opacity="0.14"/><rect x="0" y="${ALTO - 9}" width="${Math.round(ANCHO * avance)}" height="9" fill="${ACENTO}"/>`;
}

/** Cierre: logo, sitio que se escribe y una línea de apoyo. Sirve a los tres modelos. */
function capaCierre(t) {
  const piezas = [];
  const entra = easeOutCubic(ventana(t, 0, 0.42));
  piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.93 * entra}"/>`);

  const escala = 0.9 + 0.1 * easeOutCubic(ventana(t, 0, 0.55));
  const lado = 320;
  piezas.push(
    `<image x="${(ANCHO - lado * escala) / 2}" y="${ALTO / 2 - 250}" width="${lado * escala}" height="${lado * escala}" href="${logoBase64}" opacity="${entra}"/>`
  );

  /* La escritura tiene que terminar antes de que el video corte: en los modelos cortos el cierre
     dura menos de dos segundos y la URL quedaba a medio escribir. */
  const escritas = Math.floor(acotar((t - 0.3) / 0.6) * SITIO.length);
  const cursor = t > 0.3 && t < 1.05 ? "▌" : "";
  piezas.push(
    `<text x="${ANCHO / 2}" y="${ALTO / 2 + 170}" fill="#ffffff" font-family="${FUENTE}" font-size="54" text-anchor="middle" letter-spacing="1" opacity="${entra}">${escapar(SITIO.slice(0, escritas))}<tspan fill="${ACENTO}" opacity="0.9">${cursor}</tspan></text>`
  );

  if (t > 0.9) {
    const apoyo = easeOutCubic(ventana(t, 0.9, 1.4));
    piezas.push(
      `<text x="${ANCHO / 2}" y="${ALTO / 2 + 232}" fill="#ffffff" opacity="${0.6 * apoyo}" font-family="'Segoe UI',system-ui,sans-serif" font-size="28" text-anchor="middle" letter-spacing="0.5">Torneos, ligas y canchas · gratis para organizar</text>`
    );
  }
  return svgDe(piezas);
}

/** Texto con separación de canales en los primeros cuadros: el golpe se lee como error de cinta. */
function conSplit(linea, y, tam, opacidad, golpe) {
  if (golpe <= 0.02) {
    return `<text x="${ANCHO / 2}" y="${y}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${opacidad}" transform="translate(${ANCHO / 2} ${y}) scale(${1.06 - 0.06 * (1 - golpe)}) translate(${-ANCHO / 2} ${-y})">${escapar(linea)}</text>`;
  }
  const d = 7 * golpe;
  const corrimiento = `translate(${ANCHO / 2} ${y}) scale(${1.08 - 0.08 * (1 - golpe)}) translate(${-ANCHO / 2} ${-y})`;
  return [
    `<text x="${ANCHO / 2 - d}" y="${y}" fill="#00e5ff" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${0.55 * golpe * opacidad}" transform="${corrimiento}">${escapar(linea)}</text>`,
    `<text x="${ANCHO / 2 + d}" y="${y}" fill="#ff2d95" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${0.55 * golpe * opacidad}" transform="${corrimiento}">${escapar(linea)}</text>`,
    `<text x="${ANCHO / 2}" y="${y}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${opacidad}" transform="${corrimiento}">${escapar(linea)}</text>`
  ].join("\n");
}

/* ===== MODELO IMPACTO · 4,4 s =====
   Sin intro y sin gancho aparte: el titular arranca en el cuadro 7. Es el formato que se consume
   entero o se saltea en el primer segundo, así que no hay tiempo para presentarse. */
function capaImpacto(t) {
  if (t >= 2.75) return capaCierre(t - 2.75);

  const piezas = [];
  const entraKicker = easeOutCubic(ventana(t, 0.08, 0.34));
  piezas.push(
    `<text x="${ANCHO / 2}" y="${ALTO / 2 - 430 + (1 - entraKicker) * 26}" fill="${ACENTO}" font-family="${FUENTE}" font-size="34" letter-spacing="6" text-anchor="middle" opacity="${entraKicker}">${escapar(KICKER)}</text>`
  );

  const palabras = TITULAR.replace(/\n/g, " ").split(/\s+/).filter(Boolean);
  const visibles = acotar(Math.floor((t - 0.22) / 0.085) + 1, 0, palabras.length);
  const lineasTitular = envolver(palabras.slice(0, visibles).join(" "), 15).slice(0, 3);
  const tam = 92;
  const altoTexto = lineasTitular.length * tam * 1.1;
  const base = ALTO / 2 - altoTexto / 2 + tam * 0.2;
  const golpe = 1 - easeOutCubic(ventana(t, 0.2, 0.5));

  lineasTitular.forEach((linea, i) => {
    const entra = easeOutCubic(ventana(t, 0.2 + i * 0.09, 0.45 + i * 0.09));
    piezas.push(conSplit(linea, base + i * tam * 1.1, tam, entra, i === 0 ? golpe : 0));
  });

  /* El sello entra con rebote, apenas girado: es el gesto que hace que se lea como cartel y no como placa. */
  if (t > 1.55) {
    const p = acotar((t - 1.55) / 0.34);
    const rebote = Math.min(1.08, easeOutBack(p));
    const giro = -3 + 1.5 * p;
    const y = ALTO / 2 + altoTexto / 2 + 120;
    piezas.push(
      `<g transform="translate(${ANCHO / 2} ${y}) rotate(${giro}) scale(${rebote})"><rect x="-190" y="-46" width="380" height="92" rx="14" fill="${ACENTO}"/><text x="0" y="2" fill="#0a1a12" font-family="${FUENTE}" font-size="46" text-anchor="middle" dominant-baseline="middle">${escapar(STICKER)}</text></g>`
    );
  }

  if (t > 2.0) {
    const p = easeOutCubic(ventana(t, 2.0, 2.35));
    piezas.push(
      `<text x="${ANCHO / 2}" y="${ALTO / 2 + altoTexto / 2 + 240}" fill="#ffffff" opacity="${0.85 * p}" font-family="'Segoe UI',system-ui,sans-serif" font-size="30" text-anchor="middle">${escapar(CTA)}</text>`
    );
  }

  return svgDe(piezas);
}

/* ===== MODELO DOCUMENTAL · 14 s =====
   Dos escenas. La primera presenta con el titular; el corte en seco (cuadro exacto, sin disolvencia)
   cambia la foto y la segunda escena cuenta el beneficio con otra voz. El cierre respira tres
   segundos, que es lo que permite que el logo se lea sin apurar. */
function capaDocumental(t) {
  if (t < HOOK) return capaGancho(t);
  if (t < CORTE) return capaProducto(t - HOOK);
  if (t >= CIERRE) return capaCierre(t - CIERRE);

  /* Escena B: el beneficio, en dos o tres líneas, entrando desde abajo. */
  const piezas = [];
  const local = t - CORTE;
  const entrando = easeOutCubic(ventana(local, 0.1, 0.55));
  const texto = (BENEFICIO || CTA).replace(/\s+/g, " ").trim();
  const lineasB = envolver(texto, 22).slice(0, 4);
  const tamB = 76;
  const altoB = lineasB.length * tamB * 1.16;
  const inicioB = ALTO / 2 - altoB / 2 + tamB * 0.8;

  piezas.push(
    `<rect x="${MARGEN - 22}" y="${inicioB - tamB - 26}" width="6" height="${altoB + 40}" fill="${ACENTO}" opacity="${entrando}"/>`
  );
  lineasB.forEach((linea, i) => {
    const aparecer = easeOutCubic(ventana(local, 0.12 + i * 0.1, 0.5 + i * 0.1));
    piezas.push(
      `<text x="${MARGEN}" y="${inicioB + i * tamB * 1.16 + (1 - aparecer) * 30}" fill="#ffffff" font-family="${FUENTE}" font-size="${tamB}" opacity="${aparecer}">${escapar(linea)}</text>`
    );
  });

  const sello = easeOutCubic(ventana(local, 0.9, 1.4));
  piezas.push(
    `<g transform="translate(${ANCHO / 2} ${inicioB + altoB + 120}) scale(${0.92 + 0.08 * sello})" opacity="${sello}"><rect x="-175" y="-44" width="350" height="88" rx="12" fill="${ACENTO}"/><text x="0" y="1" fill="#0a1a12" font-family="${FUENTE}" font-size="42" text-anchor="middle" dominant-baseline="middle">${escapar(STICKER)}</text></g>`
  );
  piezas.push(
    `<text x="${ANCHO / 2}" y="${inicioB + altoB + 214}" fill="#ffffff" opacity="${0.7 * sello}" font-family="'Segoe UI',system-ui,sans-serif" font-size="28" text-anchor="middle">${escapar(CTA)}</text>`
  );

  return svgDe(piezas);
}

/* ===== MODELO CARTEL · 5,0 s =====
   Sin foto. Tipografía sobre verde profundo. Sirve para cortar el ritmo del feed, que es lo que más
   se agradece después de tres piezas seguidas con imagen. */
function capaCartel(t) {
  if (t >= 3.4) return capaCierre(t - 3.4);
  const piezas = [];
  const k = easeOutCubic(ventana(t, 0.05, 0.3));
  piezas.push(
    `<text x="${MARGEN}" y="440" fill="${ACENTO}" font-family="${FUENTE}" font-size="32" letter-spacing="6" opacity="${k}">${escapar(KICKER)}</text>`
  );

  const palabras = TITULAR.replace(/\n/g, " ").split(/\s+/).filter(Boolean);
  const visibles = acotar(Math.floor((t - 0.2) / 0.11) + 1, 0, palabras.length);
  const lineas = envolver(palabras.slice(0, visibles).join(" "), 13).slice(0, 4);
  const tam = 116;
  const alto = lineas.length * tam * 1.08;
  const base = ALTO / 2 - alto / 2 + tam * 0.8;
  const golpe = 1 - easeOutCubic(ventana(t, 0.2, 0.5));
  lineas.forEach((linea, i) => piezas.push(conSplit(linea, base + i * tam * 1.08, tam, 1, i === 0 ? golpe : 0)));

  const barra = easeOutCubic(ventana(t, 1.7, 2.2));
  piezas.push(`<rect x="${MARGEN}" y="${base + alto + 34}" width="${520 * barra}" height="8" fill="${ACENTO}"/>`);
  if (t > 2.2) {
    const p = easeOutCubic(ventana(t, 2.2, 2.6));
    piezas.push(
      `<text x="${MARGEN}" y="${base + alto + 108}" fill="#ffffff" opacity="${0.82 * p}" font-family="'Segoe UI',system-ui,sans-serif" font-size="32">${escapar(STICKER)} · ${escapar(CTA)}</text>`
    );
  }
  return svgDe(piezas);
}

/* ===== MODELO DATO · 5,4 s =====
   Una palabra gigante sobre la foto. El ojo lee una sola cosa y no compite con nada. */
function capaDato(t) {
  if (t >= 3.8) return capaCierre(t - 3.8);
  const piezas = [];
  const palabra = (STICKER || "GRATIS").toUpperCase();
  const escala = 1.09 - 0.09 * easeOutCubic(ventana(t, 0.08, 0.5));
  const y = ALTO / 2 - 30;
  piezas.push(
    `<text x="${ANCHO / 2}" y="${y}" fill="${ACENTO}" font-family="${FUENTE}" font-size="${palabra.length > 8 ? 150 : 230}" text-anchor="middle" opacity="${easeOutCubic(ventana(t, 0.05, 0.3))}" transform="translate(${ANCHO / 2} ${y}) scale(${escala}) translate(${-ANCHO / 2} ${-y})">${escapar(palabra)}</text>`
  );

  const palabras = TITULAR.replace(/\n/g, " ").split(/\s+/).filter(Boolean);
  const visibles = acotar(Math.floor((t - 0.85) / 0.12) + 1, 0, palabras.length);
  const lineas = envolver(palabras.slice(0, visibles).join(" "), 20).slice(0, 3);
  lineas.forEach((linea, i) =>
    piezas.push(
      `<text x="${ANCHO / 2}" y="${ALTO / 2 + 120 + i * 56}" fill="#ffffff" font-family="${FUENTE}" font-size="48" text-anchor="middle" opacity="${easeOutCubic(ventana(t, 0.85 + i * 0.08, 1.15 + i * 0.08))}">${escapar(linea)}</text>`
    )
  );

  if (t > 2.6) {
    const p = easeOutCubic(ventana(t, 2.6, 3.0));
    piezas.push(
      `<text x="${ANCHO / 2}" y="${ALTO / 2 + 350}" fill="#ffffff" opacity="${0.8 * p}" font-family="'Segoe UI',system-ui,sans-serif" font-size="30" text-anchor="middle">${escapar(CTA)}</text>`
    );
  }
  return svgDe(piezas);
}

/* ===== MODELO CITA · 6,2 s =====
   La frase de cancha con autor. Fondo oscurecido, serif grande: es el formato que se comparte.

   TRES TIEMPOS (23/10/2026). Antes era una sola composición: la frase se escribía palabra por
   palabra en los primeros dos segundos y después quedaba quieta hasta el cierre. Medido, el 58% de
   los cuadros eran idénticos entre sí. Ahora:
     0,0–2,3  frase parte 1, palabra por palabra, con push-in del 12%
     2,3–5,1  corte al autor: la frase completa en serif más chico y golpe de cámara
     5,1–6,2  el fondo se apaga y entran logo y sitio
*/
const ANCHOS_SERIF = {
  " ": 0.3, i: 0.28, l: 0.28, j: 0.28, m: 0.82, w: 0.76, ".": 0.26, ",": 0.26, ":": 0.26,
  "“": 0.5, "”": 0.5, "!": 0.3, "?": 0.4, "·": 0.3, "-": 0.36, "’": 0.24
};
/** Ancho aproximado de Georgia: alcanza para cortar la frase en el espacio entre palabras. */
function anchoSerif(texto, tam) {
  let w = 0;
  for (const c of String(texto)) {
    if (ANCHOS_SERIF[c] != null) w += ANCHOS_SERIF[c];
    else if (c === c.toUpperCase() && c !== c.toLowerCase()) w += 0.68;
    else w += 0.5;
  }
  return w * tam;
}

function capaCita(t) {
  const CORTE_AUTOR = 2.3;
  const CIERRE_CITA = 5.1;
  if (t >= CIERRE_CITA) return capaCierre(t - CIERRE_CITA);

  const piezas = [];
  const texto = (GANCHO || TITULAR).replace(/\n/g, " ").replace(/\s+/g, " ").trim();

  if (t < CORTE_AUTOR) {
    /* ---- Tiempo 1: la frase se arma palabra por palabra sobre líneas fijas ----
       Las líneas se calculan con la frase completa, así el texto no se reacomoda ni salta cuando
       entra cada palabra: el recorte avanza por el espacio entre palabras. */
    piezas.push(
      `<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.45 * easeOutCubic(ventana(t, 0, 0.3))}"/>`
    );

    const tam = 84;
    const lineas = envolver(texto, 16).slice(0, 5);
    const alto = lineas.length * tam * 1.18;
    const base = ALTO / 2 - alto / 2 + tam * 0.8;
    const total = lineas.reduce((n, l) => n + l.split(" ").length, 0);
    /* El texto se arma a lo largo de 1,7 s: si entra todo en medio segundo, la frase queda quieta
       un segundo y medio antes del corte y el plano se lee congelado. */
    const paso = Math.min(0.3, 1.7 / Math.max(1, total));
    let k = 0;

    /* Comilla grande de adorno, fuera del texto para no ensuciar la medida. */
    piezas.push(
      `<text x="${MARGEN - 6}" y="${base - 70}" fill="${ACENTO}" font-family="Georgia,'Times New Roman',serif" font-size="180" opacity="${0.35 * easeOutCubic(ventana(t, 0.05, 0.4))}">“</text>`
    );

    lineas.forEach((linea, i) => {
      const palabras = linea.split(" ");
      const tiempos = palabras.map(() => {
        const cuando = 0.12 + k * paso;
        k += 1;
        return cuando;
      });
      const visibles = tiempos.filter((c) => t >= c).length;
      if (!visibles) return;

      const anchoLinea = anchoSerif(linea, tam);
      const izquierda = ANCHO / 2 - anchoLinea / 2;
      const anchoVisible = anchoSerif(palabras.slice(0, visibles).join(" "), tam) + 12;
      const y = base + i * tam * 1.18;
      const id = `cq${i}`;

      piezas.push(
        `<defs><clipPath id="${id}"><rect x="${izquierda - 10}" y="${y - tam * 0.95}" width="${Math.round(anchoVisible)}" height="${Math.round(tam * 1.35)}"/></clipPath></defs>`
      );
      piezas.push(
        `<g clip-path="url(#${id})"><text x="${ANCHO / 2}" y="${y}" fill="#ffffff" font-family="Georgia,'Times New Roman',serif" font-size="${tam}" text-anchor="middle">${escapar(linea)}</text></g>`
      );
    });

    return svgDe(piezas);
  }

  /* ---- Tiempo 2: corte al autor. La frase completa, más chica, y la firma. ----
     El corte no lleva fundido: entra en dos cuadros, que es lo que hace que se sienta un golpe. */
  const local = t - CORTE_AUTOR;
  const entra = easeOutCubic(ventana(local, 0, 0.14));
  piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.55 * entra}"/>`);

  const tam = 62;
  const lineas = envolver(texto, 22).slice(0, 4);
  const alto = lineas.length * tam * 1.22;
  const base = ALTO / 2 - alto / 2 + tam * 0.8;
  lineas.forEach((linea, i) =>
    piezas.push(
      `<text x="${ANCHO / 2}" y="${base + i * tam * 1.22 + (1 - entra) * 18}" fill="#ffffff" font-family="Georgia,'Times New Roman',serif" font-size="${tam}" text-anchor="middle" opacity="${entra}">${escapar(linea)}</text>`
    )
  );

  const firma = easeOutCubic(ventana(local, 0.12, 0.42));
  if (AUTOR) {
    piezas.push(
      `<text x="${ANCHO / 2}" y="${base + alto + 82}" fill="${ACENTO}" font-family="${FUENTE}" font-size="36" text-anchor="middle" letter-spacing="2" opacity="${firma}">${escapar(AUTOR)}</text>`
    );
  }
  piezas.push(
    `<rect x="${ANCHO / 2 - 80 * firma}" y="${base + alto + 122}" width="${160 * firma}" height="5" fill="${ACENTO}" opacity="${0.85 * firma}"/>`
  );
  return svgDe(piezas);
}

/* ===== MODELO BANDA · 7,4 s =====
   Foto arriba, banda sólida abajo con el beneficio. Es el formato que más se parece a un aviso
   gráfico y el que mejor lee el que no tiene sonido. */
function capaBanda(t) {
  if (t >= 5.4) return capaCierre(t - 5.4);
  const piezas = [];
  const altoBanda = Math.round(ALTO * 0.42);
  const sube = easeOutCubic(ventana(t, 0.15, 0.7));
  const y = ALTO - altoBanda + (1 - sube) * altoBanda;

  piezas.push(`<rect x="0" y="${y}" width="${ANCHO}" height="${altoBanda + 2}" fill="#06120c" opacity="0.95"/>`);
  piezas.push(`<rect x="0" y="${y}" width="${ANCHO}" height="8" fill="${ACENTO}"/>`);

  const texto = (BENEFICIO || TITULAR).replace(/\s+/g, " ").trim();
  const lineas = envolver(texto, 24).slice(0, 4);
  const tam = 56;
  lineas.forEach((linea, i) =>
    piezas.push(
      `<text x="${MARGEN}" y="${y + 96 + i * tam * 1.22}" fill="#ffffff" font-family="'Segoe UI',system-ui,sans-serif" font-size="${tam}" opacity="${easeOutCubic(ventana(t, 0.45 + i * 0.1, 0.8 + i * 0.1))}">${escapar(linea)}</text>`
    )
  );

  const sello = easeOutCubic(ventana(t, 1.5, 1.9));
  piezas.push(
    `<g transform="translate(${MARGEN} ${ALTO - 120}) scale(${0.94 + 0.06 * sello})" opacity="${sello}"><rect x="-8" y="-44" width="${26 + STICKER.length * 26}" height="76" rx="10" fill="${ACENTO}"/><text x="6" y="-4" fill="#0a1a12" font-family="${FUENTE}" font-size="34">${escapar(STICKER)}</text></g>`
  );
  return svgDe(piezas);
}

/* ===== MODELO RECAP · 12 s =====
   Tres fotos, tres líneas, un cierre largo. Es el que más se guarda: cuenta el recorrido completo
   del producto en dos segundos por golpe. */
function capaRecap(t) {
  if (t >= 8.6) return capaCierre(t - 8.6);

  const piezas = [];
  const palabras = TITULAR.replace(/\n/g, " ").split(/\s+/).filter(Boolean);
  const tam3 = Math.ceil(palabras.length / 3);

  if (t < 6.6) {
    const bloque = t < 2.2 ? 0 : t < 4.4 ? 1 : 2;
    const inicio = bloque === 0 ? 0 : bloque === 1 ? 2.2 : 4.4;
    const local = t - inicio;
    const entra = easeOutCubic(ventana(local, 0.05, 0.4));
    const texto = bloque === 2 ? BENEFICIO || CTA : palabras.slice(bloque * tam3, (bloque + 1) * tam3).join(" ");
    const lineas = envolver(texto, 18).slice(0, 4);

    piezas.push(
      `<text x="${MARGEN}" y="${ALTO - 640}" fill="${ACENTO}" font-family="${FUENTE}" font-size="26" letter-spacing="4" opacity="${0.9 * entra}">${bloque + 1} / 3</text>`
    );
    lineas.forEach((linea, i) =>
      piezas.push(
        `<text x="${MARGEN}" y="${ALTO - 520 + i * 68}" fill="#ffffff" font-family="${FUENTE}" font-size="60" opacity="${easeOutCubic(ventana(local, 0.08 + i * 0.07, 0.45 + i * 0.07))}">${escapar(linea)}</text>`
      )
    );
    return svgDe(piezas);
  }

  /* Placa intermedia: el titular completo, sin foto. */
  const local = t - 6.6;
  const entra = easeOutCubic(ventana(local, 0, 0.4));
  piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.9 * entra}"/>`);
  /* Cuatro líneas y cuerpo más chico si hace falta: la placa no puede cortar la frase al medio. */
  const texto = TITULAR.replace(/\n/g, " ");
  const lineas = envolver(texto, 18).slice(0, 4);
  const tam = texto.length > 42 ? 82 : 96;
  const alto = lineas.length * tam * 1.1;
  const base = ALTO / 2 - alto / 2 + tam * 0.8;
  lineas.forEach((linea, i) =>
    piezas.push(
      `<text x="${ANCHO / 2}" y="${base + i * tam * 1.1}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${easeOutCubic(ventana(local, 0.1 + i * 0.08, 0.45 + i * 0.08))}">${escapar(linea)}</text>`
    )
  );
  const crece = easeOutCubic(ventana(local, 0.9, 1.4));
  piezas.push(`<rect x="${ANCHO / 2 - 160 * crece}" y="${base + alto + 40}" width="${320 * crece}" height="6" fill="${ACENTO}"/>`);
  return svgDe(piezas);
}

/* Fotos base, encuadradas a 9:16. La segunda solo existe en el documental. */
acotarInicioDeAudio();

const fotoBase = await sharp(FOTO).resize(ANCHO, ALTO, { fit: "cover", position: "attention" }).toBuffer();
const encuadrarFoto = async (ruta) =>
  ruta && existsSync(ruta)
    ? await sharp(ruta).resize(ANCHO, ALTO, { fit: "cover", position: "attention" }).toBuffer()
    : null;
const fotoBase2 = (await encuadrarFoto(FOTO2)) ?? fotoBase;
const fotoBase3 = (await encuadrarFoto(FOTO3)) ?? fotoBase2;

/* Fondo del modelo cartel: color pleno, sin foto. */
const fondoPleno = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><defs><linearGradient id="g" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#0d2419"/><stop offset="0.55" stop-color="#081a12"/><stop offset="1" stop-color="#040d09"/></linearGradient></defs><rect width="${ANCHO}" height="${ALTO}" fill="url(#g)"/></svg>`
);

/* ===== CIERRE EN BUCLE (23/10/2026) =====
 * El reel se repite solo en el feed. Si termina en el logo y vuelve a la foto, el salto se nota.
 * La técnica: los últimos 0,45 s se disuelven sobre el primer cuadro, así el último frame es igual
 * al primero y la repetición no tiene costura. Es lo que hacen las piezas que "no cortan".
 */
const COLA = Math.round(0.45 * FPS);
const inicioLimpio =
  MODELO_REEL.fotos === 0 ? fondoPleno : await sharp(fotoBase).resize(ANCHO, ALTO, { fit: "cover" }).toBuffer();

/* ===== MODELO TRES · 9,4 s =====
   Tres beneficios completos, uno por tarjeta. Reemplaza al viejo "recap", que partía el titular en
   pedazos de tres palabras y dejaba frases sin sentido ("equipo paga", "una vez", "la fecha").
   Acá cada tarjeta dice una idea entera y se lee en dos segundos. */
function capaLista(t) {
  if (t >= 8.0) return capaCierre(t - 8.0);

  const piezas = [];
  const lista = (BENEFICIOS || TITULAR)
    .split("|")
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 3);

  if (t < 6.6) {
    const indice = Math.min(2, Math.floor(t / 2.2));
    const local = t - indice * 2.2;
    const texto = lista[indice] ?? lista[lista.length - 1] ?? "";
    const lineas = envolver(texto, 20).slice(0, 3);
    const entra = easeOutCubic(ventana(local, 0.05, 0.4));

    /* Número grande y apagado al fondo, como marca de orden. */
    piezas.push(
      `<text x="${ANCHO / 2}" y="${ALTO / 2 - 40}" fill="${ACENTO}" font-family="${FUENTE}" font-size="300" text-anchor="middle" opacity="${0.14 * entra}">${indice + 1}</text>`
    );

    const tam = lineas.length > 2 ? 76 : 92;
    const alto = lineas.length * tam * 1.14;
    const base = ALTO / 2 - alto / 2 + tam * 0.9;
    lineas.forEach((linea, i) =>
      piezas.push(
        `<text x="${ANCHO / 2}" y="${base + i * tam * 1.14 + (1 - easeOutCubic(ventana(local, 0.1 + i * 0.07, 0.45 + i * 0.07))) * 22}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${easeOutCubic(ventana(local, 0.1 + i * 0.07, 0.45 + i * 0.07))}">${escapar(linea)}</text>`
      )
    );

    const barra = easeOutCubic(ventana(local, 1.2, 1.9));
    piezas.push(`<rect x="${ANCHO / 2 - 150 * barra}" y="${base + alto + 40}" width="${300 * barra}" height="6" fill="${ACENTO}"/>`);
    return svgDe(piezas);
  }

  /* Placa final con el titular completo antes del cierre. */
  const local = t - 6.6;
  const entra = easeOutCubic(ventana(local, 0, 0.4));
  piezas.push(`<rect width="${ANCHO}" height="${ALTO}" fill="#06120c" opacity="${0.9 * entra}"/>`);
  const lineas = envolver(TITULAR.replace(/\n/g, " "), 18).slice(0, 4);
  const tam = lineas.length > 2 ? 82 : 96;
  const alto = lineas.length * tam * 1.1;
  const base = ALTO / 2 - alto / 2 + tam * 0.8;
  lineas.forEach((linea, i) =>
    piezas.push(
      `<text x="${ANCHO / 2}" y="${base + i * tam * 1.1}" fill="#ffffff" font-family="${FUENTE}" font-size="${tam}" text-anchor="middle" opacity="${easeOutCubic(ventana(local, 0.08 + i * 0.07, 0.42 + i * 0.07))}">${escapar(linea)}</text>`
    )
  );
  return svgDe(piezas);
}

/* Cada modelo dibuja su capa de texto con la misma firma: (t) => svg. */
const CAPAS = {
  impacto: capaImpacto,
  cartel: capaCartel,
  dato: capaDato,
  cita: capaCita,
  banda: capaBanda,
  tres: capaLista,
  documental: capaDocumental
};

/* Render de los cuadros. */
for (let i = 0; i < TOTAL; i += 1) {
  const t = i / FPS;
  const enCorte = t >= CORTE;

  /* CORTES DE APOYO (23/10/2026).
     Los modelos de una sola foto dejaban el vertical quieto: la misma imagen seis o siete segundos
     se lee como un cartel, no como un reel. Si el motor entrega foto2 y foto3, entran dos planos de
     apoyo a 38% y 68% de la duración. El remate vuelve a la foto principal para que el cierre en
     bucle caiga sobre el primer cuadro. */
  /* Alcanza con la segunda foto: si no hay tercera, el segundo plano vuelve a la principal, que es
     lo que hace un editor cuando tiene dos tomas. */
  const apoya = MODELO_REEL.fotos === 1 && Boolean(FOTO2) && FOTO2 !== FOTO;
  const tApoyo1 = DURACION * 0.38;
  const tApoyo2 = DURACION * 0.68;
  const apoyo1 = apoya && t >= tApoyo1 && t < tApoyo2;
  const apoyo2 = apoya && t >= tApoyo2;

  /* Recap cambia de foto dos veces; documental, una; los de una foto usan los planos de apoyo. */
  const fuente =
    ESTILO === "recap"
      ? t < CORTES_RECAP[0]
        ? fotoBase
        : t < CORTES_RECAP[1]
          ? fotoBase2
          : fotoBase3
      : apoyo2
        ? FOTO3
          ? fotoBase3
          : fotoBase
        : apoyo1
          ? fotoBase2
          : enCorte
            ? fotoBase2
            : fotoBase;

  /* Cada modelo tiene su cámara: el impacto empuja fuerte al principio, el documental va y vuelve
     con el corte, el recap golpea en cada empalme y el resto se queda con el zoom lento. */
  let escala;
  if (ESTILO === "impacto") {
    escala = 1 + 0.12 * easeOutCubic(acotar(t / 0.5)) + 0.03 * acotar(t / DURACION);
  } else if (ESTILO === "documental") {
    escala = enCorte ? 1.09 - 0.07 * acotar((t - CORTE) / Math.max(0.1, DURACION - CORTE)) : 1 + 0.06 * acotar(t / CORTE);
  } else if (ESTILO === "recap") {
    const desdeCorte = t - (t < CORTES_RECAP[0] ? 0 : t < CORTES_RECAP[1] ? CORTES_RECAP[0] : CORTES_RECAP[1]);
    escala = 1.05 - 0.03 * acotar(desdeCorte / 2.2);
  } else if (ESTILO === "cita") {
    /* Cita: la cámara acompaña los tres tiempos del modelo. Push-in del 12% mientras se arma la
       frase, golpe en el corte al autor (1,10 → 1,04) y respiro lento en el cierre. Sin esto caía
       en el zoom lento de 7% y la composición quedaba quieta cuatro segundos y medio. */
    if (t < 2.3) escala = 1 + 0.12 * easeOutCubic(acotar(t / 2.3));
    else if (t < 5.1) {
      /* Golpe en 0,35 s y después deriva: si se queda en 1,04 exacto, hay 1,4 s de cuadro fijo. */
      escala = 1.1 - 0.06 * easeOutCubic(acotar((t - 2.3) / 0.35)) + 0.03 * acotar((t - 2.65) / 2.45);
    } else escala = 1.07 + 0.02 * acotar((t - 5.1) / 1.1);
  } else if (ESTILO === "cartel") {
    escala = 1;
  } else {
    escala = 1 + 0.07 * easeOutCubic(acotar(t / DURACION));
  }

  /* Acento en cada plano de apoyo: el corte de foto necesita un golpe de cámara, si no se lee como
     un salto de diapositiva. Tres por ciento en 260 ms y vuelve. */
  if (apoya) {
    const cerca = Math.min(Math.abs(t - tApoyo1), Math.abs(t - tApoyo2));
    if (cerca < 0.26) escala = 1.09 - 0.03 * acotar(cerca / 0.26);
  }

  /* GOLPE DE CÁMARA (23/10/2026).
     Los modelos de placa (banda, dato, cartel, impacto) tenían una foto quieta con texto encima: se
     sentían estáticos. Ahora la cámara da un golpe de 3% en cada entrada de texto y vuelve. Es el
     recurso más barato que tiene un editor para que un plano respire. */
  if (["banda", "dato", "cartel", "impacto"].includes(ESTILO)) {
    const pulso = Math.max(0, 1 - Math.abs((t % 2.2) - 0.18) / 0.32);
    escala *= 1 + 0.03 * pulso;
  }

  let fondo;
  if (MODELO_REEL.fotos === 0) {
    fondo = fondoPleno;
  } else {
    const anchoZoom = Math.round(ANCHO * escala);
    const altoZoom = Math.round(ALTO * escala);
    fondo = await sharp(fuente)
      .resize(anchoZoom, altoZoom, { fit: "cover" })
      .extract({
        left: Math.round((anchoZoom - ANCHO) / 2),
        top: Math.round((altoZoom - ALTO) * 0.35),
        width: ANCHO,
        height: ALTO
      })
      .toBuffer();
  }

  /* Velo para que el texto se lea sobre cualquier foto. */
  const velo = Buffer.from(
    /* El tramo medio pesa más que antes: con la foto del atardecer el titular quedaba casi sin
       contraste. 0,22 en el centro alcanza sin apagar la imagen. */
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.45"/><stop offset="0.35" stop-color="#000" stop-opacity="0.22"/><stop offset="0.62" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0.94"/></linearGradient></defs><rect width="${ANCHO}" height="${ALTO}" fill="url(#v)"/></svg>`
  );

  const capaTexto = CAPAS[ESTILO] ? CAPAS[ESTILO](t) : GANCHO && t < HOOK ? capaGancho(t) : capaProducto(t - HOOK);
  const texto = Buffer.from(capaTexto);

  /* Destellos: uno por corte. En el documental el corte es a mitad de video; en el clásico, al
     entrar y al empezar el cierre. Son el pattern interrupt que obliga a mirar de nuevo. */
  let destello = 0;
  if (ESTILO === "documental") {
    destello = Math.max(0, 1 - Math.abs(t - CORTE) / 0.1) * 0.9;
  } else if (ESTILO === "recap") {
    destello = Math.max(...CORTES_RECAP.map((c) => Math.max(0, 1 - Math.abs(t - c) / 0.09))) * 0.8;
  } else if (ESTILO === "cita") {
    /* Un destello mínimo en el corte al autor: el cambio de cuerpo de letra solo no alcanza. */
    destello = Math.max(0, 1 - Math.abs(t - 2.3) / 0.09) * 0.7;
  } else if (HOOK > 0) {
    destello =
      t < HOOK
        ? Math.max(0, 1 - Math.abs(t - HOOK) / 0.12)
        : Math.max(0, 1 - Math.abs(t - (HOOK + 3.0)) / 0.1) * 0.7;
  }

  const capas = [
    { input: velo, top: 0, left: 0 },
    { input: await sharp(texto).png().toBuffer(), top: 0, left: 0 },
    {
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}">${barraDeProgreso(t)}</svg>`
      ),
      top: 0,
      left: 0
    }
  ];
  if (destello > 0.02) {
    capas.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><rect width="${ANCHO}" height="${ALTO}" fill="#ffffff" opacity="${0.16 * destello}"/></svg>`
      ),
      top: 0,
      left: 0
    });
  }

  /* Cola de bucle: disuelve hacia el primer cuadro para que el último frame sea igual al primero. */
  if (i >= TOTAL - COLA) {
    const avance = (i - (TOTAL - COLA)) / COLA;
    capas.push({
      input: await sharp(inicioLimpio).ensureAlpha(Math.min(1, avance)).png().toBuffer(),
      top: 0,
      left: 0
    });
  }

  await sharp(fondo)
    .composite(capas)
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    .toFile(join(cuadros, `${String(i).padStart(4, "0")}.jpg`));
}

/* DISEÑO SONORO (24/10/2026).
   Con carpeta de efectos, la mezcla pasa a música + golpes con ducking y techo de sonoridad.
   Sin carpeta, el audio se arma exactamente igual que antes. */
const efectosSonido = SONIDOS_DIR
  ? planDeSonido({ duracion: DURACION, escenas: 3, disponibles: await sonidosDelDia({ carpeta: SONIDOS_DIR, fecha: FECHA }), fecha: FECHA, red: RED })
  : [];
/* Trazabilidad: deja en el log qué efecto entró y en qué segundo, para poder auditarlo. Con el nombre
   del archivo se ve en el log si la variedad está funcionando o si siempre entra el mismo sonido. */
if (efectosSonido.length) {
  console.log(
    `Diseño sonoro: ${efectosSonido.map((e) => `${e.tipo}@${e.t.toFixed(2)}s ${e.archivo.split(/[\\/]/).pop()}`).join(" · ")}`
  );
}

const hayVoz = VOZ && existsSync(VOZ);
const hayMusica = audio && existsSync(audio);
const indiceVoz = hayVoz ? (hayMusica ? 2 : 1) : null;
const entradasAudio = [
  ...(hayMusica ? [audio] : []),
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

/* El grado de color tiene que viajar dentro del mismo filter_complex: ffmpeg rechaza -vf
   combinado con -filter_complex en la misma salida. */
const filtroCompleto = filtroAudio
  ? `${filtroAudio};[0:v]eq=saturation=1.05:contrast=1.03,vignette=PI/6[vout]`
  : null;

const video = join(salida, `${nombre}.mp4`);
execFileSync(
  "ffmpeg",
  [
    "-y",
    "-framerate", String(FPS),
    "-i", join(cuadros, "%04d.jpg"),
    ...(hayMusica ? [...(AUDIO_INICIO > 0 ? ["-ss", String(AUDIO_INICIO)] : []), "-i", audio] : []),
    ...(hayVoz ? ["-i", VOZ] : []),
    ...efectosSonido.flatMap((e) => ["-i", e.archivo]),
    /* Grado de color y viñeteado suaves: es la diferencia entre un frame de presentación y una
       pieza de agencia. No cambia el encuadre ni tapa texto. */
    ...(filtroCompleto ? [] : ["-vf", "eq=saturation=1.05:contrast=1.03,vignette=PI/6"]),
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-profile:v", "high",
    "-crf", "20",
    "-movflags", "+faststart",
    /* Un poco por debajo del techo: varias pistas vienen masterizadas al límite y el AAC termina
       clipando. -2.5 dB deja margen sin que suene bajo en el celular. */
    ...(filtroAudio
      ? [
          "-filter_complex",
          filtroCompleto,
          "-map",
          "[vout]",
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
    video
  ],
  { stdio: "pipe" }
);

rmSync(cuadros, { recursive: true, force: true });

writeFileSync(
  join(salida, `${nombre}.json`),
  JSON.stringify(
    {
      video: `contenido/reels/${nombre}.mp4`,
      estilo: ESTILO,
      sonidos: efectosSonido.map((e) => `${e.tipo}@${e.t.toFixed(2)}s`),
      duracion: DURACION,
      fps: FPS,
      cuadros: TOTAL,
      titular: TITULAR,
      gancho: GANCHO,
      beneficio: BENEFICIO || null,
      fotos: [FOTO, FOTO2].filter(Boolean).map((f) => f.split(/[\\/]/).pop())
    },
    null,
    2
  ),
  "utf8"
);

console.log(`ok · contenido/reels/${nombre}.mp4 · ${ESTILO} · ${DURACION}s · ${TOTAL} cuadros`);


