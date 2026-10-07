/**
 * LA TARJETA DE UN TORNEO: QUE DICE CERRADA, Y CUANDO SE PUEDE BORRAR.
 *
 * POR QUE ESTA PRUEBA
 *
 * El dueño pidio, el 07/10/2026: "cada torneo aparezca con un boton tipo card, y cada vez que apretas se
 * despliega algo ordenado y entendible... actualmente tenemos un formulario del torneo y no lo entiendo... y
 * tampoco veo la posibilidad de eliminar un torneo".
 *
 * Lo que se prueba aca es la parte que NO puede fallar sin que se pierdan datos: cuando eliminar esta
 * permitido. Su torneo tiene 16 equipos y 31 partidos: borrarlo se lleva el historial de la temporada, y
 * por eso la decision fue archivar como accion principal y permitir eliminar solo cuando el torneo esta
 * vacio.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { arranqueCorto, estadoDelTorneo, resumenDeTorneo } from "../../lib/tarjeta-de-torneo.ts";

const TORNEO = {
  max_teams: 16,
  name: "Torneo Provincial de Selecciones Sub 15",
  starts_on: "2026-09-28",
  status: "published"
};

test("un torneo con partidos y equipos NO se puede eliminar, y dice por que", () => {
  const resumen = resumenDeTorneo({ equiposAnotados: 16, partidosCargados: 31, tournament: TORNEO });

  assert.equal(resumen.puedeEliminar, false);
  assert.ok(resumen.motivoDeBloqueo?.includes("31 partidos cargados"), "el motivo tiene que nombrar los partidos");
  assert.ok(resumen.motivoDeBloqueo?.includes("16 equipos anotados"), "y tambien los equipos");
  assert.ok(resumen.motivoDeBloqueo?.includes("Archivalo"), "y ofrecer la salida que si sirve");
});

test("un torneo vacio SI se puede eliminar: es el que se creo por error", () => {
  const resumen = resumenDeTorneo({ equiposAnotados: 0, partidosCargados: 0, tournament: TORNEO });

  assert.equal(resumen.puedeEliminar, true);
  assert.equal(resumen.motivoDeBloqueo, null, "sin motivo, no se explica nada: se puede");
});

test("alcanza con que haya UNA cosa adentro para no poder borrar", () => {
  assert.equal(resumenDeTorneo({ equiposAnotados: 0, partidosCargados: 1, tournament: TORNEO }).puedeEliminar, false);
  assert.equal(resumenDeTorneo({ equiposAnotados: 1, partidosCargados: 0, tournament: TORNEO }).puedeEliminar, false);
});

test("un torneo ya archivado no se vuelve a archivar", () => {
  const resumen = resumenDeTorneo({ equiposAnotados: 3, partidosCargados: 9, tournament: { ...TORNEO, status: "archived" } });
  assert.equal(resumen.puedeArchivar, false);
  assert.equal(resumen.estado, "Archivado");
});

test("los datos que se muestran no llevan ceros", () => {
  // La tarjeta vieja repetia "0 jugadores" en las ocho filas: un dato que no informa, ocho veces.
  const resumen = resumenDeTorneo({ equiposAnotados: 0, partidosCargados: 0, tournament: TORNEO });
  assert.deepEqual(resumen.datos, [], "sin contenido no hay nada que informar, y no se muestra '0 de 16'");
});

test("con contenido, los datos se dicen con el tope de equipos al lado", () => {
  const resumen = resumenDeTorneo({ equiposAnotados: 16, partidosCargados: 31, tournament: TORNEO });
  assert.deepEqual(resumen.datos, ["16 de 16 equipos", "31 partidos cargados"]);
});

test("un solo partido se dice en singular", () => {
  const resumen = resumenDeTorneo({ equiposAnotados: 0, partidosCargados: 1, tournament: TORNEO });
  assert.deepEqual(resumen.datos, ["1 partido cargado"]);
});

test("sin tope de equipos no se inventa un 'de N'", () => {
  const resumen = resumenDeTorneo({ equiposAnotados: 4, partidosCargados: 0, tournament: { ...TORNEO, max_teams: null } });
  assert.deepEqual(resumen.datos, ["4 equipos"]);
});

test("la fecha se escribe corta, y sin idioma del sistema", () => {
  // Con `Intl` el servidor y el navegador pueden escribir distinto, y React descarta el HTML entero.
  assert.equal(arranqueCorto("2026-09-28T12:00:00.000Z"), "28 sep");
  assert.equal(arranqueCorto("2026-01-05"), "5 ene");
  assert.equal(arranqueCorto(null), "");
  assert.equal(arranqueCorto(""), "");
});

test("el estado se dice en una palabra que sirva para el chip", () => {
  assert.equal(estadoDelTorneo("published"), "En juego");
  assert.equal(estadoDelTorneo("archived"), "Archivado");
  assert.equal(estadoDelTorneo("draft"), "Sin publicar");
  assert.equal(estadoDelTorneo(null), "En juego", "ante la duda, el torneo esta en juego: es el estado mas util");
});
