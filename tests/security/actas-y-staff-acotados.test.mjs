import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migraciones = join(root, "supabase", "migrations");

/*
  P0.5b · ACTAS Y CUERPO TECNICO ACOTADOS A LO QUE ADMINISTRO (11/10/2026)

  P0.5 saco la lectura anonima de las tres tablas, pero dejo `using (true)` para el rol autenticado: con
  una cuenta cualquiera todavia se podia leer el cuerpo tecnico de cualquier equipo -con el `profile_id`
  de cada persona- y las actas de cualquier partido, con su campo `note`.

  Lo que se vigila:
    1. los tres terminos, que salen del mapa de lecturas (`informe-p05b-dependencias.md`) y no de una
       suposicion;
    2. que `team_staff` use `puede_dirigir` y NO `owns_team`: el panel del club muestra equipos cuyo
       `owner_id` es otro, y con `owns_team` se quedaba sin cuerpo tecnico;
    3. que las tres queden con `to authenticated` (la leccion de P0.3) y sin `using (true)`;
    4. que el cambio siga siendo atomico (`alter policy`, sin eliminar politicas).
*/

describe("P0.5b · actas y cuerpo tecnico acotados a lo que administro", () => {
  const archivo = readdirSync(migraciones).find((nombre) =>
    nombre.includes("actas_y_staff_acotados_a_lo_que_administro")
  );
  assert.ok(archivo, "tiene que existir la migracion que acota las tres politicas");

  const sql = readFileSync(join(migraciones, archivo), "utf8").replace(/\r\n/g, "\n");
  const cierre = sql.indexOf("*/");
  const reversion = sql.indexOf("/*", cierre + 2);
  const ejecutable = sql.slice(cierre + 2, reversion === -1 ? undefined : reversion);

  it("el cuerpo tecnico lo ve quien dirige el equipo o su club", () => {
    assert.match(ejecutable, /alter policy "team staff is public"/);
    assert.match(ejecutable, /on public\.team_staff/);
    assert.match(ejecutable, /app_private\.puede_dirigir\(team_id\)/);
    assert.doesNotMatch(
      ejecutable.slice(ejecutable.indexOf('police "team staff is public"'), ejecutable.indexOf('police "public can read result submissions"')),
      /owns_team/,
      "con owns_team el panel del club se quedaria sin el cuerpo tecnico de las categorias de otros"
    );
  });

  it("las actas las ve quien administra el partido o el panel", () => {
    assert.match(ejecutable, /alter policy "public can read result submissions"/);
    assert.match(ejecutable, /on public\.match_result_submissions/);
    assert.match(ejecutable, /app_private\.has_role\('admin'\)/);
    assert.match(ejecutable, /app_private\.can_manage_match\(match_id\)/);
  });

  it("las confirmaciones quedan con los tres terminos de quien corresponde", () => {
    assert.match(ejecutable, /alter policy "public can read confirmations"/);
    assert.match(ejecutable, /on public\.result_confirmations/);
    assert.match(ejecutable, /profile_id = \(select auth\.uid\(\)\)/);
    assert.match(ejecutable, /app_private\.owns_team\(team_id\)/);
  });

  it("las tres quedan con sesion, sin lectura abierta y sin eliminar politicas", () => {
    assert.equal((ejecutable.match(/to authenticated/g) ?? []).length, 3);
    assert.doesNotMatch(ejecutable, /using \(true\)/);
    assert.doesNotMatch(ejecutable, /drop policy/);
  });

  it("no inventa ayudantes nuevos", () => {
    assert.doesNotMatch(ejecutable, /create or replace function/);
    assert.doesNotMatch(ejecutable, /grant execute/);
  });

  it("explica como revertirse", () => {
    assert.match(sql, /REVERSION/);
    assert.match(sql, /to authenticated using \(true\)/);
  });
});
