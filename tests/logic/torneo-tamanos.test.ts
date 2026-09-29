/**
 * LA REGLA DE TAMANOS DE UN TORNEO, PROBADA DE VERDAD.
 *
 * POR QUE ESTAS PRUEBAS EXISTEN
 *
 * Porque la regla estaba escrita TRES veces —en los modelos, en la pantalla y en la ruta de
 * creacion— y dos de las tres se habian separado del motor:
 *
 *   - "Copa con zonas" declara 8, 12, 16, 24 y 32. La pantalla ofrecia 12 y 24 (el 24 con su porque
 *     escrito: 6 zonas de 4 con los mejores terceros, el Mundial de 1986 a 1994) y la ruta aceptaba
 *     solo 8, 16 y 32. Elegir 12 devolvia "Elegi una cantidad de equipos compatible con el formato".
 *   - Del otro lado, para una liga la ruta aceptaba cualquier entero de 4 a 32: 11, 13 o 15 equipos,
 *     que no son el tamano de ningun modelo y no tienen estructura definida.
 *
 * Ahora la regla sale de los modelos (`tamanosValidos`) y estas pruebas la fijan en las dos
 * direcciones: ni un tamano de menos (que rompia copas reales) ni uno de mas.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELOS_DE_TORNEO, tamanosValidos } from "../../lib/tournament-models.ts";
import { getKnockoutRoundLabels } from "../../lib/tournament-structure.ts";

test("todo tamano que un modelo declara es un tamano que la regla acepta", () => {
  for (const modelo of MODELOS_DE_TORNEO) {
    const validos = tamanosValidos(modelo.formato);
    for (const tamano of modelo.tamanos) {
      assert.ok(
        validos.includes(tamano),
        `el modelo "${modelo.id}" declara ${tamano} equipos y la regla del formato "${modelo.formato}" no lo acepta`
      );
    }
  }
});

test("la copa con zonas de 12 y de 24 ya no se rechaza", () => {
  /* Es el caso concreto que estaba roto en produccion: la pantalla lo ofrecia y la ruta lo rechazaba. */
  const validos = tamanosValidos("world_cup");
  assert.ok(validos.includes(12), "12 equipos (3 zonas de 4) tiene que poder crearse");
  assert.ok(validos.includes(24), "24 equipos (6 zonas de 4 con los mejores terceros) tiene que poder crearse");
  // Y el motor los sabe dibujar: las rondas de una llave de 24 y de 12 existen.
  assert.ok(getKnockoutRoundLabels(24).length > 0);
  assert.ok(getKnockoutRoundLabels(12).length > 0);
});

test("la regla no acepta tamanos que ningun modelo ofrece", () => {
  /*
   * La liga aceptaba 4 a 32 (cualquier entero). 11 equipos no son el tamano de ningun modelo: no hay
   * estructura definida para esa cantidad.
   */
  for (const formato of ["league", "world_cup", "knockout"] as const) {
    const validos = tamanosValidos(formato);
    for (const tamano of validos) {
      const algunModelo = MODELOS_DE_TORNEO.some(
        (modelo) => modelo.formato === formato && modelo.tamanos.includes(tamano)
      );
      assert.ok(algunModelo, `${formato} acepta ${tamano} equipos y ningun modelo de ese formato lo declara`);
    }
  }

  const liga = tamanosValidos("league");
  assert.ok(!liga.includes(11), "una liga de 11 equipos no es el tamano de ningun modelo");
  assert.ok(!liga.includes(13), "una liga de 13 equipos no es el tamano de ningun modelo");
  assert.ok(liga.includes(8), "la liga corta existe y tiene que seguir aceptandose");
  assert.ok(liga.includes(12), "la liga larga existe y tiene que seguir aceptandose");
});

test("los tamanos salen ordenados y sin repetir", () => {
  /* Dos modelos comparten formato (liga corta y liga larga): la union no puede repetir un tamano. */
  for (const formato of ["league", "world_cup", "knockout"] as const) {
    const validos = tamanosValidos(formato);
    assert.deepEqual(validos, [...new Set(validos)], `${formato} repite tamanos`);
    assert.deepEqual(validos, [...validos].sort((a, b) => a - b), `${formato} no sale ordenado`);
  }
});
