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
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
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

/* EFECTO NUEVO POR FECHA (26/10/2026).
 *
 * QUÉ FALTABA. `bajar-sonidos.mjs` llenó la biblioteca una sola vez y el motor la rota. Rotar trece
 * archivos no es variedad: al día catorce el oído vuelve a empezar y eso es lo que el dueño escuchó
 * como "siempre el mismo silbato". La clave estaba cargada (FREESOUND_API_KEY) y nadie la usaba.
 *
 * QUÉ HACE AHORA. Antes de armar el plan se pide UN efecto nuevo a Freesound, con el término que toca
 * según la fecha, y se lo suma a la biblioteca solo para ese render. Tres reglas:
 *   1. DETERMINISTA. La fecha elige el término y el archivo, con el mismo criterio que
 *      `rotacionDeSonidos`: la misma fecha devuelve siempre el mismo efecto y se puede auditar.
 *   2. TRAZABLE. Se anota autor, licencia y consulta en `public/sonido/creditos.json`, que es lo que
 *      exige Creative Commons Attribution.
 *   3. A PRUEBA DE FALLOS. Sin clave, sin red, con error de la API o pasado el plazo devuelve null y el
 *      motor sigue con los mp3 locales. El audio NUNCA puede tumbar una publicación.
 */

const CREDITOS = "creditos.json";
const PLAZO_MS = 12000;

/* Un término por momento del reel, el mismo paquete que usa `bajar-sonidos.mjs`. */
export const CONSULTAS_DIARIAS = [
  "whoosh transition",
  "impact hit",
  "ball kick",
  "referee whistle",
  "stadium crowd ambience",
  "net swish",
  "crowd cheer short",
  "metal clank",
  "bass drop short",
  "paper swipe"
];

/** Créditos ya anotados. Si el archivo falta o está roto devuelve []: nunca lanza. */
function leerCreditos(carpeta) {
  try {
    const ruta = join(carpeta, CREDITOS);
    if (!existsSync(ruta)) return [];
    const datos = JSON.parse(readFileSync(ruta, "utf8"));
    return Array.isArray(datos) ? datos : [];
  } catch {
    return [];
  }
}

/** Anota el crédito de un efecto bajado. No duplica y no lanza: el crédito no puede romper el render. */
function anotarCredito(carpeta, credito) {
  try {
    const lista = leerCreditos(carpeta);
    if (lista.some((c) => c.archivo === credito.archivo)) return;
    lista.push(credito);
    writeFileSync(join(carpeta, CREDITOS), `${JSON.stringify(lista, null, 2)}\n`);
  } catch (error) {
    console.error(`créditos: no se pudo anotar (${error.message})`);
  }
}

/**
 * Baja un efecto nuevo para la fecha. Devuelve la ruta o null.
 * Nunca lanza y nunca espera más de `plazoMs`: si algo sale mal, el que llama sigue con los locales.
 */
export async function efectoNuevoDelDia({
  fecha = null,
  carpeta = null,
  consultas = CONSULTAS_DIARIAS,
  plazoMs = PLAZO_MS
} = {}) {
  if (!carpeta || !consultas.length || !claveFreesound()) return null;

  const buscarYBajar = (async () => {
    const semilla = semillaPorFecha(fecha);
    const consulta = consultas[semilla % consultas.length];
    const encontrados = (await buscarSonidos({ consulta, cantidad: 25 })).filter(
      (s) => s.previa && (s.duracion ?? 0) >= 0.3
    );
    if (!encontrados.length) {
      console.log(`sonido: Freesound no devolvió nada para "${consulta}", se sigue con la biblioteca local`);
      return null;
    }
    /* Se prefiere lo que todavía no está en la biblioteca; si ya está todo, se repite sin drama. */
    const yaTengo = new Set(leerCreditos(carpeta).map((c) => c.id));
    const nuevos = encontrados.filter((s) => !yaTengo.has(s.id));
    const cantera = nuevos.length ? nuevos : encontrados;
    const elegido = cantera[semilla % cantera.length];
    const ruta = await descargarSonido(elegido, carpeta);
    if (!ruta) return null;
    anotarCredito(carpeta, {
      archivo: ruta.split(/[\\/]/).pop(),
      tipo: "diario",
      id: elegido.id,
      nombre: elegido.nombre,
      autor: elegido.autor,
      licencia: elegido.licencia,
      consulta,
      fecha: fecha ?? null
    });
    console.log(
      `sonido: efecto nuevo del día "${consulta}" · ${elegido.nombre} · ${elegido.autor} · ${elegido.licencia}`
    );
    return ruta;
  })();

  let reloj = null;
  try {
    const plazo = new Promise((listo) => {
      reloj = setTimeout(() => {
        console.log("sonido: Freesound no contestó a tiempo, se sigue con la biblioteca local");
        listo(null);
      }, Math.max(1000, plazoMs));
      reloj.unref?.();
    });
    return await Promise.race([buscarYBajar, plazo]);
  } catch (error) {
    console.error(`sonido: Freesound falló (${error.message}), se sigue con la biblioteca local`);
    return null;
  } finally {
    if (reloj) clearTimeout(reloj);
  }
}

/**
 * Biblioteca del día: los mp3 locales MÁS el efecto nuevo que se haya podido bajar.
 * Es lo único que tiene que llamar el motor. Nunca lanza y nunca devuelve menos que los locales.
 */
/**
 * Suma VARIOS efectos nuevos de una vez, antes de renderizar (27/10/2026).
 *
 * Antes se bajaba uno por render, así que para las cinco pantallas del día se buscaba cinco veces lo
 * mismo. La pieza gasta diez efectos —dos por red— y entraba uno: igual que con la música, la
 * biblioteca crecía más lento de lo que se gastaba.
 *
 * Se llama UNA vez por pieza, con la fecha real; después los cinco renders leen la misma biblioteca.
 * Nunca lanza: si Freesound no está, se sigue con lo local.
 */
export async function sumarEfectosDelDia({ carpeta = null, fecha = null, cantidad = 10 } = {}) {
  if (!carpeta || !claveFreesound()) return { nuevos: [], estado: "sin-clave" };
  const nuevos = [];
  for (let i = 0; i < cantidad; i += 1) {
    /* La consulta cambia con el índice: si no, diez pedidos traen el mismo puñado de resultados. */
    const nuevo = await efectoNuevoDelDia({ carpeta, fecha: `${fecha ?? ""}#${i}` });
    if (nuevo && !nuevos.includes(nuevo)) nuevos.push(nuevo);
  }
  return { nuevos, estado: nuevos.length ? "ok" : "sin-nuevos" };
}

/** Los efectos disponibles, sin bajar nada: la descarga se hace una vez por pieza, no por render. */
export async function sonidosDelDia({ carpeta = null } = {}) {
  if (!carpeta) return [];
  return sonidosLocales(carpeta);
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

/* UNA RED, UN SONIDO (27/10/2026).
 *
 * QUÉ ESTABA MAL. La rotación se sembraba solo con la fecha, así que los cinco renders del día —IG,
 * FB, Short, TikTok y el 16:9— caían en la misma posición y llevaban los mismos tres efectos. El que
 * seguía dos cuentas escuchaba el mismo audio con otro video.
 *
 * POR QUÉ NO ALCANZA CON AGREGAR LA RED AL TEXTO. `semillaPorFecha` suma códigos de carácter: con una
 * biblioteca de 8 archivos, "2026-10-27-ig" y "2026-10-27-fb" suman 208 y 200, y los dos dan 0 al
 * dividir por 8. La misma rotación otra vez. Por eso el desplazamiento es explícito: cada red corre
 * la rotación una posición más que la anterior. Con dos archivos o más, dos redes nunca coinciden.
 */
export const DESPLAZAMIENTO_DE_RED = { ig: 0, fb: 1, yt: 2, tk: 3, tv: 4 };

/** Semilla de la rotación: la de la fecha, corrida por la red. */
export function semillaConRed(fecha, red = null) {
  return semillaPorFecha(fecha) + (DESPLAZAMIENTO_DE_RED[red] ?? 0);
}

/* NADA SE REPITE ENTRE PANTALLAS (27/10/2026).
 *
 * La primera versión corría la rotación UNA posición por red. Con eso, dos redes seguidas compartían
 * dos de sus tres efectos: el que miraba Instagram y TikTok escuchaba casi el mismo audio. El dueño lo
 * marcó: "se repiten los efectos… nada tiene que ser igual en ninguno de los reels".
 *
 * Ahora la biblioteca se PARTE en ventanas exclusivas: cada red recibe un tramo propio y no toca el de
 * las demás. El tamaño del tramo sale de la biblioteca, no de un número fijo: con las 13 pistas de hoy
 * son 2 por red (10 en uso); con 20 serían 4. Agregar archivos a `public/sonido` sube la variedad sola.
 *
 * El costo, dicho claro: con 13 archivos no alcanza para 3 exclusivos por red (harían falta 15). Si
 * querés tres golpes por reel sin repetir entre redes, hay que sumar pistas.
 */
export const REDES_SONIDO = 5;

/** El tramo de la biblioteca que le toca a cada red. Sin red, se usan todos (comportamiento viejo). */
export function ventanaDeSonido(total, red = null) {
  if (!red) return { desde: 0, cuantos: MEZCLA.maxEfectos };
  const porRed = Math.max(1, Math.floor(total / REDES_SONIDO));
  const indice = DESPLAZAMIENTO_DE_RED[red] ?? 0;
  return { desde: indice * porRed, cuantos: porRed };
}

/** Biblioteca de efectos en el orden del día. Determinista: misma fecha y misma red, mismo orden. */
export function rotacionDeSonidos(disponibles = [], fecha = null) {
  /* Se ordena antes de rotar: `readdirSync` no promete orden estable entre sistemas de archivos, y una
     base distinta daría otra rotación para la misma fecha. */
  const semilla = typeof fecha === "number" ? fecha : semillaPorFecha(fecha);
  /* Sin reordenar: el orden lo fija quien llama (los más nuevos primero). Antes se ordenaba acá y eso\n     tiraba a la basura la frescura de la biblioteca. */
  return rotar([...disponibles], semilla);
}

/**
 * Plan de sonido: qué efecto, en qué segundo y con qué prioridad.
 * Regla: el golpe va 120 ms ANTES del corte. El oído necesita adelanto para leer el empalme como
 * intención y no como salto.
 */
export function planDeSonido({ duracion, escenas = 1, disponibles = [], fecha = null, red = null }) {
  if (!disponibles.length) return [];
  const cortes = cortesDeEscena(escenas, duracion).map((t) => Math.max(0.15, t - 0.12));
  const elegidos = [];
  const usados = new Set();

  /* Se recorre la rotación del día en orden. Dentro de un mismo video no se repite archivo: si el corte
     y el remate caen los dos en el mismo sonido, el reel suena a un solo golpe. */
  /* La rotación del día es la misma para todas las pantallas; lo que cambia es el TRAMO que se lleva
     cada una. Así dos redes no comparten ni un archivo (ver ventanaDeSonido). */
  const { desde, cuantos } = ventanaDeSonido(disponibles.length, red);
  const rotada = rotacionDeSonidos(disponibles, semillaPorFecha(fecha));
  const orden = (rotada.slice(desde, desde + cuantos).length ? rotada.slice(desde, desde + cuantos) : rotada.slice(0, cuantos));
  const tope = red ? Math.min(cuantos, orden.length) : MEZCLA.maxEfectos;
  let siguiente = 0;

  const tomar = () => {
    while (siguiente < orden.length && usados.has(orden[siguiente])) siguiente += 1;
    if (siguiente >= orden.length) return null;
    const f = orden[siguiente];
    siguiente += 1;
    usados.add(f);
    return f;
  };

  for (const t of cortes.slice(0, tope)) {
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
 * Construye el filter_complex completo: música + voz en off + efectos + ducking + sonoridad + limitador.
 * Devuelve null si no hay música ni efectos ni voz, para que el que llama siga por el camino de siempre.
 */
export function filtroMezcla({ entradas, efectos = [], duracion, desde = 0, indiceVoz = null }) {
  if (!entradas.length) return null;

  const partes = [];
  const etiquetasEfectos = [];

  /* En el reel la entrada 0 es la secuencia de cuadros, así que la música puede no ser la 0. */
  partes.push(
    `[${desde}:a]aresample=48000,highpass=f=${MEZCLA.musicaAlto},lowpass=f=${MEZCLA.musicaBajo},` +
      `volume=${MEZCLA.musicaDb}dB,` +
      `afade=t=in:st=0:d=0.25,afade=t=out:st=${Math.max(0, duracion - 0.7).toFixed(2)}:d=0.7[mus]`
  );

  /* Voz en off (locución): si viene indicada, procesa y genera trigger de ducking */
  const tieneVoz = Number.isInteger(indiceVoz) && indiceVoz >= 0;
  if (tieneVoz) {
    partes.push(
      `[${indiceVoz}:a]aresample=48000,highpass=f=80,lowpass=f=12500,equalizer=f=3000:t=q:w=1.2:g=2.5,` +
        `volume=-1.5dB,asplit=2[vozkey][vozmix]`
    );
  }

  /* Desplazamiento de los efectos en las entradas */
  const offsetEfectos = desde + 1 + (tieneVoz ? 1 : 0);

  /* Efectos: índices siguientes */
  efectos.forEach((efecto, i) => {
    const ms = Math.round(efecto.t * 1000);
    const etiqueta = `fx${i}`;
    partes.push(
      `[${offsetEfectos + i}:a]aresample=48000,highpass=f=${MEZCLA.efectoAlto},` +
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

  let musicaProcesada = "[mus]";

  /* Ducking de música ante la voz en off */
  if (tieneVoz) {
    partes.push(
      `${musicaProcesada}[vozkey]sidechaincompress=threshold=0.02:ratio=5:attack=15:release=250[musduck_voz]`
    );
    musicaProcesada = "[musduck_voz]";
  }

  /* Ducking de música ante los efectos de sonido */
  if (busEfectos) {
    partes.push(
      `${musicaProcesada}[fxkey]sidechaincompress=threshold=${MEZCLA.duckUmbral}:ratio=${MEZCLA.duckRatio}:` +
        `attack=${MEZCLA.duckAtaque}:release=${MEZCLA.duckLiberacion}[musduck_fx]`
    );
    musicaProcesada = "[musduck_fx]";
  }

  /* Mezcla final de todas las capas de audio */
  if (tieneVoz && busEfectos) {
    partes.push(
      `[vozmix]${musicaProcesada}[fxmix]amix=inputs=3:normalize=0:duration=first,` +
        `loudnorm=I=${MEZCLA.lufs}:TP=${MEZCLA.techoDb}:LRA=9,` +
        `alimiter=limit=${MEZCLA.limitador}[aout]`
    );
  } else if (tieneVoz) {
    partes.push(
      `[vozmix]${musicaProcesada}amix=inputs=2:normalize=0:duration=first,` +
        `loudnorm=I=${MEZCLA.lufs}:TP=${MEZCLA.techoDb}:LRA=9,` +
        `alimiter=limit=${MEZCLA.limitador}[aout]`
    );
  } else if (busEfectos) {
    partes.push(
      `${musicaProcesada}[fxmix]amix=inputs=2:normalize=0:duration=first,` +
        `loudnorm=I=${MEZCLA.lufs}:TP=${MEZCLA.techoDb}:LRA=9,` +
        `alimiter=limit=${MEZCLA.limitador}[aout]`
    );
  } else {
    partes.push(
      `${musicaProcesada}loudnorm=I=${MEZCLA.lufs}:TP=${MEZCLA.techoDb}:LRA=9,alimiter=limit=${MEZCLA.limitador}[aout]`
    );
  }

  return partes.join(";");
}

/** Sonidos locales disponibles para un tipo. */
export function sonidosLocales(carpeta) {
  if (!existsSync(carpeta)) return [];
  /* Los MÁS NUEVOS primero (27/10/2026): las ventanas por red toman un tramo contiguo de esta lista, así
     que el orden decide si el reel suena a material fresco o al de hace dos semanas. */
  return readdirSync(carpeta)
    .filter((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f))
    .map((f) => ({ f, cuando: statSync(join(carpeta, f)).mtimeMs }))
    .sort((a, b) => b.cuando - a.cuando || a.f.localeCompare(b.f))
    .map(({ f }) => join(carpeta, f));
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
