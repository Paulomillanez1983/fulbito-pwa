#!/usr/bin/env node
/**
 * verificar-drift.mjs — compara las migraciones del repo contra el catálogo medido de la base viva.
 *
 *   node scripts/verificar-drift.mjs            informe legible
 *   node scripts/verificar-drift.mjs --json     máquina
 *
 * Detecta cuatro cosas que un `git diff` no ve:
 *   1. Migraciones del repo que la base no tiene registradas (o al revés).
 *   2. Tablas y columnas que la migración crea y la base no tiene.
 *   3. Valores de enum que faltan (un insert falla en runtime, no en el build).
 *   4. Cuerpos de función distintos entre el archivo y la base (drift invisible al conteo).
 *
 * No escribe nada: solo lee `supabase/migrations/*.sql` y `supabase/catalogo.json`.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const RAIZ = process.cwd();
const CATALOGO = join(RAIZ, 'supabase', 'catalogo.json');
const MIGRACIONES = join(RAIZ, 'supabase', 'migrations');
const json = process.argv.includes('--json');

const catalogo = JSON.parse(await readFile(CATALOGO, 'utf8'));
const archivos = (await readdir(MIGRACIONES)).filter((f) => f.endsWith('.sql')).sort();

const limpiar = (sql) =>
  sql
    .replace(/--[^\n]*/g, '')
    .replace(/\$\w*\$/g, ' ')
    .replace(/'([^']|'')*'/g, "''")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

// El cuerpo real de una función, sin la cabecera que agrega pg_get_functiondef.
const cuerpoDe = (definicion) => {
  const m = String(definicion).match(/\bAS\s+\$(\w*)\$([\s\S]*?)\$\1\$/i);
  return m ? m[2] : String(definicion);
};
const planchar = (s) => limpiar(s).replace(/\s*([(),;])\s*/g, '$1');
const mismoCuerpo = (a, b) => planchar(cuerpoDe(a)) === planchar(cuerpoDe(b));

const versionesRepo = new Map();
for (const f of archivos) versionesRepo.set(f.slice(0, 14), f);
const versionesVivas = new Map((catalogo.migraciones_aplicadas ?? []).map((m) => [String(m.version), m]));

const sinRegistrar = [...versionesRepo.keys()].filter((v) => !versionesVivas.has(v)).sort();
const huerfanas = [...versionesVivas.keys()].filter((v) => !versionesRepo.has(v)).sort();

const tablasVivas = new Set(Object.keys(catalogo.tablas));
const crearTabla = new Map(); // tabla -> archivo
const agregarColumna = [];    // {tabla, columna, archivo}
const valoresEnum = [];       // {enum, valor, archivo}
const funciones = [];         // {nombre, cuerpo, archivo}

for (const f of archivos) {
  const sql = await readFile(join(MIGRACIONES, f), 'utf8');
  for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/gi)) crearTabla.set(m[1], f);
  for (const m of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.([a-z0-9_]+)\s+([\s\S]{0,600}?);/gi)) {
    for (const c of m[2].matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?([a-z0-9_]+)/gi)) agregarColumna.push({ tabla: m[1], columna: c[1], archivo: f });
  }
  for (const m of sql.matchAll(/alter\s+type\s+(?:public\.)?([a-z0-9_]+)\s+add\s+value\s+(?:if\s+not\s+exists\s+)?'([^']+)'/gi)) valoresEnum.push({ enum: m[1], valor: m[2], archivo: f });
  for (const m of sql.matchAll(/create\s+or\s+replace\s+function\s+(public|app_private)\.([a-z0-9_]+)\s*\(([\s\S]*?)\$(\w*)\$([\s\S]*?)\$\3\$/gi)) {
    // Si la misma migración define la función dos veces (patrón drop+create), gana la última.
    const previa = funciones.findIndex((x) => x.esquema === registro.esquema && x.nombre === registro.nombre && x.archivo === f);
    const registro = { esquema: m[1].toLowerCase(), nombre: m[2], cuerpo: m[5], archivo: f };
    if (previa >= 0) funciones[previa] = registro; else funciones.push(registro);
  }
}

const problemas = { sinRegistrar, huerfanas, tablasFaltantes: [], tablasSinMigracion: [], columnasFaltantes: [], enumsFaltantes: [], funcionesDistintas: [], funcionesFaltantes: [] };

for (const [t, f] of crearTabla) if (!tablasVivas.has(t)) problemas.tablasFaltantes.push({ tabla: t, archivo: f });
for (const t of tablasVivas) if (!crearTabla.has(t)) problemas.tablasSinMigracion.push({ tabla: t });
for (const a of agregarColumna) {
  const t = catalogo.tablas[a.tabla];
  if (t && t.columnas && !t.columnas[a.columna]) problemas.columnasFaltantes.push(a);
}
const enumsVivos = new Map((catalogo.enums ?? []).map((e) => [e.nombre, e.valores]));
for (const v of valoresEnum) {
  const vals = enumsVivos.get(v.enum);
  if (vals && !vals.includes(v.valor)) problemas.enumsFaltantes.push(v);
}
// La definición que manda es la ÚLTIMA del repo (los archivos van en orden cronológico).
const ultimas = new Map();
for (const fn of funciones) ultimas.set(fn.esquema + '.' + fn.nombre, fn);

for (const fn of ultimas.values()) {
  const viva = (catalogo.funciones ?? []).find((x) => x.nombre === fn.nombre && x.esquema === fn.esquema);
  if (!viva) { problemas.funcionesFaltantes.push({ nombre: fn.esquema + '.' + fn.nombre, archivo: fn.archivo }); continue; }
  const igual = mismoCuerpo(fn.cuerpo, viva.definicion ?? '');
  if (!igual) problemas.funcionesDistintas.push({ nombre: fn.nombre, archivo: fn.archivo });
}

if (json) {
  console.log(JSON.stringify({ resumen: catalogo.resumen, problemas }, null, 1));
} else {
  console.log(`Migraciones: repo ${archivos.length} · base ${versionesVivas.size}`);
  console.log(`Catálogo medido: ${catalogo.medido} · ${catalogo.resumen.tablas} tablas · ${catalogo.resumen.funciones} funciones`);
  const bloque = (titulo, lista, fmt) => {
    console.log(`\n${titulo}: ${lista.length}`);
    for (const x of lista.slice(0, 15)) console.log('  ' + fmt(x));
    if (lista.length > 15) console.log(`  … y ${lista.length - 15} más`);
  };
  bloque('Migraciones del repo sin registrar en la base', sinRegistrar, (v) => `${v}  ${versionesRepo.get(v)}`);
  bloque('Versiones en la base sin archivo en el repo', huerfanas, (v) => v);
  bloque('Tablas que la migración crea y la base no tiene', problemas.tablasFaltantes, (x) => `${x.tabla}  (${x.archivo})`);
  bloque('Columnas que la migración agrega y la base no tiene', problemas.columnasFaltantes, (x) => `${x.tabla}.${x.columna}  (${x.archivo})`);
  bloque('Valores de enum faltantes', problemas.enumsFaltantes, (x) => `${x.enum} += ${x.valor}  (${x.archivo})`);
  bloque('Funciones sin equivalente en la base', problemas.funcionesFaltantes, (x) => `${x.nombre}  (${x.archivo})`);
  bloque('Funciones cuyo cuerpo difiere del archivo', problemas.funcionesDistintas, (x) => `${x.nombre}  parecido ${x.parecido}  (${x.archivo})`);
    bloque('Tablas en la base que ninguna migración crea', problemas.tablasSinMigracion, (x) => x.tabla);
  const total = sinRegistrar.length + huerfanas.length + problemas.tablasFaltantes.length + problemas.columnasFaltantes.length + problemas.enumsFaltantes.length + problemas.funcionesFaltantes.length;
  console.log(`\n${total === 0 ? "Sin diferencias: el repo y la base coinciden." : `Hay ${total} diferencia(s) entre el repo y la base.`}`);
  if (total) process.exitCode = 1;
}




