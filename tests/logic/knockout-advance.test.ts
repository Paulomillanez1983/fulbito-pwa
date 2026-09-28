/**
 * EL CUADRO DE ELIMINACION DIRECTA, PROBADO DE VERDAD
 *
 * POR QUE ESTAS PRUEBAS Y NO LAS DE SIEMPRE
 *
 * Hasta hoy, `lib/fixtures.ts` no tenia NI UNA prueba de comportamiento. El resto de la suite mira
 * el codigo como texto y verifica invariantes; sirve, pero no prueba que la llave avance bien.
 * Este archivo es el primero que ejecuta el motor de verdad.
 *
 * Y era justamente el archivo sin pruebas el que tenia el pozo: un partido empatado no daba
 * ganador, la ronda siguiente no se llenaba, y el torneo quedaba trabado EN SILENCIO. Nadie se
 * entero porque nada fallaba. Una prueba de comportamiento no se puede omitir por accidente: si
 * el avance se rompe, esto se pone en rojo.
 *
 * Se corre con `npm run test:logic`. `lib/fixtures.ts` solo importa VALORES de otros dos modulos
 * de `lib/`, y los tres usan rutas relativas, asi que Node puede leerlos sin compilar ni agregar
 * dependencias.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ganadorDeLlave,
  motivoDeEspera,
  planearAvanceDeCuadro,
  sePuedeCerrarElActa
} from "../../lib/fixtures.ts";
import type { ArenaMatch, ArenaTournament } from "../../lib/types.ts";

/** Un torneo con lo minimo que lee el motor de cuadro. */
function torneo(over: Partial<ArenaTournament> = {}): ArenaTournament {
  return {
    id: "t1",
    format: "knockout",
    max_teams: 4,
    ...over
  } as unknown as ArenaTournament;
}

/** Un partido de llave con lo minimo que pide el tipo. */
function partido(
  over: Partial<ArenaMatch> & { id: string; round_name: string; match_order: number }
): ArenaMatch {
  return {
    tournament_id: "t1",
    venue_id: null,
    home_team_id: "A",
    away_team_id: "B",
    phase: "knockout",
    group_code: null,
    scheduled_at: null,
    status: "scheduled",
    home_score: null,
    away_score: null,
    ...over
  };
}

/** Un cuadro de 4: dos semifinales y la final, vacia. */
function cuadroDeCuatro(semis: [ArenaMatch, ArenaMatch]): ArenaMatch[] {
  return [
    semis[0],
    semis[1],
    partido({ id: "final", round_name: "Final 1", match_order: 3, home_team_id: null, away_team_id: null })
  ];
}

// ---------------------------------------------------------------------------
// 1. Quien gana un partido de llave
// ---------------------------------------------------------------------------

test("gana el que hizo mas goles", () => {
  const local = partido({ id: "m1", round_name: "Semis 1", match_order: 1, status: "final", home_score: 3, away_score: 1 });
  assert.deepEqual(ganadorDeLlave(local), { teamId: "A", definidoPor: "marcador" });

  const visitante = partido({ id: "m2", round_name: "Semis 2", match_order: 2, status: "final", home_score: 0, away_score: 2 });
  assert.deepEqual(ganadorDeLlave(visitante), { teamId: "B", definidoPor: "marcador" });
});

test("un empate en los 90 se define por penales", () => {
  const ganaLocal = partido({
    id: "m1", round_name: "Semis 1", match_order: 1,
    status: "final", home_score: 2, away_score: 2,
    home_penalties: 4, away_penalties: 3
  });
  assert.deepEqual(ganadorDeLlave(ganaLocal), { teamId: "A", definidoPor: "penales" });

  const ganaVisitante = partido({
    id: "m2", round_name: "Semis 2", match_order: 2,
    status: "final", home_score: 1, away_score: 1,
    home_penalties: 2, away_penalties: 5
  });
  assert.deepEqual(ganadorDeLlave(ganaVisitante), { teamId: "B", definidoPor: "penales" });
});

test("un empate SIN penales no tiene ganador (es el caso que trababa el cuadro)", () => {
  const empatado = partido({
    id: "m1", round_name: "Semis 1", match_order: 1,
    status: "final", home_score: 1, away_score: 1
  });
  assert.equal(ganadorDeLlave(empatado), null);
});

test("penales iguales no definen a nadie, y no se inventa un ganador", () => {
  const raro = partido({
    id: "m1", round_name: "Semis 1", match_order: 1,
    status: "final", home_score: 1, away_score: 1,
    home_penalties: 4, away_penalties: 4
  });
  assert.equal(ganadorDeLlave(raro), null);
});

test("un partido que no termino no tiene ganador, aunque tenga marcador", () => {
  const enJuego = partido({
    id: "m1", round_name: "Semis 1", match_order: 1,
    status: "live", home_score: 2, away_score: 0
  });
  assert.equal(ganadorDeLlave(enJuego), null);
});

test("un lugar del cuadro sin equipo no puede ganar", () => {
  const hueco = partido({
    id: "m1", round_name: "Semis 1", match_order: 1,
    status: "final", home_score: 2, away_score: 0,
    away_team_id: null
  });
  assert.equal(ganadorDeLlave(hueco), null);
});

// ---------------------------------------------------------------------------
// 2. Por que todavia no hay ganador (el motivo que antes no existia)
// ---------------------------------------------------------------------------

test("el motivo distingue las tres razones de espera", () => {
  const sinEquipos = partido({
    id: "m1", round_name: "Semis 1", match_order: 1, home_team_id: null, away_team_id: null
  });
  assert.equal(motivoDeEspera(sinEquipos), "sin_equipos");

  const sinJugar = partido({ id: "m2", round_name: "Semis 2", match_order: 2 });
  assert.equal(motivoDeEspera(sinJugar), "sin_jugar");

  const faltaDefinir = partido({
    id: "m3", round_name: "Semis 1", match_order: 1,
    status: "final", home_score: 0, away_score: 0
  });
  assert.equal(motivoDeEspera(faltaDefinir), "falta_definir");

  const resuelto = partido({
    id: "m4", round_name: "Semis 2", match_order: 2,
    status: "final", home_score: 0, away_score: 0,
    home_penalties: 5, away_penalties: 4
  });
  assert.equal(motivoDeEspera(resuelto), null);
});

// ---------------------------------------------------------------------------
// 3. El avance del cuadro
// ---------------------------------------------------------------------------

test("con las dos semifinales jugadas, la final se llena", () => {
  const semi1 = partido({ id: "s1", round_name: "Semis 1", match_order: 1, status: "final", home_score: 2, away_score: 0 });
  const semi2 = partido({ id: "s2", round_name: "Semis 2", match_order: 2, status: "final", home_score: 1, away_score: 3 });

  const plan = planearAvanceDeCuadro(torneo(), cuadroDeCuatro([semi1, semi2]), 4);

  assert.equal(plan.sinDefinir.length, 0);
  assert.deepEqual(plan.updates, [{ matchId: "final", home_team_id: "A", away_team_id: "B" }]);
});

test("una semifinal empatada sin penales TRABA la final, y dice por que", () => {
  const semi1 = partido({ id: "s1", round_name: "Semis 1", match_order: 1, status: "final", home_score: 1, away_score: 1 });
  const semi2 = partido({ id: "s2", round_name: "Semis 2", match_order: 2, status: "final", home_score: 1, away_score: 3 });

  const plan = planearAvanceDeCuadro(torneo(), cuadroDeCuatro([semi1, semi2]), 4);

  // La final NO se llena...
  assert.deepEqual(plan.updates, []);
  // ...y el sistema lo DICE en vez de callarse. Este es el cambio que importa.
  assert.deepEqual(plan.sinDefinir, [{ matchId: "s1", round: "Semis" }]);
});

test("cargar los penales destraba la final", () => {
  const semi1 = partido({
    id: "s1", round_name: "Semis 1", match_order: 1,
    status: "final", home_score: 1, away_score: 1,
    home_penalties: 3, away_penalties: 4
  });
  const semi2 = partido({ id: "s2", round_name: "Semis 2", match_order: 2, status: "final", home_score: 1, away_score: 3 });

  const plan = planearAvanceDeCuadro(torneo(), cuadroDeCuatro([semi1, semi2]), 4);

  assert.equal(plan.sinDefinir.length, 0);
  assert.deepEqual(plan.updates, [{ matchId: "final", home_team_id: "B", away_team_id: "B" }]);
});

test("una semifinal sin jugar no llena la final, y el motivo es 'sin_jugar'", () => {
  const semi1 = partido({ id: "s1", round_name: "Semis 1", match_order: 1 });
  const semi2 = partido({ id: "s2", round_name: "Semis 2", match_order: 2, status: "final", home_score: 1, away_score: 3 });

  const plan = planearAvanceDeCuadro(torneo(), cuadroDeCuatro([semi1, semi2]), 4);

  assert.deepEqual(plan.updates, []);
  // Un partido sin jugar NO es una traba: es un torneo en curso. Si esto se reportara, el
  // diagnostico estaria encendido siempre y no serviria para nada.
  assert.deepEqual(plan.sinDefinir, []);
});

test("una llave que ya tiene equipos no se pisa", () => {
  const semi1 = partido({ id: "s1", round_name: "Semis 1", match_order: 1, status: "final", home_score: 2, away_score: 0 });
  const semi2 = partido({ id: "s2", round_name: "Semis 2", match_order: 2, status: "final", home_score: 1, away_score: 3 });
  const final = partido({
    id: "final", round_name: "Final 1", match_order: 3,
    home_team_id: "X", away_team_id: "Y"
  });

  const plan = planearAvanceDeCuadro(torneo(), [semi1, semi2, final], 4);

  assert.deepEqual(plan.updates, []);
  assert.equal(plan.sinDefinir.length, 0);
});

test("una liga no tiene cuadro que avanzar", () => {
  const plan = planearAvanceDeCuadro(torneo({ format: "league" }), [], 8);
  assert.deepEqual(plan.updates, []);
  assert.deepEqual(plan.sinDefinir, []);
});

test("el cuadro de 8 llena cuartos hasta la final sin trabarse", () => {
  const cuartos = [1, 2, 3, 4].map((n) =>
    partido({ id: `c${n}`, round_name: `Cuartos ${n}`, match_order: n, status: "final", home_score: n, away_score: 0 })
  );
  const semis = [1, 2].map((n) =>
    partido({ id: `s${n}`, round_name: `Semis ${n}`, match_order: 10 + n, home_team_id: null, away_team_id: null })
  );
  const final = partido({ id: "f1", round_name: "Final 1", match_order: 20, home_team_id: null, away_team_id: null });

  // Solo los cuartos estan jugados: se espera que se armen las dos semifinales y NADA mas.
  const plan = planearAvanceDeCuadro(torneo({ max_teams: 8 }), [...cuartos, ...semis, final], 8);

  assert.equal(plan.sinDefinir.length, 0);
  assert.equal(plan.updates.length, 2);
  assert.deepEqual(plan.updates.map((u) => u.matchId).sort(), ["s1", "s2"]);
  // El local de la semi 1 es el ganador de cuartos 1, y el visitante, el de cuartos 2.
  assert.deepEqual(plan.updates[0], { matchId: "s1", home_team_id: "A", away_team_id: "A" });
});

// ---------------------------------------------------------------------------
// 4. Si el acta se puede cerrar
//
// La revision del acta ya rechazaba un empate en eliminatorias con el mensaje "pedi cargar
// desempate o penales", y no existia ninguna pantalla para cargarlos. Estas pruebas fijan la
// regla y el mensaje: si alguien la vuelve a aflojar, o vuelve a mandar a un lugar que no
// existe, se pone en rojo.
// ---------------------------------------------------------------------------

/** El motivo del rechazo, o "" si el acta se acepto. Sirve para no tener que castear la union. */
function motivoSiSeRechaza(acta: Parameters<typeof sePuedeCerrarElActa>[0]): string {
  const revision = sePuedeCerrarElActa(acta);
  return revision.ok ? "" : revision.motivo;
}

test("en zonas y en liga un empate es un resultado valido", () => {
  assert.deepEqual(sePuedeCerrarElActa({ phase: "groups", home_score: 1, away_score: 1 }), { ok: true });
  assert.deepEqual(sePuedeCerrarElActa({ phase: "league", home_score: 0, away_score: 0 }), { ok: true });
});

test("en eliminatorias el empate sin penales no se cierra, y el mensaje dice que hay que cargar", () => {
  const motivo = motivoSiSeRechaza({ phase: "knockout", home_score: 1, away_score: 1 });
  assert.match(motivo, /penales/i);
});

test("en eliminatorias el empate CON penales si se cierra", () => {
  assert.deepEqual(
    sePuedeCerrarElActa({ phase: "knockout", home_score: 2, away_score: 2, home_penalties: 4, away_penalties: 3 }),
    { ok: true }
  );
});

test("un 0-0 definido por penales se cierra igual", () => {
  assert.deepEqual(
    sePuedeCerrarElActa({ phase: "knockout", home_score: 0, away_score: 0, home_penalties: 5, away_penalties: 4 }),
    { ok: true }
  );
});

test("una definicion por penales empatada no se cierra: no dice quien paso", () => {
  const motivo = motivoSiSeRechaza({
    phase: "knockout", home_score: 2, away_score: 2, home_penalties: 4, away_penalties: 4
  });
  assert.ok(motivo.length > 0);
});

test("penales cargados en un partido definido en los 90 no se aceptan", () => {
  const motivo = motivoSiSeRechaza({
    phase: "knockout", home_score: 3, away_score: 1, home_penalties: 4, away_penalties: 3
  });
  assert.ok(motivo.length > 0);
});

test("un acta sin marcador no se cierra", () => {
  const motivo = motivoSiSeRechaza({ phase: "knockout", home_score: null, away_score: null });
  assert.ok(motivo.length > 0);
});
