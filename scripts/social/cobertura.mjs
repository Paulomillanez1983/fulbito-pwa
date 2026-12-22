#!/usr/bin/env node
/**
 * CERTIFICADO DE COBERTURA DE LA FÁBRICA (22/12/2026)
 *
 *   node scripts/social/cobertura.mjs                 → imprime el certificado (730 días)
 *   node scripts/social/cobertura.mjs --dias 1825     → 5 años
 *   node scripts/social/cobertura.mjs --semilla 7
 *
 * QUÉ CONTESTA. «¿Alcanza para dos años o más, sin repetir?» Lo contesta con números que salen de
 * correr el planificador de verdad (no de una tabla a mano):
 *
 *   · FÁBRICA (días chat): hay 16 personajes × 24 situaciones × 10 ángulos = 3.840 guiones por escena.
 *     La simulación dice cuántos días chat caen por año; con eso, cuántos años cubre el banco.
 *   · BANCO CLÁSICO (el de siempre): `combinacionesDisponibles()` dice cuántas combinaciones hay y
 *     `contenido/historial.json` cuántas ya salieron; las que quedan, divididas por los días clásicos
 *     por año, dan los años que cubre.
 *   · NO REPETICIÓN: en la simulación ninguna firma se repite y cada eje respeta su enfriamiento.
 *
 * Sale en 1 si alguno de los dos bancos cubre menos de 2 años (sirve como guarda en CI).
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ANGULOS, PERSONAJES, SITUACIONES } from "./guiones.mjs";
import { combinacionesDisponibles, prng } from "./motor.mjs";
import { ENFRIAMIENTO, diasEntre, elegirGuion, estadoVacio, registrar } from "./planificador.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");

export const ANOS_MINIMOS = 2;

/** Guiones distintos que puede dar una escena `chat` (personaje × situación × ángulo). */
export function guionesPorEscena() {
  return PERSONAJES.length * SITUACIONES.length * ANGULOS.length;
}

/**
 * Corre el planificador `dias` días seguidos desde `desde` (sin tocar la memoria del repo) y
 * devuelve lo que salió: días chat, días clásicos, firmas únicas y las separaciones mínimas.
 */
export function simular({ desde = "2026-12-23", dias = 730, rng = prng(20261222) } = {}) {
  let estado = estadoVacio();
  const firmas = new Set();
  const chats = [];
  const fechas = [];
  const cursor = new Date(`${desde}T00:00:00Z`);

  for (let i = 0; i < dias; i += 1) {
    const fecha = new Date(cursor.getTime() + i * 86400000).toISOString().slice(0, 10);
    const guion = elegirGuion({ estado, fecha, rng });
    registrar(estado, guion);
    fechas.push(fecha);
    if (guion.escena === "chat") {
      chats.push(guion);
      firmas.add(guion.firma);
    }
  }

  const separacion = (clave) => {
    const ultimo = new Map();
    const difs = [];
    for (const c of chats) {
      if (ultimo.has(c[clave])) difs.push(diasEntre(ultimo.get(c[clave]), c.fecha));
      ultimo.set(c[clave], c.fecha);
    }
    return difs.length ? Math.min(...difs) : null;
  };

  const fechasChat = chats.map((c) => c.fecha);
  let chatSeguido = null;
  for (let i = 1; i < fechasChat.length; i += 1) {
    const d = diasEntre(fechasChat[i - 1], fechasChat[i]);
    chatSeguido = chatSeguido === null ? d : Math.min(chatSeguido, d);
  }

  return {
    dias,
    desde,
    hasta: fechas[fechas.length - 1],
    chats: chats.length,
    clasicos: dias - chats.length,
    firmasUnicas: firmas.size,
    firmasRepetidas: chats.length - firmas.size,
    minimos: {
      chat: chatSeguido,
      personaje: separacion("personaje"),
      situacion: separacion("situacion"),
      angulo: separacion("angulo")
    },
    enfriamiento: ENFRIAMIENTO
  };
}

/** Cuántas combinaciones del banco clásico ya salieron (historial) y cuántas quedan. */
export function bancoClasico(rutaHistorial = join(raiz, "contenido", "historial.json")) {
  const total = combinacionesDisponibles();
  let usadas = 0;
  if (existsSync(rutaHistorial)) {
    try {
      const h = JSON.parse(readFileSync(rutaHistorial, "utf8"));
      usadas = new Set(h.map((p) => p.id)).size;
    } catch {
      usadas = 0;
    }
  }
  return { total, usadas, libres: Math.max(0, total - usadas) };
}

/** El certificado completo para `dias` (por defecto 730: dos años). */
export function cobertura({ dias = 730, desde = "2026-12-23", semilla = 20261222 } = {}) {
  const sim = simular({ desde, dias, rng: prng(semilla) });
  const anios = dias / 365;
  const chatPorAnio = sim.chats / anios;
  const clasicoPorAnio = sim.clasicos / anios;
  const guiones = guionesPorEscena();
  const clasico = bancoClasico();

  const chatAnios = chatPorAnio > 0 ? guiones / chatPorAnio : Infinity;
  const clasicoAnios = clasicoPorAnio > 0 ? clasico.libres / clasicoPorAnio : Infinity;

  return {
    simulacion: sim,
    chat: { guiones, porAnio: chatPorAnio, anios: chatAnios },
    clasico: { ...clasico, porAnio: clasicoPorAnio, anios: clasicoAnios },
    aniosMinimos: Math.min(chatAnios, clasicoAnios),
    alcanza: Math.min(chatAnios, clasicoAnios) >= ANOS_MINIMOS && sim.firmasRepetidas === 0
  };
}

if (process.argv[1]?.endsWith("cobertura.mjs")) {
  const args = process.argv.slice(2);
  const valor = (c, d) => {
    const i = args.indexOf(`--${c}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
  };
  const dias = Number(valor("dias", "730"));
  const c = cobertura({ dias, semilla: Number(valor("semilla", "20261222")), desde: valor("desde", "2026-12-23") });
  const s = c.simulacion;
  const f = (n, dec = 1) => (Number.isFinite(n) ? n.toFixed(dec).replace(".", ",") : "sin techo");

  console.log(`CERTIFICADO DE COBERTURA · ${dias} días simulados (${s.desde} → ${s.hasta})`);
  console.log(`  días de fábrica (chat): ${s.chats} · días clásicos: ${s.clasicos}`);
  console.log(`  firmas repetidas: ${s.firmasRepetidas} de ${s.chats} días chat`);
  console.log(
    `  separación mínima: chat ${s.minimos.chat} d · personaje ${s.minimos.personaje} d · situación ${s.minimos.situacion} d · ángulo ${s.minimos.angulo} d`
  );
  console.log(`  fábrica:   ${c.chat.guiones} guiones · ${f(c.chat.porAnio)} días chat/año → ${f(c.chat.anios)} años`);
  console.log(
    `  clásico:   ${c.clasico.libres} combinaciones libres de ${c.clasico.total} (usadas ${c.clasico.usadas}) · ${f(c.clasico.porAnio)} días/año → ${f(c.clasico.anios)} años`
  );
  console.log(`  ALCANCE: ${f(c.aniosMinimos)} años de producción sin repetir`);
  console.log(`  ${c.alcanza ? "CUMPLE" : "NO CUMPLE"}: se piden ${ANOS_MINIMOS} años o más`);
  process.exit(c.alcanza ? 0 : 1);
}
