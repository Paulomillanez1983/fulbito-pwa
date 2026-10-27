import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");
const catalogo = JSON.parse(read("supabase/catalogo.json"));

/*
  BORRAR UN TORNEO: LA CUENTA TIENE QUE PODER CONTAR.

  ===========================================================================
  EL DEFECTO (encontrado el 27/10/2026 por `npm run contratos`, no por lectura)
  ===========================================================================
  Antes de borrar, `contenidoDelTorneo` cuenta partidos y equipos. Si la cuenta falla devuelve `null`
  y la ruta contesta 503 "Por seguridad no se borro nada". Es la direccion correcta.

  Pero contaba asi:

      supabase.from("tournament_teams").select("id", { count: "exact", head: true })

  y `tournament_teams` NO TIENE columna `id`: su clave primaria es compuesta
  (`tournament_id, team_id`). PostgREST contesta 42703, `equipos.error` viene con valor, la funcion
  devuelve `null` y **ningun torneo se podia borrar nunca**. El guard funcionaba; la cuenta, no.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. La cuenta de equipos pide una columna que existe de verdad.
  2. No vuelve a aparecer un `select("id")` sobre una tabla sin `id`.
  3. El catalogo versionado sirve de arbitro: si la tabla cambia, el test se entera.
*/

const RUTA = "app/api/tournaments/[tournamentId]/route.ts";

describe("borrar un torneo solo se bloquea cuando la cuenta se puede hacer", () => {
  it("cuenta equipos por una columna que existe", () => {
    const codigo = read(RUTA);
    const linea = codigo
      .split("\n")
      .find((l) => l.includes('from("tournament_teams")') && l.includes(".select("));
    assert.ok(linea, "no se encontro la consulta de equipos en la ruta de borrado");

    const columnas = catalogo.tablas.tournament_teams.columnas;
    const pedidas = linea.match(/\.select\(\s*"([^"]+)"/)?.[1] ?? "";
    assert.ok(pedidas, `la consulta de equipos no declara columnas: ${linea.trim()}`);

    for (const columna of pedidas.split(",").map((c) => c.trim())) {
      assert.ok(
        columnas[columna],
        `la ruta pide \`tournament_teams.${columna}\`, que no existe en la base. ` +
          `Columnas reales: ${Object.keys(columnas).join(", ")}`
      );
    }
  });

  it("la tabla no tiene id: por eso contar por id siempre fallaba", () => {
    const columnas = catalogo.tablas.tournament_teams.columnas;
    assert.equal(columnas.id, undefined, "tournament_teams no debe tener columna id (clave compuesta)");
    assert.ok(columnas.tournament_id && columnas.team_id, "la clave es (tournament_id, team_id)");
  });

  it("si la cuenta falla, no se borra: la direccion segura sigue puesta", () => {
    const codigo = read(RUTA);
    assert.match(codigo, /if \(!contenido\) \{/, "el null tiene que cortar el borrado");
    assert.match(codigo, /status: 503/, "el corte tiene que contestar 503, no 200");
  });
});
