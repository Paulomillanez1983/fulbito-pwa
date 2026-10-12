import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migraciones = join(root, "supabase", "migrations");

/*
  P0.5 · LAS ACTAS Y EL CUERPO TECNICO NO SON PUBLICOS (11/10/2026)

  Tres politicas de lectura quedaron `for select using (true)` SIN clausula `to` (o sea, para todos los
  roles, incluido `anon`):

      team staff is public                  -> public.team_staff
      public can read result submissions    -> public.match_result_submissions
      public can read confirmations         -> public.result_confirmations

  Con la clave publica que viaja en el navegador, sin tener cuenta se podia leer quien dirige cada
  equipo -con su `profile_id`, que es la persona detras de la cuenta- y las actas de los partidos con
  su campo `note`, que es texto libre escrito por la gente.

  Lo que se vigila: que las tres queden acotadas a quien tiene sesion, que el cambio sea atomico (sin
  eliminar la politica, para no dejar la tabla sin lectura ni un instante) y que ninguna llame a una
  funcion que un rol sin sesion no pueda ejecutar (la leccion de P0.3, que costo un 42501 real).
*/

describe("P0.5 · actas y cuerpo tecnico dejan de ser publicos", () => {
  const archivo = readdirSync(migraciones).find((nombre) =>
    nombre.includes("actas_y_cuerpo_tecnico_dejan_de_ser_publicos")
  );
  assert.ok(archivo, "tiene que existir la migracion que acota las tres politicas");

  const sql = readFileSync(join(migraciones, archivo), "utf8").replace(/\r\n/g, "\n");
  const cierre = sql.indexOf("*/");
  const reversion = sql.indexOf("/*", cierre + 2);
  const ejecutable = sql.slice(cierre + 2, reversion === -1 ? undefined : reversion);

  it("acota las tres politicas a quien tiene sesion", () => {
    assert.match(ejecutable, /alter policy "team staff is public"\s*\n\s*on public\.team_staff\s*\n\s*to authenticated;/);
    assert.match(ejecutable, /alter policy "public can read result submissions"\s*\n\s*on public\.match_result_submissions\s*\n\s*to authenticated;/);
    assert.match(ejecutable, /alter policy "public can read confirmations"\s*\n\s*on public\.result_confirmations\s*\n\s*to authenticated;/);
  });

  it("el cambio es atomico: no elimina ninguna politica", () => {
    assert.doesNotMatch(ejecutable, /drop policy/, "eliminar y recrear deja la tabla sin lectura en el medio");
    assert.equal((ejecutable.match(/alter policy/g) ?? []).length, 3, "son exactamente tres cambios");
  });

  it("ninguna de las tres llama a una funcion (leccion de P0.3)", () => {
    assert.doesNotMatch(ejecutable, /app_private\./);
    assert.doesNotMatch(ejecutable, /using \(true\)/);
  });

  it("explica como revertirse y que queda abierto para P0.5b", () => {
    assert.match(sql, /REVERSION/);
    assert.match(sql, /to public;/);
    assert.match(sql, /P0\.5b/);
  });
});
