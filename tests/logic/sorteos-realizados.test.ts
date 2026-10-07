/**
 * LOS SORTEOS QUE YA SE HICIERON, Y EN QUE CANAL ESTA EL SHOW.
 *
 * POR QUE ESTA PRUEBA
 *
 * El dueño, 07/10/2026: "si el sorteo se hizo y no hay ningun sorteo pendiente, ocultamos. Lo unico que
 * dejamos es 'ver el show del sorteo'. Dejar un boton 'ver sorteos realizados'... un selector donde va a
 * poder seleccionar y presionar ver". Y el subrayado que agrego despues: "youtube o kick ojo".
 *
 * Ese subrayado es el motivo de la mitad de estas pruebas: el enlace del show se guarda en una columna
 * llamada `youtube_watch_url` aunque el vivo haya salido por Kick, asi que el canal NO se puede deducir del
 * nombre del campo. Se mira el enlace. Y si no se lo reconoce, el boton no nombra ningun canal.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  diaDelSorteo,
  etiquetaDelShow,
  proveedorDelShow,
  sorteoDelTorneoYaSeHizo,
  sorteosRealizados,
  ultimoSorteoConVideo
} from "../../lib/sorteos-realizados.ts";

function sorteo(id: string, torneo: string, creadoEl: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    tournament_id: torneo,
    status: "completed",
    created_at: creadoEl,
    teams_snapshot: [{ id: "a" }, { id: "b" }],
    youtube_watch_url: `https://www.youtube.com/watch?v=${id}`,
    ...extra
  } as never;
}

test("solo entran los sorteos terminados, del mas nuevo al mas viejo", () => {
  // Un sorteo cancelado no es un show: es un intento que se aborto, y ofrecerlo seria ofrecer un video que
  // no existe.
  const lista = sorteosRealizados([
    sorteo("viejo", "t1", "2026-09-01T12:00:00.000Z"),
    sorteo("cancelado", "t1", "2026-10-01T12:00:00.000Z", { status: "cancelled" }),
    sorteo("nuevo", "t1", "2026-10-06T12:00:00.000Z")
  ]);

  assert.deepEqual(
    lista.map((fila) => fila.id),
    ["nuevo", "viejo"],
    "el cancelado queda afuera y el orden es del mas nuevo al mas viejo"
  );
});

test("un sorteo hecho sin transmision queda sin video, y no con una direccion vacia", () => {
  const lista = sorteosRealizados([
    sorteo("sin", "t1", "2026-10-06T12:00:00.000Z", { youtube_watch_url: "" }),
    sorteo("blanco", "t1", "2026-10-05T12:00:00.000Z", { youtube_watch_url: "   " })
  ]);

  for (const fila of lista) {
    assert.equal(fila.videoUrl, null, "espacios en blanco no son un video");
  }
});

test("el show que se ofrece es el mas reciente que TIENE video", () => {
  // El ultimo sorteo se puede haber corrido sin transmitir. Si se tomara el primero de la lista a ciegas, el
  // boton no llevaria a ningun lado aunque haya shows anteriores disponibles.
  const lista = [
    sorteo("nuevo-sin-video", "t1", "2026-10-06T12:00:00.000Z", { youtube_watch_url: null }),
    sorteo("anterior-con-video", "t1", "2026-09-20T12:00:00.000Z")
  ];

  assert.equal(ultimoSorteoConVideo(lista)?.id, "anterior-con-video");
});

test("sin ningun show guardado no hay nada que ofrecer", () => {
  assert.equal(ultimoSorteoConVideo([sorteo("sin", "t1", "2026-10-06T12:00:00.000Z", { youtube_watch_url: null })]), null);
});

test("si el sorteo ya se hizo se mira SOLO el torneo que se esta mostrando", () => {
  // El bloque habla de un torneo: que otro tenga su sorteo hecho no dice nada del que esta en pantalla.
  const draws = [sorteo("otro", "t2", "2026-10-06T12:00:00.000Z")];
  assert.equal(sorteoDelTorneoYaSeHizo(draws, "t2"), true);
  assert.equal(sorteoDelTorneoYaSeHizo(draws, "t1"), false);
});

test("un sorteo cancelado no cuenta como hecho", () => {
  const draws = [sorteo("abortado", "t1", "2026-10-06T12:00:00.000Z", { status: "cancelled" })];
  assert.equal(sorteoDelTorneoYaSeHizo(draws, "t1"), false, "el torneo sigue esperando su sorteo");
});

test("el canal se lee del ENLACE, no del nombre de la columna", () => {
  // 'youtube o kick ojo'. La columna se llama `youtube_watch_url` aunque el vivo haya salido por Kick.
  assert.equal(proveedorDelShow("https://kick.com/fulbitolatam"), "kick");
  assert.equal(proveedorDelShow("https://www.KICK.com/fulbitolatam/videos/1"), "kick");
  assert.equal(proveedorDelShow("https://www.youtube.com/watch?v=abc"), "youtube");
  assert.equal(proveedorDelShow("https://youtu.be/abc"), "youtube");
  assert.equal(proveedorDelShow(null), null);
  assert.equal(proveedorDelShow(""), null);
  assert.equal(proveedorDelShow("https://otro-sitio.com/vivo"), null, "un canal que no reconozco no se inventa");
});

test("el boton nombra el canal cuando lo reconoce, y no lo inventa cuando no", () => {
  assert.equal(etiquetaDelShow("https://kick.com/fulbitolatam"), "Ver el show en Kick");
  assert.equal(etiquetaDelShow("https://www.youtube.com/watch?v=abc"), "Ver el show en YouTube");
  assert.equal(etiquetaDelShow("https://otro-sitio.com/vivo"), "Ver el show del sorteo");
});

test("la fecha se corta a dd/mm, sin formato de idioma", () => {
  // Formatear con locale haria que el servidor y el navegador pudieran escribir distinto, y React descarta
  // el HTML entero cuando eso pasa.
  assert.equal(diaDelSorteo("2026-10-06T13:31:00.000Z"), "06/10");
  assert.equal(diaDelSorteo(""), "");
});
