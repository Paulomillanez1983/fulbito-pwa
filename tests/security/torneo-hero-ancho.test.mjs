import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/*
  El fin de linea se normaliza a proposito: en Windows el working copy es CRLF, y una regex multilinea
  sin normalizar no encuentra nada —o encuentra por casualidad—, asi que el veredicto dependeria del
  sistema operativo. Ver `scripts/revisar-tests-crlf.mjs`.
*/
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** Devuelve el cuerpo `{ ... }` del primer bloque que declara ese selector exacto. */
function cuerpoDeBloque(css, selector) {
  const desde = css.indexOf(selector);
  assert.notEqual(desde, -1, `no existe el bloque ${selector.trim()}`);
  const abre = css.indexOf("{", desde);
  const cierra = css.indexOf("}", abre);
  return css.slice(abre + 1, cierra);
}

/*
  EL ENCABEZADO DEL TORNEO NO SE CORTA EN EL TELEFONO.

  EL DEFECTO, MEDIDO. El 06/10/2026, a 375 px en produccion:

      .public-tournament-hero          caja 355   columna 313   <- bien
      .public-tournament-hero__copy    caja 313   columna 410   <- aca estaba
      span / h1 / p / __facts          los cuatro a 410, con right = 441

  El titulo de la edicion, el nombre del torneo, la descripcion y los datos se cortaban contra el borde
  derecho, y `overflow-x: hidden` en `html` y `body` los volvia inalcanzables: no se podia deslizar.

  POR QUE YA HABIA UN ARREGLO Y NO ALCANZABA. `torneo-vivo.css` ya declaraba `min-width: 0` en los hijos
  del encabezado, y la prueba que mide desborde (`tests/e2e/mobile-layout.spec.ts`) no miraba esta
  pantalla: media profesores y el portal admin. La causa real era OTRA: al no declarar
  `grid-template-columns`, la grilla del bloque de texto se arma con una sola columna `auto`, que toma el
  ancho maximo de su contenido — y la pildora de la edicion (`width: max-content`) la estiraba a 410.

  QUE PROTEGE ESTA PRUEBA
    1. Que la columna del bloque de texto no pueda crecer mas que su caja (`minmax(0, 1fr)`).
    2. Que el guardia anterior (`min-width: 0`) no se pierda: los dos son necesarios.
    3. Que la pildora siga pudiendo envolver en dos lineas en vez de cortarse (`max-width: 100%` junto a
       `width: max-content`): sin ese par, la pildora se saldria de la columna ya corregida.
    4. Que nadie le devuelva al bloque un ancho fijo en pixeles, que es la otra forma de reintroducirlo.
*/

describe("el encabezado publico del torneo en el telefono", () => {
  const propio = read("app/t/[slug]/torneo-vivo.css");
  const globals = read("app/globals.css");

  it("la columna del bloque de texto no puede ser mas ancha que su caja", () => {
    const cuerpo = cuerpoDeBloque(propio, ".public-tournament-hero__copy {");
    assert.match(cuerpo, /grid-template-columns:\s*minmax\(0,\s*1fr\);/, "falta el minmax(0, 1fr)");
  });

  it("el guardia anterior sigue puesto: las dos piezas de la grilla con min-width 0", () => {
    assert.match(
      propio,
      /\.public-tournament-hero > \*,\s*\.public-tournament-hero__copy > \*\s*\{\s*min-width:\s*0;/,
      "se perdio el `min-width: 0` de los hijos (el primer tramo del arreglo)"
    );
  });

  it("la pildora de la edicion envuelve en vez de cortarse", () => {
    // `width: max-content` sin `max-width` la deja crecer hasta salirse de cualquier correccion.
    const cuerpo = cuerpoDeBloque(globals, ".public-tournament-hero__copy > span,");
    assert.match(cuerpo, /width:\s*max-content;/);
    assert.match(cuerpo, /max-width:\s*100%;/);
  });

  it("nadie le devuelve al bloque un ancho fijo en pixeles", () => {
    for (const hoja of [propio, globals]) {
      const cuerpos = [];
      let desde = 0;
      while (true) {
        const indice = hoja.indexOf(".public-tournament-hero__copy", desde);
        if (indice === -1) break;
        cuerpos.push(cuerpoDeBloque(hoja.slice(indice), ".public-tournament-hero__copy"));
        desde = indice + 1;
      }
      assert.ok(cuerpos.length > 0, "no se encontro el bloque del bloque de texto");
      for (const cuerpo of cuerpos) {
        assert.doesNotMatch(cuerpo, /(^|[^-])width:\s*\d+px;/, "un ancho fijo en px vuelve a romper el telefono");
      }
    }
  });

  it("el porque queda escrito al lado de la regla", () => {
    assert.match(propio, /EL ANCHO LO MANDA LA CAJA, NO LA COLUMNA/, "falta el motivo de la regla");
  });
});
