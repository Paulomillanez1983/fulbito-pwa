/**
 * Diagnostico: que pasa con cada clave foranea que apunta a una persona cuando esa persona se
 * borra. Se corre a mano, no forma parte de la suite.
 *
 *   node scripts/diag-cascadas.mjs
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "supabase", "migrations");

const patron = /references\s+(?:public\.)?(?:profiles|auth\.users)\s*\([^)]*\)([^,]*)/gi;
const filas = [];

for (const nombre of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
  // Sin sacar los comentarios, la herramienta se dispara con su propia documentacion.
  const sql = readFileSync(path.join(dir, nombre), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
  for (const m of sql.matchAll(patron)) {
    const cola = (m[1] ?? "").replace(/\s+/g, " ").trim();
    const antes = sql.slice(Math.max(0, m.index - 220), m.index).replace(/\s+/g, " ");

    // La tabla: la ultima declaracion `create table ... public.<tabla>` que aparece antes.
    const tablas = [...antes.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/gi)];
    const tabla = tablas.length ? tablas[tablas.length - 1][1] : "?";

    // La columna: la ultima coma o parentesis antes del `references`.
    const colMatch = antes.match(/([a-z0-9_]+)\s+[a-z0-9_ ()]*$/i);
    const columna = colMatch ? colMatch[1] : "?";

    const accion = /on delete cascade/i.test(cola)
      ? "CASCADE"
      : /on delete set null/i.test(cola)
        ? "SET NULL"
        : /on delete restrict/i.test(cola)
          ? "RESTRICT"
          : "SIN ACCION (bloquea el borrado)";

    filas.push({ archivo: nombre, tabla, columna, accion });
  }
}

const porAccion = {};
for (const f of filas) porAccion[f.accion] = (porAccion[f.accion] ?? 0) + 1;

console.log("Total de claves foraneas a personas:", filas.length);
console.log("");
for (const [accion, cantidad] of Object.entries(porAccion).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${accion}: ${cantidad}`);
}

console.log("");
console.log("=== SIN ACCION: estas son las que rompen el borrado ===");
for (const f of filas.filter((x) => x.accion.startsWith("SIN"))) {
  console.log(`  ${f.tabla}.${f.columna}  (${f.archivo})`);
}

for (const accion of ["SET NULL", "CASCADE"]) {
  console.log("");
  console.log(`=== ${accion} ===`);
  for (const t of [...new Set(filas.filter((x) => x.accion === accion).map((x) => x.tabla))].sort()) {
    const cols = filas.filter((x) => x.accion === accion && x.tabla === t).map((x) => x.columna);
    console.log(`  ${t}: ${cols.join(", ")}`);
  }
}

console.log("");
console.log("=== TODAS, en orden ===");
for (const f of filas.slice().sort((a, b) => a.accion.localeCompare(b.accion) || a.tabla.localeCompare(b.tabla))) {
  console.log(`  [${f.accion}] ${f.tabla}.${f.columna}`);
}
