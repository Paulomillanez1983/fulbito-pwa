import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { elegirMusica } from "../../scripts/social/musica.mjs";

/*
  UNA PISTA POR RED, TAMBIÉN EN TIKTOK (28/10/2026).

  Lo que pasó. En `generar.mjs` el reparto de música estaba escrito a mano:

      const musicas = { ig: musicaDe("-ig"), fb: musicaDe("-fb"), yt: musicaDe("-yt") };

  Cuando TikTok entró como cuarto corte, nadie agregó su clave. `musicas["tk"]` era undefined y la
  línea que elige la pista terminaba en `?? musica`, que es la de Instagram. En la corrida del 27/10
  el reel de IG y el de TikTok salieron con el MISMO tema y desde el MISMO segundo:
  "15-beats-cancha.m4a" desde 9s en los dos. Para el que sigue las dos cuentas, es el mismo audio.

  El fallback silencioso es el culpable: convirtió un dato que faltaba en un audio repetido, sin
  imprimir nada. El arreglo deriva las claves de `recortes`, así sumar una red no puede dejar una
  clave afuera. Estos dos tests fijan las dos mitades: que `elegirMusica` da pistas distintas por
  clave, y que el reparto se deriva en vez de escribirse a mano.
*/

const RUTA = new URL("../../scripts/social/generar.mjs", import.meta.url);

describe("elegirMusica · una pista por red", () => {
  it("cuatro claves distintas devuelven cuatro pistas distintas", () => {
    const carpeta = mkdtempSync(join(tmpdir(), "musica-"));
    for (let i = 1; i <= 8; i += 1) {
      writeFileSync(join(carpeta, `pista-${String(i).padStart(2, "0")}.mp3`), "x");
    }
    const registro = join(carpeta, "usadas.json");

    const elegidas = ["-ig", "-fb", "-yt", "-tk"].map((sufijo) =>
      elegirMusica({ carpeta, registro, fecha: `2026-10-28${sufijo}`, necesarios: 12 })
    );

    const nombres = elegidas.map((e) => e?.nombre);
    assert.equal(nombres.filter(Boolean).length, 4, "alguna red se quedó sin pista");
    assert.equal(new Set(nombres).size, 4, `se repite una pista entre redes: ${nombres.join(" · ")}`);
  });
});

describe("generar.mjs · el reparto de música", () => {
  it("deriva una clave por cada corte de `recortes`", () => {
    const fuente = readFileSync(RUTA, "utf8").replace(/\r\n/g, "\n");

    assert.ok(
      /const recortes = \[[\s\S]*?red: "tk"/.test(fuente),
      "TikTok dejó de estar en `recortes`: si se saca de ahí, este test ya no protege nada"
    );
    assert.ok(
      /Object\.fromEntries\(recortes\.map\(/.test(fuente),
      "el reparto de música volvió a escribirse a mano: una red nueva se quedaría con el audio de otra"
    );
    assert.ok(
      !/const musicas = \{ ig: musicaDe/.test(fuente),
      "volvió el mapa escrito a mano { ig, fb, yt } — es exactamente el bug del 27/10"
    );
  });
});
