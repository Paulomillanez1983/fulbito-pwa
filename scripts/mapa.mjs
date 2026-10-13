/*
 * EL MAPA DEL CÓDIGO, GENERADO — no escrito a mano.
 *
 * POR QUÉ EXISTE:
 * `app/globals.css` tiene más de 47.000 líneas y `components/professors-screen.tsx` pesa 98 KB.
 * Un agente que lee eso en línea recta quema el crédito de una sesión entera y encima se pierde
 * lo importante, porque las reglas del negocio no están en las 47.000 líneas: están en un puñado
 * de comentarios y en las migraciones.
 *
 * QUÉ HACE: recorre el código y devuelve, por archivo, SUS SÍMBOLOS EXPORTADOS CON SU LÍNEA, más
 * su peso. Es entre el 2% y el 5% de los bytes del proyecto, y alcanza para saber DÓNDE mirar.
 * Después el agente lee solo el bloque que necesita, con `read` y offset/limit.
 *
 * POR QUÉ UN SCRIPT Y NO UN ARCHIVO A MANO: un índice escrito a mano se pudre en una semana y
 * empieza a mentir. Este se regenera con `npm run mapa` y siempre dice la verdad de hoy.
 *
 * USO:  npm run mapa        (escribe docs/INDICE.md)
 *       node scripts/mapa.mjs --consola   (lo imprime, sin escribir archivo)
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const RAIZ = process.cwd();
const CARPETAS = ["app", "components", "lib", "scripts", "tests", "supabase/migrations"];
const SOLO_CONSOLA = process.argv.includes("--consola");

/* Un archivo de código, por extensión. Las migraciones entran con otra regla (son SQL). */
const ES_CODIGO = new Set([".ts", ".tsx", ".mjs", ".js"]);
const IGNORAR = /node_modules|\.next|\.git|\.vercel|coverage/;

function recorrer(dir, acumulador = []) {
  let entradas;
  try {
    entradas = readdirSync(dir, { withFileTypes: true });
  } catch {
    return acumulador;
  }
  for (const entrada of entradas) {
    const completo = join(dir, entrada.name);
    if (IGNORAR.test(completo)) continue;
    if (entrada.isDirectory()) recorrer(completo, acumulador);
    else acumulador.push(completo);
  }
  return acumulador;
}

/*
 * LOS SÍMBOLOS QUE IMPORTAN. No se listan los tipos internos ni los helpers privados: si un
 * símbolo no se exporta, no es una puerta de entrada y no ayuda a orientarse.
 * Se guarda el NÚMERO DE LÍNEA porque es lo único que permite después leer el bloque justo.
 */
function simbolos(texto) {
  const encontrados = [];
  const patrones = [
    /^export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/,
    /^export\s+default\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/,
    /^export\s+(?:const|let)\s+([A-Za-z0-9_$]+)\s*[:=]/,
    /^export\s+(?:type|interface)\s+([A-Za-z0-9_$]+)/,
    /^export\s+\{([^}]+)\}/,
  ];
  const lineas = texto.split("\n");
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    if (!linea.startsWith("export")) continue;
    for (const patron of patrones) {
      const m = linea.match(patron);
      if (!m) continue;
      const nombres = m[1].split(",").map((n) => n.trim().split(/\s+as\s+/).pop()).filter(Boolean);
      for (const nombre of nombres) encontrados.push({ nombre, linea: i + 1 });
      break;
    }
  }
  return encontrados;
}

/* En las migraciones solo interesa UNA cosa: qué regla trae cada una y si crea o altera. */
function resumenMigracion(texto) {
  const crea = [...texto.matchAll(/create table (?:if not exists )?(?:public\.)?([a-z_]+)/gi)].map((m) => m[1]);
  const altera = [...texto.matchAll(/alter table (?:if exists )?(?:public\.)?([a-z_]+)/gi)].map((m) => m[1]);
  const politicas = [...texto.matchAll(/create policy\s+"?([^"\n]+?)"?\s+on/gi)].map((m) => m[1]);
  const funciones = [...texto.matchAll(/create (?:or replace )?function (?:app_private\.|public\.)?([a-z_]+)/gi)].map((m) => m[1]);
  return {
    crea: [...new Set(crea)],
    altera: [...new Set(altera)],
    politicas: [...new Set(politicas)],
    funciones: [...new Set(funciones)],
  };
}

const archivos = [];
for (const carpeta of CARPETAS) {
  for (const archivo of recorrer(join(RAIZ, carpeta))) archivos.push(archivo);
}

const porCarpeta = new Map();
const monstruos = [];

for (const archivo of archivos) {
  const ext = extname(archivo);
  if (!ES_CODIGO.has(ext) && ext !== ".sql") continue;
  const texto = readFileSync(archivo, "utf8");
  const lineas = texto.split("\n").length;
  const bytes = statSync(archivo).size;
  const rel = relative(RAIZ, archivo).replace(/\\/g, "/");
  const carpeta = rel.split("/")[0];
  if (!porCarpeta.has(carpeta)) porCarpeta.set(carpeta, []);
  const entrada = { rel, lineas, bytes };
  if (ext === ".sql") entrada.migracion = resumenMigracion(texto);
  else entrada.simbolos = simbolos(texto);
  porCarpeta.get(carpeta).push(entrada);
  if (bytes > 40_000 && ext !== ".sql") monstruos.push({ rel, lineas, kb: Math.round(bytes / 1024) });
}

const kb = (n) => Math.round(n / 1024);
const salida = [];
salida.push("# El mapa del código (generado, no escrito a mano)");
salida.push("");
salida.push("> **Regeneralo con `npm run mapa`.** Un índice a mano se pudre y empieza a mentir.");
salida.push("> Leé esto ANTES de abrir cualquier archivo: dice dónde está cada cosa y cuánto pesa.");
salida.push("");
salida.push("## Los archivos que NO se leen enteros");
salida.push("");
salida.push("Estos son los que obligan a buscar y leer por bloques (`read` con `offset` y `limit`):");
salida.push("");
salida.push("| Archivo | Líneas | Peso |");
salida.push("|---|---:|---:|");
for (const m of monstruos.sort((a, b) => b.kb - a.kb)) salida.push(`| \`${m.rel}\` | ${m.lineas} | ${m.kb} KB |`);
salida.push("");

for (const [carpeta, items] of [...porCarpeta.entries()].sort()) {
  const total = items.reduce((s, i) => s + i.bytes, 0);
  salida.push(`## \`${carpeta}/\` — ${items.length} archivos, ${kb(total)} KB`);
  salida.push("");
  for (const item of items.sort((a, b) => a.rel.localeCompare(b.rel))) {
    if (item.migracion) {
      const m = item.migracion;
      const partes = [];
      if (m.crea.length) partes.push(`crea: ${m.crea.join(", ")}`);
      if (m.altera.length) partes.push(`altera: ${m.altera.join(", ")}`);
      if (m.funciones.length) partes.push(`funciones: ${m.funciones.join(", ")}`);
      if (m.politicas.length) partes.push(`politicas: ${m.politicas.join(" / ")}`);
      salida.push(`- \`${item.rel}\` — ${partes.join(" · ") || "(sin cambios de esquema detectados)"}`);
    } else {
      const simbolosTexto = (item.simbolos || []).map((s) => `${s.nombre}:${s.linea}`).join(", ");
      salida.push(`- \`${item.rel}\` (${item.lineas} líneas) — ${simbolosTexto || "(sin exports)"}`);
    }
  }
  salida.push("");
}

const texto = salida.join("\n");
if (SOLO_CONSOLA) {
  console.log(texto);
} else {
  mkdirSync(join(RAIZ, "docs"), { recursive: true });
  writeFileSync(join(RAIZ, "docs", "INDICE.md"), texto, "utf8");
  const totalBytes = [...porCarpeta.values()].flat().reduce((s, i) => s + i.bytes, 0);
  console.log(`docs/INDICE.md escrito: ${kb(totalBytes)} KB de codigo resumidos en ${kb(Buffer.byteLength(texto))} KB.`);
  console.log(`Archivos que no se leen enteros: ${monstruos.length}.`);
}
