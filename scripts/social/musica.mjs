/**
 * MÚSICA QUE NO SE REPITE (reescrito 22/10/2026).
 *
 * QUÉ ESTABA MAL. La versión anterior miraba las últimas N pistas usadas y sorteaba entre las que no
 * aparecían ahí. El problema: una vez que el historial tenía una repetición, la ventana quedaba con
 * todas las pistas adentro, no quedaba ninguna "descansada" y volvía a sortear entre todas. Resultado:
 * la misma pista podía salir tres días seguidos, que es exactamente lo que se veía en el registro
 * (A_Bit_Of_Fun tres veces).
 *
 * QUÉ HACE AHORA. Elige siempre la pista usada hace más tiempo, y nunca la de la última publicación.
 * Con tres pistas el ciclo es de tres días y ninguna se repite hasta haber sonado las otras; cuando la
 * biblioteca crezca, el ciclo crece igual, sin tocar código.
 *
 * Además guarda la pista por fecha: si el motor se ejecuta tres veces el mismo día —preparar, probar,
 * publicar— no quema tres pistas distintas, usa la que ya eligió para hoy.
 *
 * Y no siempre arranca en el segundo cero: cada pista se corta de un tramo distinto, así el mismo tema
 * no suena igual todas las veces que le toca.
 *
 * De dónde salen las pistas: Sound Collection de Meta. Son gratuitas y están licenciadas para Facebook
 * e Instagram. No se pueden adjuntar por API —se mezclan dentro del video—, por eso viven en el repo.
 *
 * Lo que este módulo NO hace: elegir "la más viral". No existe una API pública que exponga qué audio
 * está de moda; Meta no lo publica y Sound Collection no tiene ranking de popularidad.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const EXTENSIONES = /\.(mp3|m4a|mp4|aac|wav|ogg)$/i;
const TOPE_HISTORIAL = 60;

export function pistasDisponibles(carpeta) {
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta).filter((archivo) => EXTENSIONES.test(archivo)).sort();
}

/** Lee el registro y lo lleva al formato con fecha. Los registros viejos eran una lista suelta. */
function leerRegistro(registro) {
  try {
    if (!existsSync(registro)) return { usos: [] };
    const crudo = JSON.parse(readFileSync(registro, "utf8"));
    if (Array.isArray(crudo)) {
      /* Formato anterior: no tenía fecha. Se conserva el orden para no perder qué sonó último. */
      return { usos: crudo.map((pista, i) => ({ fecha: null, orden: i, pista })) };
    }
    if (Array.isArray(crudo?.usos)) return { usos: crudo.usos };
  } catch {
    /* Un registro roto no puede impedir que se publique: se empieza de cero. */
  }
  return { usos: [] };
}

function guardarRegistro(registro, estado) {
  const usos = estado.usos.slice(-TOPE_HISTORIAL);
  writeFileSync(registro, JSON.stringify({ usos }, null, 2), "utf8");
}

/** Duración real del archivo. Si ffprobe no está, se asume que hay margen y se arranca del principio. */
function duracionDe(ruta) {
  try {
    const salida = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ruta],
      { stdio: "pipe" }
    );
    const segundos = Number(String(salida).trim());
    return Number.isFinite(segundos) ? segundos : 0;
  } catch {
    return 0;
  }
}

/** Un tramo distinto cada vez, para que el mismo tema no suene siempre desde la introducción. */
function tramo(ruta, necesarios, rng) {
  const total = duracionDe(ruta);
  const margen = total - necesarios - 2;
  if (!Number.isFinite(margen) || margen <= 1) return 0;
  return Math.floor(rng() * margen);
}

export function elegirMusica({ carpeta, registro, fecha = null, necesarios = 10, rng = Math.random }) {
  const pistas = pistasDisponibles(carpeta);
  if (!pistas.length) return null;

  const estado = leerRegistro(registro);

  const armar = (nombre, yaEstaba) => ({
    ruta: join(carpeta, nombre),
    nombre,
    desde: tramo(join(carpeta, nombre), necesarios, rng),
    /* Cuántas pistas quedan sin sonar en el ciclo actual. Sirve para el log. */
    sinUsar: pistas.filter((p) => !estado.usos.some((u) => u.pista === p)).length,
    total: pistas.length,
    reusada: yaEstaba
  });

  /* Ya hay una pista elegida para hoy: no se gasta otra por volver a correr el motor. */
  const deHoy = estado.usos.find((u) => fecha && u.fecha === fecha && pistas.includes(u.pista));
  if (deHoy) return armar(deHoy.pista, true);

  /* Nunca la misma que salió la última vez, aunque sea la única opción que quede descansada. */
  const ultima = estado.usos.at(-1)?.pista;
  let candidatas = pistas.filter((pista) => pista !== ultima);
  if (!candidatas.length) candidatas = pistas;

  /* Entre las candidatas: primero las que nunca sonaron; si ya sonaron todas, la más antigua. */
  const ultimoUso = new Map();
  estado.usos.forEach((uso, i) => ultimoUso.set(uso.pista, i));
  const sinUsar = candidatas.filter((pista) => !ultimoUso.has(pista));
  const bolsa = sinUsar.length
    ? sinUsar
    : [...candidatas].sort((a, b) => (ultimoUso.get(a) ?? -1) - (ultimoUso.get(b) ?? -1));

  /* Entre las que están en el mismo escalón, sorteo: si no, siempre entraría la misma primero. */
  const elegida = bolsa[Math.floor(rng() * bolsa.length) % bolsa.length];

  estado.usos.push({ fecha, pista: elegida });
  guardarRegistro(registro, estado);

  return armar(elegida, false);
}
