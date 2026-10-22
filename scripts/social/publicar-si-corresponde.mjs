#!/usr/bin/env node
/**
 * PUBLICAR SI ES LA HORA (21/10/2026)
 *
 *   node scripts/social/publicar-si-corresponde.mjs
 *
 * Se ejecuta cada hora. Hace tres comprobaciones y, si las tres pasan, publica:
 *
 *   1. ¿Hay pieza para hoy? Si no, no hace nada.
 *   2. ¿Ya se publicó hoy? Si sí, no hace nada.
 *   3. ¿Es la hora que eligió el motor? Si no, no hace nada.
 *
 * Por qué así: la pieza se prepara a las 00:10, pero publicarla en ese momento arruinaría el
 * experimento de horarios. El horario es el dato que estamos midiendo, así que la publicación espera
 * a que llegue su hora.
 *
 * La hora se compara contra Argentina (UTC-3, sin horario de verano).
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decidir } from "./horario.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const estadoRuta = join(carpeta, "publicado.json");
const forzar = process.argv.includes("--forzar");

const ahora = new Date();
const argentina = new Date(ahora.getTime() - 3 * 60 * 60 * 1000);
const dos = (n) => String(n).padStart(2, "0");
const fecha = `${argentina.getUTCFullYear()}-${dos(argentina.getUTCMonth() + 1)}-${dos(argentina.getUTCDate())}`;
const horaActual = dos(argentina.getUTCHours());

const estado = existsSync(estadoRuta) ? JSON.parse(readFileSync(estadoRuta, "utf8")) : {};

if (estado[fecha]?.publicado && !forzar) {
  console.log(`SKIP ya publicado ${fecha} a las ${estado[fecha].hora}`);
  process.exit(0);
}

const calendarioRuta = join(carpeta, "calendario.json");
if (!existsSync(calendarioRuta)) {
  console.log("SKIP no hay calendario");
  process.exit(0);
}

const calendario = JSON.parse(readFileSync(calendarioRuta, "utf8"));
const pieza = calendario.dias?.[fecha]?.[0];

if (!pieza) {
  console.log(`SKIP no hay pieza para ${fecha}`);
  process.exit(0);
}

const minutosActuales = argentina.getUTCMinutes();
const minutosAhora = Number(horaActual) * 60 + minutosActuales;
const ahoraTexto = `${horaActual}:${dos(minutosActuales)}`;

/* ANTES: se comparaba la hora contra la hora, y si no coincidía se esperaba. Con la generación
   atrasada, la hora pasaba sin que la pieza existiera y no se publicaba nunca. Ahora, si la hora ya
   pasó y la pieza sigue sin salir, se publica en esta pasada. Ver `horario.mjs`. */
const decision = decidir(pieza.hora, minutosAhora, { forzar });

if (decision.accion === "esperar") {
  console.log(`SKIP todavía no: son las ${ahoraTexto} y la pieza va a las ${pieza.hora}`);
  process.exit(0);
}

if (decision.accion === "tarde") {
  console.log(
    `SKIP fuera de hora: la pieza iba a las ${pieza.hora}, son las ${ahoraTexto} y el atraso es de ${Math.round(decision.atraso / 60)} h.`
  );
  process.exit(0);
}

if (forzar) {
  console.log(`Modo forzado: se publica ahora (la pieza estaba para las ${pieza.hora})`);
} else if (decision.atraso > 5) {
  console.log(`RECUPERO: la pieza iba a las ${pieza.hora} y no salió. Se publica ahora, ${decision.atraso} min tarde.`);
}

/* Este trabajo corre sin dependencias instaladas (para no gastar minutos). Si el PNG ya existe, se
   usa tal cual; solo se rasteriza cuando falta, y en ese caso hace falta `sharp`. */
const pngListo = join(carpeta, "publicar", `${fecha}-${pieza.pilar}-${pieza.angulo}.png`);
if (!existsSync(pngListo)) {
try {
  execFileSync(process.execPath, [join(aqui, "publicar.mjs"), "--fecha", fecha], {
    cwd: raiz,
    stdio: "pipe"
  });
} catch (error) {
  console.log(`SKIP no se pudo preparar el PNG (probablemente falte el trabajo de las 00:01): ${error.message.split("\n")[0]}`);
  process.exit(0);
}
} else {
  console.log("PNG ya preparado");
}

let salida = "";
try {
  salida = execFileSync(process.execPath, [join(aqui, "publicar-api.mjs"), "--fecha", fecha], {
    cwd: raiz,
    encoding: "utf8"
  });
} catch (error) {
  console.error(`La publicación falló: ${(error.stdout ?? "") + (error.message ?? "")}`);
  process.exit(1);
}

console.log(salida.trim());

/* Se guarda el id del post: sin él no se pueden pedir las métricas después. */
const ok = /Instagram publicado/.test(salida);
const idPublicacion = (salida.match(/Instagram publicado:\s*(\d+)/) ?? [])[1] ?? null;
/* El comentario con el enlace se guarda porque es el que hay que fijar a mano: Meta no deja fijarlo
   por API, así que sin este dato habría que buscarlo en cada publicación. */
const comentarioIg = (salida.match(/Primer comentario en Instagram:\s*(\d+)/) ?? [])[1] ?? null;
const comentarioFb = (salida.match(/Primer comentario en Facebook:\s*(\d+)/) ?? [])[1] ?? null;
mkdirSync(carpeta, { recursive: true });
estado[fecha] = {
  publicado: ok,
  hora: pieza.hora,
  pilar: pieza.pilar,
  media_id: idPublicacion,
  comentario_ig: comentarioIg,
  comentario_fb: comentarioFb,
  /* Cuánto se apartó de la hora sorteada. Sirve para saber si el horario medido es el real. */
  atraso_min: decision.atraso,
  medida: false,
  titular: pieza.titular,
  cuando: new Date().toISOString()
};
writeFileSync(estadoRuta, JSON.stringify(estado, null, 2), "utf8");

process.exit(ok ? 0 : 1);
