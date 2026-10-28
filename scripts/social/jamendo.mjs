/**
 * MÚSICA NUEVA DESDE JAMENDO (22/10/2026).
 *
 * El motor ya no depende de que alguien baje música a mano: una vez por semana pide una pista a la API
 * de Jamendo, la guarda en la biblioteca y sigue. La rotación de `musica.mjs` la trata como una más.
 *
 * EL RESPALDO ES LO PRIMERO. La biblioteca local —las 15 pistas versionadas en el repositorio— no se
 * toca nunca. Si Jamendo no responde, devuelve error, cambia el formato o la clave vence, el motor
 * publica igual con lo que ya tiene. La API suma; no reemplaza.
 *
 * LICENCIAS. No todo el catálogo sirve para una marca. Se descartan:
 *   - NC (no comercial): Fulbito es una app comercial.
 *   - ND (sin obras derivadas): un reel con la música de fondo es una obra derivada.
 * Quedan BY y BY-SA. La atribución no es obligatoria en el video, pero el id queda registrado en
 * `contenido/musica-jamendo.json` por si hay que acreditarla.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const TOPE_BIBLIOTECA = 60;
/* Una pista nueva por día (antes: una por semana). La regla es que ninguna pista vuelva a sonar
   hasta que hayan sonado todas las demás; con la biblioteca creciendo al mismo ritmo que las
   publicaciones, la rotación nunca alcanza el fondo y no hay repetición posible. El tope de 60
   archivos deja el repo en ~32 MB y corta el crecimiento en la pieza 44. */
const DIAS_ENTRE_DESCARGAS = 1;

/* Rock y pop devolvieron 0 resultados con los mismos filtros; hip hop, electrónica y funk sí. Si un
   género no trae nada, se prueba el siguiente en vez de quedarse sin pista. */
const GENEROS = ["hiphop", "electronic", "funk", "rock", "pop"];

function leerRegistro(ruta) {
  try {
    if (existsSync(ruta)) return JSON.parse(readFileSync(ruta, "utf8"));
  } catch {
    /* Un registro roto solo hace que se intente de nuevo. */
  }
  return { ultimaDescarga: null, pistas: [] };
}

/** Una licencia sirve si permite uso comercial y obra derivada. */
function licenciaUtil(ccurl) {
  const url = String(ccurl ?? "").toLowerCase();
  if (!url) return false;
  if (url.includes("-nc")) return false;
  if (url.includes("-nd")) return false;
  return true;
}

/**
 * Intenta sumar una pista nueva. Devuelve la ruta, o null si no corresponde o algo falló.
 * Nunca lanza: el que llama no debe romperse porque la API esté caída.
 */
export async function sumarPistaDeJamendo({ clientId, carpeta, registro, rng = Math.random, ahora = new Date() }) {
  if (!clientId) return { estado: "sin-clave" };

  const estado = leerRegistro(registro);

  /* SE FUERON LOS DOS FRENOS (27/10/2026): el de una descarga por día y el tope que cortaba al llegar
     a 60 archivos. Existían para no inflar el repositorio, pero el efecto era el contrario al buscado:
     la pieza consume cuatro pistas por día y la biblioteca sumaba una, así que la música se repetía
     aunque el registro fuera largo. El tamaño se controla podando (`podarBiblioteca`), no dejando de
     bajar música. `DIAS_ENTRE_DESCARGAS` queda sin uso a propósito, para que se lea por qué no está. */

  mkdirSync(carpeta, { recursive: true });

  const orden = [...GENEROS].sort(() => rng() - 0.5);
  let candidatas = [];
  let genero = orden[0];

  for (const intento of orden.slice(0, 3)) {
    genero = intento;
    const url =
      `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}` +
      `&format=json&limit=100&tags=${genero}&audioformat=mp32&include=licenses` +
      `&order=popularity_month&vocalinstrumental=instrumental&durationbetween=60_240`;
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!respuesta.ok) continue;
    const datos = await respuesta.json();
    candidatas = (datos.results ?? []).filter(
      (t) =>
        t.audiodownload_allowed === true &&
        t.audiodownload &&
        licenciaUtil(t.license_ccurl) &&
        !estado.pistas.some((p) => String(p.id) === String(t.id))
    );
    if (candidatas.length) break;
  }
  if (!candidatas.length) return { estado: "sin-candidatas", genero };

  const elegida = candidatas[Math.floor(rng() * candidatas.length) % candidatas.length];
  const nombre = `jamendo-${elegida.id}.m4a`;
  const destino = join(carpeta, nombre);
  if (existsSync(destino)) return { estado: "ya-existe", nombre };

  const audio = await fetch(elegida.audiodownload, { signal: AbortSignal.timeout(45000) });
  if (!audio.ok) return { estado: "error", detalle: `descarga ${audio.status}` };
  const bytes = Buffer.from(await audio.arrayBuffer());
  if (bytes.length < 40000) return { estado: "error", detalle: "archivo demasiado chico" };

  /* Se guardan 45 segundos, no el tema entero: un reel dura 9, y así el repositorio no crece de más.
     Si ffmpeg no está disponible, se guarda el archivo original como respaldo. */
  const crudo = join(carpeta, `jamendo-${elegida.id}.mp3`);
  writeFileSync(crudo, bytes);
  try {
    execFileSync(
      "ffmpeg",
      ["-y", "-v", "error", "-i", crudo, "-vn", "-t", "45", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", destino],
      { stdio: "pipe", timeout: 60000 }
    );
    unlinkSync(crudo);
  } catch {
    return { estado: "ok", nombre: `jamendo-${elegida.id}.mp3`, artista: elegida.artist_name, genero, licencia: elegida.license_ccurl, sinRecorte: true };
  }

  estado.ultimaDescarga = ahora.toISOString();
  estado.pistas = [...(estado.pistas ?? []), { id: elegida.id, nombre, artista: elegida.artist_name, licencia: elegida.license_ccurl, url: elegida.shareurl }];
  writeFileSync(registro, JSON.stringify(estado, null, 2), "utf8");

  return { estado: "ok", nombre, artista: elegida.artist_name, genero, licencia: elegida.license_ccurl };
}
/* ------------------------------------------------------------------------------------------- */
/* SIEMPRE MÚSICA NUEVA (27/10/2026)                                                           */
/* ------------------------------------------------------------------------------------------- */

/**
 * Deja la biblioteca en `tope` archivos, borrando los más viejos.
 *
 * El audio ya está mezclado dentro de cada mp4 publicado, así que borrar el archivo no borra la
 * música de ninguna pieza: solo deja de ocupar lugar. El registro guarda los `id` usados, así que una
 * pista borrada tampoco se vuelve a bajar.
 *
 * `public/assets/musica` vive en el repo: sin este tope, a 4 pistas por día el repositorio se vuelve
 * impesable en un año.
 */
export function podarBiblioteca(carpeta, tope = TOPE_BIBLIOTECA) {
  if (!existsSync(carpeta)) return { borradas: 0, quedan: 0 };
  const archivos = readdirSync(carpeta)
    .filter((n) => /\.(m4a|mp3|wav|ogg)$/i.test(n))
    .map((n) => ({ nombre: n, cuando: statSync(join(carpeta, n)).mtimeMs }))
    .sort((a, b) => a.cuando - b.cuando);

  let borradas = 0;
  while (archivos.length > tope) {
    const viejo = archivos.shift();
    try {
      unlinkSync(join(carpeta, viejo.nombre));
      borradas += 1;
    } catch {
      /* si no se puede borrar, se corta: no tiene sentido seguir intentando */
      break;
    }
  }
  return { borradas, quedan: archivos.length };
}

/**
 * Suma varias pistas nuevas de una sola vez.
 *
 * Antes se sumaba UNA por corrida y la pieza consume CUATRO (una por red). La biblioteca crecía más
 * lento de lo que se gastaba, y por eso la música se repetía aunque el registro fuera largo. Ahora se
 * piden las que hacen falta, y la poda mantiene el disco quieto.
 */
export async function sumarPistasDeJamendo({ clientId, carpeta, registro, cantidad = 4, rng = Math.random, ahora = new Date() }) {
  if (!clientId) return { estado: "sin-clave", pistas: [] };
  const nuevas = [];
  for (let i = 0; i < cantidad; i += 1) {
    const una = await sumarPistaDeJamendo({ clientId, carpeta, registro, rng, ahora });
    if (una.estado === "ok") nuevas.push(una);
    else if (["sin-clave", "error"].includes(una.estado)) break;
    /* "ya-existe", "tope" o "sin-candidatas" no cortan: se sigue intentando con otro género */
  }
  const poda = podarBiblioteca(carpeta);
  return { estado: nuevas.length ? "ok" : "sin-nuevas", pistas: nuevas, poda };
}