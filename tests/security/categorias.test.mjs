import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const categorias = readFileSync(join(root, "lib/categories.ts"), "utf8").replace(/\r\n/g, "\n");
const migracion = readFileSync(
  join(root, "supabase/migrations/20260929150000_teams_categoria_y_organizacion.sql"),
  "utf8"
);

/** Devuelve el bloque de una entrada del catalogo, para poder mirarla sola. */
function bloqueDeClave(key) {
  const desde = categorias.indexOf(`key: "${key}"`);
  if (desde < 0) return "";
  return categorias.slice(desde, desde + 700);
}

/**
 * Solo el texto del catalogo. Hace falta porque `CATEGORY_ETAPAS` tambien tiene `key` (escuelita,
 * infantil, juvenil...), y esas NO son categorias: son las etapas. Sin este recorte, la prueba de
 * claves repetidas ve duplicados que no existen (le paso en la primera corrida: 911 de 912).
 */
function bloqueDelCatalogo() {
  const desde = categorias.indexOf("export const CATEGORY_CATALOG");
  const hasta = categorias.indexOf("\n];", desde);
  return categorias.slice(desde, hasta);
}

/**
 * EL CATALOGO DE CATEGORIAS, FIJADO CONTRA LA INVESTIGACION.
 *
 * Todos los numeros de esta prueba salen de reglamentos de la temporada 2026 (AFA, Consejo Federal,
 * ligas del interior y FAFUV) y estan citados en `lib/categories.ts` con su `origen`. Si alguien
 * cambia una edad sin cambiarla aca y sin fuente, esta prueba falla: es lo que queremos, porque una
 * categoria mal cargada manda a un chico a jugar con la edad equivocada.
 *
 * El corazon del archivo no es el catalogo, son las dos reglas:
 *
 *   1) SE GUARDAN LOS ANOS, SE CALCULA LA ETIQUETA. Los nacidos en 2013 son "Infantil 2013" en 2026
 *      y "Infantil 2014" en 2027. Por eso NINGUNA clave del catalogo puede contener un ano de
 *      cuatro digitos: la clave dice la EDAD, no la temporada.
 *   2) LA ETIQUETA LOCAL ES COSMETICA. "4ta" significa 2006/07 en AFA futbol 11, 2009/10 en AFA
 *      futsal, 2009/10 en Pehuajense y 2006/07 en Cordoba. Toda comparacion va por banda de anos.
 */
describe("catalogo de categorias del futbol argentino", () => {
  it("no congela la temporada: ninguna clave lleva un ano de cuatro digitos", () => {
    const claves = [...categorias.matchAll(/key: "([^"]+)"/g)].map((m) => m[1]);
    assert.ok(claves.length >= 30, `el catalogo deberia tener al menos 30 categorias, tiene ${claves.length}`);
    for (const clave of claves) {
      assert.doesNotMatch(
        clave,
        /\d{4}/,
        `la clave "${clave}" tiene un ano adentro: la temporada se congela y el ano que viene miente`
      );
    }
  });

  it("no repite claves", () => {
    const claves = [...bloqueDelCatalogo().matchAll(/key: "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(claves).size, claves.length, "hay claves repetidas en el catalogo");
    assert.ok(claves.length >= 30, `el catalogo quedo corto: ${claves.length} categorias`);
  });

  it("cada categoria dice de donde sale su edad (`origen`)", () => {
    const entradas = categorias.split("{\n    key: ").length - 1;
    const origenes = [...categorias.matchAll(/origen: "/g)].length;
    assert.equal(origenes, entradas, "hay categorias sin `origen`: una edad sin fuente no se puede auditar");
  });

  it("las edades verificadas de 2026 son las de los reglamentos", () => {
    // AFA Futbol Infantil 2026: categoria 2013 = 13 anos.
    assert.match(bloqueDeClave("infantil-13"), /minAge: 13,\s*maxAge: 13/);
    // AFA juveniles 2026: 9na = 2012 (14 anos) y 4ta = 2006/2007 (19 y 20).
    assert.match(bloqueDeClave("divisional-9na"), /minAge: 14,\s*maxAge: 14/);
    assert.match(bloqueDeClave("divisional-4ta"), /minAge: 19,\s*maxAge: 20/);
    // El femenino de AFA usa bandas de TRES anos: Sub 12 = 2014, 2015 y 2016.
    assert.match(bloqueDeClave("femenino-sub-12"), /minAge: 10,\s*maxAge: 12/);
    // FAFUV: el oficial de veteranos arranca en 36, no en 35.
    assert.match(bloqueDeClave("veteranos-senior"), /minAge: 36,\s*maxAge: 40/);
    // Los Historicos son 56 o mas: sin piso hacia arriba.
    assert.match(bloqueDeClave("veteranos-historico"), /minAge: 56,\s*maxAge: null/);
  });

  it("la trampa de la `4ta` esta documentada y protegida por disciplina", () => {
    // La 4ta de futsal son 16/17 anos y la de futbol 11 son 19/20: mismo nombre, otra edad.
    assert.match(bloqueDeClave("futsal-4ta"), /minAge: 16,\s*maxAge: 17/);
    // El catalogo tiene que nombrar la trampa, no solo evitarla.
    assert.match(categorias, /la 4ta de futsal son 16\/17 anos y la 4ta de futbol 11 son 19\/20/);
    // Y la comparacion tiene que mirar la disciplina, o los dos equipos se confundirian.
    assert.match(categorias, /if \(disciplinaA && disciplinaB && disciplinaA !== disciplinaB\) return false;/);
  });

  it("la regla de la temporada y la de la excepcion estan escritas", () => {
    // Se calculan los anos a partir de la edad y la temporada.
    assert.match(categorias, /season - maxAge/);
    assert.match(categorias, /season - minAge/);
    // Un ano de excepcion = bandas que se tocan, no una regla aparte.
    assert.match(categorias, /bandsOverlap/);
    assert.match(categorias, /permitirExcepcionDeUnAno/);
    // La banda primero y la etiqueta despues, siempre juntas.
    assert.match(categorias, /return nombre \? `\$\{banda\} · \$\{nombre\}` : banda;/);
  });

  it("el adaptado no se agrupa por edad", () => {
    for (const clave of ["adaptado-b1", "adaptado-ft", "adaptado-t21", "adaptado-intelectual", "adaptado-powerchair"]) {
      assert.match(
        bloqueDeClave(clave),
        /minAge: null,\s*maxAge: null/,
        `"${clave}" no puede tener banda de edad: el adaptado se agrupa por discapacidad y clase funcional`
      );
    }
  });
});

/**
 * LA MIGRACION QUE SOSTIENE TODO ESTO TIENE QUE SER ADITIVA.
 *
 * El dia que esta migracion se corra en produccion toca la tabla de los equipos. La regla es que no
 * cambia ni una fila: todas las columnas nacen nulas y un equipo de amigos sigue funcionando igual.
 * Esta prueba es el cinturon: si alguien le agrega un `drop`, un `update` o un `delete`, falla.
 */
describe("la migracion de categorias es aditiva", () => {
  it("solo agrega columnas, indices y restricciones", () => {
    const sinComentarios = migracion
      .split("\n")
      .filter((linea) => !linea.trim().startsWith("--"))
      .join("\n")
      .toLowerCase();
    for (const prohibido of ["drop ", "delete from", "update ", "truncate", "alter column", "rename "]) {
      assert.ok(
        !sinComentarios.includes(prohibido),
        `la migracion contiene "${prohibido.trim()}": tiene que ser solo aditiva`
      );
    }
  });

  it("es idempotente y no deja las columnas sin red de seguridad", () => {
    assert.match(migracion, /add column if not exists organization_id uuid/);
    assert.match(migracion, /add column if not exists birth_year_from integer/);
    assert.match(migracion, /add column if not exists birth_year_to integer/);
    assert.match(migracion, /add column if not exists gender text/);
    assert.match(migracion, /add column if not exists discipline text/);
    assert.match(migracion, /add column if not exists category_label text/);
    assert.match(migracion, /add column if not exists parent_id uuid/);
    // La banda se valida en la base, no solo en la pantalla.
    assert.match(migracion, /teams_categoria_banda_coherente/);
    // Y el genero tambien.
    assert.match(migracion, /teams_categoria_genero_valido/);
  });
});
