/**
 * LOS DESTINOS DEL RELATOR, PROBADOS CONTRA EL SORTEO DE VERDAD
 *
 * POR QUE ESTA PRUEBA
 *
 * Los destinos son los lugares que el relator puede llegar a anunciar ("Zona B", "Llave 12", "local"),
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
import { readFileSync } from "node:fs";
import { ameritaSorteo, buildTournamentDraw, destinosPosibles, llavesDelTorneo, zonasDeUnTorneo, zonasDelTorneo } from "../../lib/draw.ts";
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
  { formato: "world_cup", equipos: 12 },
  { formato: "world_cup", equipos: 16 },
  { formato: "world_cup", equipos: 18 },
  { formato: "world_cup", equipos: 24 },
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
      assert.ok(destinos.includes(`Zona ${grupo.code}`), `falta la Zona ${grupo.code} en ${donde}`);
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
  /*
    LA LIGA: UNA TABLA HASTA SEIS EQUIPOS, ZONAS DE AHI PARA ARRIBA.

    Esto se hizo mal dos veces seguidas. Primero la liga entraba al sorteo y, como tenia un solo grupo,
    TODOS los equipos caian en "Zona A": el organizador veia su liga de ocho equipos amontonada en una
    zona, que es justo lo que no se juega. Despues se corrigio de mas: se saco a TODA liga del sorteo,
    cuando una liga de ocho equipos se juega en 2 zonas de 4 y esas zonas SI se sortean.
  */
  assert.deepEqual(destinosPosibles({ format: "league", maxTeams: 4, teamCount: 4 }), ["Zona A", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "league", maxTeams: 6, teamCount: 6 }), ["Zona A", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "league", maxTeams: 8, teamCount: 8 }), ["Zona A", "Zona B", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "league", maxTeams: 16, teamCount: 16 }), [
    "Zona A", "Zona B", "Zona C", "Zona D", "Sin asignar"
  ]);

  // La copa reparte de a 4: 8 -> 2 grupos, 16 -> 4, 32 -> 8.
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 8, teamCount: 8 }), ["Zona A", "Zona B", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 16, teamCount: 16 }), ["Zona A", "Zona B", "Zona C", "Zona D", "Sin asignar"]);
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 32, teamCount: 32 }), [
    "Zona A", "Zona B", "Zona C", "Zona D", "Zona E", "Zona F", "Zona G", "Zona H", "Sin asignar"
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
  assert.ok(!chico.includes("Zona E"), "un torneo de 8 equipos no puede tener preparado el Grupo E");
  // Y si el torneo se configura mas grande de lo que hay anotado, manda la configuracion: el sorteo
  // arma los grupos con `maxTeams`, no con los que ya se anotaron.
  assert.deepEqual(
    destinosPosibles({ format: "world_cup", maxTeams: 16, teamCount: 4 }),
    destinosPosibles({ format: "world_cup", maxTeams: 16, teamCount: 16 })
  );
});

/*
 * LAS ZONAS DEL TORNEO, SEGUN COMO SE JUEGA EN LA REGION
 *
 * La cantidad de zonas estaba escrita a mano (`Math.ceil(equipos / 4)`). Con 8, 16 y 32 equipos daba
 * bien por casualidad; con cualquier otra cantidad repartia mal: 18 equipos en 5 zonas de 4 y 3, cuando
 * en el futbol de verdad se arman 3 zonas de 6 (Eliminatorias CONCACAF) o zonas de 4 y 3 (Torneo
 * Regional Federal Amateur, el torneo amateur mas grande de la Argentina).
 *
 * La franja oficial es: nunca menos de 3, nunca mas de 6 por zona. Esta prueba la fija, y ademas fija
 * las cantidades que la aplicacion ya ofrecia, que NO pueden cambiar porque hay torneos andando.
 */
test("las zonas siguen la practica de la region y no una cuenta escrita a mano", () => {
  // Copa Libertadores (32 en 8 grupos de 4) y Mundiales: 4 por grupo.
  assert.equal(zonasDelTorneo(8), 2);
  assert.equal(zonasDelTorneo(12), 3);
  assert.equal(zonasDelTorneo(16), 4);
  assert.equal(zonasDelTorneo(20), 5);
  assert.equal(zonasDelTorneo(24), 6);
  assert.equal(zonasDelTorneo(32), 8);
  // CONCACAF: 18 selecciones en 3 grupos de 6.
  assert.equal(zonasDelTorneo(18), 3);
  // Y lo que no da justo se reparte parejo, y a igual de parejo manda la medida de copa (4):
  // 10 -> 2 zonas de 5; 14 -> 4 zonas de 4 y 3; 19 -> 5 zonas de 4 y 3.
  assert.equal(zonasDelTorneo(10), 2);
  assert.equal(zonasDelTorneo(14), 4);
  assert.equal(zonasDelTorneo(19), 5);
  // Ninguna zona puede quedar fuera de la franja oficial (3 a 6).
  for (let equipos = 4; equipos <= 48; equipos += 1) {
    const zonas = zonasDelTorneo(equipos);
    const llena = Math.ceil(equipos / zonas);
    const vacia = Math.floor(equipos / zonas);
    assert.ok(llena <= 6, `${equipos} equipos: una zona de ${llena} pasa el maximo de 6`);
    if (zonas > 1) assert.ok(vacia >= 3, `${equipos} equipos: una zona de ${vacia} queda por debajo del minimo de 3`);
  }
});

test("las llaves del tablero son las mismas que reparte el sorteo", () => {
  // Esto estaba topeado en 8 a mano: en un eliminatorio de 32 equipos, el sorteo repartia 16 llaves y
  // el tablero mostraba 8, asi que media pantalla no tenia lugar.
  assert.equal(llavesDelTorneo(4), 2);
  assert.equal(llavesDelTorneo(8), 4);
  assert.equal(llavesDelTorneo(16), 8);
  assert.equal(llavesDelTorneo(32), 16);
});

/*
 * ¿QUE TORNEO AMERITA UN SORTEO?
 *
 * Un sorteo reparte por suerte lugares que no tienen orden natural: a que zona va cada equipo, en que
 * lugar de la llave cae. La liga no tiene nada de eso: es una sola tabla y el fixture sale del
 * calendario (todos contra todos), igual que en el futbol argentino, donde el fixture de Primera lo
 * arma la AFA y no un bolillero.
 *
 * Esto estaba mal aplicado: la aplicacion corria el bolillero tambien para las ligas, y como una liga
 * tiene un solo grupo, TODOS los equipos caian en "Zona A" y el relator cantaba lo mismo en cada
 * bolilla. No habia nada que sortear.
 */
test("la liga chica no se sortea, la liga grande si, y la copa y la eliminatoria siempre", () => {
  // Hasta seis equipos la liga es UNA tabla general: no hay lugares que repartir por suerte.
  assert.equal(ameritaSorteo("league", 4), false);
  assert.equal(ameritaSorteo("league", 6), false);
  // De siete para arriba se juega en zonas (una liga de ocho son 2 zonas de 4), y esas zonas se sortean.
  assert.equal(ameritaSorteo("league", 7), true);
  assert.equal(ameritaSorteo("league", 8), true);
  assert.equal(ameritaSorteo("league", 32), true);
  assert.equal(ameritaSorteo("world_cup", 8), true);
  assert.equal(ameritaSorteo("world_cup", 12), true);
  assert.equal(ameritaSorteo("world_cup", 18), true);
  assert.equal(ameritaSorteo("knockout", 4), true);
  assert.equal(ameritaSorteo("knockout", 32), true);
  // Con dos equipos hay un solo partido posible: no hay nada que decidir por suerte.
  assert.equal(ameritaSorteo("knockout", 2), false);
});

/*
 * Y las dos cantidades nuevas de copa (12 y 18) tienen que armar zonas de verdad, no una tabla.
 * 12 -> 3 zonas de 4; 18 -> 3 zonas de 6, como las Eliminatorias de CONCACAF.
 */
test("las cantidades nuevas de copa arman zonas y no una tabla", () => {
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 12, teamCount: 12 }), [
    "Zona A", "Zona B", "Zona C", "Sin asignar"
  ]);
  assert.deepEqual(destinosPosibles({ format: "world_cup", maxTeams: 18, teamCount: 18 }), [
    "Zona A", "Zona B", "Zona C", "Sin asignar"
  ]);
});

/*
 * LOS MEJORES TERCEROS Y LA COPA DE 24 EQUIPOS.
 *
 * Con 6 zonas de 4 equipos pasan 12 (los dos primeros de cada zona) y el cuadro es de 16: los otros
 * cuatro lugares NO son libres, son de los mejores terceros. Es el formato del Mundial de 1986 a 1994.
 * Con 3 zonas de 4 pasan 6 y el cuadro es de 8: los 2 mejores terceros, como la Copa America de 12.
 */
test("el cuadro de la copa se completa con los mejores terceros", () => {
  const tercerosDe = (cantidad: number) => {
    const sorteo = buildTournamentDraw({
      teams: equipos(cantidad),
      format: "world_cup",
      maxTeams: cantidad,
      seed: `terceros-${cantidad}`
    });
    const slots = sorteo.bracket.flatMap((slot) => [slot.home, slot.away]);
    return {
      libres: slots.filter((slot) => slot === "Libre").length,
      terceros: slots.filter((slot) => /^3-\d+$/.test(slot)).length
    };
  };
  // 24 equipos: 12 directos + 4 mejores terceros = 16, sin ningun lugar libre.
  assert.deepEqual(tercerosDe(24), { libres: 0, terceros: 4 });
  // 12 y 18 equipos: 6 directos + 2 mejores terceros = 8, sin ningun lugar libre.
  assert.deepEqual(tercerosDe(12), { libres: 0, terceros: 2 });
  assert.deepEqual(tercerosDe(18), { libres: 0, terceros: 2 });
  // 8, 16 y 32 no llevan terceros: los clasificados ya llenan el cuadro justo.
  assert.deepEqual(tercerosDe(8), { libres: 0, terceros: 0 });
  assert.deepEqual(tercerosDe(16), { libres: 0, terceros: 0 });
  assert.deepEqual(tercerosDe(32), { libres: 0, terceros: 0 });
});

/*
 * LA CUENTA DE ZONAS TIENE QUE VIVIR EN UN SOLO LUGAR.
 *
 * Estaba duplicada, y no coincidia: `lib/tournament-structure.ts` tenia su propia formula escrita a
 * mano (`Math.ceil(equipos / 4)`) mientras el sorteo ya usaba `zonasDeUnTorneo`. Con 8, 16 y 32 equipos
 * daban lo mismo por casualidad; con 18 el sorteo armaba 3 zonas y la clasificacion esperaba 5, asi que
 * la llave se armaba sobre un torneo que no existia. Esta prueba lo impide: si alguien vuelve a
 * escribir la cuenta a mano, falla.
 */
test("la cuenta de zonas vive en un solo lugar, y los mejores terceros existen", () => {
  const estructura = readFileSync("lib/tournament-structure.ts", "utf8").replace(/\r\n/g, "\n");
  assert.match(estructura, /zonasDeUnTorneo\("world_cup"/);
  assert.doesNotMatch(estructura, /Math\.ceil\(Math\.max\(tournament\.max_teams/);
  assert.match(estructura, /export function getBestThirdCount/);
  assert.match(estructura, /Math\.min\(nextPowerOfTwo\(directos\) - directos, zonas\)/);
});
