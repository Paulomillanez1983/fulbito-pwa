#!/usr/bin/env node
/**
 * EL PLANIFICADOR DE LA FÁBRICA (22/12/2026)
 *
 * QUÉ HACE. Todos los días elige el guion: la escena, el personaje, la situación y el ángulo con los
 * que se arma el contenido. Lo elige al azar ENTRE LO QUE ESTÁ FRÍO, y lo anota: una firma
 * (escena|personaje|situación|ángulo) no se repite nunca, y cada valor tiene su enfriamiento.
 *
 * POR QUÉ NO ALCANZA CON SORTEAR. Sortear sin memoria repite: con 16 personajes, en 10 días hay un
 * 30% de que uno salga dos veces seguidas. El enfriamiento es lo que hace que "siempre distinto" sea
 * una propiedad del sistema y no una ilusión.
 *
 *   escena      se usa en el motor (chat | clasico). `chat` no sale dos veces en tres días.
 *   personaje   no vuelve antes de 7 días
 *   situación   no vuelve antes de 10 días
 *   ángulo      no vuelve antes de 5 días
 *
 * LA MEMORIA. `contenido/guiones-usados.json`: una entrada por día generado. Es la única fuente de
 * verdad; si el archivo no existe, el planificador arranca vacío (y lo dice).
 *
 * USO
 *   node scripts/social/planificador.mjs --fecha 2026-12-24          → qué guion toca ese día
 *   node scripts/social/planificador.mjs --proximos 14               → los próximos 14 días
 *   node scripts/social/planificador.mjs --proximos 14 --fecha 2027-01-05
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ANGULOS, ESCENAS, LEXICO, PERSONAJES, REMATES, SITUACIONES, armarGuion } from "./guiones.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");

export const RUTA_GUIONES = join(raiz, "contenido", "guiones-usados.json");

export const ENFRIAMIENTO = { personaje: 7, situacion: 10, angulo: 5, chatDias: 2 };

const DIA_MS = 86400000;
export const diasEntre = (a, b) => Math.abs(new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / DIA_MS;

export function estadoVacio() {
  return { usados: [] };
}

export function leerEstado(ruta = RUTA_GUIONES) {
  if (!existsSync(ruta)) return estadoVacio();
  try {
    const datos = JSON.parse(readFileSync(ruta, "utf8"));
    return Array.isArray(datos?.usados) ? datos : estadoVacio();
  } catch {
    return estadoVacio();
  }
}

const barajar = (lista, rng) => {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
};

/** Los valores de un eje que todavía están fríos para esa fecha (sólo miran los días `chat`). */
function frios(estado, fecha, eje, claveEje, frialdad) {
  const valores = claveEje.map((x) => (typeof x === "string" ? x : x.clave));
  const calientes = new Set(
    estado.usados
      .filter((u) => u.escena === "chat" && u[eje] && diasEntre(u.fecha, fecha) <= frialdad)
      .map((u) => u[eje])
  );
  return valores.filter((v) => !calientes.has(v));
}

/**
 * Elige el guion de una fecha. No guarda nada: eso lo hace `registrar`.
 * `rng` se puede pasar para las pruebas (por defecto Math.random).
 * Devuelve { escena: "clasico" } o un guion completo (ver `armarGuion`).
 */
export function elegirGuion({ estado = estadoVacio(), fecha, rng = Math.random }) {
  const chatReciente = estado.usados.some(
    (u) => u.escena === "chat" && u.fecha && u.fecha !== fecha && diasEntre(u.fecha, fecha) <= ENFRIAMIENTO.chatDias
  );
  /* El chat sale una vez cada tres días como máximo, y no todos los días que podría: mitad y mitad.
     El resto de los días sigue el camino clásico (fotos + banco de siempre). */
  const escena = !chatReciente && rng() < 0.6 ? "chat" : "clasico";
  if (escena === "clasico") return { fecha, escena: "clasico" };

  let personaje = null;
  let situacion = null;
  let angulo = null;
  let guion = null;

  /* Se sortea entre lo frío; si un eje no tiene candidatos (no debería: 16 personajes contra 7 días
     de enfriamiento), se abre ese eje a la lista completa antes que dejar el día sin guion. */
  for (let intento = 0; intento < 30; intento += 1) {
    const friosPersonaje = frios(estado, fecha, "personaje", PERSONAJES, ENFRIAMIENTO.personaje);
    const friosSituacion = frios(estado, fecha, "situacion", SITUACIONES, ENFRIAMIENTO.situacion);
    const friosAngulo = frios(estado, fecha, "angulo", ANGULOS, ENFRIAMIENTO.angulo);
    personaje ??= (friosPersonaje.length ? friosPersonaje : PERSONAJES.map((p) => p.clave))[
      Math.floor(rng() * (friosPersonaje.length || PERSONAJES.length))
    ];
    situacion ??= (friosSituacion.length ? friosSituacion : SITUACIONES.map((s) => s.clave))[
      Math.floor(rng() * (friosSituacion.length || SITUACIONES.length))
    ];
    angulo ??= (friosAngulo.length ? friosAngulo : ANGULOS.map((a) => a.clave))[
      Math.floor(rng() * (friosAngulo.length || ANGULOS.length))
    ];
    if (!personaje || !situacion || !angulo) {
      personaje = personaje ?? PERSONAJES[Math.floor(rng() * PERSONAJES.length)].clave;
      situacion = situacion ?? SITUACIONES[Math.floor(rng() * SITUACIONES.length)].clave;
      angulo = angulo ?? ANGULOS[Math.floor(rng() * ANGULOS.length)].clave;
    }
    guion = armarGuion({
      fecha,
      escena: "chat",
      personaje,
      situacion,
      angulo,
      remate: REMATES[Math.floor(rng() * REMATES.length)].clave,
      lexico: Object.fromEntries(Object.entries(LEXICO).map(([k, lista]) => [k, lista[Math.floor(rng() * lista.length)]]))
    });
    if (!estado.usados.some((u) => u.firma === guion.firma)) break;
    /* Firma repetida: se cambia el ángulo y se vuelve a probar. */
    angulo = null;
    guion = null;
  }

  if (!guion) return { fecha, escena: "clasico" };

  /* Un remate distinto por red (el que usa el motor del grupo para cerrar cada corte). */
  const barajados = barajar(REMATES.map((r) => r.clave), rng);
  guion.remates = { ig: barajados[0], fb: barajados[1], yt: barajados[2], tk: barajados[3] };
  return guion;
}

/** Anota el guion del día en la memoria. Devuelve el estado nuevo. */
export function registrar(estado, guion) {
  if (!guion?.fecha || !guion?.escena) return estado;
  const previo = estado.usados.find((u) => u.fecha === guion.fecha);
  const entrada = { fecha: guion.fecha, escena: guion.escena };
  if (guion.escena === "chat") {
    Object.assign(entrada, {
      personaje: guion.personaje,
      situacion: guion.situacion,
      angulo: guion.angulo,
      firma: guion.firma
    });
  }
  estado.usados = [...estado.usados.filter((u) => u.fecha !== guion.fecha), previo ? { ...previo, ...entrada } : entrada].sort(
    (a, b) => String(a.fecha).localeCompare(String(b.fecha))
  );
  return estado;
}

/* ===== CLI ================================================================== */
if (process.argv[1]?.endsWith("planificador.mjs")) {
  const args = process.argv.slice(2);
  const valor = (c, d = null) => {
    const i = args.indexOf(`--${c}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
  };
  const hoyArt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const desde = valor("fecha", hoyArt);
  const cuantos = Number(valor("proximos", "1"));
  const estado = leerEstado();
  let cursor = estado;
  for (let i = 0; i < cuantos; i += 1) {
    const fecha = new Date(new Date(`${desde}T00:00:00Z`).getTime() + i * DIA_MS).toISOString().slice(0, 10);
    const guion = elegirGuion({ estado: cursor, fecha });
    if (guion.escena === "chat") {
      console.log(`${fecha}  CHAT  ${guion.personaje} · ${guion.situacion} · ${guion.angulo} · ${guion.lexico.categoria}`);
      if (cuantos === 1) {
        console.log(`  gancho:  ${guion.gancho}`);
        console.log(`  cuerpo:  ${guion.cuerpo}`);
        console.log(`  cierre:  ${guion.cta}`);
        console.log(`  remates: ${JSON.stringify(guion.remates)}`);
      }
      registrar(cursor, guion);
    } else {
      console.log(`${fecha}  clásico (banco de siempre)`);
      registrar(cursor, guion);
    }
  }
}
