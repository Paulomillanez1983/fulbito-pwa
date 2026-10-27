#!/usr/bin/env node
/*
 * auditar-variedad.mjs — ¿las piezas que ya salieron son distintas entre sí?
 *
 *   node scripts/social/auditar-variedad.mjs
 *   node scripts/social/auditar-variedad.mjs --json
 *
 * Recalcula la firma de cada pieza del historial (con los ejes que esa pieza tenga registrados) y
 * muestra:
 *   1. cuántas firmas distintas hay sobre cuántas piezas;
 *   2. las piezas que comparten firma, con fecha, para poder mirarlas;
 *   3. los choques de nombre de archivo: mismo `pilar|angulo` el mismo día — esos se pisan en disco y
 *      uno de los dos videos nunca existió.
 *
 * Sirve de línea de base: corrélo antes y después de tocar la variedad. No escribe nada.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ejesDePieza, firmaDePieza } from "./firma.mjs";

const RAIZ = process.cwd();
const historial = JSON.parse(readFileSync(join(RAIZ, "contenido", "historial.json"), "utf8"));
const comoJson = process.argv.includes("--json");

const porFirma = new Map();
const porNombre = new Map();

for (const pieza of historial) {
  const firma = pieza.firma ?? firmaDePieza(pieza);
  if (!porFirma.has(firma)) porFirma.set(firma, []);
  porFirma.get(firma).push(pieza);

  const clave = `${pieza.fecha}|${String(pieza.id ?? "").split("|").slice(0, 2).join("|")}`;
  if (!porNombre.has(clave)) porNombre.set(clave, []);
  porNombre.get(clave).push(pieza);
}

const repetidas = [...porFirma.entries()].filter(([, lista]) => lista.length > 1).sort((a, b) => b[1].length - a[1].length);
const choques = [...porNombre.entries()].filter(([, lista]) => lista.length > 1);

if (comoJson) {
  console.log(
    JSON.stringify(
      {
        piezas: historial.length,
        firmasDistintas: porFirma.size,
        repetidas: repetidas.map(([firma, lista]) => ({
          firma,
          piezas: lista.map((p) => ({ fecha: p.fecha, id: p.id, imagen: p.imagen, musica: p.musica, gancho: p.gancho }))
        })),
        choquesDeArchivo: choques.map(([clave, lista]) => ({ clave, piezas: lista.map((p) => ({ fecha: p.fecha, id: p.id })) }))
      },
      null,
      1
    )
  );
} else {
  console.log(`Piezas en el historial: ${historial.length}`);
  console.log(`Firmas distintas: ${porFirma.size}`);
  console.log(`Piezas que repiten la firma de otra: ${repetidas.reduce((n, [, l]) => n + l.length - 1, 0)}`);
  console.log("");

  if (repetidas.length) {
    console.log("## Firmas repetidas");
    for (const [firma, lista] of repetidas) {
      console.log(`\n  ${firma} — ${lista.length} veces`);
      for (const p of lista) {
        console.log(`    ${p.fecha}  ${p.id}  foto=${p.imagen ?? "—"}  gancho=${p.gancho ?? "—"}`);
      }
      const ejes = ejesDePieza(lista[0]).map(([n, v]) => `${n}=${v}`).join(" · ");
      console.log(`    ejes: ${ejes}`);
    }
  } else {
    console.log("Ninguna firma se repite.");
  }

  console.log("");
  if (choques.length) {
    console.log("## Choques de nombre de archivo (mismo pilar|angulo el mismo día)");
    for (const [clave, lista] of choques) {
      console.log(`  ${clave} — ${lista.length} piezas, un solo juego de archivos`);
      for (const p of lista) console.log(`    ${p.fecha}  ${p.id}`);
    }
  } else {
    console.log("Ningún choque de nombre de archivo.");
  }
}
