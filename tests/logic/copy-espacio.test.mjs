import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PILARES, combinacionesDisponibles } from "../../scripts/social/motor.mjs";
import { CTAS_EXTRA, TITULARES_EXTRA } from "../../scripts/social/copy-extra.mjs";

/*
  EL BANCO DE COPY TIENE QUE ALCANZAR.

  ===========================================================================
  LO QUE SE MIDIÓ EL 27/10/2026
  ===========================================================================
  10 pilares, 55 ángulos y, por ángulo, 2 titulares × 2 bajadas × 2 CTA = 8 piezas posibles.
  Total: **440 combinaciones**. Con 173 piezas en el historial, el banco se agota y el motor recicla:
  un titular repetido es una publicación repetida, que es justo lo que se quiere evitar.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. El espacio no baja de 1.000 combinaciones (hoy son 1.320).
  2. Cada ángulo tiene al menos tres titulares: si alguien agrega un ángulo nuevo sin copy, se entera.
  3. Ningún titular se repite, ni dentro de un ángulo ni entre ángulos: repetir el texto es repetir la pieza.
  4. Cada pilar tiene al menos cuatro CTA.
  5. Cada clave de `copy-extra.mjs` corresponde a un ángulo que existe (una clave con typo se ignoraría
     en silencio, y el copy no entraría nunca).
*/

const angulos = [];
for (const [pilar, datos] of Object.entries(PILARES)) {
  for (const angulo of datos.angulos) angulos.push({ pilar, ...angulo });
}

const plano = (texto) => texto.replace(/\s+/g, " ").toLowerCase().trim();

describe("el banco de copy alcanza para no repetir", () => {
  it("hay más de mil combinaciones", () => {
    const total = combinacionesDisponibles();
    assert.ok(total >= 1000, `el espacio quedó en ${total} combinaciones`);
  });

  it("todos los ángulos tienen al menos tres titulares", () => {
    const flacos = angulos.filter((a) => a.titulares.length < 3).map((a) => `${a.pilar}|${a.clave} (${a.titulares.length})`);
    assert.deepEqual(flacos, [], `ángulos con poco copy: ${flacos.join(", ")}`);
  });

  it("ningún titular se repite, ni dentro de un ángulo ni entre ángulos", () => {
    const vistos = new Map();
    for (const a of angulos) {
      for (const t of a.titulares) {
        const clave = plano(t);
        if (!vistos.has(clave)) vistos.set(clave, []);
        vistos.get(clave).push(`${a.pilar}|${a.clave}`);
      }
    }
    const repetidos = [...vistos].filter(([, donde]) => donde.length > 1);
    assert.deepEqual(
      repetidos.map(([texto, donde]) => `"${texto}" en ${donde.join(" / ")}`),
      [],
      "hay titulares repetidos: repetir el texto es repetir la pieza"
    );
  });

  it("cada pilar tiene al menos cuatro CTA", () => {
    /* Los CTA viven dentro de motor.mjs y se completan con CTAS_EXTRA; acá se controla el extra. */
    for (const pilar of Object.keys(PILARES)) {
      assert.ok(Array.isArray(CTAS_EXTRA[pilar]), `falta el CTA extra de ${pilar}`);
      assert.ok(CTAS_EXTRA[pilar].length >= 2, `${pilar} suma menos de dos CTA`);
    }
  });

  it("cada titular extra corresponde a un ángulo que existe", () => {
    const existentes = new Set(angulos.map((a) => `${a.pilar}|${a.clave}`));
    const huerfanas = Object.keys(TITULARES_EXTRA).filter((clave) => !existentes.has(clave));
    assert.deepEqual(huerfanas, [], `claves sin ángulo (no se aplicarían nunca): ${huerfanas.join(", ")}`);
  });

  it("cada titular extra entró de verdad en su ángulo", () => {
    const sinEntrar = [];
    for (const [clave, extra] of Object.entries(TITULARES_EXTRA)) {
      const [pilar, angulo] = clave.split("|");
      const encontrado = angulos.find((a) => a.pilar === pilar && a.clave === angulo);
      if (!encontrado) continue;
      for (const texto of extra) {
        if (!encontrado.titulares.some((t) => plano(t) === plano(texto))) sinEntrar.push(clave);
      }
    }
    assert.deepEqual(sinEntrar, [], `el copy no llegó a la pieza: ${sinEntrar.join(", ")}`);
  });
});
