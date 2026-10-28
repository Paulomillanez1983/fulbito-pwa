import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");

/** El código sin comentarios: lo que ve el usuario, no lo que explica el programador. */
const codigo = (texto) =>
  texto
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((linea) => !linea.trim().startsWith("//"))
    .join("\n");

/*
  LA APP NO COBRA SEÑAS.

  ===========================================================================
  LO QUE PASÓ (27/10/2026)
  ===========================================================================
  El dueño miró una pieza publicada y leyó: "Cobrá la seña desde la app". Lo marcó en el momento:

      "No cobramos señas por la aplicación. El cobro de lo de las canchas lo pueden coordinar por la
       aplicación o por WhatsApp, pero no lo hacen en la aplicación."

  Tenía razón. El CTA estaba escrito en `generar.mjs` y salía en los videos del pilar cancha. Prometer
  un cobro que no existe es la peor clase de copy: alguien lo intenta, descubre que no está, y deja de
  creer en el resto.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Ninguna pieza ofrece cobrar señas.
  2. Las listas de CTA siguen existiendo y no quedaron vacías al sacar la frase.
  3. Queda escrito cuál es la verdad: reserva en la app, pago por afuera.
*/

const ARCHIVOS_CON_COPY = [
  "scripts/social/generar.mjs",
  "scripts/social/motor.mjs",
  "scripts/social/copy-extra.mjs",
  "scripts/social/angles-extra.mjs"
];

describe("la app no cobra señas", () => {
  it("ninguna pieza ofrece cobrar la seña", () => {
    const culpables = [];
    for (const archivo of ARCHIVOS_CON_COPY) {
      const texto = codigo(leer(archivo));
      for (const linea of texto.split("\n")) {
        if (/\bse[ñn]a\b/i.test(linea)) culpables.push(`${archivo}: ${linea.trim()}`);
      }
    }
    assert.deepEqual(culpables, [], `hay copy que promete cobrar señas:\n${culpables.join("\n")}`);
  });

  it("la lista de CTA de canchas quedó con contenido", () => {
    const generar = leer("scripts/social/generar.mjs");
    assert.match(generar, /cancha: \[/, "desapareció la lista de CTA de canchas");
    assert.match(generar, /"Tus turnos, ordenados"/, "no se reemplazó el CTA falso por uno verdadero");
  });

  it("la verdad quedó escrita al lado del copy", () => {
    const generar = leer("scripts/social/generar.mjs");
    assert.match(
      generar,
      /El pago de la cancha se coordina por afuera/,
      "sin la explicación, el próximo que lea el archivo va a reponer la frase"
    );
  });
});
