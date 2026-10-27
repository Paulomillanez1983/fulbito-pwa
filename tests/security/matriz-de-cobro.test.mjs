import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * LA MATRIZ DE COBRO, COMO GUARDA (26/10/2026)
 *
 * Esta guarda no comprueba que exista una frase: comprueba que NO EXISTA la rama que cobra. Es la
 * diferencia con las guardas viejas, que se ponian verdes cuando el texto seguia estando aunque el
 * comportamiento hubiera cambiado.
 *
 * La regla del dueño: crear un torneo es gratis para cualquiera; los unicos que pagan son los EQUIPOS
 * al inscribirse. Si alguien agrega mañana un camino que cobre por crear, esto se pone rojo antes del
 * deploy.
 */

const raiz = join(import.meta.dirname, "..", "..");
const fuente = readFileSync(join(raiz, "lib", "tournament-origin.ts"), "utf8").replace(/\r\n/g, "\n");

/** El cuerpo de `origenDeAlta`, aislado para no confundirlo con el tipo ni con `origenEsPago`. */
function cuerpoDeOrigenDeAlta(texto) {
  const desde = texto.indexOf("export function origenDeAlta");
  assert.notEqual(desde, -1, "no existe origenDeAlta: el cobro volvio a repartirse");
  const hasta = texto.indexOf("export function origenEsPago", desde);
  assert.notEqual(hasta, -1, "origenDeAlta no termina antes de origenEsPago");
  return texto.slice(desde, hasta);
}

describe("matriz de cobro: crear un torneo nunca cobra", () => {
  it("el modulo que decide el origen existe y es el unico que lo decide", () => {
    assert.match(fuente, /export function origenDeAlta/, "falta la funcion que decide el origen de una copa");
    assert.match(fuente, /export type OrigenComercial/, "falta el tipo de origen");
  });

  it("ningun camino de origenDeAlta devuelve un origen pago (invariante I1)", () => {
    const cuerpo = cuerpoDeOrigenDeAlta(fuente);
    assert.doesNotMatch(
      cuerpo,
      /return\s+"paid_tournament_pro"/,
      "hay una rama que cobra por crear un torneo: crear es gratis para todos los roles, sin excepcion"
    );
    assert.doesNotMatch(
      cuerpo,
      /return\s+"legacy"/,
      "una copa nueva no puede nacer con un origen legado"
    );
  });

  it("el fallback es gratuito, no pago", () => {
    const cuerpo = cuerpoDeOrigenDeAlta(fuente);
    const retornos = [...cuerpo.matchAll(/return\s+"([a-z_]+)"/g)].map((m) => m[1]);
    assert.ok(retornos.length >= 3, "origenDeAlta deberia tener varias ramas explicitas");
    for (const r of retornos) {
      assert.notEqual(
        r,
        "paid_tournament_pro",
        "una copa nueva no puede nacer paga aunque el organizador no tenga ningun plan"
      );
    }
  });

  it("los seis tipos que crean gratis estan en la lista, federacion y liga incluidas", () => {
    const esperados = ["institucion", "escuela", "club", "federacion", "liga", "profesor"];
    const bloque = fuente.slice(
      fuente.indexOf("export const TIPOS_QUE_CREAN_GRATIS"),
      fuente.indexOf("export type TipoQueCreaGratis")
    );
    for (const tipo of esperados) {
      assert.match(bloque, new RegExp(`"${tipo}"`), `falta "${tipo}" en los tipos que crean gratis`);
    }
  });

  it("la lista de cobro no se apoya en TIPOS_CON_EQUIPOS, que responde otra pregunta", () => {
    assert.doesNotMatch(
      fuente,
      /TIPOS_CON_EQUIPOS\s*[,;)]/,
      "el cobro volvio a depender de la lista de quien tiene equipos: un club si tiene, una federacion no, y las dos crean gratis"
    );
  });
});
