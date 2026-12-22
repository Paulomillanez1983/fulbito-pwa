#!/usr/bin/env node
/**
 * LOS SALUDOS DEL CALENDARIO (22/12/2026)
 *
 * QUÉ ES. Dos días al año la pieza del día no es una pieza: es un saludo. El pedido fue concreto:
 * el 25 de diciembre a las 00:00 «Feliz Navidad», el 1.º de enero a las 00:00 «Feliz Año Nuevo».
 *
 * POR QUÉ VA POR FECHA (mes-día) Y NO POR AÑO. El 25 de diciembre es Navidad en 2026, en 2027 y en
 * 2030. Si estuviera clavado "2026-12-25", el año que viene no habría saludo y nadie se enteraría
 * hasta el 24 a la noche. Con mes-día funciona solo, para siempre.
 *
 * CÓMO SALE A LAS 00:00. La pieza se genera el día anterior (ver `--adelantar`) y queda en el
 * calendario con hora "00:00". El Worker de Cloudflare dispara `publicar` en cuanto el reloj marca
 * las 00:00 (compara la hora de la pieza con la hora argentina), y el workflow publica. Sin el
 * adelanto, el Worker recién empieza a pedir la pieza a las 00:05 y saldría 15 minutos tarde.
 *
 * USO
 *   node scripts/social/especiales.mjs --adelantar 2026-12-24   → imprime 2026-12-25 si hay que
 *                                                                  adelantarla (y no está ya)
 *   node scripts/social/especiales.mjs --fecha 2026-12-25       → imprime el saludo (o nada)
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");

/** Los dos saludos, por mes-día. El texto es corto a propósito: va en tipografía gigante. */
export const SALUDOS = {
  "12-25": {
    clave: "navidad",
    titulo: "Feliz Navidad",
    bajada: "Que tengas una linda Navidad, con fútbol y con amigos.",
    cta: "Feliz Navidad",
    kicker: "DE PARTE DE FULBITO ARENA",
    voz: "Feliz Navidad. Que tengas una linda Navidad, con fútbol y con amigos. Te desea Fulbito Arena."
  },
  "01-01": {
    clave: "anio-nuevo",
    titulo: "Feliz Año Nuevo",
    bajada: "Que el año que empieza te traiga torneos, finales y amigos.",
    cta: "Feliz Año Nuevo",
    kicker: "DE PARTE DE FULBITO ARENA",
    voz: "Feliz Año Nuevo. Que el año que empieza te traiga torneos, finales y amigos. Te desea Fulbito Arena."
  }
};

/** El saludo que toca en una fecha YYYY-MM-DD, o null. */
export function saludoPara(fecha) {
  const md = String(fecha ?? "").slice(5, 10);
  return SALUDOS[md] ?? null;
}

/** La fecha siguiente a `fecha` (YYYY-MM-DD), sumando un día. */
export function diaSiguiente(fecha) {
  return new Date(new Date(`${fecha}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
}

/**
 * La fecha que hay que adelantar hoy: mañana, si mañana es saludo y todavía no tiene pieza.
 * Devuelve null si no hay nada que adelantar.
 */
export function paraAdelantar(hoy, rutaCalendario = join(raiz, "contenido", "calendario.json")) {
  const manana = diaSiguiente(hoy);
  if (!saludoPara(manana)) return null;
  if (!existsSync(rutaCalendario)) return manana;
  try {
    const cal = JSON.parse(readFileSync(rutaCalendario, "utf8"));
    return cal?.dias?.[manana]?.[0] ? null : manana;
  } catch {
    return manana;
  }
}

if (process.argv[1]?.endsWith("especiales.mjs")) {
  const args = process.argv.slice(2);
  const valor = (c, d = null) => {
    const i = args.indexOf(`--${c}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
  };
  if (args.includes("--adelantar")) {
    const hoy = valor("adelantar", new Date().toISOString().slice(0, 10));
    const fecha = paraAdelantar(hoy);
    if (fecha) console.log(fecha);
    process.exit(0);
  }
  const fecha = valor("fecha", null);
  const saludo = fecha ? saludoPara(fecha) : null;
  if (saludo) console.log(JSON.stringify({ fecha, ...saludo }, null, 1));
}
