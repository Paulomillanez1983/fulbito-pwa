import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migraciones = join(root, "supabase", "migrations");

function leerMigracion(aguja) {
  const archivo = readdirSync(migraciones).find((nombre) => nombre.includes(aguja));
  assert.ok(archivo, `tiene que existir la migracion ${aguja}`);
  const sql = readFileSync(join(migraciones, archivo), "utf8").replace(/\r\n/g, "\n");
  const cierre = sql.indexOf("*/");
  const reversion = sql.indexOf("/*", cierre + 2);
  return { sql, ejecutable: sql.slice(cierre + 2, reversion === -1 ? undefined : reversion) };
}

/*
  P0.4 · LOS BENEFICIOS NO SON PUBLICOS (11/10/2026)

  `account_entitlements` dice quien paga y hasta cuando (Equipo Pro, Torneo Pro, Cancha Destacada,
  Profesor Pro, Tienda Pro), con el pago que lo origino. Su politica de lectura tenia un termino que
  dejaba ver TODAS las filas de Equipo Pro a cualquiera, y ademas no tenia clausula `to`, asi que
  alcanzaba al rol anonimo.

  Lo que se vigila:
    1. que la politica quede SOLO para `authenticated` (el rol anonimo no lee nada de esta tabla);
    2. que el termino abierto de Equipo Pro se haya ido y en su lugar este el dueno del equipo;
    3. que se conserve el acceso del dueno de la fila y del administrador, que es lo que usan las
       pantallas y los paneles.
*/

describe("P0.4 · los beneficios no son publicos", () => {
  const { sql, ejecutable } = leerMigracion("beneficios_dejan_de_ser_publicos");

  it("la lectura queda solo para quien tiene sesion", () => {
    assert.match(ejecutable, /alter policy "owners and admins can read entitlements"/);
    assert.match(ejecutable, /on public\.account_entitlements/);
    assert.match(ejecutable, /to authenticated/);
  });

  it("desaparece la clausula que dejaba ver el Equipo Pro de cualquiera", () => {
    assert.doesNotMatch(
      ejecutable,
      /plan_code = 'team_pro'::billing_plan_code and target_type = 'team'/,
      "era el termino que exponia quien paga: no puede volver"
    );
  });

  it("el beneficio de un equipo lo ve quien maneja ese equipo", () => {
    assert.match(ejecutable, /owner_id = \(select auth\.uid\(\)\)/);
    assert.match(ejecutable, /app_private\.has_role\('admin'\)/);
    assert.match(ejecutable, /target_type = 'team' and \(select app_private\.owns_team\(target_id\)\)/);
  });

  it("no deja la funcion suelta para un rol que no puede ejecutarla (leccion de P0.3)", () => {
    /* La politica que evalua `anon` no puede llamar `owns_team`: el rol anonimo no tiene permiso y la
       consulta entera falla con 42501 -paso de verdad en P0.3-. Por eso va con `to authenticated`. */
    const hardening = readFileSync(
      join(migraciones, "20260618213030_harden_app_private_function_grants.sql"),
      "utf8"
    );
    assert.match(
      hardening,
      /grant execute on function app_private\.owns_team\(uuid\) to authenticated;/,
      "owns_team esta habilitada solo para authenticated: no puede usarse en una politica abierta"
    );
  });

  it("explica como revertirla", () => {
    assert.match(sql, /REVERSION/);
    assert.match(sql, /to public/);
  });
});
