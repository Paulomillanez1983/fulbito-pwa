#!/usr/bin/env node
/**
 * MEDICIÓN AUTOMÁTICA (21/10/2026)
 *
 *   node scripts/social/medir.mjs                  → mide las publicaciones pendientes
 *   node scripts/social/medir.mjs --id 123456789   → mide un post puntual (prueba)
 *
 * QUÉ HACE
 *
 * Toma cada publicación anotada en `contenido/publicado.json` que todavía no se midió, pide sus
 * métricas a la API de Instagram y las vuelca en `contenido/aprendizaje.json`. Desde ahí, el motor de
 * horarios se corrige solo: no hay que tipear números.
 *
 * POR QUÉ ESPERA ANTES DE MEDIR
 *
 * Una publicación sigue juntando alcance durante horas. Medirla a los cinco minutos daría números
 * pobres y el aprendizaje se equivocaría de horario. Por eso solo se miden las que tienen más de 20
 * horas, y se puede volver a medir más adelante: la última medición pisa a la anterior.
 *
 * POR QUÉ SE REVISA EL ESTADO AL ENTRAR (21/12/2026). Hasta hoy cada pasada sumaba todas las
 * publicaciones otra vez (`aprendizaje.publicadas` = 1.694 para 62 días; ver `aprendizaje.mjs`).
 * El estado ahora es `porFecha` y `franjas` se deriva de ahí. Si el archivo viene del formato viejo
 * (sin `porFecha`), se reconstruye una sola vez desde `publicado.json`, que es la fuente de verdad:
 * una fecha, una medición.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { estadoInicial, puntajeDe, reconstruirFranjas, registrarResultado } from "./aprendizaje.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const rutaPublicado = join(carpeta, "publicado.json");
const rutaAprendizaje = join(carpeta, "aprendizaje.json");

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

function leerEnv() {
  const ruta = join(raiz, ".env.local");
  const pares = {};
  if (existsSync(ruta)) {
    const contenido = readFileSync(ruta, "utf8").replace(/^\uFEFF/, "");
    for (const linea of contenido.split(/\r?\n/)) {
      const m = linea.replace(/^\uFEFF/, "").match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m) pares[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  const env = { ...pares, ...process.env };
  for (const k of Object.keys(env)) if (typeof env[k] === "string") env[k] = env[k].replace(/^\uFEFF/, "").trim();
  return env;
}

const env = leerEnv();
const graph = `https://graph.facebook.com/${process.env.GRAPH_VERSION ?? "v26.0"}`;

/* Métricas que expone Instagram para una publicación. Las que no existan para ese tipo se ignoran. */
const METRICAS = ["reach", "likes", "comments", "saved", "shares"];

async function metricasDe(mediaId) {
  const url = `${graph}/${mediaId}/insights?metric=${METRICAS.join(",")}&access_token=${env.IG_ACCESS_TOKEN}`;
  const res = await fetch(url);
  const datos = await res.json();

  if (!datos.data) {
    return { error: JSON.stringify(datos).slice(0, 200) };
  }

  const valor = (nombre) => {
    const m = datos.data.find((d) => d.name === nombre);
    return Number(m?.values?.[0]?.value ?? 0);
  };

  return {
    alcance: valor("reach"),
    likes: valor("likes"),
    comentarios: valor("comments"),
    guardados: valor("saved"),
    compartidos: valor("shares")
  };
}

const idSuelto = valor("id");
/* PowerShell en Windows escribe BOM al guardar: JSON.parse revienta con el primer carácter. */
const leerJson = (ruta, porDefecto) => {
  if (!existsSync(ruta)) return porDefecto;
  return JSON.parse(readFileSync(ruta, "utf8").replace(/^\uFEFF/, ""));
};

const publicado = leerJson(rutaPublicado, {});
const aprendizaje = leerJson(rutaAprendizaje, estadoInicial());

/* EL ESTADO VIEJO SE INFLÓ (21/12/2026). Si no hay `porFecha`, se arma una sola vez desde las
   métricas que ya están guardadas en `publicado.json`: cada fecha aporta lo suyo y nada más. */
if (!aprendizaje.porFecha || Object.keys(aprendizaje.porFecha).length === 0) {
  const decia = aprendizaje.publicadas ?? 0;
  aprendizaje.porFecha = {};
  for (const [fecha, registro] of Object.entries(publicado)) {
    if (registro?.metricas && registro?.hora) {
      aprendizaje.porFecha[fecha] = { hora: registro.hora, puntos: puntajeDe(registro.metricas) };
    }
  }
  reconstruirFranjas(aprendizaje);
  console.log(
    `Aprendizaje reconstruido desde publicado.json: ${aprendizaje.publicadas} fechas medidas (antes decía ${decia}).`
  );
}

if (idSuelto) {
  const m = await metricasDe(idSuelto);
  console.log(JSON.stringify(m, null, 1));
  if (m.error) process.exit(1);
  console.log(`puntaje: ${puntajeDe(m)}`);
  process.exit(0);
}

const ahora = Date.now();
let medidas = 0;

for (const [fecha, registro] of Object.entries(publicado)) {
  if (!registro.media_id) continue;

  const horas = (ahora - new Date(registro.cuando ?? ahora).getTime()) / 3600000;
  if (horas < 20 && !registro.medida) {
    console.log(`SKIP ${fecha}: tiene ${horas.toFixed(1)} horas, se mide después de 20`);
    continue;
  }

  const m = await metricasDe(registro.media_id);
  if (m.error) {
    console.log(`ERROR ${fecha}: ${m.error}`);
    continue;
  }

  registrarResultado(aprendizaje, { fecha, hora: registro.hora, metricas: m });
  registro.medida = true;
  registro.metricas = m;
  registro.medido_en = new Date().toISOString();
  medidas += 1;

  console.log(
    `${fecha} ${registro.hora} · alcance ${m.alcance} · ${m.likes} likes · ${m.guardados} guardados · ${m.comentarios} comentarios · ${m.compartidos} compartidos · puntaje ${puntajeDe(m)}`
  );
}

writeFileSync(rutaPublicado, JSON.stringify(publicado, null, 2), "utf8");
writeFileSync(rutaAprendizaje, JSON.stringify(aprendizaje, null, 2), "utf8");

console.log(medidas ? `\n${medidas} publicaciones medidas.` : "\nNada para medir todavía.");
