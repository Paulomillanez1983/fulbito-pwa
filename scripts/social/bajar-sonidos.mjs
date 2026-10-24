#!/usr/bin/env node
/**
 * BAJAR LA BIBLIOTECA DE EFECTOS (24/10/2026).
 *
 *   FREESOUND_API_KEY=... node scripts/social/bajar-sonidos.mjs
 *
 * Trae un paquete inicial a `public/sonido/` y deja `creditos.json` con autor y licencia de cada
 * archivo, que es lo que exige Creative Commons Attribution.
 *
 * Solo baja la previa en mp3, que no necesita OAuth. La biblioteca se llena una vez y después el
 * motor la rota; no hay que bajarla todos los días.
 */

import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { claveFreesound, buscarSonidos, descargarSonido } from "./sonido.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const destino = join(raiz, "public", "sonido");

/* Un paquete chico y deliberado: cada consulta cubre un momento del reel, no un catálogo entero. */
const CONSULTAS = [
  { tipo: "whoosh", consulta: "whoosh transition", cantidad: 4 },
  { tipo: "golpe", consulta: "impact hit", cantidad: 4 },
  { tipo: "ambiente", consulta: "stadium crowd ambience", cantidad: 3 },
  { tipo: "pelota", consulta: "ball kick", cantidad: 3 },
  { tipo: "silbato", consulta: "referee whistle", cantidad: 2 }
];

async function principal() {
  if (!claveFreesound()) {
    console.error("Falta FREESOUND_API_KEY. Se pide gratis en https://freesound.org/apiv2/apply/");
    process.exitCode = 1;
    return;
  }

  mkdirSync(destino, { recursive: true });
  const creditos = [];
  let bajados = 0;

  for (const grupo of CONSULTAS) {
    const encontrados = await buscarSonidos({ consulta: grupo.consulta, cantidad: grupo.cantidad });
    console.log(`${grupo.tipo}: ${encontrados.length} resultados`);
    for (const sonido of encontrados) {
      const ruta = await descargarSonido(sonido, destino);
      if (!ruta) continue;
      bajados += 1;
      creditos.push({
        archivo: ruta.split(/[\\/]/).pop(),
        tipo: grupo.tipo,
        id: sonido.id,
        nombre: sonido.nombre,
        autor: sonido.autor,
        licencia: sonido.licencia
      });
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  writeFileSync(join(destino, "creditos.json"), JSON.stringify(creditos, null, 2));
  console.log(`Listo: ${bajados} efectos en public/sonido/`);
}

principal();
