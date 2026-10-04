/**
 * EL PUESTO DEL JUGADOR, EN TRES LETRAS
 *
 * POR QUE ESTA PRUEBA
 *
 * La traduccion del puesto vivia privada dentro de la ficha del jugador de la app, y la transmision no la
 * usaba: el plantel que viaja al vivo se armaba con numero, nombre y foto. Al necesitarla tambien la placa
 * del gol, se movio a `lib/player-position` para que haya UNA sola traduccion. Esta prueba la fija, para que
 * no vuelva a aparecer una segunda copia por ahi.
 *
 * El puesto se guarda como texto libre ("Arquero", "Defensor", "volante"...), no como una lista cerrada de
 * codigos: por eso se mira lo que el texto contiene y no se compara contra una tabla exacta.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { playerPositionCode, playerPositionLabel } from "../../lib/player-position.ts";

describe("el puesto del jugador, en tres letras", () => {
  it("traduce los puestos como se cargan de verdad en el plantel", () => {
    // Tal como los escribe la gente: con mayuscula, en minuscula, o ya en sigla.
    assert.equal(playerPositionCode({ position: "Arquero" }), "ARQ");
    assert.equal(playerPositionCode({ position: "arquero" }), "ARQ");
    assert.equal(playerPositionCode({ position: "ARQ" }), "ARQ");
    assert.equal(playerPositionCode({ position: "Defensor" }), "DEF");
    assert.equal(playerPositionCode({ position: "def" }), "DEF");
    assert.equal(playerPositionCode({ position: "Mediocampista" }), "MED");
    assert.equal(playerPositionCode({ position: "volante" }), "MED");
    assert.equal(playerPositionCode({ position: "Delantero" }), "DEL");
    assert.equal(playerPositionCode({ position: "atacante" }), "DEL");
    // El pivot es un puesto propio del futbol 5: si no estuviera, caeria en el generico "JUG".
    assert.equal(playerPositionCode({ position: "Pivot" }), "PIV");
  });

  it("lo que no se sabe es JUG, nunca un invento", () => {
    assert.equal(playerPositionCode({ position: "" }), "JUG");
    assert.equal(playerPositionCode({ position: null }), "JUG");
    assert.equal(playerPositionCode({}), "JUG");
    assert.equal(playerPositionCode({ position: "lo que sea" }), "JUG");
  });

  it("la etiqueta larga y el codigo dicen lo mismo, siempre", () => {
    // Que no puedan divergir: la etiqueta se deriva del codigo, no de una segunda lista de puestos.
    const casos: Array<[string, string]> = [
      ["Arquero", "Arquero"],
      ["Defensor", "Defensor"],
      ["Mediocampista", "Mediocampista"],
      ["Delantero", "Delantero"],
      ["Pivot", "Pivot"],
      ["lo que sea", "Jugador"]
    ];
    for (const [cargado, esperado] of casos) {
      assert.equal(playerPositionLabel({ position: cargado }), esperado);
    }
  });
});
