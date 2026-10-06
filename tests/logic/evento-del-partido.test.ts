/**
 * QUE VIVO LE CORRESPONDE A CADA PARTIDO.
 *
 * POR QUE ESTA PRUEBA, CON EL CASO QUE LA ORIGINO
 *
 * El 06/10/2026 el dueño del canal aviso: estaba transmitiendo un amistoso, el vivo existia y estaba en
 * Kick, y la pantalla de partidos decia que no habia nada — "Sin replay" en el bloque de la repeticion y
 * "Sin transmision" en el de Fulbito Live.
 *
 * La causa era una sola linea. Un vivo de AMISTOSO se guarda con `match_id` vacio y el id del amistoso en
 * `friendly_match_id` (un amistoso no cuelga de un torneo). El mapa que usaba la pantalla se armaba solo
 * con `match_id` -`if (!event.match_id) return map`-, asi que el vivo del amistoso se caia ahi.
 *
 * Esta prueba fija la regla: **la clave es el id del PARTIDO, y ese id puede venir de un torneo o de un
 * amistoso**. Si alguien vuelve a mirar una sola columna, se entera aca.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { elegirEventoDelPartido, eventosPorPartido } from "../../lib/live-evento.ts";
import type { LiveStreamEvent } from "../../lib/types.ts";

/** Una fila de vivo con lo justo para estas cuentas: el resto no lo miran. */
function evento(extra: Partial<LiveStreamEvent> = {}): LiveStreamEvent {
  return {
    id: "evento",
    match_id: null,
    friendly_match_id: null,
    lifecycle_status: "complete",
    created_at: "2026-10-06T12:00:00.000Z",
    ...extra
  } as unknown as LiveStreamEvent;
}

test("el vivo de un amistoso se encuentra por friendly_match_id", () => {
  /*
    El caso exacto que reporto el dueño del canal: el amistoso con su vivo andando. Antes de este arreglo,
    `eventosPorPartido` no ponia ninguna entrada para el, y la pantalla no recibia nada.
  */
  const amistoso = evento({ id: "vivo-del-amistoso", friendly_match_id: "amistoso-1", lifecycle_status: "complete" });
  const mapa = eventosPorPartido([amistoso]);

  assert.equal(mapa.get("amistoso-1")?.id, "vivo-del-amistoso");
  assert.equal(elegirEventoDelPartido([amistoso], "amistoso-1")?.id, "vivo-del-amistoso");
});

test("el vivo de un partido de torneo se sigue encontrando por match_id", () => {
  // Lo que ya andaba no puede dejar de andar: es la otra mitad de la regla.
  const deTorneo = evento({ id: "vivo-del-torneo", match_id: "partido-7", lifecycle_status: "live" });
  const mapa = eventosPorPartido([deTorneo]);

  assert.equal(mapa.get("partido-7")?.id, "vivo-del-torneo");
  assert.equal(elegirEventoDelPartido([deTorneo], "partido-7")?.id, "vivo-del-torneo");
});

test("no se mezclan: el vivo de un amistoso no contesta por un partido de torneo", () => {
  // Si un id se cruzara, la pantalla mostraria el replay de OTRO partido, que es peor que no mostrar nada.
  const amistoso = evento({ friendly_match_id: "amistoso-1" });
  const deTorneo = evento({ match_id: "partido-7" });

  assert.equal(elegirEventoDelPartido([amistoso], "partido-7"), null);
  assert.equal(elegirEventoDelPartido([deTorneo], "amistoso-1"), null);
});

test("una fila sin partido no entra al mapa", () => {
  // Un vivo de un torneo entero, sin partido, no es "el vivo de" ningun partido.
  assert.equal(eventosPorPartido([evento({ id: "suelto" })]).size, 0);
  assert.equal(elegirEventoDelPartido([evento({ id: "suelto" })], "partido-7"), null);
  assert.equal(elegirEventoDelPartido([evento({ id: "suelto" })], null), null);
});

test("entre dos vivos del mismo partido gana el que esta saliendo al aire", () => {
  // Pasa de verdad: un partido se programo, se cayo y se volvio a hacer. El que manda es el que esta vivo.
  const terminado = evento({ id: "viejo", friendly_match_id: "amistoso-1", lifecycle_status: "complete", created_at: "2026-10-06T10:00:00.000Z" });
  const alAire = evento({ id: "nuevo", friendly_match_id: "amistoso-1", lifecycle_status: "live", created_at: "2026-10-06T11:00:00.000Z" });

  assert.equal(eventosPorPartido([terminado, alAire]).get("amistoso-1")?.id, "nuevo");
  assert.equal(elegirEventoDelPartido([terminado, alAire], "amistoso-1")?.id, "nuevo");
});

test("entre dos del mismo estado gana el mas nuevo", () => {
  const viejo = evento({ id: "viejo", match_id: "partido-7", lifecycle_status: "complete", created_at: "2026-10-01T10:00:00.000Z" });
  const nuevo = evento({ id: "nuevo", match_id: "partido-7", lifecycle_status: "complete", created_at: "2026-10-06T11:00:00.000Z" });

  assert.equal(elegirEventoDelPartido([viejo, nuevo], "partido-7")?.id, "nuevo");
});

test("los dos caminos conviven en el mismo mapa", () => {
  // La pantalla de partidos muestra amistosos y partidos de torneo en la misma lista: el mapa tiene que
  // tener los dos, cada uno con su clave.
  const mapa = eventosPorPartido([
    evento({ id: "de-torneo", match_id: "partido-7" }),
    evento({ id: "de-amistoso", friendly_match_id: "amistoso-1" })
  ]);

  assert.equal(mapa.size, 2);
  assert.equal(mapa.get("partido-7")?.id, "de-torneo");
  assert.equal(mapa.get("amistoso-1")?.id, "de-amistoso");
});
