import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  elegirFranja,
  estadoInicial,
  puntajeDe,
  rankingBloques,
  reconstruirFranjas,
  registrarResultado
} from "../../scripts/social/aprendizaje.mjs";

/*
  EL APRENDIZAJE CUENTA CADA FECHA UNA VEZ (21/12/2026).

  LO QUE PASÓ. `medir.mjs` vuelve a medir todas las publicaciones en cada pasada (es lo correcto:
  la última medición pisa a la anterior), pero además sumaba una publicación nueva al estado cada
  vez. Con 62 días publicados, `contenido/aprendizaje.json` decía `publicadas: 1694` y la franja
  10:00 tenía n=178. Con n inflado, el término de exploración de UCB quedaba en ~0,1 y el motor
  "explotaba" siempre el mismo bloque.

  LO QUE ESTE TEST FIJA.
  1. La misma fecha, medida diez veces, es una publicación.
  2. Dos fechas a la misma hora son dos.
  3. Si una fecha cambia de hora, se mueve con ella (no queda contada en las dos).
  4. El comentario propio (el del enlace) no puntúa; el alcance, sí.
  5. `reconstruirFranjas` deriva franjas y publicadas de `porFecha`.
*/

const metrica = (extra = {}) => ({ alcance: 3, likes: 0, comentarios: 1, guardados: 0, compartidos: 0, ...extra });

describe("una fecha cuenta una vez", () => {
  it("medir diez veces el mismo día deja una publicación", () => {
    const estado = estadoInicial();
    for (let i = 0; i < 10; i += 1) {
      registrarResultado(estado, { fecha: "2026-12-21", hora: "11:15", metricas: metrica() });
    }
    assert.equal(estado.publicadas, 1);
    assert.equal(estado.franjas["11:15"].n, 1);
    assert.equal(estado.franjas["11:15"].puntos, 3);
  });

  it("volver a medir un día con más alcance actualiza su puntaje, no suma otro", () => {
    const estado = estadoInicial();
    registrarResultado(estado, { fecha: "2026-12-21", hora: "11:15", metricas: metrica({ alcance: 2 }) });
    registrarResultado(estado, { fecha: "2026-12-21", hora: "11:15", metricas: metrica({ alcance: 5 }) });
    assert.equal(estado.publicadas, 1);
    assert.equal(estado.franjas["11:15"].puntos, 5);
  });

  it("dos fechas distintas a la misma hora son dos publicaciones", () => {
    const estado = estadoInicial();
    registrarResultado(estado, { fecha: "2026-12-20", hora: "10:45", metricas: metrica() });
    registrarResultado(estado, { fecha: "2026-12-21", hora: "10:45", metricas: metrica() });
    assert.equal(estado.publicadas, 2);
    assert.equal(estado.franjas["10:45"].n, 2);
  });

  it("si una fecha cambia de hora, se mueve: no queda contada en las dos", () => {
    const estado = estadoInicial();
    registrarResultado(estado, { fecha: "2026-12-21", hora: "10:45", metricas: metrica() });
    registrarResultado(estado, { fecha: "2026-12-21", hora: "18:30", metricas: metrica() });
    assert.equal(estado.publicadas, 1);
    assert.equal(estado.franjas["10:45"], undefined);
    assert.equal(estado.franjas["18:30"].n, 1);
  });

  it("sin fecha (carga a mano de resultado.mjs) sigue sumando", () => {
    const estado = estadoInicial();
    registrarResultado(estado, { hora: "07:15", metricas: { likes: 2 } });
    registrarResultado(estado, { hora: "07:15", metricas: { likes: 2 } });
    assert.equal(estado.publicadas, 2);
    assert.equal(estado.franjas["07:15"].puntos, 4);
  });
});

describe("el puntaje no se come el ruido", () => {
  it("el comentario propio del enlace (uno por publicación) no puntúa", () => {
    assert.equal(puntajeDe({ alcance: 0, comentarios: 1 }), 0);
    assert.equal(puntajeDe({ alcance: 0, comentarios: 0 }), 0);
  });

  it("un comentario de verdad puntúa 3", () => {
    assert.equal(puntajeDe({ comentarios: 2 }), 3);
  });

  it("el alcance entra con peso 1", () => {
    assert.equal(puntajeDe({ alcance: 4, comentarios: 1 }), 4);
    assert.equal(puntajeDe({ alcance: 1, comentarios: 1 }), 1);
  });

  it("likes, guardados y seguidores siguen valiendo lo de antes", () => {
    assert.equal(puntajeDe({ likes: 1, guardados: 2, seguidores: 1, comentarios: 0, alcance: 0 }), 1 + 4 + 5);
  });

  it("tolera métricas vacías o incompletas", () => {
    assert.equal(puntajeDe(), 0);
    assert.equal(puntajeDe({ alcance: 2 }), 2);
  });
});

describe("las franjas se derivan de porFecha", () => {
  it("reconstruirFranjas arma franjas, totales y bloques desde cero", () => {
    const estado = {
      ...estadoInicial(),
      porFecha: {
        "2026-12-19": { hora: "10:45", puntos: 2 },
        "2026-12-20": { hora: "10:45", puntos: 3 },
        "2026-12-21": { hora: "11:15", puntos: 5 }
      }
    };
    reconstruirFranjas(estado);
    assert.equal(estado.publicadas, 3);
    assert.deepEqual(estado.franjas["10:45"], { n: 2, puntos: 5 });
    assert.deepEqual(estado.franjas["11:15"], { n: 1, puntos: 5 });
    const manana = rankingBloques(estado).find((b) => b.bloque === "mañana");
    assert.equal(manana.publicaciones, 3);
    assert.equal(manana.puntos, 10);
  });

  it("con muchas fechas repetidas el estado no se infla: n no supera a las fechas", () => {
    const estado = estadoInicial();
    for (let dia = 1; dia <= 30; dia += 1) {
      const fecha = `2026-11-${String(dia).padStart(2, "0")}`;
      for (let pasada = 0; pasada < 5; pasada += 1) {
        registrarResultado(estado, { fecha, hora: "10:00", metricas: metrica({ alcance: 2 }) });
      }
    }
    assert.equal(estado.publicadas, 30);
    assert.equal(estado.franjas["10:00"].n, 30);
    /* Y la elección sigue siendo válida (no revienta con el estado derivado). */
    const eleccion = elegirFranja(estado, () => 0.5);
    assert.match(eleccion.hora, /^\d{2}:\d{2}$/);
  });
});
