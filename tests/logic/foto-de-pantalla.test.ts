/**
 * ¿ESTA FOTO ES UNA CAPTURA DE PANTALLA?
 *
 * POR QUE ESTA PRUEBA
 *
 * De tres jugadores con foto en el equipo de prueba, DOS habian subido una foto de una pantalla: una captura
 * del celular y una foto de la pantalla de un videojuego. En un circulo de 34 px eso es una mancha, y el
 * usuario no piensa "subi una foto mala", piensa "la app se ve mal". Decidido el 16/10/2026: la captura se
 * rechaza al elegirla.
 *
 * LO QUE MAS IMPORTA ACA NO SON LOS CASOS QUE RECHAZA, SINO LOS QUE DEJA PASAR. Un falso positivo le prohibe
 * a alguien subir su foto legitima, y eso es mucho peor que un avatar feo. Por eso hay tantas pruebas del
 * lado que NO debe rechazar, empezando por el ESCUDO DEL EQUIPO: es un PNG sin datos de camara, o sea que
 * cumple la primera condicion, y el unico motivo por el que no se rechaza es que no tiene forma de pantalla.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  esFormaDePantallaDeTelefono,
  formatoDelArchivo,
  pareceCapturaDePantalla,
  uniformidadDeBanda,
  type SenalesDeLaFoto
} from "../../lib/foto-de-pantalla.ts";

/** Una foto de camara: trae datos de camara. Lo demas da igual, no se mira. */
function deCamara(extra: Partial<SenalesDeLaFoto> = {}): SenalesDeLaFoto {
  return {
    alto: 4032,
    ancho: 3024,
    formato: "jpeg",
    traeDatosDeCamara: true,
    uniformidadAbajo: 0.1,
    uniformidadArriba: 0.1,
    ...extra
  };
}

describe("la captura de pantalla", () => {
  it("rechaza la captura de un Android: PNG, forma de pantalla y barras planas", () => {
    assert.equal(
      pareceCapturaDePantalla({
        alto: 2400,
        ancho: 1080,
        formato: "png",
        traeDatosDeCamara: false,
        uniformidadAbajo: 0.92,
        uniformidadArriba: 0.88
      }),
      true
    );
  });

  it("rechaza la de un iPhone", () => {
    assert.equal(
      pareceCapturaDePantalla({
        alto: 2532,
        ancho: 1170,
        formato: "png",
        traeDatosDeCamara: false,
        uniformidadAbajo: 0.7,
        uniformidadArriba: 0.9
      }),
      true
    );
  });

  it("rechaza la captura reenviada como JPEG: sin datos de camara y con las barras a la vista", () => {
    assert.equal(
      pareceCapturaDePantalla({
        alto: 2340,
        ancho: 1080,
        formato: "jpeg",
        traeDatosDeCamara: false,
        uniformidadAbajo: 0.8,
        uniformidadArriba: 0.9
      }),
      true
    );
  });

  it("NO rechaza una foto de camara, aunque tenga forma de pantalla", () => {
    // 16:9 en vertical entra en el rango de proporcion. Lo salva tener datos de camara.
    assert.equal(
      pareceCapturaDePantalla(deCamara({ alto: 1920, ancho: 1080, formato: "jpeg" })),
      false,
      "una foto de camara con forma de pantalla NUNCA se puede rechazar: la senal de la camara manda"
    );
  });

  it("NO rechaza una foto de camara con el cielo liso arriba (franja uniforme de verdad)", () => {
    assert.equal(
      pareceCapturaDePantalla(deCamara({ alto: 2340, ancho: 1080, uniformidadArriba: 1, uniformidadAbajo: 0.95 })),
      false
    );
  });

  it("NO rechaza una foto sin datos de camara (la que reenvia WhatsApp) si es 4:3", () => {
    assert.equal(
      pareceCapturaDePantalla({
        alto: 1600,
        ancho: 1200,
        formato: "jpeg",
        traeDatosDeCamara: false,
        uniformidadAbajo: 0.3,
        uniformidadArriba: 0.3
      }),
      false,
      "reenviar por WhatsApp borra los datos de camara: si ademas se midiera solo por eso, se rechazarian fotos legitimas"
    );
  });

  it("NO rechaza el ESCUDO DEL EQUIPO: PNG sin datos de camara, pero cuadrado", () => {
    assert.equal(
      pareceCapturaDePantalla({
        alto: 512,
        ancho: 512,
        formato: "png",
        traeDatosDeCamara: false,
        uniformidadAbajo: 0.99,
        uniformidadArriba: 0.99
      }),
      false,
      "el escudo es justamente un PNG sin datos de camara: si este caso fallara, la app no dejaria subir escudos"
    );
  });

  it("NO rechaza un retrato cuadrado ni una foto muy alargada", () => {
    assert.equal(
      pareceCapturaDePantalla({ alto: 1000, ancho: 1000, formato: "png", traeDatosDeCamara: false, uniformidadAbajo: 1, uniformidadArriba: 1 }),
      false
    );
    // Un panorama: 3 a 1 se va del rango de pantallas.
    assert.equal(
      pareceCapturaDePantalla({ alto: 3000, ancho: 1000, formato: "png", traeDatosDeCamara: false, uniformidadAbajo: 1, uniformidadArriba: 1 }),
      false
    );
  });

  it("NO rechaza una imagen chica: una pantalla de telefono tiene lado corto de 700 para arriba", () => {
    assert.equal(
      pareceCapturaDePantalla({ alto: 800, ancho: 400, formato: "png", traeDatosDeCamara: false, uniformidadAbajo: 1, uniformidadArriba: 1 }),
      false
    );
  });

  it("NO rechaza sin medidas: si no se pudieron leer, se deja pasar", () => {
    assert.equal(
      pareceCapturaDePantalla({ alto: 0, ancho: 0, formato: "otro", traeDatosDeCamara: false, uniformidadAbajo: 1, uniformidadArriba: 1 }),
      false
    );
  });
});

describe("la forma de pantalla de telefono", () => {
  it("reconoce las pantallas reales de hoy", () => {
    for (const [ancho, alto] of [
      [1080, 2400],
      [1080, 2340],
      [1170, 2532],
      [1284, 2778],
      [1440, 3120]
    ]) {
      assert.equal(esFormaDePantallaDeTelefono(ancho, alto), true, `${ancho}x${alto} es una pantalla de telefono`);
    }
  });

  it("no confunde ninguna proporcion de camara con una pantalla", () => {
    for (const [ancho, alto] of [
      [4032, 3024],
      [1600, 1200],
      [3024, 4032],
      [1920, 1200],
      [512, 512]
    ]) {
      assert.equal(esFormaDePantallaDeTelefono(ancho, alto), false, `${ancho}x${alto} no es una pantalla`);
    }
  });

  it("acepta la pantalla acostada: no importa cual lado es el largo", () => {
    assert.equal(esFormaDePantallaDeTelefono(2400, 1080), true);
  });
});

describe("la franja de un solo color", () => {
  it("da casi 1 cuando la franja es uniforme, que es lo que hace una barra de estado", () => {
    const ancho = 10;
    const alto = 10;
    const pixeles = new Uint8ClampedArray(ancho * alto * 4);
    for (let i = 0; i < ancho * alto; i += 1) {
      pixeles[i * 4] = 20;
      pixeles[i * 4 + 1] = 30;
      pixeles[i * 4 + 2] = 40;
      pixeles[i * 4 + 3] = 255;
    }
    assert.equal(uniformidadDeBanda(pixeles, ancho, 0, 2), 1);
  });

  it("da un valor bajo cuando la franja es una foto", () => {
    const ancho = 10;
    const alto = 10;
    const pixeles = new Uint8ClampedArray(ancho * alto * 4);
    for (let i = 0; i < ancho * alto; i += 1) {
      // Cada pixel, un color distinto: como el pasto, el publico o una pared con textura.
      pixeles[i * 4] = (i * 37) % 256;
      pixeles[i * 4 + 1] = (i * 91) % 256;
      pixeles[i * 4 + 2] = (i * 53) % 256;
      pixeles[i * 4 + 3] = 255;
    }
    assert.ok(uniformidadDeBanda(pixeles, ancho, 0, 2) < 0.3);
  });

  it("no se rompe con una franja vacia", () => {
    assert.equal(uniformidadDeBanda(new Uint8ClampedArray(0), 0, 0, 0), 0);
  });
});

describe("el formato del archivo", () => {
  it("lo saca del tipo cuando el navegador lo dice", () => {
    assert.equal(formatoDelArchivo({ type: "image/png" } as File, new Uint8Array()), "png");
    assert.equal(formatoDelArchivo({ type: "image/jpeg" } as File, new Uint8Array()), "jpeg");
    assert.equal(formatoDelArchivo({ type: "image/heic" } as File, new Uint8Array()), "heic");
  });

  it("lo saca de los primeros bytes cuando el tipo no dice nada", () => {
    assert.equal(formatoDelArchivo({ type: "" } as File, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), "png");
    assert.equal(formatoDelArchivo({ type: "" } as File, new Uint8Array([0xff, 0xd8, 0xff])), "jpeg");
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0);
    webp.set([0x57, 0x45, 0x42, 0x50], 8);
    assert.equal(formatoDelArchivo({ type: "" } as File, webp), "webp");
  });
});
