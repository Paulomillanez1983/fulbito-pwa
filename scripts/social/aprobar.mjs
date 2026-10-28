#!/usr/bin/env node
/**
 * aprobar.mjs — la pieza del día no sale hasta que alguien la mira y la aprueba.
 *
 *   node scripts/social/aprobar.mjs              aprueba la pieza de hoy (hora de Argentina)
 *   node scripts/social/aprobar.mjs --fecha=2026-10-28
 *   node scripts/social/aprobar.mjs --revocar    la devuelve a "esperando"
 *
 * POR QUÉ EXISTE (27/10/2026). El motor generaba y publicaba en la misma corrida. Cualquier error
 * —una placa sin foto, un titular repetido, una seña que no existe— llegaba al feed antes de que
 * nadie lo viera. Así se encadenan los "arreglo una cosa, rompo otra": el que revisa es siempre el
 * público.
 *
 * Ahora la corrida de las 00:01 genera, deja los archivos a la vista (artifact `pieza-de-prueba` /
 * commit del contenido) y **no publica**. Esta orden es el botón: marca la pieza como aprobada y la
 * pasada horaria siguiente la publica.
 *
 * Es una línea en `publicado.json`, así que se ve en el historial de git quién aprobó y cuándo.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const RAIZ = process.cwd();
const ESTADO = join(RAIZ, "contenido", "publicado.json");

/** La fecha de Argentina, que es la que usa el motor. */
const hoyEnArgentina = () =>
  new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

const arg = (nombre) => process.argv.find((a) => a.startsWith(`--${nombre}=`))?.split("=")[1];
const fecha = arg("fecha") ?? hoyEnArgentina();
const revocar = process.argv.includes("--revocar");

if (!existsSync(ESTADO)) {
  console.error(`No existe ${ESTADO}. ¿Se generó la pieza de hoy?`);
  process.exit(1);
}

const estado = JSON.parse(readFileSync(ESTADO, "utf8"));
const dia = estado[fecha] ?? {};

if (revocar) {
  delete dia.aprobado;
  delete dia.aprobadoEl;
  estado[fecha] = dia;
  writeFileSync(ESTADO, `${JSON.stringify(estado, null, 2)}\n`, "utf8");
  console.log(`Aprobación retirada para ${fecha}: la pieza no se publica.`);
  process.exit(0);
}

if (dia.publicado === true) {
  console.log(`${fecha} ya está publicada: no hay nada que aprobar.`);
  process.exit(0);
}

estado[fecha] = { ...dia, aprobado: true, aprobadoEl: new Date().toISOString() };
writeFileSync(ESTADO, `${JSON.stringify(estado, null, 2)}\n`, "utf8");

console.log(`Pieza de ${fecha} aprobada. La próxima pasada horaria la publica.`);
if (!dia.hora) {
  console.log("Aviso: todavía no hay hora asignada; se publica en cuanto el calendario la tenga.");
}
