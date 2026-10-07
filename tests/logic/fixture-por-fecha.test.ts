import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  agruparFixturePorFecha,
  diaDelPartido,
  etiquetaDePartido,
  fechaDelPartidoTexto,
  horaDelPartido,
  matchRoundLabel
} from "../../lib/fixture-por-fecha.ts";

/*
  EL FIXTURE AGRUPADO: QUE SE JUNTA, EN QUE ORDEN, Y COMO SE LEE CADA LINEA.

  El dueño lo pidio el 07/10/2026 mirando la pantalla de Partidos: "despues tenes el fixture del torneo,
  un partido bajo el otro. Eso tenemos que mejorarlo". Medido sobre el deploy anterior, ese bloque
  ocupaba 1.228 px -mas que la ficha entera de un partido- porque cada partido repetia su fecha y su
  ronda, que son las mismas para todos los de la fecha.

  Lo que se prueba aca son las TRES decisiones que no se ven en la pantalla y que, si estan mal, no dan
  ningun error: (1) que se junte lo que va junto y no se separe lo que es lo mismo, (2) que el orden sea
  el que ya eligio la pantalla -no otro-, y (3) que la precedencia del estado sea la misma que la de las
  tarjetas, porque si se separan, el mismo partido diria dos cosas distintas segun donde se mire.
*/

function partidoPorJugar(extra: Record<string, unknown> = {}) {
  return {
    id: "p",
    status: "scheduled",
    home_score: null,
    away_score: null,
    scheduled_at: "2026-10-10T21:00:00.000Z",
    round_name: "Fecha 2",
    match_order: 1,
    ...extra
  };
}

describe("el agrupado del fixture", () => {
  test("junta los partidos de la misma fecha y no toca los de las otras", () => {
    const grupos = agruparFixturePorFecha([
      partidoPorJugar({ id: "a" }),
      partidoPorJugar({ id: "b" }),
      partidoPorJugar({ id: "c", round_name: "Fecha 3" })
    ]);
    assert.equal(grupos.length, 2);
    assert.deepEqual(grupos.map((grupo) => grupo.etiqueta), ["Fecha 2", "Fecha 3"]);
    assert.deepEqual(grupos[0].partidos.map((p) => p.id), ["a", "b"]);
    assert.deepEqual(grupos[1].partidos.map((p) => p.id), ["c"]);
  });

  test("conserva el orden que ya eligio la pantalla, no ordena por su cuenta", () => {
    /*
      El orden de los partidos lo decide la pantalla. Si este ayudante ordenara, habria DOS reglas de
      orden y podrian decir cosas distintas: es el mismo motivo por el que `agenda-del-inicio` recibe el
      corte de tiempo hecho en vez de calcular el suyo.
    */
    const grupos = agruparFixturePorFecha([
      partidoPorJugar({ id: "primero" }),
      partidoPorJugar({ id: "segundo" }),
      partidoPorJugar({ id: "tercero" })
    ]);
    assert.deepEqual(grupos[0].partidos.map((p) => p.id), ["primero", "segundo", "tercero"]);
  });

  test("la misma fecha escrita distinto NO se parte en dos grupos", () => {
    /*
      Las tarjetas ya usan `matchRoundLabel`, que normaliza "fecha 2" a "Fecha 2". Si el agrupador usara
      el `round_name` crudo, una liga que escribe la ronda distinto segun el partido mostraria la misma
      fecha DOS veces, una arriba de la otra.
    */
    const grupos = agruparFixturePorFecha([
      partidoPorJugar({ id: "a", round_name: "fecha 2" }),
      partidoPorJugar({ id: "b", round_name: "Fecha 2" })
    ]);
    assert.equal(grupos.length, 1, "la misma fecha se partio en dos grupos");
    assert.equal(grupos[0].partidos.length, 2);
  });

  test("un partido sin ronda cae en 'Fecha', y no rompe", () => {
    const grupos = agruparFixturePorFecha([partidoPorJugar({ round_name: null })]);
    assert.equal(grupos[0].etiqueta, "Fecha");
  });

  test("un partido sin fecha no rompe: el dia queda vacio", () => {
    const grupos = agruparFixturePorFecha([partidoPorJugar({ scheduled_at: null })]);
    assert.equal(grupos[0].dia, null);
    assert.equal(horaDelPartido(null), null);
    assert.equal(diaDelPartido(null), null);
  });

  test("lo que no es una fecha valida devuelve 'A confirmar' y no 'undefined'", () => {
    // `new Date("cualquiera")` no tira: da Invalid Date, y sus getters devuelven NaN. Sin guarda, la
    // pantalla mostraba "undefined, undefined".
    assert.equal(fechaDelPartidoTexto("cualquiera"), "A confirmar");
    assert.equal(diaDelPartido("cualquiera"), null);
  });
});

describe("la fecha argentina", () => {
  test("la hora es la de la cancha, no la del telefono", () => {
    // 21:00 UTC es 18:00 en Argentina, y ese dia es sabado.
    assert.equal(horaDelPartido("2026-10-10T21:00:00.000Z"), "18:00");
    assert.equal(diaDelPartido("2026-10-10T21:00:00.000Z"), "sab, 10 oct");
  });

  test("un partido de la noche sigue siendo del dia anterior en Argentina", () => {
    // 02:00 UTC del domingo 11 son las 23:00 del sabado 10 en la cancha. Si se mostrara la fecha UTC,
    // el partido apareceria en el grupo del domingo.
    assert.equal(diaDelPartido("2026-10-11T02:00:00.000Z"), "sab, 10 oct");
    assert.equal(horaDelPartido("2026-10-11T02:00:00.000Z"), "23:00");
  });
});

describe("el estado de una linea del fixture", () => {
  const ahora = new Date("2026-10-12T00:00:00.000Z").getTime();

  test("en vivo gana a todo", () => {
    const etiqueta = etiquetaDePartido({ ...partidoPorJugar(), status: "final", home_score: 3, away_score: 0 }, { lifecycle_status: "live" }, { ahora, replayDisponible: true });
    assert.equal(etiqueta.texto, "En vivo");
    assert.equal(etiqueta.clase, "is-live");
  });

  test("despues va replay, y despues final", () => {
    const conReplay = etiquetaDePartido({ ...partidoPorJugar(), status: "final", home_score: 3, away_score: 0 }, { lifecycle_status: "complete" }, { ahora, replayDisponible: true });
    assert.equal(conReplay.texto, "Replay");
    assert.equal(conReplay.clase, "has-replay");
    const sinReplay = etiquetaDePartido({ ...partidoPorJugar(), status: "final", home_score: 3, away_score: 0 }, { lifecycle_status: "complete" }, { ahora, replayDisponible: false });
    assert.equal(sinReplay.texto, "Final", "sin direccion de video no hay replay que mirar: es final");
  });

  test("un partido con la fecha pasada y sin resultado dice 'Sin resultado', no 'Por jugar'", () => {
    // Es el que alguien tiene que salir a cargar: tiene que poder distinguirse de uno que todavia no
    // se jugo.
    const etiqueta = etiquetaDePartido(partidoPorJugar({ scheduled_at: "2026-10-05T21:00:00.000Z" }), null, { ahora });
    assert.equal(etiqueta.texto, "Sin resultado");
    assert.equal(etiqueta.clase, "is-overdue");
    assert.equal(etiqueta.marcador, "S/R");
  });

  test("antes de saber la hora no se inventa un 'sin resultado'", () => {
    // El primer dibujado tiene que ser igual en el servidor y en el navegador: ver `use-ahora`.
    const etiqueta = etiquetaDePartido(partidoPorJugar({ scheduled_at: "2026-10-05T21:00:00.000Z" }), null, { ahora: null });
    assert.equal(etiqueta.texto, "Por jugar");
  });

  test("el marcador de un partido cerrado cae al cero, nunca a un lado vacio", () => {
    // Medido el 06/10/2026: un amistoso terminado decia "3 - null" porque el segundo lado quedo vacio
    // en la base. Un lado sin numero es un cero, no una duda.
    const etiqueta = etiquetaDePartido({ ...partidoPorJugar(), status: "final", home_score: 3, away_score: null }, null, { ahora });
    assert.equal(etiqueta.marcador, "3 - 0");
  });

  test("lo que todavia no se jugo dice VS", () => {
    assert.equal(etiquetaDePartido(partidoPorJugar(), null, { ahora }).marcador, "VS");
  });

  test("la etiqueta de la ronda normaliza la 'fecha' con numero", () => {
    assert.equal(matchRoundLabel({ round_name: "fecha 7", match_order: 1 }), "Fecha 7");
    assert.equal(matchRoundLabel({ round_name: "Cuartos 4", match_order: 1 }), "Cuartos 4");
  });
});
