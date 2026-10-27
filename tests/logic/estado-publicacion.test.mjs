import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estaCompleto,
  hayAlgoPublicado,
  leerRedes,
  redesQueFaltan
} from "../../scripts/social/estado-publicacion.mjs";

/*
  IDEMPOTENCIA EN EL BORDE: QUE NO SE PUBLIQUE DOS VECES Y QUE NO SE PIERDA UNA RED.

  ===========================================================================
  LOS DOS DEFECTOS (medidos en el código el 27/10/2026)
  ===========================================================================
  1. DUPLICADO. El estado se escribía solo al final. Si el proceso reventaba después de que Instagram
     ya había publicado, no se escribía nada, la pasada siguiente releía el estado viejo y publicaba
     otra vez la misma pieza. Pasó el 26/10 (está documentado en `social.yml:170-174`).
  2. PÉRDIDA SILENCIOSA. `const ok = /Instagram publicado/.test(salida)`: si Instagram salía y
     Facebook fallaba, el día quedaba "publicado" y Facebook no se reintentaba nunca.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  - Con Instagram publicado, `publicado` es true → la pasada siguiente NO republica (no hay duplicado).
  - Con Facebook caído, `completo` es false y `faltan` lo nombra → deja de ser silencioso.
  - Sin ninguna red, `publicado` es false → se puede reintentar sin riesgo.
  - "Instagram: sin comentario." no se confunde con un fallo.
*/

describe("el estado de publicación se lee por red", () => {
  it("las dos redes salieron: el día está completo", () => {
    const salida = [
      "Instagram publicado: 179123",
      "Primer comentario en Instagram: 179124",
      "Facebook publicado: 998877",
      "Reel de Facebook publicado: 998878"
    ].join("\n");
    const redes = leerRedes(salida);
    assert.equal(redes.ig.ok, true);
    assert.equal(redes.fb.ok, true);
    assert.equal(redes.ig.id, "179123");
    assert.equal(redes.fb.id, "998877");
    assert.equal(hayAlgoPublicado(redes), true);
    assert.equal(estaCompleto(redes), true);
    assert.deepEqual(redesQueFaltan(redes), []);
  });

  it("Instagram salió y Facebook falló: no se republica, pero queda marcado incompleto", () => {
    const salida = ["Instagram publicado: 179123", "Facebook falló: {\"error\":\"permiso\"}"].join("\n");
    const redes = leerRedes(salida);
    assert.equal(hayAlgoPublicado(redes), true, "si ya hay algo publicado no se puede volver a correr");
    assert.equal(estaCompleto(redes), false);
    assert.deepEqual(redesQueFaltan(redes), ["fb"]);
  });

  it("el proceso reventó después de Instagram: el estado alcanza para no duplicar", () => {
    const parcial = "Instagram publicado: 179123\nError: spawn ffmpeg ENOENT";
    const redes = leerRedes(parcial);
    assert.equal(redes.ig.ok, true);
    assert.equal(hayAlgoPublicado(redes), true, "con la salida parcial ya se sabe que Instagram salió");
  });

  it("no salió nada: se puede reintentar sin riesgo", () => {
    const redes = leerRedes("");
    assert.deepEqual(redes, {});
    assert.equal(hayAlgoPublicado(redes), false);
    assert.equal(estaCompleto(redes), false);
    assert.deepEqual(redesQueFaltan(redes), ["ig", "fb"]);
  });

  it("'Instagram: sin comentario' no es un fallo", () => {
    const redes = leerRedes("Instagram publicado: 179123\nInstagram: sin comentario.");
    assert.equal(redes.ig.ok, true, "una publicación sin comentario sigue siendo una publicación");
    assert.equal(estaCompleto(redes), false);
    assert.deepEqual(redesQueFaltan(redes), ["fb"]);
  });

  it("un fallo explícito de Instagram se registra como fallo", () => {
    const redes = leerRedes("Instagram falló: token vencido");
    assert.equal(redes.ig?.ok, false);
    assert.equal(hayAlgoPublicado(redes), false);
  });
});
