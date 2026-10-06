/**
 * EL VOLTEO DEL HAT TRICK: LA CARTA GIRA, ATRAS DICE HAT TRICK, Y VUELVE.
 *
 * POR QUE ESTA PRUEBA
 *
 * Es un efecto de nueve segundos: no se puede revisar en una foto, y revisarlo filmando cuesta un partido.
 * Por eso el volteo se calcula en una funcion pura -entra el avance, sale el angostamiento y la cara- y acá
 * se fija lo que tiene que pasar: que arranque y termine en la CARTA DEL JUGADOR, que pase por la espalda,
 * que la espalda se quede quieta el tiempo suficiente para leerla, y que el giro sea lento y no un parpadeo.
 *
 * Se mira tambien en `node mirar-tarjeta-del-gol.mjs --volteo`, que dibuja cuatro cuadros del giro.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { volteoDeHatTrick } from "../../lib/gol-tarjeta.ts";

test("arranca y termina en la carta del jugador, sin darse vuelta", () => {
  for (const avance of [0, 0.1, 0.2, 0.8, 0.9, 1]) {
    const volteo = volteoDeHatTrick(avance);
    assert.equal(volteo.dorso, false, `a ${avance} no tiene que estar la espalda`);
    assert.equal(volteo.escalaX, 1, `a ${avance} la carta tiene que estar entera`);
  }
});

test("pasa por la espalda, y la espalda se ve entera y quieta", () => {
  // El momento de la espalda: entera (escala 1) y de frente.
  const espalda = volteoDeHatTrick(0.49);
  assert.equal(espalda.dorso, true);
  assert.equal(espalda.escalaX, 1);

  // Y no es un parpadeo: la espalda se queda entera durante un tramo medible de su vida (el 18% de los
  // nueve segundos son 1,6 segundos, mas que suficiente para leer "HAT TRICK").
  let cuadrosEnteros = 0;
  for (let avance = 0; avance <= 1; avance += 0.005) {
    const volteo = volteoDeHatTrick(avance);
    if (volteo.dorso && volteo.escalaX === 1) cuadrosEnteros += 1;
  }
  const fraccionEntera = cuadrosEnteros * 0.005;
  assert.ok(fraccionEntera >= 0.15, `la espalda queda entera solo ${(fraccionEntera * 100).toFixed(1)}% de su vida`);
});

test("el giro es lento: pasa por todos los angostamientos, no salta de una cara a la otra", () => {
  /*
    Un giro de verdad se ve pasar por el canto. Si el angostamiento saltara de 1 a 0 y de 0 a 1 sin valores
    en el medio, se veria como un parpadeo y no como una carta girando.
  */
  const angostamientos: number[] = [];
  for (let avance = 0; avance <= 1; avance += 0.005) angostamientos.push(volteoDeHatTrick(avance).escalaX);

  // Hay cuadros con la carta a medio ancho: eso es el canto.
  const aMedio = angostamientos.filter((valor) => valor > 0.3 && valor < 0.7).length;
  assert.ok(aMedio >= 8, `muy pocos cuadros con la carta de canto (${aMedio})`);

  /*
    Y el angostamiento nunca es negativo: un coseno con el signo cambiado pediria una escala invertida, que
    en un canvas es un espejo y no un giro.

    (El cuadro exacto del canto da practicamente cero -es lo correcto: ahi la carta esta de perfil-, y por
    eso el piso de 0,02 para el canvas se aplica al DIBUJAR, no acá: ver `Math.max(0.02, volteo.escalaX)` en
    `lib/gol-tarjeta.ts`, custodiado por `tests/security/gol-tarjeta.test.mjs`.)
  */
  assert.ok(Math.min(...angostamientos) >= 0, "el angostamiento se fue a negativo");
});

test("la cara cambia justo cuando la carta esta de canto, que es cuando no se nota", () => {
  /*
    El cambio de cara tiene que pasar cerca del canto (angostamiento chico). Si pasara con la carta entera a
    la vista, se veria el cambio de golpe -un salto de la carta del jugador a la espalda y viceversa-.
  */
  let anterior = volteoDeHatTrick(0);
  let peorCambio = 1;
  for (let avance = 0.005; avance <= 1; avance += 0.005) {
    const actual = volteoDeHatTrick(avance);
    if (actual.dorso !== anterior.dorso) {
      // El angostamiento del cuadro en que cambia la cara: cuanto mas chico, mas escondido el cambio.
      peorCambio = Math.min(peorCambio, Math.max(anterior.escalaX, actual.escalaX));
    }
    anterior = actual;
  }
  assert.ok(peorCambio < 0.5, `la cara cambia con la carta demasiado abierta (${peorCambio.toFixed(2)})`);
});
