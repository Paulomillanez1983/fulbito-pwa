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
import { camposDelReplay, estadoDelReplay, filaDelReplay, type DatosDelReplay } from "../../lib/live-evento.ts";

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

test("una columna uuid NUNCA queda en cadena vacia: el caso que dejo la tabla en cero", () => {
  /*
    LA FORMA REAL DE LA LLAMADA. Ni la ruta del vivo ni la del replay omiten el campo: lo mandan en
    cadena vacia cuando el partido es de torneo (`amistosoId = ""`). Y `"" ?? null` sigue siendo `""`,
    que para Postgres no es "vacio" sino un uuid invalido:

        22P02 invalid input syntax for type uuid: ""

    Medido en los logs del deploy el 06/10/2026, cargando un replay. La fila entera se rechaza, el
    catch lo registra en silencio, y el partido queda sin evento -y sin replay- aunque la app haya
    transmitido. Por eso esta prueba usa la cadena vacia y no la omite.
  */
  const fila = filaDelReplay({
    partidoId: "partido-1",
    torneoId: "torneo-1",
    amistosoId: "",
    usuarioId: "user-1",
    titulo: "Clausura · Fecha 5",
    info: YOUTUBE
  });

  assert.ok(fila, "con torneo tiene que devolver fila");
  assert.equal(fila.friendly_match_id, null, "sin amistoso, la columna va en null de verdad");
  assert.equal(fila.match_id, "partido-1");
  assert.deepEqual(
    Object.entries(fila).filter(([, valor]) => valor === ""),
    [],
    "una cadena vacia en cualquier columna uuid hace fallar el insert entero"
  );
});

/*
  QUE DICE EL PANEL DEL REPLAY, CON LA FILA QUE HAYA.

  POR QUE ESTAS PRUEBAS. El dueño reporto el 06/10/2026 que un amistoso no podia tener replay: "los
  amistosos no tienen replay, no van a tener replay". Al revisarlo no era una decision de producto sino
  que el unico formulario de replay vivia en la pantalla de un partido de torneo, atado a que el partido
  fuera del torneo activo. Al abrir el formulario tambien para los amistosos aparece una pregunta que
  antes no existia, y que es la razon de que estas pruebas esten aca: QUE se le dice al que mira. Dos
  cosas no se pueden prometer nunca: un reproductor para un vivo cancelado, ni un video cuando la fila
  existe pero no tiene enlace.
*/
function evento(estado: "complete" | "live" | "testing" | "cancelled" | "failed" | "scheduled" | "ready", url: string | null) {
  return {
    id: "evento-1",
    lifecycle_status: estado,
    watch_url: url,
    youtube_watch_url: null,
    embed_url: null,
    youtube_embed_url: null
  } as never;
}

test("sin fila no hay replay, y se dice tal cual", () => {
  const estado = estadoDelReplay(null);
  assert.equal(estado.etiqueta, "Sin replay");
  assert.equal(estado.tono, "empty");
  assert.equal(estado.url, null);
});

test("un vivo terminado con enlace es un replay disponible, sea de Kick o de YouTube", () => {
  for (const enlace of ["https://kick.com/fulbitolatam", "https://www.youtube.com/watch?v=abc123"]) {
    const estado = estadoDelReplay(evento("complete", enlace));
    assert.equal(estado.etiqueta, "Replay disponible");
    assert.equal(estado.tono, "replay", "el tono es el que la hoja de estilos pinta como replay");
    assert.equal(estado.url, enlace);
  }
});

test("un vivo terminado SIN enlace no promete un video que no esta", () => {
  /*
    Es el caso que deja la firma de arriba cuando se guarda a medias: la fila queda `complete` pero el
    enlace se pierde. Decir "Replay disponible" ahi mandaria al que mira a un reproductor vacio.
  */
  const estado = estadoDelReplay(evento("complete", null));
  assert.equal(estado.etiqueta, "Sin video cargado");
  assert.equal(estado.tono, "empty");
  assert.equal(estado.url, null);
});

test("un vivo al aire no se anuncia como replay", () => {
  for (const alAire of ["live", "testing"] as const) {
    const estado = estadoDelReplay(evento(alAire, "https://kick.com/fulbitolatam"));
    assert.equal(estado.etiqueta, "En vivo ahora");
    assert.equal(estado.tono, "live");
  }
});

test("un vivo programado se anuncia programado", () => {
  for (const programado of ["scheduled", "ready"] as const) {
    const estado = estadoDelReplay(evento(programado, "https://kick.com/fulbitolatam"));
    assert.equal(estado.etiqueta, "Programado");
    assert.equal(estado.tono, "scheduled");
  }
});

test("un vivo cancelado o caido no ofrece reproductor ni enlace, aunque tenga uno guardado", () => {
  for (const roto of ["cancelled", "failed"] as const) {
    const estado = estadoDelReplay(evento(roto, "https://kick.com/fulbitolatam"));
    assert.equal(estado.etiqueta, "No disponible");
    assert.equal(estado.tono, "invalid");
    assert.equal(estado.url, null, "abrir un vivo caido es peor que no ofrecer nada");
  }
});

test("un enlace en blanco no cuenta como enlace", () => {
  const estado = estadoDelReplay({
    id: "evento-2",
    lifecycle_status: "complete",
    watch_url: "   ",
    youtube_watch_url: "",
    embed_url: null,
    youtube_embed_url: null
  } as never);
  assert.equal(estado.etiqueta, "Sin video cargado", "espacios en blanco no son un video");
  assert.equal(estado.url, null);
});
