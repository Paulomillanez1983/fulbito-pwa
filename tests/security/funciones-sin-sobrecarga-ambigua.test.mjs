/**
 * FUNCIONES CON DOS FIRMAS: LA FORMA MAS FACIL DE ROMPER TODAS LAS LLAMADAS
 *
 * POR QUE ESTA PRUEBA
 *
 * En Postgres, `create or replace function` reemplaza solo si la firma es IDENTICA. Si el
 * parametro nuevo se agrega al final con valor por defecto -que es lo que uno hace para no tocar
 * las llamadas que ya existen-, no reemplaza: crea una sobrecarga. Y como el parametro es
 * opcional, las llamadas viejas pasan a encajar en las dos firmas.
 *
 * El resultado no aparece al migrar, aparece en produccion y lejos: guardar una cancha devuelve
 * un 400 con "function ... is not unique". Paso con `app_private.encolar_aviso`, que quedo
 * definida con 10 y con 11 parametros, y rompio todos los avisos que llamaban con 10.
 *
 * La invariante: si un nombre tiene mas de una firma, las anteriores tienen que estar borradas
 * explicitamente con `drop function`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const dir = path.join(root, "supabase", "migrations");

function sinComentarios(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/** Lee el contenido del parentesis que abre en `desde` y devuelve su interior. */
function leerParentesis(texto, desde) {
  let profundidad = 0;
  for (let i = desde; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === "(") profundidad += 1;
    else if (c === ")") {
      profundidad -= 1;
      if (profundidad === 0) return texto.slice(desde + 1, i);
    }
  }
  return null;
}

/** Los tipos que ya ocupan mas de una palabra: sin esto, `timestamp with time zone` se corta. */
const TIPOS_MULTIPALABRA = [
  "double precision",
  "timestamp with time zone",
  "timestamp without time zone",
  "time with time zone",
  "time without time zone",
  "character varying",
  "bit varying"
];

/**
 * El tipo de un parametro, sin su nombre y sin su valor por defecto.
 *
 * Los dos lados se escriben distinto y hay que aceptar los dos:
 *   en un `create ... function`  ->  `target_user uuid, target_group_key text default null`
 *   en un `drop function`        ->  `uuid, text`
 * O sea: con nombre y sin nombre. Si el parametro tiene una sola palabra, esa palabra ES el tipo
 * (es el caso del drop). Si tiene mas, la primera es el nombre y el resto el tipo.
 */
function tipoDeParametro(parametro) {
  const limpio = parametro
    .replace(/default[\s\S]*$/i, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!limpio) return "";

  const multipalabra = TIPOS_MULTIPALABRA.find((tipo) => limpio === tipo || limpio.endsWith(` ${tipo}`));
  if (multipalabra) return multipalabra;

  const partes = limpio.split(" ");
  return partes.length === 1 ? partes[0] : partes.slice(1).join(" ");
}

/** Firma canonica: solo los tipos, en orden. Es lo que define si dos funciones son la misma. */
function firmaCanonica(parametros) {
  return parametros
    .split(",")
    .map(tipoDeParametro)
    .filter(Boolean)
    .join(",");
}

test("ninguna funcion se queda con dos firmas sin que la vieja este borrada", () => {
  const creadas = new Map(); // nombre -> [{ firma, archivo }]
  const borradas = new Set(); // "nombre(firma)"

  for (const nombreArchivo of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    const sql = sinComentarios(readFileSync(path.join(dir, nombreArchivo), "utf8").replace(/\r\n/g, "\n"));

    for (const m of sql.matchAll(/create\s+or\s+replace\s+function\s+([a-z0-9_.]+)\s*\(/gi)) {
      const interior = leerParentesis(sql, m.index + m[0].length - 1);
      if (interior === null) continue;
      if (!creadas.has(m[1])) creadas.set(m[1], []);
      creadas.get(m[1]).push({ firma: firmaCanonica(interior), archivo: nombreArchivo });
    }

    for (const m of sql.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?([a-z0-9_.]+)\s*\(/gi)) {
      const interior = leerParentesis(sql, m.index + m[0].length - 1);
      if (interior === null) continue;
      borradas.add(`${m[1]}(${firmaCanonica(interior)})`);
    }
  }

  const ambiguas = [];
  for (const [nombre, definiciones] of creadas) {
    const firmas = [...new Set(definiciones.map((d) => d.firma))];
    if (firmas.length < 2) continue;

    // Todas menos la ultima tienen que haber sido borradas en alguna migracion.
    for (const firma of firmas.slice(0, -1)) {
      if (!borradas.has(`${nombre}(${firma})`)) {
        ambiguas.push(`${nombre}(${firma}) — definida en ${definiciones[0].archivo} y nunca borrada`);
      }
    }
  }

  assert.equal(
    ambiguas.length,
    0,
    `Estas funciones quedaron con mas de una firma. Las llamadas con la firma vieja van a fallar en produccion con "is not unique":\n${ambiguas.join("\n")}`
  );

  assert.ok(creadas.size > 10, `Se esperaban varias funciones definidas y se encontraron ${creadas.size}`);
});
