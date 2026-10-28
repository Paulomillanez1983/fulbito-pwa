import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

const PANTALLA = leer("components/arena-experience.tsx");
const PANEL = leer("components/formation-panel.tsx");
const BYTES_PANTALLA = statSync(join(raiz, "components/arena-experience.tsx")).size;

/*
  EL PANEL DE LA CANCHA VIVE AFUERA (28/10/2026).

  ===========================================================================
  POR QUÉ SE MUDÓ
  ===========================================================================
  `arena-experience.tsx` había quedado en 269.860 bytes contra un tope de 270.000: **140 bytes de aire**.
  Las ocho pruebas del tope existen porque un archivo demasiado grande deja la app en blanco en un
  teléfono, y con ese margen cualquier cambio —incluso un comentario— las ponía en rojo.

  `FormationPanel` es lo que más se toca de esa pantalla: formato, esquema, puestos, cartas. Se movió a
  `components/formation-panel.tsx` sin cambiarle una línea de adentro.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. El panel existe como archivo propio, es cliente y se exporta.
  2. La pantalla lo importa y ya no lo declara: no hay dos copias que se puedan separar.
  3. La pantalla recuperó margen de sobra (≥ 4.000 bytes). Si alguien vuelve a meter código ahí, se ve
     acá antes de que revienten las pruebas del tope.
  4. El panel no guarda reglas propias: importa las mismas que el resto (`fieldModeCompactLabel`,
     `getPlayerRating`, `formationPresets`).
 */

describe("el panel está en su archivo", () => {
  it("existe, es de cliente y se exporta", () => {
    assert.ok(existsSync(join(raiz, "components/formation-panel.tsx")));
    assert.match(PANEL, /^"use client";/);
    assert.match(PANEL, /export function FormationPanel\(/);
  });

  it("la pantalla lo importa y no lo vuelve a declarar", () => {
    assert.match(PANTALLA, /import \{ FormationPanel \} from "@\/components\/formation-panel";/);
    assert.doesNotMatch(PANTALLA, /^function FormationPanel\(/m, "quedó una segunda copia del panel");
  });

  it("no quedaron dos listas de lo mismo", () => {
    /* El panel usa el tipo del esquema; la pantalla ya no lo necesita para nada. */
    const importsDeTipos = PANTALLA.split("\n").filter((l) => l.includes("type FormationPreset"));
    assert.equal(importsDeTipos.length, 0, "la pantalla sigue importando un tipo que ya no usa");
  });

  it("la pantalla recuperó margen", () => {
    const margen = 270000 - BYTES_PANTALLA;
    assert.ok(
      margen >= 4000,
      `quedan ${margen} bytes de margen: cualquier cambio vuelve a romper el tope de peso`
    );
  });
});

describe("el panel no reinventa reglas", () => {
  it("usa los mismos módulos que el resto de la app", () => {
    assert.match(PANEL, /from "@\/lib\/amistosos"/);
    assert.match(PANEL, /from "@\/lib\/player-card-data"/);
    assert.match(PANEL, /from "@\/components\/arena\/formaciones"/);
  });

  it("el formato y los esquemas siguen dependiendo de isManager", () => {
    assert.match(PANEL, /const puedeEditar = isManager && !lockedMode;/);
    assert.match(PANEL, /const fieldModes = puedeEditar \?/);
  });
});
