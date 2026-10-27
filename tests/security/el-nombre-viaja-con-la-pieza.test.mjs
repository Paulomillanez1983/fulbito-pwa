import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");

/*
  EL NOMBRE DEL ARCHIVO TIENE QUE SER EL MISMO PARA EL QUE ESCRIBE Y EL QUE LEE.

  ===========================================================================
  LO QUE PASÓ EN LA PRUEBA COMPLETA DEL 27/10/2026
  ===========================================================================
  Corrí el motor entero: generar → rasterizar → simular publicación. La portada salió
  `2026-10-27-cancha-turnos-56fc.png` y los cinco videos `…-11ac.mp4`.

  El nombre se calculaba en dos momentos distintos del pipeline:

  · `generar.mjs` lo calcula cuando todavía NO asignó `pieza.archivo`, así que caía al nombre base;
  · `publicar.mjs` lo calcula con el `archivo` ya puesto, así que caía al hash del archivo.

  Consecuencia: `publicar-api` deriva el nombre del reel desde el del PNG, buscaba un archivo que no
  existía, y **cortaba la publicación del día** (rojo, no en silencio — el control ya estaba).

  Ninguna prueba unitaria lo iba a ver: `slugDePieza` era una función pura y correcta. El defecto
  estaba en el pipeline, no en la función.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. La identidad viaja en el calendario: `generar.mjs` escribe `id` (y acepta `slug` si viene).
  2. Si el nombre ya está calculado, `slugDePieza` lo usa tal cual, sin recalcular.
  3. Si el reel no aparece pero existe uno de la misma pieza con otro sufijo, el error lo NOMBRA:
     antes decía "falta el video" sobre un video que estaba ahí al lado.
*/

describe("el nombre del archivo viaja con la pieza", () => {
  it("el calendario guarda la identidad con la que se nombraron los videos", () => {
    const generar = leer("scripts/social/generar.mjs");
    assert.match(generar, /id: pieza\.id,/, "el calendario no guarda el id de la pieza");
    assert.match(
      generar,
      /slug: slugDePieza\(pieza\)/,
      "conviene persistir el nombre ya calculado: recalcularlo en otro momento es lo que falló"
    );
  });

  it("un nombre ya calculado no se vuelve a derivar", () => {
    const slug = leer("scripts/social/slug.mjs");
    assert.match(slug, /if \(pieza\.slug\) return pieza\.slug;/, "slugDePieza ignora el nombre guardado");
  });

  it("si el reel existe con otro sufijo, el error lo dice", () => {
    const api = leer("scripts/social/publicar-api.mjs");
    assert.match(api, /OTRO sufijo/, "el error no nombra el video que sí existe");
    assert.match(api, /readdirSync\(carpetaReels\)/, "no busca hermanos con otro nombre");
    assert.match(api, /::error::/, "el corte no queda como anotación visible en el run");
  });
});
