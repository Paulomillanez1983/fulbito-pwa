/**
 * LA AGENDA DEL INICIO: QUE VIENE, QUE QUEDA ATRAS, Y EN QUE ORDEN.
 *
 * POR QUE ESTA PRUEBA
 *
 * El dueño abrio la app el miercoles 7 de octubre de 2026 y lo primero que vio, en "Tu agenda", fue un
 * partido del lunes 5. Su frase: "ya no deberia estar este partido, deberia estar el proximo". Y agrego
 * el caso que estas pruebas cubren: si hoy te invitan a un amistoso y el proximo de torneo es el sabado,
 * el amistoso tiene que encabezar.
 *
 * La regla vive en `lib/agenda-del-inicio.ts` y es pura, asi que se prueba sin navegador, sin base y sin
 * reloj: la hora entra por parametro.
 *
 * LAS FECHAS SE ARMAN EN HORA LOCAL Y SE COMPARAN CONTRA UN "AHORA" TAMBIEN LOCAL
 *
 * `inicioDelDia` corta en la medianoche del aparato, asi que la prueba no puede fijar un instante en UTC:
 * tendria otro resultado segun la zona horaria de quien la corra. Armando las dos puntas con el mismo
 * reloj local, la relacion entre ellas es la misma en cualquier zona.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AGENDA_PROXIMOS_MAXIMOS,
  agendaDelInicio,
  anterioresDelInicio,
  posicionInicialDeLaAgenda
} from "../../lib/agenda-del-inicio.ts";

/** Miercoles 7 de octubre de 2026, mediodia. */
const HOY = new Date(2026, 9, 7, 12, 0);

function partido(id: string, fecha: Date | null, extra: Record<string, unknown> = {}) {
  return {
    id,
    status: "scheduled",
    home_score: null,
    away_score: null,
    scheduled_at: fecha ? fecha.toISOString() : null,
    ...extra
  };
}

const lunes5 = new Date(2026, 9, 5, 15, 0);
const martes6 = new Date(2026, 9, 6, 21, 0);
const hoyTarde = new Date(2026, 9, 7, 15, 0);
const sabado10 = new Date(2026, 9, 10, 18, 0);
const domingo11 = new Date(2026, 9, 11, 19, 0);

test("un partido de hace dos dias no encabeza la agenda: encabeza el proximo", () => {
  // El caso exacto del dueño: lunes 5 y miercoles 7. Antes encabezaba el lunes.
  const { anteriores, proximos } = agendaDelInicio([partido("lunes", lunes5), partido("sabado", sabado10)], HOY.getTime());

  assert.deepEqual(
    proximos.map((p) => p.id),
    ["sabado"]
  );
  assert.deepEqual(
    anteriores.map((p) => p.id),
    ["lunes"],
    "el partido del lunes no se esconde: baja al lugar del anterior, que es el que hay que ir a completar"
  );
});

test("el anterior es UNO solo, y es el mas cercano de los que pasaron", () => {
  const { anteriores } = agendaDelInicio(
    [partido("lunes", lunes5), partido("martes", martes6), partido("sabado", sabado10)],
    HOY.getTime()
  );

  assert.equal(anteriores.length, 1, "la vuelta atras es un solo lugar");
  assert.equal(anteriores[0].id, "martes", "el anterior es el mas reciente, no el mas viejo");
});

test("un amistoso de hoy encabeza aunque el torneo sea mas lejano", () => {
  /*
    La otra mitad del pedido: "si el proximo partido es el sabado que viene, y hoy me invitan a un
    amistoso, el partido que se va a ver primero va a ser el amistoso. Siempre manejamos por fecha."
  */
  const amistoso = partido("amistoso", hoyTarde, { clase: "amistoso" });
  const torneo = partido("torneo", sabado10, { clase: "torneo" });

  const { proximos } = agendaDelInicio([torneo, amistoso], HOY.getTime());

  assert.deepEqual(
    proximos.map((p) => p.id),
    ["amistoso", "torneo"],
    "las dos clases se ordenan juntas por fecha: la clase no cambia el orden"
  );
});

test("el partido de hoy a la tarde sigue siendo de hoy", () => {
  const { proximos, anteriores } = agendaDelInicio([partido("hoy", hoyTarde)], HOY.getTime());

  assert.deepEqual(
    proximos.map((p) => p.id),
    ["hoy"]
  );
  assert.equal(anteriores.length, 0, "un partido de hoy no es anterior");
});

test("un partido de ayer sin resultado no desaparece", () => {
  // Es el que alguien tiene que ir a cargar. Si se escondiera, no habria forma de encontrarlo desde aca.
  const { anteriores, proximos } = agendaDelInicio([partido("ayer", martes6)], HOY.getTime());

  assert.equal(proximos.length, 0);
  assert.deepEqual(
    anteriores.map((p) => p.id),
    ["ayer"]
  );
});

test("un partido sin fecha no se esconde", () => {
  // No se puede ubicar en el tiempo: mostrarlo de mas es mejor que perderlo.
  const { proximos } = agendaDelInicio([partido("sin-fecha", null)], HOY.getTime());

  assert.deepEqual(
    proximos.map((p) => p.id),
    ["sin-fecha"]
  );
});

test("un partido terminado o aplazado no vuelve a la agenda de lo que viene", () => {
  const { proximos } = agendaDelInicio(
    [
      partido("cerrado", lunes5, { status: "final", home_score: 3, away_score: 1 }),
      partido("aplazado", sabado10, { status: "postponed" }),
      partido("suspendido", domingo11, { status: "cancelled" })
    ],
    HOY.getTime()
  );

  assert.deepEqual(proximos.map((p) => p.id), [], "ni lo jugado ni lo que no se va a jugar encabezan la agenda");
});

test("la tira no crece sin limite, y arranca en el primero que viene", () => {
  const muchos = Array.from({ length: 9 }, (_, indice) => partido(`p${indice}`, new Date(2026, 9, 10 + indice, 18, 0)));
  const { anteriores, proximos } = agendaDelInicio([partido("viejo", lunes5), ...muchos], HOY.getTime());

  assert.equal(proximos.length, AGENDA_PROXIMOS_MAXIMOS, "el resto sigue entero en la pantalla Partidos");
  assert.deepEqual(
    proximos.map((p) => p.id),
    ["p0", "p1", "p2", "p3", "p4", "p5"],
    "se guardan los mas cercanos, no los primeros que llegaron"
  );
  assert.equal(
    posicionInicialDeLaAgenda({ anteriores, proximos }),
    1,
    "la tira arranca en el partido que viene, no en el anterior"
  );
});

test("sin nada que venga, la tira arranca en el anterior", () => {
  const { anteriores, proximos } = agendaDelInicio([partido("ayer", martes6)], HOY.getTime());

  assert.equal(posicionInicialDeLaAgenda({ anteriores, proximos }), 0, "es lo unico que hay para mostrar");
});

test("los anteriores completos se pueden listar, del mas nuevo al mas viejo", () => {
  const todos = anterioresDelInicio(
    [partido("lunes", lunes5), partido("martes", martes6), partido("sabado", sabado10)],
    HOY.getTime()
  );

  assert.deepEqual(
    todos.map((p) => p.id),
    ["martes", "lunes"],
    "la tira guarda uno, pero el organizador con tres resultados sin cargar los necesita todos"
  );
});
