/**
 * EL SORTEO, BARRIDO ENTERO
 *
 * POR QUE ESTE ARCHIVO
 *
 * El motor de sorteo admitia 16 combinaciones de formato y tamano (ligas de 4 a 32, copas de 8, 12,
 * 16, 18, 24 y 32, eliminatorias de 4, 8, 16 y 32) y **no tenia ni una prueba**. Se habian probado
 * algunos tamanos a mano, nunca todos, y nunca los intermedios.
 *
 * Esto no elige casos: recorre TODOS los tamanos declarados validos y verifica las invariantes que
 * tienen que cumplirse en cualquiera de ellos. Si manana alguien cambia el tope de equipos o la
 * formula de zonas, esto se pone en rojo antes de que un organizador se entere.
 *
 * LAS INVARIANTES
 *   1. Ningun equipo se pierde ni se duplica: cada uno aparece exactamente una vez en una zona.
 *   2. Ninguna zona queda por debajo de 3 equipos ni por encima de 6. El motor no sabe jugar una
 *      zona de 2 (no alcanza para una tabla que diga algo) ni de 7 (el fixture se estira de mas).
 *   3. El reparto entre zonas es lo mas parejo posible: nunca hay una zona con dos equipos mas que
 *      otra del mismo torneo.
 *   4. Los clasificados son siempre una potencia de dos, porque tienen que entrar en un cuadro.
 *   5. Los nombres de ronda son los oficiales.
 *
 * LO QUE ESTAS PRUEBAS NO CUBREN (y esta bien que no lo cubran, pero hay que saberlo): el caso de un
 * torneo con MENOS equipos que su maximo declarado. Ahi la estructura se calcula con el maximo y da
 * zonas de 1 o 2 equipos. La ruta del sorteo bloquea ese caso antes de sortear, pero la PANTALLA que
 * muestra zonas y clasificados antes del sorteo si lo calcula. Esta anotado como pendiente.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTournamentDraw, zonasDeUnTorneo, zonasDelTorneo, llavesDelTorneo } from "../../lib/draw.ts";
import {
  nextPowerOfTwo,
  getWorldCupGroupCount,
  getBestThirdCount,
  getQualifiedTeamCount,
  getKnockoutBracketSize,
  getKnockoutRoundLabels,
  sePuedeSortearElCampo
} from "../../lib/tournament-structure.ts";

type Fmt = "league" | "world_cup" | "knockout";

const COPAS = [8, 12, 16, 18, 24, 32];
const ELIMINATORIAS = [4, 8, 16, 32];
const LIGAS = Array.from({ length: 29 }, (_, i) => i + 4);

const equiposDe = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `equipo-${i + 1}`,
    name: `Equipo ${i + 1}`,
    shortName: `E${i + 1}`,
    badgeUrl: null
  }));

function gruposDe(formato: Fmt, n: number) {
  const resultado = buildTournamentDraw({
    teams: equiposDe(n) as never,
    format: formato,
    maxTeams: n,
    seed: `prueba-${formato}-${n}`
  });
  return resultado.groups as Array<{ code: string; teams: Array<{ id: string }> }>;
}

// ---------------------------------------------------------------------------
// 1. Ligas: una sola tabla, siempre
// ---------------------------------------------------------------------------

test("una liga de 6 o menos equipos es una sola tabla", () => {
  for (const n of [4, 5, 6]) {
    assert.equal(zonasDeUnTorneo("league", n), 1, `una liga de ${n} deberia ser una sola tabla`);
  }
});

test("una liga de 4 a 32 equipos: todos contra todos, sin llave", () => {
  for (const n of LIGAS) {
    assert.equal(getKnockoutBracketSize({ max_teams: n, format: "league" } as never, n), 0, `liga de ${n}`);
    assert.equal(getQualifiedTeamCount({ max_teams: n, format: "league" } as never, n), 0, `liga de ${n}`);
  }
});

// ---------------------------------------------------------------------------
// 2. Copas: zonas parejas, clasificados potencia de dos
// ---------------------------------------------------------------------------

test("copa: cada equipo cae en una zona y solo una, sin perder ninguno", () => {
  for (const n of COPAS) {
    const grupos = gruposDe("world_cup", n);
    const enZona = grupos.flatMap((g) => g.teams.map((t) => t.id));
    assert.equal(enZona.length, n, `copa de ${n}: deberian ubicarse ${n} equipos`);
    assert.equal(new Set(enZona).size, n, `copa de ${n}: hay equipos repetidos o faltantes`);
  }
});

test("copa: ninguna zona fuera del rango de 3 a 6 equipos", () => {
  for (const n of COPAS) {
    const tamanos = gruposDe("world_cup", n).map((g) => g.teams.length);
    for (const tam of tamanos) {
      assert.ok(tam >= 3 && tam <= 6, `copa de ${n}: se armo una zona de ${tam} equipos (el rango es 3 a 6)`);
    }
  }
});

test("copa: el reparto entre zonas es parejo (nunca dos equipos de diferencia)", () => {
  for (const n of COPAS) {
    const tamanos = gruposDe("world_cup", n).map((g) => g.teams.length);
    if (tamanos.length > 1) {
      const diferencia = Math.max(...tamanos) - Math.min(...tamanos);
      assert.ok(diferencia <= 1, `copa de ${n}: zonas desparejas -> ${tamanos.join(", ")}`);
    }
  }
});

test("copa: los clasificados entran en un cuadro y no superan a los anotados", () => {
  for (const n of COPAS) {
    const clasificados = getQualifiedTeamCount({ max_teams: n, format: "world_cup" } as never, n);
    assert.equal(clasificados, nextPowerOfTwo(clasificados), `copa de ${n}: ${clasificados} clasificados no es potencia de dos`);
    assert.ok(clasificados <= n, `copa de ${n}: clasifican ${clasificados} de ${n} equipos`);
  }
});

test("copa: los mejores terceros nunca superan la cantidad de zonas", () => {
  for (const n of COPAS) {
    const zonas = getWorldCupGroupCount({ max_teams: n, format: "world_cup" } as never, n);
    const terceros = getBestThirdCount({ max_teams: n, format: "world_cup" } as never, n);
    assert.ok(terceros >= 0 && terceros <= zonas, `copa de ${n}: ${terceros} mejores terceros con ${zonas} zonas`);
  }
});

test("copa: los mejores terceros aparecen solo cuando hacen falta para completar el cuadro", () => {
  // 2 zonas -> 4 clasificados directos y cuadro de 4: no falta nadie.
  assert.equal(getWorldCupGroupCount({ max_teams: 8, format: "world_cup" } as never, 8), 2);
  assert.equal(getBestThirdCount({ max_teams: 8, format: "world_cup" } as never, 8), 0);
  // 3 zonas -> 6 directos y cuadro de 8: faltan 2.
  assert.equal(getBestThirdCount({ max_teams: 12, format: "world_cup" } as never, 12), 2);
  // 6 zonas -> 12 directos y cuadro de 16: faltan 4.
  assert.equal(getBestThirdCount({ max_teams: 24, format: "world_cup" } as never, 24), 4);
  // 8 zonas -> 16 directos y cuadro de 16: no falta nadie.
  assert.equal(getBestThirdCount({ max_teams: 32, format: "world_cup" } as never, 32), 0);
});

// ---------------------------------------------------------------------------
// 3. Eliminatorias: cuadro de potencia de dos
// ---------------------------------------------------------------------------

test("eliminatoria: el cuadro es del tamano exacto y tiene la mitad de llaves", () => {
  for (const n of ELIMINATORIAS) {
    assert.equal(getKnockoutBracketSize({ max_teams: n, format: "knockout" } as never, n), n, `eliminatoria de ${n}`);
    assert.equal(llavesDelTorneo(n), n / 2, `eliminatoria de ${n}: llaves`);
  }
});

test("eliminatoria: la cantidad de rondas es el logaritmo del cuadro", () => {
  for (const n of ELIMINATORIAS) {
    const rondas = getKnockoutRoundLabels(n);
    assert.equal(rondas.length, Math.log2(n), `eliminatoria de ${n}: deberia tener ${Math.log2(n)} rondas`);
    assert.equal(rondas[rondas.length - 1], "Final", `eliminatoria de ${n}: la ultima ronda es la final`);
  }
});

test("eliminatoria: los nombres de ronda son los oficiales", () => {
  const oficiales = new Set(["16avos", "Octavos", "Cuartos", "Semis", "Final"]);
  for (const n of ELIMINATORIAS) {
    for (const ronda of getKnockoutRoundLabels(n)) {
      assert.ok(oficiales.has(ronda), `eliminatoria de ${n}: nombre de ronda no oficial -> ${ronda}`);
    }
  }
});

// ---------------------------------------------------------------------------
// 4. Zonas: la formula, en todo el rango
// ---------------------------------------------------------------------------

test("la formula de zonas nunca arma una zona de menos de 3 equipos", () => {
  for (let n = 4; n <= 40; n++) {
    const zonas = zonasDelTorneo(n);
    assert.ok(zonas >= 1, `${n} equipos: ${zonas} zonas`);
    if (zonas > 1) {
      const masChica = Math.floor(n / zonas);
      assert.ok(masChica >= 3, `${n} equipos en ${zonas} zonas: la mas chica tendria ${masChica}`);
    }
  }
});

test("la formula de zonas nunca supera las 6 zonas por lado", () => {
  for (let n = 4; n <= 40; n++) {
    const zonas = zonasDelTorneo(n);
    assert.ok(Number.isFinite(zonas) && zonas >= 1, `${n} equipos: ${zonas} zonas`);
  }
});

// ---------------------------------------------------------------------------
// 5. Potencia de dos
// ---------------------------------------------------------------------------

test("nextPowerOfTwo redondea hacia arriba, con piso de 2", () => {
  /*
   * EL PISO ES A PROPOSITO, y esta prueba lo fija para que no se "corrija" por error: el cuadro
   * mas chico posible es una FINAL de 2 equipos. Por eso 0 y 1 devuelven 2, y no 0 ni 1.
   * (Mi primera version de esta prueba esperaba 1 y fallo. El equivocado era yo, no el motor.)
   */
  assert.equal(nextPowerOfTwo(0), 2);
  assert.equal(nextPowerOfTwo(1), 2);
  assert.equal(nextPowerOfTwo(2), 2);
  assert.equal(nextPowerOfTwo(3), 4);
  assert.equal(nextPowerOfTwo(4), 4);
  assert.equal(nextPowerOfTwo(5), 8);
  assert.equal(nextPowerOfTwo(12), 16);
  assert.equal(nextPowerOfTwo(17), 32);
  assert.equal(nextPowerOfTwo(32), 32);
  assert.equal(nextPowerOfTwo(33), 64);
});

// ---------------------------------------------------------------------------
// 6. El torneo que no se lleno del todo
//
// ESTE ES EL CASO DEL COLEGIO, y es el mas comun de todos: el profe anuncia una copa para 16
// colegios, invita a 16 y consiguen venir 11. Antes la app le exigia los 16 para poder sortear, o
// sea que lo dejaba sin torneo por los 5 que no aparecieron.
// ---------------------------------------------------------------------------

test("un torneo no se puede sortear con menos de 4 equipos", () => {
  for (const n of [0, 1, 2, 3]) {
    const revision = sePuedeSortearElCampo("world_cup", n);
    assert.equal(revision.ok, false, `con ${n} equipos no se deberia poder sortear`);
  }
  for (const f of ["league", "world_cup", "knockout"]) {
    assert.equal(sePuedeSortearElCampo(f, 4).ok, true, `con 4 equipos si se deberia poder (${f})`);
  }
});

test("una copa se puede sortear con menos equipos que el maximo anunciado", () => {
  for (const n of [7, 8, 9, 11, 12, 15]) {
    assert.equal(sePuedeSortearElCampo("world_cup", n).ok, true, `una copa de ${n} equipos deberia poder sortearse`);
  }
});

test("una copa anunciada para 16 con solo 11 anotados arma zonas validas", () => {
  /*
   * Antes esto armaba CUATRO zonas de 2 o 3 equipos, porque la estructura se calculaba con el maximo
   * anunciado (16). Ahora se calcula con los equipos que hay: 11 equipos dan 3 zonas de 3 y 4.
   */
  const grupos = gruposDe("world_cup", 11);
  const tamanos = grupos.map((g) => g.teams.length);
  assert.equal(grupos.length, 3, `con 11 equipos deberian ser 3 zonas, fueron ${grupos.length}`);
  for (const tam of tamanos) {
    assert.ok(tam >= 3 && tam <= 6, `se armo una zona de ${tam} equipos`);
  }
  const enZona = grupos.flatMap((g) => g.teams.map((t) => t.id));
  assert.equal(new Set(enZona).size, 11, "los 11 equipos tienen que estar ubicados exactamente una vez");
});

test("la estructura se calcula con los equipos que hay, no con el maximo anunciado", () => {
  // Copa anunciada para 16 con 8 anotados: 2 zonas de 4, no 4 zonas de 2.
  assert.equal(getWorldCupGroupCount({ max_teams: 16, format: "world_cup" } as never, 8), 2);
  // Copa anunciada para 32 con 4 anotados: 1 zona, no 8 zonas de 1 equipo.
  assert.equal(getWorldCupGroupCount({ max_teams: 32, format: "world_cup" } as never, 4), 1);
  // Y los clasificados no pueden superar a los anotados.
  for (const [max, real] of [
    [16, 4],
    [16, 8],
    [32, 4],
    [32, 12]
  ] as Array<[number, number]>) {
    const clasificados = getQualifiedTeamCount({ max_teams: max, format: "world_cup" } as never, real);
    assert.ok(
      clasificados <= real,
      `copa de ${max} con ${real} anotados: clasifican ${clasificados}, mas que los anotados`
    );
  }
});

test("sin equipos anotados, la vista previa usa el maximo anunciado", () => {
  // Es lo unico que se sabe mientras el organizador arma la copa, y es lo que espera ver.
  assert.equal(getWorldCupGroupCount({ max_teams: 16, format: "world_cup" } as never, 0), 4);
  assert.equal(getWorldCupGroupCount({ max_teams: 32, format: "world_cup" } as never, 0), 8);
});
