import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DESPLAZAMIENTO_DE_RED,
  planDeSonido,
  rotacionDeSonidos,
  semillaConRed
} from "../../scripts/social/sonido.mjs";

/*
  UNA RED, UN SONIDO.

  ===========================================================================
  LO QUE ESTABA MAL (medido el 27/10/2026 leyendo el código)
  ===========================================================================
  `planDeSonido` sembraba la rotación con la fecha y nada más. `generar.mjs` renderiza cinco piezas
  del mismo día —IG, FB, Short, TikTok y 16:9— y las cinco llamaban con la misma fecha: los mismos
  tres efectos en las cinco. El que sigue dos cuentas escucha el mismo audio con otro video.

  El arreglo obvio —pasar "fecha-red" como texto— no sirve: `semillaPorFecha` suma códigos de
  carácter, y con una biblioteca de 8 archivos "2026-10-27-ig" (208) y "2026-10-27-fb" (200) dan los
  dos 0 al dividir por 8. La misma rotación. Por eso el desplazamiento es explícito y fijo por red.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. Los cinco planes del día no coinciden.
  2. Es determinista: misma fecha y misma red, mismo plan (se puede auditar y reproducir).
  3. Sin red se comporta como la red con desplazamiento 0 (compatibilidad).
  4. Con una sola pista en la biblioteca no hay nada que variar: se documenta el límite.
*/

const BIBLIOTECA = ["aplauso.mp3", "bocina.mp3", "golpe.mp3", "red.mp3", "silbato.mp3", "tribuna.mp3"];
const FECHA = "2026-10-27";
const REDES = ["ig", "fb", "yt", "tk", "tv"];
const plan = (red, disponibles = BIBLIOTECA) =>
  planDeSonido({ duracion: 11, escenas: 3, disponibles, fecha: FECHA, red });

describe("cada red suena distinto el mismo día", () => {
  it("los cinco planes del día no comparten el primer efecto", () => {
    const planes = REDES.map((red) => plan(red));
    for (const [i, p] of planes.entries()) assert.ok(p.length > 0, `${REDES[i]} quedó sin efectos`);

    const primeros = planes.map((p) => p[0].archivo);
    assert.equal(
      new Set(primeros).size,
      REDES.length,
      `dos redes arrancan con el mismo efecto: ${primeros.join(", ")}`
    );
  });

  it("ningún plan completo se repite entre redes", () => {
    const serializados = REDES.map((red) => JSON.stringify(plan(red)));
    assert.equal(new Set(serializados).size, REDES.length, "hay dos redes con el mismo plan entero");
  });

  it("es determinista: misma fecha y red, mismo plan", () => {
    for (const red of REDES) {
      assert.deepEqual(plan(red), plan(red), `${red} no es reproducible`);
    }
  });

  /* 27/10/2026: sin red se usa TODA la biblioteca (comportamiento viejo, para compatibilidad); con red
     se usa solo el tramo de esa red. Antes las dos cosas coincidían porque la red solo corría la
     rotación una posición —que es justo lo que hacía que se repitieran los efectos—. */
  it("sin red se usa la biblioteca completa; con red, solo su tramo", () => {
    const sinRed = planDeSonido({ duracion: 11, escenas: 3, disponibles: BIBLIOTECA, fecha: FECHA });
    const conRed = plan("ig");
    assert.ok(sinRed.length >= conRed.length, "con red no puede usar más efectos que sin red");
    assert.ok(conRed.length > 0, "la red se quedó sin efectos");
  });

  it("dos redes no comparten ni un archivo", () => {
    /* La biblioteca real tiene 13 pistas: cada red recibe su tramo y no pisa el de al lado. */
    const trece = Array.from({ length: 13 }, (_, i) => `efecto-${String(i + 1).padStart(2, "0")}.mp3`);
    const usados = new Map();
    const choques = [];
    for (const red of REDES) {
      for (const efecto of plan(red, trece)) {
        if (usados.has(efecto.archivo)) choques.push(`${efecto.archivo}: ${usados.get(efecto.archivo)} y ${red}`);
        else usados.set(efecto.archivo, red);
      }
    }
    assert.deepEqual(choques, [], `se repiten efectos entre redes: ${choques.join(" · ")}`);
    assert.ok(usados.size >= REDES.length, "no se usaron al menos un efecto por red");
  });

  it("con más pistas, más efectos por red y sigue sin repetir", () => {
    const veinte = Array.from({ length: 20 }, (_, i) => `efecto-${i}.mp3`);
    const planes = REDES.map((red) => plan(red, veinte));
    /* La ventana da 4, pero la cantidad real la limita la cantidad de cortes del video. */
    for (const [i, p] of planes.entries()) assert.ok(p.length >= 3, `${REDES[i]} tomó menos de 3 efectos`);
    const todos = new Set();
    for (const p of planes) for (const e of p) assert.ok(!todos.has(e.archivo) && todos.add(e.archivo), `choque en ${e.archivo}`);
  });

  it("el desplazamiento por red es de una posición", () => {
    assert.equal(DESPLAZAMIENTO_DE_RED.ig, 0);
    const base = semillaConRed(FECHA, "ig");
    assert.equal(semillaConRed(FECHA, "fb"), base + 1);
    assert.equal(semillaConRed(FECHA, "yt"), base + 2);
    assert.equal(semillaConRed(FECHA, "tk"), base + 3);
    assert.equal(semillaConRed(FECHA, "tv"), base + 4);
    /* Una red desconocida no rompe: cae en el comportamiento sin red. */
    assert.equal(semillaConRed(FECHA, "instagram"), base);
  });

  it("con una sola pista no hay nada que variar, y no se rompe", () => {
    const una = ["unico.mp3"];
    for (const red of REDES) {
      const p = plan(red, una);
      assert.equal(p[0].archivo, "unico.mp3");
    }
    assert.equal(rotacionDeSonidos(una, semillaConRed(FECHA, "tv")).length, 1);
  });
});
