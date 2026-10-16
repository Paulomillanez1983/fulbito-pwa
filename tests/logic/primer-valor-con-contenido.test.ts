/**
 * EL PRIMER VALOR QUE EXISTE Y NO ESTA VACIO
 *
 * POR QUE ESTA PRUEBA
 *
 * Un `??` de mas dejo el puesto del jugador VACIO en la app desplegada: la cadena de precarga era
 * `slotDraft?.position ?? ownManagedPlayer?.position ?? puestoOfrecido ?? miFicha?.position ?? ""`, y
 * `puestoOfrecido` vale `""` cuando el enlace no ofrece ningun puesto. `??` solo saltea `null` y
 * `undefined`, asi que la cadena se frenaba ahi y el puesto guardado nunca se leia.
 *
 * Esta prueba fija el comportamiento que faltaba, y sobre todo los DOS bordes donde una implementacion
 * apurada se equivoca: el texto vacio -que `??` NO saltea- y el `0` -que `||` SI descartaria, aunque sea un
 * dorsal valido-.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { primerValorConContenido } from "../../lib/primer-valor-con-contenido.ts";

describe("el primer valor con contenido", () => {
  it("se queda con el primero que tiene algo", () => {
    assert.equal(primerValorConContenido("Delantero", "Arquero"), "Delantero");
    assert.equal(primerValorConContenido(undefined, "Arquero"), "Arquero");
  });

  it("SALTEA EL TEXTO VACIO, que es el defecto que motivo este archivo", () => {
    // Con `??` esta cadena devolvia "" y perdia el puesto guardado.
    assert.equal(primerValorConContenido("", "Delantero"), "Delantero");
    assert.equal(primerValorConContenido("", "", "Delantero"), "Delantero");
    assert.equal(primerValorConContenido(undefined, "", "Delantero"), "Delantero");
    // Un texto de solo espacios tambien esta vacio: no puede tapar al siguiente.
    assert.equal(primerValorConContenido("   ", "Delantero"), "Delantero");
  });

  it("el CERO es un dorsal valido, no un vacio", () => {
    // Con `||` esto devolveria "11" y cambiaria el dorsal de la persona sin avisar.
    assert.equal(primerValorConContenido(0, 11), "0");
    assert.equal(primerValorConContenido(0), "0");
  });

  it("sin nada con contenido devuelve texto vacio, nunca un invento", () => {
    assert.equal(primerValorConContenido(), "");
    assert.equal(primerValorConContenido(null, undefined, ""), "");
    assert.equal(primerValorConContenido(null), "");
  });

  it("devuelve texto, aunque el dato guardado sea un numero", () => {
    // El dorsal viaja como numero en la base y como texto en el formulario: la conversion es de aca.
    assert.equal(primerValorConContenido(77), "77");
    assert.equal(primerValorConContenido(undefined, 77), "77");
  });
});
