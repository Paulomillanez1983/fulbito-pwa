/**
 * LOS NUMEROS DE LA CARTA DEL JUGADOR: EL OVR, LAS SEIS BARRAS Y EL RASGO.
 *
 * POR QUE ESTA PRUEBA
 *
 * Estas tres cuentas vivian adentro de `lib/share-card-renderers.ts`, que dibuja la carta que se comparte
 * desde la pantalla de Equipo. Cuando la transmision en vivo necesito los MISMOS numeros para la tarjeta
 * del gol, se mudaron a `lib/player-card-data` para que las dos pantallas lean de la misma funcion: si el
 * OVR se calculara en dos lados, un dia el aire y la app dirian cosas distintas para el mismo jugador.
 *
 * Esta prueba fija el CONTRATO de esas cuentas (los topes, los sesgos de cada puesto y los nombres de los
 * rasgos), que es lo que las dos pantallas estan mostrando. No prueba el dibujo: eso es
 * `tests/security/gol-tarjeta.test.mjs`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getPlayerRating,
  playerCardNumbers,
  playerGameStats,
  playerTraitTitle
} from "../../lib/player-card-data.ts";

/** Un jugador con lo minimo: el puesto y los goles son obligatorios para la cuenta. */
function jugador(extra: Partial<{ position: string; goals: number; yellow_cards: number; red_cards: number }> = {}) {
  return { position: "Delantero", goals: 0, yellow_cards: 0, red_cards: 0, ...extra };
}

const equipo = (played: number) => ({ played });

test("el OVR arranca en la base, suma por puesto, por goles y por partidos, y resta las tarjetas", () => {
  // Delantero (4) con 3 goles (12) en un equipo con 10 partidos: 67 + 4 + 12 + 10 = 93.
  assert.equal(getPlayerRating(jugador({ goals: 3 }), equipo(10)), 93);
  // Arquero (5) sin goles ni partidos: 67 + 5 = 72.
  assert.equal(getPlayerRating(jugador({ position: "Arquero" }), equipo(0)), 72);
  // Y las tarjetas restan: la amarilla uno, la roja cuatro.
  assert.equal(getPlayerRating(jugador({ position: "Arquero", yellow_cards: 2 }), equipo(0)), 70);
  assert.equal(getPlayerRating(jugador({ position: "Arquero", red_cards: 1 }), equipo(0)), 68);
});

test("el OVR no promete mas de 99 ni baja de 48", () => {
  // Un goleador con equipo lleno de partidos no puede pasar de 99.
  assert.equal(getPlayerRating(jugador({ goals: 20 }), equipo(40)), 99);
  // Y uno cargado de rojas no puede caer por debajo de 48.
  assert.equal(getPlayerRating(jugador({ position: "Arquero", red_cards: 12 }), equipo(0)), 48);
});

test("los goles y los partidos dejan de sumar cuando llegan al tope", () => {
  // 20 goles ya dan el tope de 20 puntos; 10 partidos, el tope de 10.
  const conTope = getPlayerRating(jugador({ goals: 5 }), equipo(10));
  assert.equal(conTope, getPlayerRating(jugador({ goals: 40 }), equipo(50)));
});

test("las seis barras son siempre las mismas seis, en el mismo orden", () => {
  const stats = playerGameStats(jugador({ goals: 2 }), equipo(6));
  assert.deepEqual(
    stats.map((linea) => linea.label),
    ["VEL", "GOL", "PAS", "REG", "DEF", "FIS"]
  );
  assert.equal(stats.length, 6);
});

test("cada barra respeta su propio piso y techo", () => {
  const techos: Record<string, number> = { VEL: 99, GOL: 99, PAS: 96, REG: 97, DEF: 96, FIS: 97 };
  const pisos: Record<string, number> = { VEL: 42, GOL: 38, PAS: 44, REG: 45, DEF: 35, FIS: 45 };
  for (const [posicion, goles] of [["Arquero", 0], ["Defensor", 0], ["Volante", 0], ["Delantero", 25]] as const) {
    const stats = playerGameStats(jugador({ position: posicion, goals: goles }), equipo(30));
    for (const linea of stats) {
      assert.ok(linea.value >= pisos[linea.label], `${linea.label} de ${posicion} bajo de su piso`);
      assert.ok(linea.value <= techos[linea.label], `${linea.label} de ${posicion} paso su techo`);
    }
  }
});

test("el puesto sesga las barras que le corresponden", () => {
  /*
    Un volante pasa mejor, un defensor defiende mejor y un delantero regatea mejor. Los numeros van
    escritos enteros y no como diferencias, porque el puesto mueve DOS cosas a la vez: el sesgo de la
    barra y el OVR base (el delantero arranca 4 puntos arriba y el volante 3). Con 0 goles y 0 partidos:
    volante 70 de OVR, defensor 69, delantero 71.
  */
  const volante = playerGameStats(jugador({ position: "Volante" }), equipo(0));
  const defensor = playerGameStats(jugador({ position: "Defensor" }), equipo(0));
  const delantero = playerGameStats(jugador({ position: "Delantero" }), equipo(0));
  const valor = (stats: { label: string; value: number }[], label: string) =>
    stats.find((linea) => linea.label === label)!.value;

  // PAS: el volante suma 6 por su puesto (70 - 2 + 6); el delantero no (71 - 2).
  assert.equal(valor(volante, "PAS"), 74);
  assert.equal(valor(delantero, "PAS"), 69);
  // DEF: el defensor suma 14 (69 - 14 + 14); el delantero no (71 - 14).
  assert.equal(valor(defensor, "DEF"), 69);
  assert.equal(valor(delantero, "DEF"), 57);
  // REG: el delantero suma 3 (71 + 3); el defensor no (69).
  assert.equal(valor(delantero, "REG"), 74);
  assert.equal(valor(defensor, "REG"), 69);
});

test("la barra de gol depende solo de los goles del jugador", () => {
  assert.equal(playerGameStats(jugador({ goals: 0 }), equipo(0))[1].value, 58);
  assert.equal(playerGameStats(jugador({ goals: 5 }), equipo(0))[1].value, 58 + 35);
  // Y con mas goles que el tope no sigue subiendo.
  assert.equal(playerGameStats(jugador({ goals: 40 }), equipo(0))[1].value, 58 + 35);
});

test("el rasgo es el que se ve en la carta, y cambia con el puesto y con el OVR", () => {
  // El que pidio el canal: un delantero OVR abajo es "Pura Red".
  assert.equal(playerTraitTitle(jugador({ position: "Delantero" }), equipo(0)), "Pura Red");
  assert.equal(playerTraitTitle(jugador({ position: "Delantero", goals: 10 }), equipo(10)), "El Tanque");
  assert.equal(playerTraitTitle(jugador({ position: "Arquero" }), equipo(0)), "La Muralla");
  assert.equal(playerTraitTitle(jugador({ position: "Arquero", yellow_cards: 6 }), equipo(0)), "Reflejos");
  assert.equal(playerTraitTitle(jugador({ position: "Defensor", goals: 1 }), equipo(10)), "El Patron");
  assert.equal(playerTraitTitle(jugador({ position: "Defensor" }), equipo(0)), "Marca Firme");
  assert.equal(playerTraitTitle(jugador({ position: "Mediocampista", goals: 2 }), equipo(10)), "Motor");
  assert.equal(playerTraitTitle(jugador({ position: "Mediocampista" }), equipo(0)), "Salida Clara");
  assert.equal(playerTraitTitle(jugador({ position: "" }), equipo(0)), "Jugador De Club");
  assert.equal(playerTraitTitle(jugador({ position: "", goals: 3 }), equipo(10)), "Clave Del Equipo");
});

test("un jugador a medias tambien devuelve numeros: nunca NaN ni un hueco", () => {
  /*
    Es el caso real del vivo: al plantel que llega a la transmision le pueden faltar las tarjetas (no se
    cargaron) o los partidos jugados del equipo. La cuenta tiene que aguantarlo y devolver numeros
    mostrables, porque la carta los dibuja tal cual.
  */
  const aMedias = { position: "Delantero", goals: 2 };
  const numeros = playerCardNumbers(aMedias, { played: undefined });
  assert.ok(Number.isFinite(numeros.ovr) && numeros.ovr >= 48 && numeros.ovr <= 99);
  assert.equal(numeros.stats.length, 6);
  for (const linea of numeros.stats) assert.ok(Number.isFinite(linea.value));
  assert.ok(numeros.rasgo.length > 0);
});

test("los tres numeros van juntos: es lo que consumen las dos pantallas", () => {
  const numeros = playerCardNumbers(jugador({ goals: 1 }), equipo(4));
  assert.equal(numeros.ovr, getPlayerRating(jugador({ goals: 1 }), equipo(4)));
  assert.deepEqual(numeros.stats, playerGameStats(jugador({ goals: 1 }), equipo(4)));
  assert.equal(numeros.rasgo, playerTraitTitle(jugador({ goals: 1 }), equipo(4)));
});
