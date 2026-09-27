/**
 * LOS DESTINOS DEL RELATOR, PROBADOS CONTRA EL SORTEO DE VERDAD
 *
 * POR QUE ESTA PRUEBA
 *
 * Los destinos son los lugares que el relator puede llegar a anunciar ("Grupo B", "Llave 12", "local"),
 * y las piezas de voz se generan ANTES del sorteo porque no se puede generar voz al aire. De esa lista
 * depende que cada bolilla tenga su voz: si falta un destino, esa bolilla se queda con la voz del
 * telefono, que NO llega al canal.
 *
 * Esto ya se hizo mal una vez, y de la manera mas tentadora: una lista escrita a mano. Primero fueron
 * 8 grupos y 8 llaves, y un eliminatorio de 32 equipos -que arma 16 cruces- se quedaba mudo de la llave
 * 9 en adelante. Despues se estiro la lista a mano otra vez. Ninguna de las dos aguanta el dia que
 * cambie el tope de equipos.
 *
 * Ahora la lista sale de `destinosPosibles`, que arma un torneo de mentira del tamaño real y le
 * pregunta a las mismas funciones que arman el sorteo. Por eso esta prueba no compara contra numeros
 * escritos a mano: corre el SORTEO DE VERDAD con la cantidad de equipos de cada opcion que ofrece la
 * aplicacion y exige que TODO lugar que el sorteo repartio este en la lista. Si alguien cambia las
 * reglas de armado y se olvida de la voz, esto falla solo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTournamentDraw, destinosPosibles } from "../../lib/draw.ts";
import type { ArenaTeam, TournamentFormat } from "../../lib/types.ts";

/**
 * Las opciones REALES que ofrece la aplicacion al crear un torneo
 * (components/payment-plan-form-utils.tsx, `tournamentTeamCountOptions`).
 * La liga va de 4 a 32; la copa y la eliminatoria, 8/16/32 y 4/8/16/32.
 */
const OPCIONES: Array<{ formato: TournamentFormat; equipos: number }> = [
  { formato: "league", equipos: 4 },
  { formato: "league", equipos: 6 },
  { formato: "league", equipos: 8 },
  { formato: "league", equipos: 16 },
  { formato: "league", equipos: 32 },
  { formato: "world_cup", equipos: 8 },
  { formato: "world_cup", equipos: 16 },
  { formato: "world_cup", equipos: 32 },
  { formato: "knockout", equipos: 4 },
  { formato: "knockout", equipos: 8 },
  { formato: "knockout", equipos: 16 },
  { formato: "knockout", equipos: 32 }
];

/** Equipos de mentira, como los que se anotan en un torneo real. */
function equipos(cantidad: number): ArenaTeam[] {
  return Array.from({ length: cantidad }, (_, index) => ({
    id: `t-${index}`,
    name: `Los Pibes ${index + 1}`,
    short_name: `P${index + 1}`
  } as ArenaTeam));
}

test("todo lugar que el sorteo reparte tiene su destino en la lista del relator", () => {
  for (const { formato, equipos: cantidad } of OPCIONES) {
    const torneo = equipos(cantidad);
    const sorteo = buildTournamentDraw({
      teams: torneo,
      format: formato,
      maxTeams: cantidad,
      seed: `prueba-${formato}-${cantidad}`,
      scope: formato === "world_cup" ? "groups" : "full"
    });
    const destinos = destinosPosibles({ format: formato, maxTeams: cantidad, teamCount: cantidad });
    const donde = `${formato} de ${cantidad}`;

    // Cada grupo del sorteo tiene que poder cantarse.
    for (const grupo of sorteo.groups) {
      assert.ok(destinos.includes(`Grupo ${grupo.code}`), `falta el Grupo ${grupo.code} en ${donde}`);
    }
    // Y cada llave, con sus dos lados.
    for (const slot of sorteo.bracket) {
      assert.ok(destinos.includes(slot.label), `falta ${slot.label} en ${donde}`);
      assert.ok(destinos.includes("local"), `falta "local" en ${donde}`);
      assert.ok(destinos.includes("visitante"), `falta "visitante" en ${donde}`);
    }
    // Y el caso en que un equipo no entro en ninguna parte.
    assert.ok(destinos.includes("Sin asignar"), `falta "Sin asignar" en ${donde}`);
  }
});

test("cada formato arma los destinos como arma el torneo", () => {
  // La liga es UNA tabla general: el sorteo guarda el grupo vacio y todo queda en el grupo A.
  // Por eso el relator tiene un solo destino de grupo y ningun lado de llave.
  assert.deepEqual(destinosPosibles({ format: "league", maxTeams: 8, teamCount: 8 }), ["Grupo A", "Sin asignar"]);

  // La copa reparte de a 4: 8 -> 2 grupos, 16 -> 4, 32 -> 8.
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 8, teamCount: 8 }), ["Grupo A", "Grupo B", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 16, teamCount: 16 }), ["Grupo A", "Grupo B", "Grupo C", "Grupo D", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 32, teamCount: 32 }), [
    "Grupo A", "Grupo B", "Grupo C", "Grupo D", "Grupo E", "Grupo F", "Grupo G", "Grupo H", "Sin asignar"
  ]);

  // La eliminatoria cruza de a dos: 4 -> 2 llaves, 8 -> 4, 16 -> 8, 32 -> 16.
  for (const [cantidad, llaves] of [[4, 2], [8, 4], [16, 8], [32, 16]] as const) {
    const destinos = destinosPosibles({ format: "knockout", maxTeams: cantidad, teamCount: cantidad });
    for (let numero = 1; numero <= llaves; numero += 1) {
      assert.ok(destinos.includes(`Llave ${numero}`), `falta la Llave ${numero} en un eliminatorio de ${cantidad}`);
    }
    assert.equal(destinos.filter((destino) => destino.startsWith("Llave ")).length, llaves, `sobran llaves en un eliminatorio de ${cantidad}`);
    assert.ok(destinos.includes("local") && destinos.includes("visitante"));
  }
});

test("la lista sigue al torneo y no a un tope escrito a mano", () => {
  const chico = destinosPosibles({ format: "world_cup", maxTeams: 8, teamCount: 8 });
  const grande = destinosPosibles({ format: "world_cup", maxTeams: 32, teamCount: 32 });
  assert.ok(grande.length > chico.length, "un torneo mas grande tiene que tener mas destinos");
  // Un torneo de 8 no puede estar generando voz para los grupos de uno de 32: eso es tiempo y bateria
  // del telefono gastados en audio que nadie va a escuchar.
  assert.ok(!chico.includes("Grupo E"), "un torneo de 8 equipos no puede tener preparado el Grupo E");
  // Y si el torneo se configura mas grande de lo que hay anotado, manda la configuracion: el sorteo
  // arma los grupos con `maxTeams`, no con los que ya se anotaron.
  assert.deepEqual(
    destinosPosibles({ format: "world_cup", maxTeams: 16, teamCount: 4 }),
    destinosPosibles({ format: "world_cup", maxTeams: 16, teamCount: 16 })
  );
});
