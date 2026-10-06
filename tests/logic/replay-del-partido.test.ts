/**
 * EL REPLAY DE UN PARTIDO QUE YA SE JUGO: LA FILA QUE SE ESCRIBE.
 *
 * POR QUE ESTA PRUEBA
 *
 * El 06/10/2026 el dueño reporto que "el replay no queda". Y tenia razon por dos lados: la tabla
 * `live_stream_events` estaba en cero filas, y ademas el panel no dejaba cargar nada cuando no habia
 * evento. Para poder cargarlo hizo falta una funcion nueva (`guardarReplay`, en `lib/live-evento.ts`),
 * que escribe una fila TERMINADA con el enlace del vivo que ya paso.
 *
 * Lo que se prueba aca es lo que esa fila tiene que decir, y una cosa mas que es facil de romper sin
 * darse cuenta: que completar un replay NO pueda mudar el partido de lugar. Las columnas de identidad
 * (`tournament_id`, `match_id`, `friendly_match_id`) se escriben solo al crear; si se reescribieran al
 * completar, el replay de un amistoso podria terminar colgado de un torneo que no es el suyo.
 *
 * Se corre con `npm run test:logic`. `lib/live-evento.ts` no importa nada en tiempo de ejecucion (su
 * unico import es de tipos, y los tipos se borran), asi que se lee tal cual, sin base ni navegador.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { camposDelReplay, filaDelReplay, type DatosDelReplay } from "../../lib/live-evento.ts";

const YOUTUBE: DatosDelReplay = {
  provider: "youtube",
  watchUrl: "https://www.youtube.com/watch?v=abc123",
  embedUrl: "https://www.youtube-nocookie.com/embed/abc123"
};

const KICK: DatosDelReplay = {
  provider: "kick",
  watchUrl: "https://kick.com/fulbitolatam",
  embedUrl: null
};

test("un replay de torneo queda atado al partido y al torneo, y TERMINADO", () => {
  const fila = filaDelReplay({
    partidoId: "partido-1",
    torneoId: "torneo-1",
    usuarioId: "user-1",
    titulo: "Clausura · Fecha 5",
    info: YOUTUBE,
    ahora: "2026-10-06T15:00:00.000Z"
  });

  assert.ok(fila, "con torneo tiene que devolver fila");
  assert.equal(fila.match_id, "partido-1");
  assert.equal(fila.tournament_id, "torneo-1");
  assert.equal(fila.friendly_match_id, null);
  assert.equal(fila.lifecycle_status, "complete", "es un vivo que YA paso: terminado, no al aire");
  assert.equal(fila.actual_ended_at, "2026-10-06T15:00:00.000Z");
  assert.equal(fila.watch_url, YOUTUBE.watchUrl, "sin enlace guardado, el menu no puede ofrecer el replay");
  assert.equal(fila.mode, "external_link", "el video vive afuera, no en Fulbito");
});

test("un replay de amistoso se ata al amistoso y NO inventa un torneo", () => {
  const fila = filaDelReplay({
    partidoId: "amistoso-1",
    torneoId: "",
    amistosoId: "amistoso-1",
    usuarioId: "user-1",
    titulo: "Amistoso",
    info: KICK
  });

  assert.ok(fila, "un amistoso tambien tiene donde asentarse");
  assert.equal(fila.tournament_id, null, "inventar un torneo seria peor que no guardar nada");
  assert.equal(fila.match_id, null);
  assert.equal(fila.friendly_match_id, "amistoso-1");
  assert.equal(fila.watch_url, KICK.watchUrl);
});

test("sin torneo y sin amistoso no hay nada que escribir", () => {
  assert.equal(
    filaDelReplay({ partidoId: "x", torneoId: "", usuarioId: "u", titulo: "t", info: YOUTUBE }),
    null,
    "devolver la fila igual seria pedir un rechazo seguro de la base"
  );
});

test("las columnas de YouTube solo se llenan cuando el vivo es de YouTube", () => {
  const deYoutube = filaDelReplay({ partidoId: "p", torneoId: "t", usuarioId: "u", titulo: "x", info: YOUTUBE });
  const deKick = filaDelReplay({ partidoId: "p", torneoId: "t", usuarioId: "u", titulo: "x", info: KICK });

  assert.equal(deYoutube?.youtube_watch_url, YOUTUBE.watchUrl);
  assert.equal(deYoutube?.youtube_embed_url, YOUTUBE.embedUrl);
  // Un enlace de Kick guardado como si fuera de YouTube romperia el reproductor del canal.
  assert.equal(deKick?.youtube_watch_url, null);
  assert.equal(deKick?.youtube_embed_url, null);
  assert.equal(deKick?.watch_url, KICK.watchUrl, "pero el enlace igual queda: es el que se abre");
});

test("al COMPLETAR un replay no se reescribe de que partido es", () => {
  /*
    Es la unica forma de que dos partidos no terminen compartiendo fila: las columnas de identidad se
    escriben al crear y no se tocan mas. Si alguna aparece aca, un replay se puede mudar de partido.
  */
  const campos = camposDelReplay(YOUTUBE, "2026-10-06T15:00:00.000Z");

  for (const prohibida of ["tournament_id", "match_id", "friendly_match_id", "created_by_user_id"]) {
    assert.ok(!(prohibida in campos), `${prohibida} no puede reescribirse al completar un replay`);
  }
  assert.equal(campos.lifecycle_status, "complete");
  assert.equal(campos.watch_url, YOUTUBE.watchUrl);
});
