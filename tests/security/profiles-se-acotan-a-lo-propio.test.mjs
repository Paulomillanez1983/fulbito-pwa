import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migraciones = join(root, "supabase", "migrations");

/*
  P0.2b · PROFILES SE ACOTA A LO PROPIO (11/10/2026)

  P0.2 saco la lectura anonima (el agujero grande), pero dejo `using (true)` para el rol autenticado: con
  una cuenta cualquiera todavia se podia listar la tabla entera de personas. Esta migracion cierra eso
  con tres terminos -yo, el panel, la gente de mi club- y un ayudante nuevo.

  Lo que se vigila:
    1. que la condicion sea exactamente esos tres terminos;
    2. que el ayudante nuevo sea `security definer`, con `search_path` fijo y habilitado SOLO para
       `authenticated` (la leccion de P0.3: una politica que un rol evalua no puede llamar funciones que
       ese rol no puede ejecutar);
    3. que la politica siga siendo `to authenticated`;
    4. que el ayudante se apoye en `es_mi_club`, que ya existia, y no invente una relacion nueva.
*/

describe("P0.2b · profiles se acota a lo propio", () => {
  const archivo = readdirSync(migraciones).find((nombre) => nombre.includes("profiles_se_acotan_a_lo_propio"));
  assert.ok(archivo, "tiene que existir la migracion que acota profiles a lo propio");

  const sql = readFileSync(join(migraciones, archivo), "utf8").replace(/\r\n/g, "\n");
  const cierre = sql.indexOf("*/");
  const reversion = sql.indexOf("/*", cierre + 2);
  const ejecutable = sql.slice(cierre + 2, reversion === -1 ? undefined : reversion);

  it("la condicion queda en tres terminos: yo, el panel, la gente de mi club", () => {
    assert.match(ejecutable, /alter policy "profiles are public arena cards"/);
    assert.match(ejecutable, /on public\.profiles/);
    assert.match(ejecutable, /to authenticated/);
    assert.match(ejecutable, /id = \(select auth\.uid\(\)\)/);
    assert.match(ejecutable, /app_private\.has_role\('admin'\)/);
    assert.match(ejecutable, /app_private\.persona_de_mi_club\(id\)/);
    assert.doesNotMatch(ejecutable, /using \(true\)/, "no puede quedar la lectura abierta para el rol autenticado");
  });

  it("el ayudante nuevo es seguro: definer, search_path fijo y solo para authenticated", () => {
    assert.match(ejecutable, /create or replace function app_private\.persona_de_mi_club\(persona uuid\)/);
    assert.match(ejecutable, /security definer/);
    assert.match(ejecutable, /set search_path = ''/);
    assert.match(ejecutable, /revoke all on function app_private\.persona_de_mi_club\(uuid\) from public/);
    assert.match(ejecutable, /revoke all on function app_private\.persona_de_mi_club\(uuid\) from anon/);
    assert.match(ejecutable, /grant execute on function app_private\.persona_de_mi_club\(uuid\) to authenticated/);
  });

  it("se apoya en es_mi_club y en la relacion que ya existia (equipo -> club)", () => {
    assert.match(ejecutable, /app_private\.es_mi_club\(t\.organization_id\)/);
    assert.match(ejecutable, /t\.owner_id = persona/);
    assert.doesNotMatch(ejecutable, /team_staff/, "el cuerpo tecnico se lee de su propia tabla: no hace falta aca");
  });

  it("explica como revertirse", () => {
    assert.match(sql, /REVERSION/);
    assert.match(sql, /to authenticated using \(true\)/);
    assert.match(sql, /drop function if exists app_private\.persona_de_mi_club\(uuid\)/);
  });
});
