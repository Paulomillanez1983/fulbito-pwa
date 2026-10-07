/**
 * LA PANTALLA DE TORNEOS: UN NUMERO EN UN LUGAR, LOS CEROS ESCONDIDOS, Y POR FECHA.
 *
 * POR QUE ESTA PRUEBA
 *
 * El dueÃ±o, 07/10/2026: "la experiencia de usuario es terrible, horrible, malisima, enkilombada y no se
 * entiende nada". Medido en su telefono, el 8 de sus torneos aparecia TRES veces en media pantalla -"8
 * organizando" en el encabezado, "Todos 8" y "Organizo 8" en los filtros- y habia dos ceros ocupando lugar
 * para no informar nada. Y pidio, junto con los arreglos: "ordenados por fecha".
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { filtrosConContenido, ordenarPorFecha, partirPorVigencia, resumenDeTorneos, torneoTerminado } from "../../lib/panel-de-torneos.ts";

const FILTROS = [
  { id: "all" as const, label: "Todos", cuantos: 8 },
  { id: "participant" as const, label: "Participo", cuantos: 0 },
  { id: "organizer" as const, label: "Organizo", cuantos: 8 },
  { id: "pending" as const, label: "Pendientes", cuantos: 0 }
];

test("los filtros que no llevan a ninguna fila se esconden", () => {
  const visibles = filtrosConContenido(FILTROS);
  assert.deepEqual(
    visibles.map((filtro) => filtro.id),
    ["all", "organizer"],
    "un filtro con cero es una puerta cerrada con un cartel"
  );
});

test("'Todos' queda siempre, aunque todo lo demas este en cero", () => {
  // Una pantalla de filtros vacia no se entiende: el usuario no sabria si la app fallo.
  const visibles = filtrosConContenido([
    { id: "all", label: "Todos", cuantos: 0 },
    { id: "organizer", label: "Organizo", cuantos: 0 }
  ]);
  assert.deepEqual(
    visibles.map((filtro) => filtro.id),
    ["all"]
  );
});

test("el orden de los filtros lo decide quien llama, no esta funcion", () => {
  // Si esto reordenara, el orden de la pantalla dependeria de dos lugares y se romperia al tocar uno.
  const visibles = filtrosConContenido([
    { id: "organizer", label: "Organizo", cuantos: 3 },
    { id: "all", label: "Todos", cuantos: 3 }
  ]);
  assert.deepEqual(
    visibles.map((filtro) => filtro.id),
    ["organizer", "all"]
  );
});

test("el encabezado NO repite los numeros que ya estan en los filtros", () => {
  // Este es el arreglo del 8 tres veces: si el encabezado volviera a contar, volveria el problema.
  assert.equal(resumenDeTorneos({ organizer: 8, participant: 0, pending: 0 }), null);
});

test("una cuenta vacia se dice con una frase, no con tres ceros", () => {
  const frase = resumenDeTorneos({ organizer: 0, participant: 0, pending: 0 });
  assert.ok(frase && frase.length > 20, "tiene que explicar la pantalla, no dejarla muda");
});

test("la lista se ordena por fecha, lo mas nuevo primero", () => {
  const torneos = ordenarPorFecha([
    { created_at: "2026-09-01T12:00:00.000Z", id: "viejo" },
    { created_at: "2026-10-06T12:00:00.000Z", id: "nuevo" },
    { created_at: "2026-09-20T12:00:00.000Z", id: "medio" }
  ]);
  assert.deepEqual(
    torneos.map((torneo) => torneo.id),
    ["nuevo", "medio", "viejo"]
  );
});

test("un torneo sin fecha queda al final, y no se lo esconde", () => {
  const torneos = ordenarPorFecha([
    { created_at: null, id: "sin-fecha" },
    { created_at: "2026-10-06T12:00:00.000Z", id: "nuevo" }
  ]);
  assert.deepEqual(
    torneos.map((torneo) => torneo.id),
    ["nuevo", "sin-fecha"]
  );
});

test("ordenar no toca la lista original", () => {
  // El arreglo que entra suele venir de los datos de la pantalla: ordenarlo en el lugar cambia el estado de
  // otro sin que nadie lo pida.
  const original = [{ created_at: "2026-09-01T12:00:00.000Z", id: "a" }, { created_at: "2026-10-01T12:00:00.000Z", id: "b" }];
  ordenarPorFecha(original);
  assert.deepEqual(
    original.map((torneo) => torneo.id),
    ["a", "b"]
  );
});

/*
  LOS TORNEOS VENCIDOS.

  El dueÃ±o, 07/10/2026: "los torneos vencidos o se borran automaticamente o se archivan o lo que corresponda
  en base a la estructura de la app o lo que consideres mejor". La decision fue que se HUNDAN: nada se borra,
  nada se archiva solo, y lo que termino deja de ocupar el lugar de lo que esta pasando.
*/

const CIERRE = new Date(2026, 9, 1, 20, 0).getTime(); // 1 de octubre, 20:00, en hora local
const DESPUES = new Date(2026, 9, 7, 12, 0).getTime(); // una semana mas tarde
const EL_MISMO_DIA = new Date(2026, 9, 1, 22, 0).getTime(); // dos horas despues del cierre

test("un torneo sin fecha de cierre no se considera vencido", () => {
  // Sin fecha no hay nada que afirmar: hundirlo seria inventar un dato que la base no tiene.
  assert.equal(torneoTerminado({ ends_on: null }, DESPUES), false);
  assert.equal(torneoTerminado({}, DESPUES), false);
});

test("el dia del cierre todavia no esta vencido", () => {
  // La final se juega a la tarde. Hundir el torneo dos horas despues del cierre lo saca de la vista
  // mientras todavia se esta jugando.
  const cierreISO = new Date(CIERRE).toISOString();
  assert.equal(torneoTerminado({ ends_on: cierreISO }, EL_MISMO_DIA), false);
  assert.equal(torneoTerminado({ ends_on: cierreISO }, DESPUES), true);
});

test("los vencidos quedan despues de los vivos, y cada mitad conserva su orden", () => {
  const torneos = [
    { ends_on: new Date(2026, 9, 20).toISOString(), id: "vivo-lejano" },
    { ends_on: new Date(2026, 8, 1).toISOString(), id: "vencido-viejo" },
    { ends_on: new Date(2026, 9, 10).toISOString(), id: "vivo-cercano" }
  ];
  const { terminados, vivos } = partirPorVigencia(torneos, DESPUES);

  assert.deepEqual(
    vivos.map((torneo) => torneo.id),
    ["vivo-lejano", "vivo-cercano"],
    "la mitad viva conserva el orden con el que llego"
  );
  assert.deepEqual(
    terminados.map((torneo) => torneo.id),
    ["vencido-viejo"]
  );
});

test("un torneo sin fecha de cierre se queda entre los vivos", () => {
  // Es el caso del torneo recien creado, al que todavia no se le puso fecha: esconderlo seria castigar al
  // que esta a medio armar.
  const { terminados, vivos } = partirPorVigencia([{ ends_on: null, id: "sin-fecha" }], DESPUES);
  assert.deepEqual(
    vivos.map((torneo) => torneo.id),
    ["sin-fecha"]
  );
  assert.deepEqual(terminados, []);
});

/*
  LA FECHA DE CIERRE DENTRO DE LA FILA.

  La pantalla no le pasa a `partirPorVigencia` el torneo pelado: le pasa la fila que ya armo, con el torneo
  adentro. Si el lector de la fecha no existiera, TypeScript no aceptaria esas filas y -al no poder inferir el
  tipo- se quedaria con la forma minima de la restriccion: la funcion devolveria `{ ends_on }[]` y las
  propiedades de la fila desaparecerian para el resto de la pantalla.

  Ese defecto ya paso y se encontro lejos de aca, en el typecheck: "Property 'isOrganizer' does not exist".
  Esta prueba fija las dos cosas: que el lector se use, y que T siga siendo la fila entera.
*/
test("la fecha de cierre se puede leer de adentro de la fila, sin perder el tipo de la fila", () => {
  const filas = [
    { id: "fila-viva", tournament: { ends_on: new Date(2026, 9, 20).toISOString() } },
    { id: "fila-vencida", tournament: { ends_on: new Date(2026, 8, 1).toISOString() } }
  ];

  const { terminados, vivos } = partirPorVigencia(filas, DESPUES, (fila) => fila.tournament.ends_on);

  assert.deepEqual(
    vivos.map((fila) => fila.id),
    ["fila-viva"]
  );
  assert.deepEqual(
    terminados.map((fila) => fila.id),
    ["fila-vencida"]
  );
  // Y la fila entera sigue estando: es lo que se pierde cuando T se ensancha.
  assert.equal(typeof vivos[0].tournament.ends_on, "string");
});
