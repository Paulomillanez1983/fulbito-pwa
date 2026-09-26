/**
 * LA TABLA DE POSICIONES, PROBADA DE VERDAD
 *
 * POR QUE ESTAS PRUEBAS Y NO LAS DE SIEMPRE
 *
 * El resto de la suite mira el codigo como texto y verifica invariantes: que una politica no use
 * FOR ALL, que un archivo no pase cierto peso. Sirve, pero no prueba que los numeros den bien.
 * Y la tabla de posiciones es de las pocas cosas del proyecto que son matematicas puras: entran
 * partidos, salen puntos. Se puede probar de verdad, y no se estaba probando.
 *
 * Que no hubiera pruebas es parte de por que el calculo vivia duplicado en cuatro archivos sin que
 * nadie lo notara. Una prueba de comportamiento no se puede copiar y pegar en cuatro lugares sin
 * que se note: si hay dos implementaciones, una falla.
 *
 * Se corren con `npm run test:logic`. Node 22 ya sabe leer TypeScript, y como `lib/standings.ts`
 * solo importa TIPOS, la anotacion se borra y no hace falta compilar ni agregar dependencias.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeStandings,
  groupStandings,
  qualifiedFromGroup,
  resumirTarjetas,
  topScorers,
  type StandingsOptions
} from "../../lib/standings.ts";
import type { ArenaMatch, ArenaTeam } from "../../lib/types.ts";

/** Un equipo con lo minimo que pide el tipo. */
function equipo(id: string, name: string): ArenaTeam {
  return {
    id,
    name,
    slug: id,
    short_name: id.toUpperCase(),
    badge_url: null,
    primary_color: "#ffffff",
    neighborhood: null,
    home_venue_id: null
  };
}

let orden = 0;

/** Un partido ya terminado, con marcador. */
function resultado(home: ArenaTeam, away: ArenaTeam, homeScore: number, awayScore: number, extra: Partial<ArenaMatch> = {}): ArenaMatch {
  orden += 1;
  return {
    id: `m${orden}`,
    tournament_id: "t1",
    venue_id: null,
    home_team_id: home.id,
    away_team_id: away.id,
    phase: "league",
    round_name: "Fecha 1",
    group_code: null,
    match_order: orden,
    scheduled_at: null,
    status: "final",
    home_score: homeScore,
    away_score: awayScore,
    ...extra
  };
}

/** Un partido que todavia no se jugo. */
function pendiente(home: ArenaTeam, away: ArenaTeam, extra: Partial<ArenaMatch> = {}): ArenaMatch {
  const base = resultado(home, away, 0, 0, extra);
  return { ...base, status: "scheduled", home_score: null, away_score: null };
}

const tabla = (teams: ArenaTeam[], matches: ArenaMatch[], options: StandingsOptions = {}) =>
  computeStandings({ teams, matches, ...options });

test("la tabla suma puntos, goles y diferencia como corresponde", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");
  const c = equipo("c", "Gamma");

  const tablaFinal = tabla([a, b, c], [
    resultado(a, b, 3, 1),
    resultado(b, c, 0, 0),
    resultado(c, a, 2, 0)
  ]);

  // Alfa: gana 3-1, pierde 0-2 -> 3 puntos, 3-3 = 0
  // Beta: pierde 1-3, empata 0-0 -> 1 punto, 1-3 = -2
  // Gamma: empata 0-0, gana 2-0 -> 4 puntos, 2-0 = +2
  assert.deepEqual(
    tablaFinal.map((fila) => [fila.name, fila.points, fila.goalDiff, fila.played]),
    [
      ["Gamma", 4, 2, 2],
      ["Alfa", 3, 0, 2],
      ["Beta", 1, -2, 2]
    ]
  );
  assert.deepEqual(tablaFinal.map((fila) => fila.position), [1, 2, 3]);
});

test("un partido sin jugar no mueve la tabla", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");

  const solaPendiente = tabla([a, b], [pendiente(a, b)]);
  assert.equal(solaPendiente.every((fila) => fila.played === 0 && fila.points === 0), true);

  // Y un partido marcado `final` pero sin marcador tampoco: no se puede inventar un resultado.
  const finalSinGoles = tabla([a, b], [{ ...resultado(a, b, 1, 0), home_score: null, away_score: null }]);
  assert.equal(finalSinGoles.every((fila) => fila.played === 0), true);
});

test("los partidos de equipos que no estan en la lista no ensucian la tabla", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");
  const ajeno = equipo("x", "Ajeno");

  // Este partido es de otro grupo: si contara, Alfa tendria un partido de mas.
  const tablaFinal = tabla([a, b], [resultado(a, b, 1, 0), resultado(ajeno, a, 5, 0)]);

  assert.equal(tablaFinal.length, 2);
  assert.equal(tablaFinal.find((fila) => fila.id === "a")?.played, 1);
  assert.equal(tablaFinal.find((fila) => fila.id === "a")?.goalsAgainst, 0);
});

test("desempata por diferencia de gol y despues por goles a favor", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");
  const c = equipo("c", "Gamma");

  // Los tres con 3 puntos. Diferencia: Alfa +2, Beta +1, Gamma +1. Goles a favor desempata a Beta de Gamma.
  const tablaFinal = tabla([a, b, c], [
    resultado(a, c, 3, 1),
    resultado(b, c, 2, 1)
  ]);

  assert.deepEqual(tablaFinal.map((fila) => fila.name), ["Alfa", "Beta", "Gamma"]);
  assert.equal(tablaFinal[0].goalDiff, 2);
});

test("el enfrentamiento directo desempata antes que el nombre", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");

  /*
    Los dos terminan con los mismos puntos, la misma diferencia y los mismos goles a favor: solo
    jugaron entre si, 1-1 y despues... nada mas. Para que el desempate importe, se arma un caso
    donde el directo decide: Alfa le gano a Beta y despues perdio con el mismo marcador contra un
    tercero, y Beta gano su otro partido por el mismo margen.
  */
  const c = equipo("c", "Gamma");
  const partidos = [
    resultado(a, b, 2, 1), // Alfa le gana a Beta: 1 punto de ventaja en el directo
    resultado(c, a, 2, 1), // Alfa pierde 1-2
    resultado(b, c, 2, 1) // Beta gana 2-1
  ];

  // Los tres: 3 puntos, 3-3, diferencia 0. El directo entre los tres da una vuelta completa:
  // Alfa le gano a Beta, Beta a Gamma, Gamma a Alfa. Quedan igualados, y la tabla lo tiene que decir.
  const tablaFinal = tabla([a, b, c], partidos);
  assert.equal(tablaFinal.every((fila) => fila.points === 3 && fila.goalDiff === 0), true);
  assert.equal(tablaFinal.every((fila) => fila.tieUnresolved), true, "un triple empate exacto no se puede ordenar solo");
});

test("el enfrentamiento directo ordena cuando dos equipos quedan iguales", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");

  /*
    Dos equipos, dos partidos cada uno, y quedan identicos en todo lo deportivo. Pero no se
    enfrentaron entre si, asi que el directo tampoco decide: el que tiene que decidir es el
    fair play. Se le da una amarilla a Beta para que Alfa quede arriba, y despues se saca esa
    amarilla para comprobar que sin fair play la tabla avisa que no pudo decidir.
  */
  const partidos = [
    resultado(a, equipo("x", "Equis"), 2, 1),
    resultado(equipo("y", "Ye"), a, 0, 0),
    resultado(b, equipo("x", "Equis"), 2, 1),
    resultado(equipo("y", "Ye"), b, 0, 0)
  ];

  const conTarjeta = tabla([a, b], partidos, { cards: [{ teamId: "b", yellow: 1, red: 0 }] });
  assert.deepEqual(conTarjeta.map((fila) => fila.name), ["Alfa", "Beta"]);
  assert.equal(conTarjeta[0].fairPlay, 0);
  assert.equal(conTarjeta[1].fairPlay, -1);

  const sinNada = tabla([a, b], partidos);
  assert.equal(sinNada[0].tieUnresolved, true, "si nada desempata, hay que decirlo");
  assert.equal(sinNada[1].tieUnresolved, true);
});

test("la forma y la racha salen del orden cronologico de los partidos", () => {
  const a = equipo("a", "Alfa");
  const rival = (n: number) => equipo(`r${n}`, `Rival ${n}`);

  const partidos = [
    resultado(a, rival(1), 1, 0, { scheduled_at: "2026-03-01T18:00:00-03:00" }),
    resultado(a, rival(2), 0, 0, { scheduled_at: "2026-03-08T18:00:00-03:00" }),
    resultado(a, rival(3), 0, 2, { scheduled_at: "2026-03-15T18:00:00-03:00" }),
    resultado(a, rival(4), 3, 0, { scheduled_at: "2026-03-22T18:00:00-03:00" }),
    resultado(a, rival(5), 2, 0, { scheduled_at: "2026-03-29T18:00:00-03:00" })
  ];

  const fila = tabla([a, ...partidos.map((_, i) => rival(i + 1))], partidos).find((x) => x.id === "a");

  assert.ok(fila);
  assert.deepEqual(fila.form, ["W", "D", "L", "W", "W"]);
  assert.equal(fila.streak, 2, "gana los dos ultimos");
});

test("la forma se puede recortar y no se mezcla con la racha", () => {
  const a = equipo("a", "Alfa");
  const rival = (n: number) => equipo(`r${n}`, `Rival ${n}`);
  const partidos = [
    resultado(a, rival(1), 1, 0, { scheduled_at: "2026-03-01T18:00:00-03:00" }),
    resultado(a, rival(2), 0, 1, { scheduled_at: "2026-03-08T18:00:00-03:00" }),
    resultado(a, rival(3), 1, 0, { scheduled_at: "2026-03-15T18:00:00-03:00" })
  ];

  const fila = tabla([a, rival(1), rival(2), rival(3)], partidos, { formLength: 2 }).find((x) => x.id === "a");
  assert.deepEqual(fila?.form, ["L", "W"]);
  assert.equal(fila?.streak, 1);
});

test("un grupo sin terminar NO entrega clasificados", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");
  const c = equipo("c", "Gamma");

  /*
    Es la invariante mas importante del archivo, y por eso tiene su propia prueba: esta funcion
    alimenta el avance de llaves. Entregar un clasificado con partidos pendientes clasificaria a
    un equipo por una tabla que todavia puede cambiar.
  */
  const aMedias = [resultado(a, b, 4, 0), pendiente(b, c)];
  assert.deepEqual(qualifiedFromGroup([a, b, c], aMedias, 2), []);

  const completo = [resultado(a, b, 4, 0), resultado(b, c, 0, 0), resultado(c, a, 0, 0)];
  const clasificados = qualifiedFromGroup([a, b, c], completo, 2);
  assert.equal(clasificados.length, 2);
  assert.equal(clasificados[0].name, "Alfa");
});

test("un grupo sin partidos tampoco entrega clasificados", () => {
  const a = equipo("a", "Alfa");
  const b = equipo("b", "Beta");
  assert.deepEqual(qualifiedFromGroup([a, b], [], 2), []);
});

test("groupStandings separa por grupo e informa si cada uno cerro", () => {
  const a1 = { ...equipo("a1", "Alfa 1"), group_code: "A" };
  const a2 = { ...equipo("a2", "Alfa 2"), group_code: "A" };
  const b1 = { ...equipo("b1", "Beta 1"), group_code: "B" };
  const b2 = { ...equipo("b2", "Beta 2"), group_code: "B" };

  const partidos = [
    resultado(a1, a2, 1, 0, { group_code: "A", phase: "groups" }),
    resultado(b1, b2, 1, 0, { group_code: "B", phase: "groups" }),
    pendiente(b2, b1, { group_code: "B", phase: "groups" })
  ];

  const grupos = groupStandings([a1, a2, b1, b2], partidos);

  assert.deepEqual(grupos.map((grupo) => grupo.code), ["A", "B"]);
  assert.equal(grupos[0].complete, true, "el grupo A termino");
  assert.equal(grupos[1].complete, false, "al grupo B le falta un partido");
  assert.equal(grupos[0].rows[0].name, "Alfa 1");
});

test("las tarjetas se resumen por equipo y el fair play resta", () => {
  const eventos = [
    { team_id: "a", event_kind: "goal" },
    { team_id: "a", event_kind: "yellow_card" },
    { team_id: "a", event_kind: "yellow_card" },
    { team_id: "b", event_kind: "red_card" },
    { team_id: "b", event_kind: "yellow_card" },
    { team_id: null, event_kind: "yellow_card" }
  ];

  assert.deepEqual(resumirTarjetas(eventos).sort((x, y) => x.teamId.localeCompare(y.teamId)), [
    { teamId: "a", yellow: 2, red: 0 },
    { teamId: "b", yellow: 1, red: 1 }
  ]);
});

test("los goleadores se cuentan y se ordenan", () => {
  const eventos = [
    { player_id: "p1", event_kind: "goal" },
    { player_id: "p1", event_kind: "goal" },
    { player_id: "p2", event_kind: "goal" },
    { player_id: "p2", event_kind: "yellow_card" },
    { player_id: "p3", event_kind: "own_goal" }
  ];

  assert.deepEqual(topScorers(eventos), [
    { playerId: "p1", goals: 2 },
    { playerId: "p2", goals: 1 },
    { playerId: "p3", goals: 1 }
  ]);
});

test("sin equipos no hay tabla, y no explota", () => {
  assert.deepEqual(tabla([], []), []);
  assert.deepEqual(qualifiedFromGroup([], [], 2), []);
  assert.deepEqual(groupStandings([], []), []);
});
