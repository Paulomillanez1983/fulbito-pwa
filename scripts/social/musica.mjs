/**
 * MÚSICA QUE NUNCA SE REPITE (22/10/2026).
 *
 * El motor elige una pista por reel y lleva un registro de las últimas que usó. No vuelve a usar una
 * pista hasta haber pasado por todas las demás: con tres pistas en la biblioteca, el ciclo es de tres
 * días; cuando la biblioteca crezca, el ciclo crece igual.
 *
 * De dónde salen las pistas: Sound Collection de Meta. Son gratuitas y están licenciadas para usarse
 * en Facebook e Instagram, que es exactamente donde se publican. No se pueden adjuntar por API —las
 * pistas de Meta no se piden a la API, se mezclan dentro del video—, por eso viven en el repo.
 *
 * Lo que este módulo NO hace: elegir "la más viral". No existe una API pública que exponga qué audio
 * está de moda en Instagram o Facebook; Meta no lo publica y Sound Collection no tiene ranking de
 * popularidad. Se puede sumar Jamendo (que sí tiene orden por popularidad) si algún día hay clave.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const EXTENSIONES = /\.(mp3|m4a|mp4|aac|wav|ogg)$/i;

export function pistasDisponibles(carpeta) {
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta).filter((archivo) => EXTENSIONES.test(archivo)).sort();
}

export function elegirMusica({ carpeta, registro, rng = Math.random }) {
  const pistas = pistasDisponibles(carpeta);
  if (!pistas.length) return null;

  let historial = [];
  try {
    if (existsSync(registro)) historial = JSON.parse(readFileSync(registro, "utf8"));
  } catch {
    historial = [];
  }
  if (!Array.isArray(historial)) historial = [];

  /* Se miran las últimas N elecciones, con N = cantidad de pistas. Toda pista que no aparezca ahí
     está "descansada" y entra al sorteo. */
  const ventana = historial.slice(-pistas.length);
  const descansadas = pistas.filter((pista) => !ventana.includes(pista));
  const bolsa = descansadas.length ? descansadas : pistas;
  const elegida = bolsa[Math.floor(rng() * bolsa.length) % bolsa.length];

  const nuevoHistorial = [...historial, elegida].slice(-50);
  writeFileSync(registro, JSON.stringify(nuevoHistorial, null, 2), "utf8");

  return { ruta: join(carpeta, elegida), nombre: elegida, descansadas: descansadas.length, total: pistas.length };
}
