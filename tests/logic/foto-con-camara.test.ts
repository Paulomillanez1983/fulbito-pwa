/**
 * SACARSE LA FOTO CON LA CAMARA Y UNA GUIA
 *
 * POR QUE ESTA PRUEBA
 *
 * Pedido del dueno, textual: "si el usuario no tiene una foto que le guste y se quiere sacar una foto, el que
 * la saque y que tenga una guia, una silueta, para que quede perfecta en la card".
 *
 * Lo que hace que salga "perfecta" no es la silueta en si: es que el ENCUADRE de la captura y el RECORTE que
 * la carta necesita sean el mismo numero. Los presets son 640x640 (foto), 320x320 (avatar) y 640x760 (carta):
 * origen cuadrado, y la carta recorta los costados y nada mas. Si el recorte de la captura y las proporciones
 * de la silueta se separaran, la guia mentiria: mostraria una cara bien encuadrada y guardaria otra cosa.
 *
 * Por eso se prueban los dos lados: que el recorte sea el cuadrado central, y que la silueta se derive de las
 * mismas constantes -no que este dibujada a mano al lado-.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CALIDAD_DE_CAPTURA,
  GUIA_DE_LA_CAPTURA,
  LADO_DE_CAPTURA,
  consejoDeLuz,
  medirLuz,
  promedioDeLuz,
  recorteCuadradoDelVideo,
  siluetaDeLaGuia
} from "../../lib/foto-con-camara.ts";

describe("el recorte de la captura", () => {
  it("saca el cuadrado central de un video mas ancho que alto", () => {
    // Una camara frontal tipica entrega 640x480. El cuadrado util es el del medio.
    assert.deepEqual(recorteCuadradoDelVideo(640, 480), { alto: 480, ancho: 480, x: 80, y: 0 });
  });

  it("saca el cuadrado central de un video mas alto que ancho", () => {
    assert.deepEqual(recorteCuadradoDelVideo(480, 640), { alto: 480, ancho: 480, x: 0, y: 80 });
  });

  it("si ya es cuadrado, lo toma entero", () => {
    assert.deepEqual(recorteCuadradoDelVideo(1080, 1080), { alto: 1080, ancho: 1080, x: 0, y: 0 });
  });

  it("nunca se sale del cuadro del video", () => {
    for (const [ancho, alto] of [
      [1920, 1080],
      [1080, 1920],
      [1280, 720],
      [720, 1280],
      [4000, 3000]
    ]) {
      const recorte = recorteCuadradoDelVideo(ancho, alto);
      assert.ok(recorte.x >= 0 && recorte.y >= 0, `${ancho}x${alto}: el recorte arranca adentro`);
      assert.ok(recorte.x + recorte.ancho <= ancho, `${ancho}x${alto}: no se pasa a lo ancho`);
      assert.ok(recorte.y + recorte.alto <= alto, `${ancho}x${alto}: no se pasa a lo alto`);
      assert.equal(recorte.ancho, recorte.alto, `${ancho}x${alto}: el recorte es cuadrado`);
    }
  });
});

describe("la silueta de la guia", () => {
  const silueta = siluetaDeLaGuia();

  it("se deriva de las constantes, no esta dibujada aparte", () => {
    assert.equal(silueta.cabezaCentroY, GUIA_DE_LA_CAPTURA.centroDeLaCabeza * 100);
    assert.equal(silueta.cabezaAlto, GUIA_DE_LA_CAPTURA.altoDeLaCabeza * 100);
    assert.equal(silueta.cabezaAncho, GUIA_DE_LA_CAPTURA.anchoDeLaCabeza * 100);
  });

  it("esta centrada a lo ancho: una cara corrida se recorta en la carta", () => {
    assert.equal(silueta.hombroIzquierdo + silueta.hombroDerecho, 100, "los hombros tienen que estar centrados");
  });

  it("la cabeza entra entera en el cuadro, sin tocar los bordes", () => {
    const arriba = silueta.cabezaCentroY - silueta.cabezaAlto / 2;
    const abajo = silueta.cabezaCentroY + silueta.cabezaAlto / 2;
    assert.ok(arriba > 5, `la cabeza no puede arrancar pegada al borde de arriba (arranca en ${arriba})`);
    assert.ok(abajo < 80, `la cabeza no puede terminar pegada al borde de abajo (termina en ${abajo})`);
  });

  it("la cabeza queda por encima del centro, como en cualquier retrato", () => {
    assert.ok(
      silueta.cabezaCentroY < 50,
      "la cara tiene que quedar arriba del medio: abajo esta el pecho, y el aire va debajo de la cabeza"
    );
  });

  it("el cuello arranca donde termina la cabeza: no queda un corte entre las dos figuras", () => {
    assert.equal(silueta.cuelloY, silueta.cabezaCentroY + silueta.cabezaAlto / 2);
  });

  it("los hombros ocupan casi todo el ancho: el cuerpo no se sale del cuadro", () => {
    assert.ok(silueta.hombroIzquierdo >= 0 && silueta.hombroDerecho <= 100);
    assert.ok(silueta.hombroDerecho - silueta.hombroIzquierdo >= 80, "los hombros tienen que llenar el cuadro");
  });
});

describe("la luz de la previa", () => {
  it("nombra los extremos", () => {
    assert.equal(medirLuz(20), "muy-oscura");
    assert.equal(medirLuz(60), "oscura");
    assert.equal(medirLuz(130), "bien");
    assert.equal(medirLuz(205), "clara");
    assert.equal(medirLuz(250), "quemada");
  });

  it("no opina cuando la luz esta bien, ni cuando no hay datos", () => {
    assert.equal(consejoDeLuz("bien"), "", "si la luz esta bien, la app no tiene nada que decir");
    assert.equal(consejoDeLuz("sin-datos"), "");
    assert.equal(medirLuz(0), "sin-datos");
  });

  it("da un consejo concreto en cada caso malo", () => {
    for (const nivel of ["muy-oscura", "oscura", "clara", "quemada"] as const) {
      const consejo = consejoDeLuz(nivel);
      assert.ok(consejo.length > 15, `${nivel} tiene que traer un consejo util, no un aviso vacio`);
    }
  });

  it("calcula el promedio con la formula del ojo", () => {
    const negro = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
    const blanco = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255]);
    assert.equal(promedioDeLuz(negro), 0);
    assert.equal(Math.round(promedioDeLuz(blanco)), 255);
  });

  it("no se rompe con un cuadro vacio", () => {
    assert.equal(promedioDeLuz(new Uint8ClampedArray(0)), 0);
  });
});

describe("los numeros de la captura", () => {
  it("captura mas grande que el preset mas grande, para no perder al reescalar", () => {
    assert.ok(
      LADO_DE_CAPTURA >= 640,
      "el preset mas grande es 640: capturar menos obligaria a estirar, y ahi se pierde nitidez"
    );
  });

  it("captura una sola vez con calidad alta: el peso final lo decide el optimizador", () => {
    assert.ok(
      CALIDAD_DE_CAPTURA >= 0.9,
      "entre 0.9 y 1 el ojo ya no distingue, y cada decima de mas engorda el archivo que se sube por datos"
    );
  });
});
