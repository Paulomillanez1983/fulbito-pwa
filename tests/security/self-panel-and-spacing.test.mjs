import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

const css = read("app/globals.css");
const arena = read("components/arena-experience.tsx");

/**
 * Dos pedidos del usuario sobre la pestana "Titulares" del club:
 *
 *  1. "Simplificar el panel donde dice Entra de jugador / Tu ficha esta en el plantel: la foto, el
 *     nombre, las losetas y abajo Editar mi ficha. Unificalo para que no ocupe tanto espacio."
 *     El panel mostraba un cartel arriba de todo que repetia lo que ya dice la fila de abajo, y el
 *     boton de editar ocupaba una banda completa. Ahora es una sola fila.
 *
 *  2. "Tenemos un espacio negro y despues la card del club con la formacion. Tira el boton negro."
 *     Ese espacio negro medido eran 200 px de `margin-top` en la formacion, que salian del alto de
 *     la barra de abajo (una medida que existe para no quedar TAPADO por la barra, no para separar
 *     bloques hacia abajo).
 */
describe("el panel de tu ficha, en una sola fila", () => {
  it("no repite arriba lo que ya dice la fila", () => {
    // Se mira solo el panel, no el archivo entero: "Entrada de jugador" tambien es el titulo de la
    // pantalla de invitacion, y ahi si corresponde.
    const desde = arena.indexOf('aria-label="Tu ficha en el plantel"');
    assert.ok(desde > -1, "no se encontro el panel de tu ficha");
    const bloque = arena.slice(desde, arena.indexOf("</section>", desde));
    assert.doesNotMatch(bloque, /<header>/);
    assert.doesNotMatch(bloque, /Tu ficha ya esta en el plantel/);
  });

  it("es una fila: la ficha a la izquierda y el boton de editar a la derecha", () => {
    assert.match(
      css,
      /\.player-self-panel:has\(> \.player-self-panel__ready\) \{\n  display: grid !important;\n  grid-template-columns: minmax\(0, 1fr\) auto !important;/
    );
  });

  it("la fila pierde su caja, para no ver un recuadro dentro de otro", () => {
    assert.match(css, /\.player-self-panel:has\(> \.player-self-panel__ready\) > \.player-self-panel__ready \{\n  min-height: 0 !important;\n  border: 0 !important;/);
  });

  it("con el formulario desplegado vuelve a ocupar todo el ancho", () => {
    assert.match(css, /\.player-self-panel:has\(> \.player-self-panel__ready\) > \.player-self-edit\[open\] \{\n  grid-column: 1 \/ -1;/);
  });

  it("el formato de fila depende de que haya ficha: el formulario necesita su bloque", () => {
    // `:has()` es esa condicion: si el panel no tiene la fila de la ficha, se queda como bloque.
    assert.match(arena, /<section aria-label="Tu ficha en el plantel" className="player-self-panel">/);
  });
});

describe("el hueco negro antes de la formacion", () => {
  it("no queda un margen de la altura de la barra de abajo arriba de la formacion", () => {
    // El alto de la barra de abajo se usa como `padding-bottom` en el resto del archivo: existe para
    // que la barra no tape contenido. Como margen de ARRIBA no separaba de nada.
    assert.doesNotMatch(css, /margin-top: calc\(\(var\(--fulbito-mobile-nav-clearance\) \* 2\) \+ 28px\)/);
  });

  it("los bloques de la pantalla siguen separados por el espacio de la pantalla", () => {
    assert.match(css, /\.venues-screen-flow > \*,\n\.squad-screen-flow > \* \{\n  grid-column: 1;\n  min-width: 0;\n  margin-block: 0;/);
    assert.match(css, /\.squad-screen-flow \{\n    gap: 8px !important;/);
  });
});
