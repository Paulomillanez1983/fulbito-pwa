import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");
const GENERAR = "scripts/social/generar.mjs";

/*
  UN GANCHO POR PANTALLA (no uno para las cuatro).

  Antes se elegía **un** gancho por día y los cuatro reels abrían con la misma frase: quien seguía
  Instagram y TikTok veía el mismo video dos veces, con el mismo arranque. Ahora se eligen cinco
  distintos —uno por red, más el 16:9— y la firma de la pieza los registra a todos.

  Este test es estructural: `ganchosPorRed` vive dentro de `generar.mjs`, que es un script y no se
  puede importar. Fija el cableado; el comportamiento del reparto se apoya en `ganchosPorRed`.
*/

describe("cada red abre con su propio gancho", () => {
  it("se eligen cinco ganchos distintos, uno por red", () => {
    const codigo = leer(GENERAR);
    assert.match(codigo, /const REDES_CON_GANCHO = \["ig", "fb", "yt", "tk", "tv"\]/, "faltan las cinco pantallas");
    assert.match(codigo, /function ganchosPorRed\(/, "no existe el reparto por red");
    assert.match(codigo, /elegidos\.some\(\(e\) => e\.texto === gancho\.texto\)/, "no se evita repetir el gancho entre redes");
  });

  it("el reel de cada red recibe el suyo", () => {
    const codigo = leer(GENERAR);
    assert.match(codigo, /"--gancho", ganchosDelDia\[corte\.red\]/, "el argumento del reel no usa el gancho de la red");
    assert.doesNotMatch(codigo, /"--gancho", ganchoDelDia\.texto,/, "volvió a pasar el mismo gancho a las cuatro");
  });

  it("la firma registra las cinco entradas, no solo la de Instagram", () => {
    const codigo = leer(GENERAR);
    assert.match(codigo, /const ganchoCompuesto =/, "falta el gancho compuesto");
    assert.match(codigo, /pieza\.gancho = ganchoCompuesto\(ganchosDelDia\)/, "la pieza guarda un solo gancho");
  });

  it("el historial viejo, con un solo gancho, se sigue leyendo", () => {
    const codigo = leer(GENERAR);
    assert.match(
      codigo,
      /String\(p\.gancho \?\? ""\)\.split\("\|"\)/,
      "la memoria de ganchos usados no desarma el formato nuevo ni acepta el viejo"
    );
  });
});
