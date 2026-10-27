import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nombresPosibles, resolver, slugDePieza, slugLegacy } from "../../scripts/social/slug.mjs";

/*
  EL NOMBRE LLEVA LA IDENTIDAD DE LA PIEZA.

  ===========================================================================
  EL DEFECTO
  ===========================================================================
  Todos los archivos de una pieza se llamaban `<fecha>-<pilar>-<angulo>`. Dos piezas del mismo pilar y
  ángulo el mismo día escriben el mismo archivo: el 27/10 salieron `profe|encontrable|1.0.0` y
  `profe|encontrable|0.0.0`, quedó un solo juego de cinco mp4 y uno de los videos nunca existió.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Determinista: la misma pieza da siempre el mismo nombre (regenerar no deja basura).
  2. Dos variantes distintas del mismo pilar y ángulo dan nombres distintos.
  3. `nombresPosibles` devuelve el nuevo primero y el viejo después: lo ya publicado se sigue leyendo.
  4. `resolver` prefiere el archivo que existe, y cae al nuevo si no hay ninguno.
  5. Sin `fecha` revienta con el motivo escrito: `undefined-profe-...` sería un archivo fantasma.
*/

const PIEZA = {
  fecha: "2026-10-27",
  pilar: "profe",
  angulo: "encontrable",
  id: "profe|encontrable|1.0.0"
};

describe("el nombre de archivo de una pieza", () => {
  it("es determinista", () => {
    assert.equal(slugDePieza(PIEZA), slugDePieza({ ...PIEZA }));
  });

  it("dos variantes del mismo pilar y ángulo no comparten nombre", () => {
    const otra = { ...PIEZA, id: "profe|encontrable|0.0.0" };
    assert.notEqual(slugDePieza(PIEZA), slugDePieza(otra), "volvería a pisarse el video");
    /* Pero las dos empiezan igual: el nombre sigue siendo legible. */
    assert.ok(slugDePieza(otra).startsWith("2026-10-27-profe-encontrable-"));
  });

  it("el nombre viejo se conserva para leer lo que ya está en disco", () => {
    assert.equal(slugLegacy(PIEZA), "2026-10-27-profe-encontrable");
    assert.deepEqual(nombresPosibles(PIEZA), [slugDePieza(PIEZA), "2026-10-27-profe-encontrable"]);
  });

  it("resolver se queda con el archivo que existe", () => {
    const nuevo = `${slugDePieza(PIEZA)}.png`;
    const viejo = "2026-10-27-profe-encontrable.png";

    assert.equal(resolver(PIEZA, (n) => n === viejo, ".png"), viejo, "tiene que encontrar el viejo");
    assert.equal(resolver(PIEZA, (n) => n === nuevo, ".png"), nuevo, "tiene que preferir el nuevo");
    assert.equal(resolver(PIEZA, () => false, ".png"), nuevo, "si no hay ninguno, escribe el nuevo");
  });

  it("el nombre ya calculado manda: no se vuelve a derivar", () => {
    /* 27/10/2026: el generador y el rasterizador calculaban el nombre en momentos distintos del
       pipeline, con campos distintos disponibles, y salían dos sufijos para la misma pieza. Si el
       nombre viaja en la pieza, no hay nada que recalcular. */
    const guardado = { ...PIEZA, slug: "2026-10-27-profe-encontrable-aaaa" };
    assert.equal(slugDePieza(guardado), "2026-10-27-profe-encontrable-aaaa");
  });

  it("dos variantes del mismo pilar y ángulo no comparten sufijo", () => {
    const a = slugDePieza({ ...PIEZA, id: "profe|encontrable|2.1.1" });
    const b = slugDePieza({ ...PIEZA, id: "profe|encontrable|0.0.1" });
    assert.notEqual(a, b);
  });
  it("sin fecha revienta en vez de inventar un nombre", () => {
    assert.throws(() => slugDePieza({ pilar: "profe", angulo: "x" }), /falta `fecha`/);
  });
});
