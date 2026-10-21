#!/usr/bin/env node
/**
 * CARGAR EL RESULTADO DE UNA PUBLICACION (21/10/2026)
 *
 *   node scripts/social/resultado.mjs --hora 07:15 --likes 14 --guardados 3 --comentarios 1 --seguidores 2
 *   node scripts/social/resultado.mjs --ranking
 *
 * El motor no puede saber solo como rindio una pieza: Instagram no le entrega las metricas sin una
 * app aprobada. Mientras tanto, se cargan a mano en diez segundos, una vez por publicacion. Ese es el
 * dato que mueve el experimento; sin esto, el sistema sigue explorando para siempre.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { elegirFranja, estadoInicial, ranking, registrarResultado, ventanaDe } from "./aprendizaje.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const archivo = join(raiz, "contenido", "aprendizaje.json");

const args = process.argv.slice(2);
const valor = (clave, porDefecto = null) => {
  const i = args.indexOf(`--${clave}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

const estado = existsSync(archivo) ? JSON.parse(readFileSync(archivo, "utf8")) : estadoInicial();

if (args.includes("--ranking")) {
  const filas = ranking(estado);
  if (!filas.length) {
    console.log("Todavía no hay publicaciones medidas. El sistema sigue explorando al azar.");
    process.exit(0);
  }
  console.log(`\nPublicaciones medidas: ${estado.publicadas}\n`);
  console.log("hora   ventana        publicaciones  puntos  promedio");
  for (const fila of filas.slice(0, 12)) {
    console.log(
      `${fila.hora}  ${ventanaDe(fila.hora).padEnd(14)} ${String(fila.publicaciones).padStart(13)}  ${String(fila.puntos).padStart(6)}  ${String(fila.promedio).padStart(8)}`
    );
  }
  process.exit(0);
}

const hora = valor("hora");
if (!hora) {
  console.error("Falta --hora (por ejemplo: --hora 07:15). Usá --ranking para ver el estado.");
  process.exit(1);
}

const metricas = {
  likes: Number(valor("likes", 0)),
  guardados: Number(valor("guardados", 0)),
  comentarios: Number(valor("comentarios", 0)),
  seguidores: Number(valor("seguidores", 0))
};

registrarResultado(estado, { hora, metricas });
estado.piezas.push({
  hora,
  metricas,
  registrado: new Date().toISOString()
});

writeFileSync(archivo, JSON.stringify(estado, null, 2), "utf8");

console.log(`\nRegistrado ${hora} · ${metricas.likes} likes · ${metricas.guardados} guardados · ${metricas.comentarios} comentarios · ${metricas.seguidores} seguidores`);
console.log(`Total de publicaciones medidas: ${estado.publicadas}\n`);

const proxima = elegirFranja(estado, Math.random);
console.log(`La próxima conviene a las ${proxima.hora} (${proxima.motivo}).`);
