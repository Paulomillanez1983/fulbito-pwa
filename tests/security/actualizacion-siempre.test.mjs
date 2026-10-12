import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  W1 + W2 · QUE LA ACTUALIZACION LLEGUE A TODOS (11/10/2026)

  La cadena ya existia -service worker que pide la version al abrir y al volver al frente, etiqueta de
  version en el HTML, endpoint /api/version, cartel que insiste y no recarga en medio de un pago o un
  vivo-. Faltaban los dos huecos que estas pruebas fijan:

    W2 · `deploymentId`: sin identidad de despliegue, un cliente con la version anterior no tenia como
         darse cuenta de que ya no era la publicada. Con esto, Next le agrega `?dpl=<id>` a los recursos
         y fuerza una recarga completa cuando no coincide con el servidor.
    W1 · `/assets/*`: se servian con SIETE DIAS de cache (604800 segundos), y el service worker los toma
         primero de lo guardado. Un cambio de logo, icono o placa podia tardar una semana en llegar.

  Lo que se vigila: que la identidad de despliegue exista y salga de Vercel, que la cache de /assets no
  vuelva a una semana, y que el propio service worker siga sin poder guardarse.
*/

describe("W2 · cada despliegue lleva su identidad", () => {
  const config = read("next.config.mjs");

  it("la identidad sale del despliegue de Vercel, con respaldo y sin quedar vacia", () => {
    assert.match(config, /deploymentId: process\.env\.VERCEL_DEPLOYMENT_ID/);
    assert.match(config, /process\.env\.VERCEL_GIT_COMMIT_SHA/);
    assert.match(config, /"local"/, "Next exige un valor: no puede quedar vacio en desarrollo");
  });
});

describe("W1 · los archivos de /assets no pueden quedar una semana guardados", () => {
  const vercel = JSON.parse(read("vercel.json"));

  function cacheDe(fuente) {
    const regla = vercel.headers.find((fila) => fila.source === fuente);
    assert.ok(regla, `tiene que existir la regla de headers para ${fuente}`);
    return regla.headers.find((fila) => fila.key === "Cache-Control").value;
  }

  it("/assets se sirve con cinco minutos, no con siete dias", () => {
    const valor = cacheDe("/assets/(.*)");
    assert.match(valor, /max-age=300(?!\d)/);
    assert.doesNotMatch(valor, /max-age=604800/, "una semana de cache era el hueco que dejaba logos viejos");
  });

  it("el service worker sigue sin poder guardarse (si no, la cadena no arranca)", () => {
    assert.equal(cacheDe("/sw.js"), "public, max-age=0, must-revalidate");
  });
});
