/**
 * EL ESTADO DE UN PARTIDO MIRANDO LA FECHA.
 *
 * POR QUE ESTA PRUEBA
 *
 * El 06/10/2026 el dueño reporto que en "Tu agenda / Lo que viene" le aparecia un torneo del
 * 29 DE SEPTIEMBRE. Hoy es 6 de octubre: el partido nunca se jugo, y la app lo mostraba arriba de
 * todo como si fuera lo proximo. La causa era que el estado de un partido se deducia sin mirar la
 * fecha nunca, en cuatro lugares distintos.
 *
 * La primera prueba de este archivo ES ese caso, con esas fechas, porque es el que hay que impedir
 * que vuelva.
 *
 * Se corre con `npm run test:logic`. Node 22 lee TypeScript solo, y `lib/estado-de-partido.ts` no
 * importa nada en tiempo de ejecucion, asi que la anotacion se borra y no hace falta compilar.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  estadoVisibleDe,
  estadoSinFecha,
  esPendiente,
  proximoPartido,
  proximosPartidos,
  vencioSinResultado,
  etiquetaDeEstado,
  GRACIA_SIN_RESULTADO_MS,
  type PartidoConEstado
} from "../../lib/estado-de-partido.ts";

/** La fecha del reporte del dueño. Todo se mide contra este instante para que la prueba no dependa de cuando se corre. */
const AHORA = new Date("2026-10-06T15:00:00.000-03:00").getTime();

function partido(campos: Partial<PartidoConEstado> & { scheduled_at: string | null }): PartidoConEstado {
  return {
    status: "scheduled",
    home_score: null,
    away_score: null,
    ...campos
  };
}

test("EL CASO DEL DUEÑO: un partido del 29 de septiembre no puede decir 'programado' el 6 de octubre", () => {
  const del29 = partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00" });

  assert.equal(
    estadoVisibleDe(del29, AHORA),
    "sin-resultado",
    "siete dias despues, sin marcador, el partido NO se jugo: 'programado' seria mentir"
  );
  assert.equal(esPendiente(del29, AHORA), false, "un partido vencido sin resultado no esta pendiente");
  assert.equal(
    proximoPartido([del29], AHORA),
    null,
    "la agenda tiene que quedar vacia antes que encabezar 'Lo que viene' con un partido de hace una semana"
  );
});

test("dentro de la gracia todavia no se declara 'no jugado': el partido se pudo jugar tarde", () => {
  // Ayer a la misma hora: 24 h, menos que la gracia de 48 h.
  const deAyer = partido({ scheduled_at: "2026-10-05T15:00:00.000-03:00" });

  assert.equal(
    estadoVisibleDe(deAyer, AHORA),
    "programado",
    "declararlo 'no jugado' a un dia vista le diria que su partido no existe mientras lo carga"
  );
  assert.equal(esPendiente(deAyer, AHORA), true, "sigue pendiente: el resultado se puede estar cargando");
  assert.notEqual(proximoPartido([deAyer], AHORA), null, "y sigue siendo lo proximo a resolver");
});

test("la gracia se corta exactamente en los dos dias, ni antes ni despues", () => {
  const justo = AHORA - GRACIA_SIN_RESULTADO_MS;
  const unMilisegundoMas = AHORA - GRACIA_SIN_RESULTADO_MS - 1;

  assert.equal(
    vencioSinResultado(partido({ scheduled_at: new Date(justo).toISOString() }), AHORA),
    false,
    "en el limite exacto todavia NO vencio"
  );
  assert.equal(
    vencioSinResultado(partido({ scheduled_at: new Date(unMilisegundoMas).toISOString() }), AHORA),
    true,
    "un milisegundo despues ya vencio"
  );
});

test("un partido futuro es lo proximo, y se elige POR FECHA, no por el orden del arreglo", () => {
  const viejo = partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00" });
  const masLejano = partido({ scheduled_at: "2026-10-20T10:00:00.000-03:00" });
  const masCercano = partido({ scheduled_at: "2026-10-08T10:00:00.000-03:00" });

  // El vencido va PRIMERO en el arreglo a proposito: es lo que hacia el codigo viejo.
  const elegido = proximoPartido([viejo, masLejano, masCercano], AHORA);
  assert.equal(elegido?.scheduled_at, masCercano.scheduled_at, "tiene que elegir el mas cercano en el futuro, no el primero de la lista");
});

test("un partido sin fecha cuenta como pendiente, pero va despues de los que si tienen fecha", () => {
  const sinFecha = partido({ scheduled_at: null });
  const conFecha = partido({ scheduled_at: "2026-10-09T10:00:00.000-03:00" });

  assert.equal(esPendiente(sinFecha, AHORA), true, "un partido del fixture sin programar todavia hay que jugarlo");
  assert.equal(proximoPartido([sinFecha], AHORA), sinFecha, "y si es el unico, es el proximo");
  assert.equal(
    proximoPartido([sinFecha, conFecha], AHORA)?.scheduled_at,
    conFecha.scheduled_at,
    "con fecha conocida adelante: mostrar la fecha cierta antes que una sin definir"
  );
});

test("un partido jugado es 'final' aunque su fecha haya pasado hace mucho", () => {
  const jugado = partido({ scheduled_at: "2026-08-01T10:00:00.000-03:00", status: "final", home_score: 2, away_score: 1 });

  assert.equal(estadoVisibleDe(jugado, AHORA), "final", "cerrado es cerrado, sin importar la antiguedad");
  assert.equal(vencioSinResultado(jugado, AHORA), false, "no puede contarse como 'sin resultado'");
});

test("un partido con marcador y sin cerrar se sigue viendo en juego", () => {
  const enCurso = partido({ scheduled_at: "2026-10-06T14:00:00.000-03:00", home_score: 1, away_score: 0 });

  assert.equal(estadoVisibleDe(enCurso, AHORA), "en-juego", "hay marcador y no cerro: se esta jugando");
  assert.equal(esPendiente(enCurso, AHORA), true, "y sigue pendiente");
});

test("los dos estados que ya existian en el modelo ahora se leen", () => {
  // `lib/types.ts` declara postponed y cancelled desde el principio y el esquema los acepta, pero
  // nadie los escribia y la pantalla los mostraba como "programado".
  const aplazado = partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00", status: "postponed" });
  const suspendido = partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00", status: "cancelled" });

  assert.equal(estadoVisibleDe(aplazado, AHORA), "aplazado");
  assert.equal(estadoVisibleDe(suspendido, AHORA), "suspendido");
  assert.equal(esPendiente(aplazado, AHORA), false, "un aplazado no es 'lo que viene' hasta que se reprograme");
  assert.equal(esPendiente(suspendido, AHORA), false, "un suspendido tampoco");
  assert.notEqual(
    estadoVisibleDe(aplazado, AHORA),
    "sin-resultado",
    "aplazado y 'sin resultado' no son lo mismo: uno tiene una decision detras"
  );
});

test("'proximosPartidos' deja afuera lo vencido y ordena por fecha", () => {
  const vencido = partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00" });
  const tercero = partido({ scheduled_at: "2026-10-15T10:00:00.000-03:00" });
  const primero = partido({ scheduled_at: "2026-10-08T10:00:00.000-03:00" });
  const segundo = partido({ scheduled_at: "2026-10-10T10:00:00.000-03:00" });

  const lista = proximosPartidos([vencido, tercero, primero, segundo], 4, AHORA);
  assert.deepEqual(
    lista.map((p) => p.scheduled_at),
    [primero.scheduled_at, segundo.scheduled_at, tercero.scheduled_at],
    "sin el vencido, y del mas cercano al mas lejano"
  );

  assert.equal(proximosPartidos([vencido, tercero, primero, segundo], 2, AHORA).length, 2, "respeta el limite");
});

test("el estado SIN fecha es el que se usa en el primer dibujado de un componente de cliente", () => {
  /*
    En un componente de cliente el primer dibujado ocurre dos veces -servidor y navegador-, y si
    mirara la hora los dos podrian no coincidir y React tiraria la hidratacion (error #418). Esta
    variante no mira la fecha: sirve para que el primer dibujado sea identico en los dos lados.
  */
  const vencido = partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00" });
  const futuro = partido({ scheduled_at: "2026-10-20T10:00:00.000-03:00" });

  assert.equal(estadoSinFecha(vencido), "programado", "sin la hora a mano, un partido vencido se ve igual que uno futuro");
  assert.equal(estadoSinFecha(futuro), "programado");
  assert.equal(
    estadoSinFecha(partido({ status: "final", home_score: 1, away_score: 0, scheduled_at: null })),
    "final",
    "lo que NO depende de la fecha sigue funcionando igual"
  );
});

test("cada estado tiene su etiqueta, y ninguna es 'Programado' por descarte", () => {
  assert.equal(etiquetaDeEstado("final"), "Final");
  assert.equal(etiquetaDeEstado("en-juego"), "En juego");
  assert.equal(etiquetaDeEstado("programado"), "Programado");
  assert.equal(etiquetaDeEstado("sin-resultado"), "Sin resultado");
  assert.equal(etiquetaDeEstado("aplazado"), "Aplazado");
  assert.equal(etiquetaDeEstado("suspendido"), "Suspendido");
});

test("un partido cae en UNA de las dos listas: lo que viene, o lo anterior — nunca en las dos ni en ninguna", () => {
  /*
    "Mi agenda" se parte en dos con esta misma regla: arriba lo que falta jugar, abajo lo que ya no se
    va a jugar. Si un partido pudiera caer en las dos listas se veria dos veces; si no cayera en ninguna,
    desapareceria de la pantalla. Las dos cosas son peores que el problema original.
  */
  const partidos = [
    partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00" }), //    vencido, sin resultado
    partido({ scheduled_at: "2026-10-08T10:00:00.000-03:00" }), //    todavia no se jugo
    partido({ scheduled_at: "2026-08-01T10:00:00.000-03:00", status: "final", home_score: 2, away_score: 1 }),
    partido({ scheduled_at: "2026-09-29T09:45:00.000-03:00", status: "postponed" }),
    partido({ scheduled_at: null }) //                                 del fixture, sin programar
  ];

  const porJugar = partidos.filter((p) => esPendiente(p, AHORA));
  const anteriores = partidos.filter((p) => !esPendiente(p, AHORA));

  assert.equal(porJugar.length + anteriores.length, partidos.length, "ninguno se pierde por el camino");
  assert.equal(porJugar.filter((p) => anteriores.includes(p)).length, 0, "ninguno se muestra dos veces");
  assert.deepEqual(
    anteriores.map((p) => p.status),
    ["scheduled", "final", "postponed"],
    "abajo queda el vencido sin resultado -el caso del dueño-, ademas del jugado y el aplazado"
  );

  /* El primer dibujado usa `Number.NEGATIVE_INFINITY` (ver el comentario en la pantalla): la fecha
     todavia no se puede mirar, asi que solo quedan afuera los que tienen una decision tomada. */
  assert.deepEqual(
    partidos.filter((p) => !esPendiente(p, Number.NEGATIVE_INFINITY)).map((p) => p.status),
    ["final", "postponed"],
    "sin hora a mano, 'anteriores' es lo que ya esta cerrado -no lo que paso de fecha-"
  );
});
