/**
 * LA PANTALLA DE TORNEOS: UN NUMERO EN UN LUGAR, LOS CEROS ESCONDIDOS, Y POR FECHA.
 *
 * POR QUE ESTA PRUEBA
 *
 * El dueño, 07/10/2026: "la experiencia de usuario es terrible, horrible, malisima, enkilombada y no se
 * entiende nada". Medido en su telefono, el 8 de sus torneos aparecia TRES veces en media pantalla -"8
 * organizando" en el encabezado, "Todos 8" y "Organizo 8" en los filtros- y habia dos ceros ocupando lugar
 * para no informar nada. Y pidio, junto con los arreglos: "ordenados por fecha".
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { filtrosConContenido, ordenarPorFecha, resumenDeTorneos } from "../../lib/panel-de-torneos.ts";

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
