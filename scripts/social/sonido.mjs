#!/usr/bin/env node
/**
 * DISEÑO SONORO (24/10/2026).
 *
 * El motor ya tenía música. Lo que faltaba es el resto de la banda sonora: los golpes, los
 * ambientes y los remates que hacen que un reel se sienta producido en vez de musicalizado.
 *
 * LA REGLA QUE GOBIERNA TODO ESTO: sumar capas NO es sumar volumen. Si cada efecto entra a su
 * volumen natural, en un celular el resultado es un colchón de ruido donde no se entiende nada.
 * Por eso hay tres mecanismos que trabajan juntos:
 *
 *   1. SEPARACIÓN DE FRECUENCIAS. La música va con pasa-altos en 55 Hz y pasa-bajos en 16,5 kHz:
 *      se le quita el sub que solo hace vibrar el teléfono y el aire de arriba que no aporta. Los
 *      efectos van con pasa-altos en 110 Hz y un realce suave en 3,2 kHz, que es donde el oído
 *      humano es más sensible: así se oyen nítidos sin subirles el nivel.
 *   2. DUCKING (sidechain). Cuando entra un golpe, la música baja sola unos 6 dB y vuelve en
 *      160 ms. Es lo que hace un operador de radio: la voz manda, la música cede. Sin esto, el
 *      efecto y la música pelean y el conjunto suena sucio.
 *   3. TECHO DE SONORIDAD. Todo el bus pasa por loudnorm a -14 LUFS integrados y -1,5 dBTP, que es
 *      la referencia de las plataformas, y después por un limitador. Nunca se entrega algo que
 *      sature en auriculares baratos.
 *
 * DÓNDE VAN LOS SONIDOS. No en cualquier lado: en los cortes de escena y en el remate. Un reel de
 * 14 segundos lleva como máximo cuatro. Más que eso deja de ser diseño y pasa a ser acumulación.
 *
 * LICENCIAS. Freesound mezcla licencias. Acá solo se aceptan Creative Commons 0 y Attribution,
 * y se guarda autor y licencia de cada archivo para poder acreditar.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const API = "https://freesound.org/apiv2";

/* Niveles y colores de la mezcla. Están acá arriba para poder ajustarlos sin tocar la lógica. */
export const MEZCLA = {
  musicaAlto: 55, // Hz — fuera el sub que solo gasta energía
  musicaBajo: 16500, // Hz
  musicaDb: -2.5,
  efectoAlto: 110, // Hz
  presenciaHz: 3200, // donde el oído es más sensible
  presenciaDb: 3,
  efectoDb: -13, // el efecto se oye por contraste, no por volumen
  /* Un ambiente de cancha puede durar 30 s. Sin recorte se arrastraría debajo de todo el reel y
     eso es exactamente el ruido acumulado que hay que evitar. Cada efecto dura 1,6 s como máximo. */
  efectoMax: 1.6,
  duckUmbral: 0.03,
  duckRatio: 6,
  duckAtaque: 8, // ms
  duckLiberacion: 160, // ms
  lufs: -14,
  techoDb: -1.5,
  limitador: 0.891, // -1 dBFS en escala lineal: alimiter no acepta dB
  maxEfectos: 4
};

export function claveFreesound() {
  return process.env.FREESOUND_API_KEY || null;
}

/** Busca sonidos en Freesound. Devuelve [] si no hay clave o si la API falla: nunca lanza. */
export async function buscarSonidos({ consulta, cantidad = 12 } = {}) {
  const token = claveFreesound();
  if (!token) return [];
  const campos = "id,name,previews,license,username,duration,tags";
  const filtro = 'license:"Creative Commons 0" OR license:"Attribution"';
  const url =
    `${API}/search/text/?query=${encodeURIComponent(consulta)}` +
    `&filter=${encodeURIComponent(filtro)}&fields=${campos}&page_size=${cantidad}&token=${token}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) {
      console.error(`Freesound ${r.status}: ${(await r.text()).slice(0, 200)}`);
      return [];
    }
    const j = await r.json();
    return (j?.results ?? []).map((s) => ({
      id: s.id,
      nombre: s.name,
      autor: s.username,
      licencia: s.license,
      duracion: s.duration,
      previa: s.previews?.["preview-hq-mp3"] ?? s.previews?.["preview-lq-mp3"] ?? null
    }));
  } catch (error) {
    console.error(`Freesound: ${error.message}`);
    return [];
  }
}

/** Baja la previa (no requiere OAuth) y la deja en la carpeta. */
export async function descargarSonido(sonido, carpeta) {
  if (!sonido?.previa) return null;
  mkdirSync(carpeta, { recursive: true });
  const destino = join(carpeta, `fs-${sonido.id}.mp3`);
  if (existsSync(destino)) return destino;
  try {
    const r = await fetch(sonido.previa, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) return null;
    writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
    return destino;
  } catch {
    return null;
  }
}

/** Segundos donde hay un corte de escena, para clavar el efecto justo antes. */
export function cortesDeEscena(escenas, duracion) {
  const total = Math.max(1, escenas || 1);
  const paso = duracion / total;
  const cortes = [];
  for (let k = 1; k < total; k += 1) cortes.push(Number((paso * k).toFixed(2)));
  return cortes;
}

/* ROTACIÓN POR FECHA (26/10/2026).
 *
 * QUÉ ESTABA MAL. El dueño dijo que siempre sale el mismo silbato. La causa era el `rng`: cada render
 * sorteaba de nuevo entre los archivos de la carpeta, así que no había ninguna garantía de variedad y,
 * además, el mismo día podía salir distinto en cada corrida —imposible de reproducir y de auditar—.
 *
 * QUÉ HACE AHORA. El orden de la biblioteca se rota con la fecha, con el mismo patrón que usa
 * `fotos-redes.mjs` para repartir las fotos: `rotar(lista, semilla)`. La misma fecha devuelve siempre
 * el mismo efecto y cada fecha nueva arranca en un archivo distinto, así que el ciclo completo de la
 * biblioteca se recorre antes de que un sonido vuelva a repetirse. Con un solo archivo en la carpeta
 * la rotación devuelve ese archivo: no inventa audio, simplemente no hay nada que variar.
 */
function semillaPorFecha(fecha) {
  return String(fecha ?? "").split("").reduce((suma, letra) => suma + letra.charCodeAt(0), 0);
}

/** Rota una lista sin tocar el original. Mismo patrón que `fotos-redes.mjs`. */
function rotar(lista, veces = 0) {
  if (!lista.length) return [];
  const salto = ((Math.trunc(veces) % lista.length) + lista.length) % lista.length;
  return [...lista.slice(salto), ...lista.slice(0, salto)];
}

/** Biblioteca de efectos en el orden del día. Determinista: misma fecha, mismo orden. */
export function rotacionDeSonidos(disponibles = [], fecha = null) {
  /* Se ordena antes de rotar: `readdirSync` no promete orden estable entre sistemas de archivos, y una
     base distinta daría otra rotación para la misma fecha. */
  return rotar([...disponibles].sort(), semillaPorFecha(fecha));
}

/**
 * Plan de sonido: qué efecto, en qué segundo y con qué prioridad.
 * Regla: el golpe va 120 ms ANTES del corte. El oído necesita adelanto para leer el empalme como
 * intención y no como salto.
 */
export function planDeSonido({ duracion, escenas = 1, disponibles = [], fecha = null }) {
  if (!disponibles.length) return [];
  const cortes = cortesDeEscena(escenas, duracion).map((t) => Math.max(0.15, t - 0.12));
  const elegidos = [];
  const usados = new Set();

  /* Se recorre la rotación del día en orden. Dentro de un mismo video no se repite archivo: si el corte
     y el remate caen los dos en el mismo sonido, el reel suena a un solo golpe. */
  const orden = rotacionDeSonidos(disponibles, fecha);
  let siguiente = 0;

  const tomar = () => {
    while (siguiente < orden.length && usados.has(orden[siguiente])) siguiente += 1;
    if (siguiente >= orden.length) return null;
    const f = orden[siguiente];
    siguiente += 1;
    usados.add(f);
    return f;
  };

  for (const t of cortes.slice(0, MEZCLA.maxEfectos)) {
    const archivo = tomar();
    if (!archivo) break;
    elegidos.push({ t, archivo, tipo: "corte" });
  }

  /* Remate: un solo golpe al final, si queda lugar y no se pisa con el último corte. */
  const ultimo = elegidos[elegidos.length - 1]?.t ?? 0;
  if (duracion - 0.6 - ultimo > 0.5 && elegidos.length < MEZCLA.maxEfectos) {
    const archivo = tomar();
    if (archivo) elegidos.push({ t: Number((duracion - 0.45).toFixed(2)), archivo, tipo: "remate" });
  }

  return elegidos;
}

/**
 * Construye el filter_complex completo: música + efectos + ducking + sonoridad + limitador.
 * Devuelve null si no hay música ni efectos, para que el que llama siga por el camino de siempre.
 */
export function filtroMezcla({ entradas, efectos, duracion, desde = 0 }) {
  if (!entradas.length) return null;

  const partes = [];
  const etiquetasEfectos = [];

  /* En el reel la entrada 0 es la secuencia de cuadros, así que la música puede no ser la 0. */
  partes.push(
    `[${desde}:a]aresample=48000,highpass=f=${MEZCLA.musicaAlto},lowpass=f=${MEZCLA.musicaBajo},` +
      `volume=${MEZCLA.musicaDb}dB,` +
      `afade=t=in:st=0:d=0.25,afade=t=out:st=${Math.max(0, duracion - 0.7).toFixed(2)}:d=0.7[mus]`
  );

  /* Efectos: índices 1..n. */
  efectos.forEach((efecto, i) => {
    const ms = Math.round(efecto.t * 1000);
    const etiqueta = `fx${i}`;
    partes.push(
      `[${desde + 1 + i}:a]aresample=48000,highpass=f=${MEZCLA.efectoAlto},` +
        `equalizer=f=${MEZCLA.presenciaHz}:t=q:w=1.1:g=${MEZCLA.presenciaDb},` +
        `volume=${MEZCLA.efectoDb}dB,` +
        `atrim=0:${MEZCLA.efectoMax},afade=t=in:st=0:d=0.006,afade=t=out:st=${MEZCLA.efectoMax - 0.3}:d=0.3,` +
        `adelay=${ms}|${ms},apad[${etiqueta}]`
    );
    etiquetasEfectos.push(`[${etiqueta}]`);
  });

  let busEfectos = null;
  if (etiquetasEfectos.length) {
    partes.push(`${etiquetasEfectos.join("")}amix=inputs=${etiquetasEfectos.length}:normalize=0,asplit=2[fxkey][fxmix]`);
    busEfectos = "[fxbus]";
  }

  if (busEfectos) {
    /* La música cede cuando entra el efecto. Este es el corazón del diseño. */
    partes.push(
      `[mus][fxkey]sidechaincompress=threshold=${MEZCLA.duckUmbral}:ratio=${MEZCLA.duckRatio}:` +
        `attack=${MEZCLA.duckAtaque}:release=${MEZCLA.duckLiberacion}[musduck]`
    );
    partes.push(
      `[musduck][fxmix]amix=inputs=2:normalize=0:duration=first,` +
        `loudnorm=I=${MEZCLA.lufs}:TP=${MEZCLA.techoDb}:LRA=9,` +
        `alimiter=limit=${MEZCLA.limitador}[aout]`
    );
  } else {
    partes.push(
      `[mus]loudnorm=I=${MEZCLA.lufs}:TP=${MEZCLA.techoDb}:LRA=9,alimiter=limit=${MEZCLA.limitador}[aout]`
    );
  }

  return partes.join(";");
}

/** Sonidos locales disponibles para un tipo. */
export function sonidosLocales(carpeta) {
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta)
    .filter((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f))
    .map((f) => join(carpeta, f));
}

/** Mide sonoridad integrada de un archivo. Devuelve null si no se puede. */
export function medirLufs(archivo) {
  try {
    const salida = execFileSync(
      "ffmpeg",
      ["-hide_banner", "-nostats", "-i", archivo, "-af", "loudnorm=print_format=json", "-f", "null", "-"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    );
    return null ?? salida;
  } catch (error) {
    const texto = `${error?.stderr ?? ""}`;
    const m = texto.match(/"input_i"\s*:\s*"?(-?[\d.]+)"?/);
    return m ? Number(m[1]) : null;
  }
}
