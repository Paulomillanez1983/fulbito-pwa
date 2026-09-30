/**
 * EL SORTEO DEL PROVINCIAL, CON LOS DIECISEIS EQUIPOS DE VERDAD
 *
 * POR QUE ESTA PRUEBA
 *
 * El Campeonato Provincial de Selecciones de la Federacion Cordobesa de Futbol se juega con 16
 * selecciones en CUATRO ZONAS DE CUATRO. Que el sorteo arme eso -y no tres zonas de cinco, ni una de
 * seis con una de dos- no es un detalle de presentacion: es la diferencia entre un torneo que se puede
 * jugar y uno que no.
 *
 * Las otras pruebas del sorteo miran los DESTINOS (como se llama cada lugar) y el BARRIDO (la animacion
 * que recorre el tablero). Esta mira lo unico que no estaba mirando nadie: que los equipos queden
 * REPARTIDOS COMO CORRESPONDE. Se corre con los 16 nombres reales de la replica y con las cantidades
 * que la aplicacion acepta, para que el dia que alguien toque `zonasDelTorneo` esto lo diga.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ameritaSorteo, buildTournamentDraw, zonasDeUnTorneo, zonasDelTorneo } from "../../lib/draw.ts";
import { fechasTodosContraTodos } from "../../lib/fixtures.ts";
import type { ArenaTeam } from "../../lib/types.ts";

/** Las 16 selecciones que juegan el Provincial, con el nombre corto que usa el sorteo. */
const selecciones = [
  "Ischilin",
  "Rio Cuarto",
  "Villamariense",
  "Beccar Varela",
  "Cruzdelejena",
  "Riotercerense",
  "Bellvillense",
  "del Sur",
  "San Alberto",
  "Independiente",
  "San Francisco",
  "Canals",
  "Dolorense",
  "Colon",
  "Cordobesa",
  "Laboulaye"
];

/** Un equipo como los que llegan del alta: solo hace falta lo que el sorteo lee. */
function equipoDePrueba(nombre: string, indice: number): ArenaTeam {
  return {
    id: `00000000-0000-4000-8000-${String(indice).padStart(12, "0")}`,
    name: `Seleccion Sub 13 - ${nombre}`,
    short_name: `SEL13 ${nombre.slice(0, 4).toUpperCase()}`,
    badge_url: null,
    badge_card_url: null,
    badge_icon_url: null,
    badge_frame: null
  } as unknown as ArenaTeam;
}

function equipos(cantidad: number): ArenaTeam[] {
  return Array.from({ length: cantidad }, (_, indice) =>
    equipoDePrueba(cantidad === 16 ? selecciones[indice] : `Equipo ${indice + 1}`, indice)
  );
}

/** El sorteo de una copa, tal como lo pide la ruta: solo la fase de zonas. */
function sortearCopa(cantidad: number, seed: string) {
  return buildTournamentDraw({
    teams: equipos(cantidad),
    format: "world_cup",
    maxTeams: cantidad,
    seed,
    scope: "groups"
  });
}

test("dieciseis equipos se reparten en cuatro zonas de cuatro", () => {
  const sorteo = sortearCopa(16, "provincial-sub-13-2026");

  assert.deepEqual(
    sorteo.groups.map((zona) => zona.code),
    ["A", "B", "C", "D"],
    "el Provincial juega cuatro zonas: A, B, C y D"
  );

  for (const zona of sorteo.groups) {
    assert.equal(zona.teams.length, 4, `la Zona ${zona.code} no quedo con cuatro equipos`);
  }

  // Nadie juega dos veces y nadie se queda afuera: los 16 entran una sola vez.
  const todos = sorteo.groups.flatMap((zona) => zona.teams.map((team) => team.id));
  assert.equal(todos.length, 16);
  assert.equal(new Set(todos).size, 16, "hay un equipo repetido en dos zonas");
  assert.deepEqual(
    [...todos].sort(),
    equipos(16).map((team) => team.id).sort(),
    "los 16 equipos anotados tienen que estar todos adentro"
  );
});

test("el reparto es serpiente: la primera vuelta va A, B, C, D y la segunda al reves", () => {
  /*
   * Esto es lo que hace que el sorteo sea un sorteo y no un amontonamiento. Los equipos se barajan con
   * la semilla y despues se reparten de a uno por zona, yendo y volviendo (A, B, C, D, D, C, B, A...):
   * asi la posicion en la lista no da ninguna ventaja. Si alguien cambia el reparto por "los cuatro
   * primeros a la A", el sorteo sigue siendo al azar pero deja de ser parejo, porque el primero de la
   * lista y el ultimo terminan en la misma zona por construccion.
   *
   * Se comprueba sobre la lista ya barajada (`teams`), que es la que el sorteo uso para repartir.
   */
  const sorteo = sortearCopa(16, "provincial-sub-13-2026");
  const reparto = sorteo.groups.map((zona) => zona.teams.map((team) => team.id));
  const barajados = sorteo.teams.map((team) => team.id);

  const esperado = [
    [0, 7, 8, 15],
    [1, 6, 9, 14],
    [2, 5, 10, 13],
    [3, 4, 11, 12]
  ].map((posiciones) => posiciones.map((posicion) => barajados[posicion]));

  assert.deepEqual(reparto, esperado);
});

test("la misma semilla da el mismo sorteo, y otra semilla da otro", () => {
  /*
   * La semilla es la que hace que un sorteo se pueda auditar: la ruta guarda la semilla en
   * `tournament_draws` y con eso cualquiera puede volver a calcularlo. Si el reparto no fuera
   * determinista, ese registro no probaria nada.
   */
  const primero = sortearCopa(16, "semilla-a");
  const repetido = sortearCopa(16, "semilla-a");
  const otro = sortearCopa(16, "semilla-b");

  assert.deepEqual(primero.groups, repetido.groups, "el mismo sorteo tiene que dar lo mismo");
  assert.notDeepEqual(
    primero.groups.map((zona) => zona.teams.map((team) => team.id)),
    otro.groups.map((zona) => zona.teams.map((team) => team.id)),
    "dos semillas distintas no pueden dar el mismo reparto"
  );
});

test("la fase de zonas no arma la llave: la llave sale cuando terminan las zonas", () => {
  // La ruta pide `scope: "groups"` para una copa. La llave se arma despues, con los que clasificaron
  // de verdad: armarla en el sorteo seria inventar cruces que todavia no existen.
  const sorteo = sortearCopa(16, "provincial-sub-13-2026");
  assert.deepEqual(sorteo.bracket, []);
});

test("la cantidad de zonas sale de como se juega, no de dividir por cuatro", () => {
  // La medida de copa son 4 equipos por zona, pero el futbol de verdad usa zonas de 3 a 6 y elige la
  // que deje las zonas MAS PAREJAS. Los 16 del Provincial son el caso de manual.
  assert.equal(zonasDeUnTorneo("world_cup", 16), 4);
  assert.equal(zonasDelTorneo(16), 4);
  assert.equal(zonasDelTorneo(8), 2);
  assert.equal(zonasDelTorneo(12), 3);
  // 18 equipos NO son cinco zonas de cuatro y tres: son tres zonas de seis, como las Eliminatorias.
  assert.equal(zonasDelTorneo(18), 3);
  assert.equal(zonasDelTorneo(32), 8);
});

test("cualquier cantidad que la app acepte deja zonas jugables, de 3 a 6 equipos", () => {
  for (const cantidad of [4, 6, 8, 10, 12, 16, 18, 20, 24, 32]) {
    const sorteo = sortearCopa(cantidad, `cantidad-${cantidad}`);
    const tamanos = sorteo.groups.map((zona) => zona.teams.length);
    assert.equal(
      tamanos.reduce((total, tamano) => total + tamano, 0),
      cantidad,
      `con ${cantidad} equipos se perdio o se duplico alguno`
    );
    for (const tamano of tamanos) {
      assert.ok(tamano >= 3 && tamano <= 6, `con ${cantidad} equipos quedo una zona de ${tamano}`);
    }
    // Y la diferencia entre la zona mas llena y la mas vacia nunca pasa de dos equipos.
    assert.ok(Math.max(...tamanos) - Math.min(...tamanos) <= 2);
  }
});

test("una liga corta no se sortea; una copa si", () => {
  // Una liga de hasta 6 equipos es una tabla general: no hay lugares que repartir. Una copa siempre
  // lleva sorteo, porque hay que decidir a que zona va cada equipo.
  assert.equal(ameritaSorteo("league", 6), false);
  assert.equal(ameritaSorteo("league", 8), true);
  assert.equal(ameritaSorteo("world_cup", 16), true);
  assert.equal(ameritaSorteo("knockout", 16), true);
  // Con dos equipos hay un solo partido posible: no hay nada que sortear.
  assert.equal(ameritaSorteo("knockout", 2), false);
});

test("el fixture que sale al aire es el mismo que se juega", () => {
  /*
   * El cierre del sorteo muestra el fixture con las fechas de cada zona. Esas fechas salen de
   * `fechasTodosContraTodos`, la misma rotacion que arma el fixture que se guarda en la base. Esta
   * prueba fija lo que esa funcion tiene que cumplir para que las dos cosas sean la misma:
   *
   *   - una zona de cuatro equipos juega TRES fechas (todos contra todos: n-1),
   *   - en cada fecha juegan todos los equipos, ni uno menos,
   *   - y cada par se enfrenta UNA sola vez.
   *
   * Si el reparto de fechas cambiara, el canal mostraria un fixture y el sistema guardaria otro. Esa
   * es la peor clase de error: el que se ve.
   */
  const zona = ["Ischilin", "Rio Cuarto", "Villamariense", "Beccar Varela"];
  const fechas = fechasTodosContraTodos(zona);

  assert.equal(fechas.length, 3, "cuatro equipos juegan tres fechas");
  for (const fecha of fechas) {
    assert.equal(fecha.length, 2, "en una zona de cuatro, cada fecha tiene dos partidos");
    const jugadores = fecha.flat();
    assert.equal(new Set(jugadores).size, 4, "en una fecha juegan los cuatro equipos, sin repetir");
  }

  // Cada par, una sola vez: seis partidos en total y ninguno repetido.
  const pares = fechas
    .flat()
    .map(([local, visitante]) => [local, visitante].sort().join(" vs "))
    .sort();
  assert.equal(pares.length, 6);
  assert.equal(new Set(pares).size, 6, "hay un par que se enfrenta dos veces");
  assert.deepEqual(pares, [
    "Beccar Varela vs Ischilin",
    "Beccar Varela vs Rio Cuarto",
    "Beccar Varela vs Villamariense",
    "Ischilin vs Rio Cuarto",
    "Ischilin vs Villamariense",
    "Rio Cuarto vs Villamariense"
  ]);

  // Y con un numero impar de equipos no se pierde ni se duplica nadie: el que sobra descansa.
  const impar = fechasTodosContraTodos(["Uno", "Dos", "Tres"]);
  assert.equal(impar.length, 3);
  for (const fecha of impar) assert.equal(fecha.length, 1);
  assert.equal(new Set(impar.flat().flat()).size, 3);
  assert.equal(impar.flat().length, 3, "tres equipos juegan tres partidos en total");
});
