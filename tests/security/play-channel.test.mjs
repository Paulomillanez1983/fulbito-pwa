import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canalDePlay,
  esCanalDePlay,
  leerParametroDeCanal,
  mensajeDelCanalDePlay,
  paqueteDePlay,
  parametroDeCanal,
  sePuedeComprarAcá,
  vieneDeAppInstalada
} from "../../lib/play-channel.ts";

const sitio = "https://fulbitoarena.com.ar";

describe("el parametro de arranque", () => {
  it("lo lee de la direccion, absoluta o relativa", () => {
    assert.equal(leerParametroDeCanal(`${sitio}/app?source=play`), "play");
    assert.equal(leerParametroDeCanal("/app?source=play"), "play");
    assert.equal(leerParametroDeCanal("/app?otra=cosa&source=play"), "play");
  });

  it("sin parametro no hay canal, y una direccion rota tampoco rompe", () => {
    assert.equal(leerParametroDeCanal(`${sitio}/app`), null);
    assert.equal(leerParametroDeCanal(""), null);
    assert.equal(leerParametroDeCanal("no es una url"), null);
  });

  it("el parametro es el que espera el AAB", () => {
    // El manifiesto del AAB arranca la app en /app?source=play. Si esto cambia, la app de Play
    // deja de estar marcada y empieza a mostrar los botones de pago: hay que cambiar los dos.
    assert.equal(parametroDeCanal, "source");
    assert.equal(canalDePlay, "play");
  });
});

describe("la firma de la app instalada", () => {
  it("Chrome pone android-app:// cuando arranca la app", () => {
    assert.equal(vieneDeAppInstalada(`android-app://${paqueteDePlay}`), true);
    assert.equal(vieneDeAppInstalada("https://fulbitoarena.com.ar"), false);
    assert.equal(vieneDeAppInstalada(""), false);
    assert.equal(vieneDeAppInstalada(null), false);
    assert.equal(vieneDeAppInstalada(undefined), false);
  });

  it("el paquete coincide con el del AAB", () => {
    assert.equal(paqueteDePlay, "com.fulbitoarena.app");
  });
});

describe("es el canal de Play", () => {
  it("alcanza con una de las dos señales", () => {
    // El parametro, que lo pone el propio paquete.
    assert.equal(esCanalDePlay({ url: `${sitio}/app?source=play` }), true);
    // El referrer, para los cargues posteriores donde el parametro ya se perdio.
    assert.equal(esCanalDePlay({ url: `${sitio}/app`, referrer: `android-app://${paqueteDePlay}` }), true);
    assert.equal(esCanalDePlay({ url: `${sitio}/app`, referrer: null }), true === false);
  });

  it("la web y la PWA no son el canal de Play", () => {
    assert.equal(esCanalDePlay({ url: `${sitio}/app` }), false);
    assert.equal(esCanalDePlay({ url: `${sitio}/opiniones`, referrer: "https://google.com" }), false);
    assert.equal(esCanalDePlay({ url: `${sitio}/app?source=web` }), false);
  });

  it("un valor parecido no alcanza: tiene que ser exactamente play", () => {
    // Una comparacion laxa -"incluye play"- marcaria como Play a una campana con "playa" en el
    // nombre, y ahi la web dejaria de vender sin motivo.
    assert.equal(esCanalDePlay({ url: `${sitio}/app?source=plays` }), false);
    assert.equal(esCanalDePlay({ url: `${sitio}/app?source=playa` }), false);
    assert.equal(esCanalDePlay({ url: `${sitio}/app?source=jugar` }), false);
  });
});

describe("la unica pregunta que hace la pantalla", () => {
  it("se escribe al reves para que el default sea el seguro", () => {
    // "Se puede comprar" y no "es de Play": el dia que aparezca un tercer canal, la respuesta sigue
    // siendo la conservadora. Esconder de mas cuesta una venta; mostrar de mas cuesta la cuenta.
    assert.equal(sePuedeComprarAcá({ url: `${sitio}/app` }), true);
    assert.equal(sePuedeComprarAcá({ url: `${sitio}/app?source=play` }), false);
    assert.equal(sePuedeComprarAcá({ url: `${sitio}/app`, referrer: `android-app://${paqueteDePlay}` }), false);
  });

  it("ante la duda esconde", () => {
    for (const url of ["", "no es una url", `${sitio}/app?source=`]) {
      assert.equal(sePuedeComprarAcá({ url, referrer: `android-app://${paqueteDePlay}` }), false, url);
    }
  });
});

describe("lo que la politica SI deja decir", () => {
  it("el texto no lleva a ningun lado y no empuja a comprar", () => {
    // La politica prohibe, textual, "directly linking to a webpage that could lead to an alternate
    // payment method OR using language that encourages a user to purchase the digital item outside
    // of the app". Las dos mitades: ni enlace, ni empujon.
    assert.doesNotMatch(mensajeDelCanalDePlay, /http/);
    assert.doesNotMatch(mensajeDelCanalDePlay, /\.com|\.ar/);
    assert.doesNotMatch(mensajeDelCanalDePlay, /suscrib|compr|paga|contrata ahora|aprovecha/i);
    assert.match(mensajeDelCanalDePlay, /no se vende desde aca|se contrata desde la web/i);
  });

  it("dice lo que la persona SI puede hacer: usar lo que ya tiene", () => {
    assert.match(mensajeDelCanalDePlay, /ya tenes activo/);
  });
});
