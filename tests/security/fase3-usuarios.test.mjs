import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

const pagina = leer("app/admin/usuarios/page.tsx");
const callback = leer("app/auth/callback/route.ts");
const proxy = leer("proxy.ts");
const nav = leer("components/admin-shell-nav.tsx");
const migracion = "supabase/migrations/20261221090000_last_seen_y_actividad.sql";

describe("Fase 3 · ver a los usuarios", () => {
  it("la pantalla exige administrador y lee con la clave de servicio del lado servidor", () => {
    assert.match(pagina, /if \(!hasAllowedAdminAccess\(roles, user\.email\)\)/);
    assert.match(pagina, /createSupabaseServiceClient\(\)/);
    assert.ok(!pagina.includes('"use client"'), "la pantalla no puede ser cliente: usa service_role");
  });

  it("lista las cuentas de Auth paginando y cruzando last_sign_in_at con perfiles", () => {
    assert.match(pagina, /admin\.auth\.admin\.listUsers\(\{ page: pagina, perPage: 100 \}\)/);
    assert.match(pagina, /last_sign_in_at/);
    assert.match(pagina, /from\("profiles"\)\.select\("id,display_name,last_seen_at"\)/);
  });

  it("ya no cuenta usuarios con aceptaciones legales", () => {
    assert.ok(!pagina.includes("legal_acceptances"), "volvio a contar con legal_acceptances");
  });

  it("la migracion crea last_seen_at y una RPC que solo corre para authenticated", () => {
    assert.ok(existsSync(join(root, migracion)));
    const sql = leer(migracion);
    assert.match(sql, /alter table public\.profiles add column if not exists last_seen_at timestamptz;/);
    assert.match(sql, /create or replace function public\.registrar_mi_actividad\(\)/);
    assert.match(sql, /security definer/);
    assert.match(sql, /set search_path = public, pg_temp/);
    assert.match(sql, /revoke all on function public\.registrar_mi_actividad\(\) from public;/);
    assert.match(sql, /revoke all on function public\.registrar_mi_actividad\(\) from anon;/);
    assert.match(sql, /grant execute on function public\.registrar_mi_actividad\(\) to authenticated;/);
    assert.match(sql, /where id = auth\.uid\(\)/);
  });

  it("el login marca el ingreso y el proxy lo renueva una vez por dia", () => {
    assert.match(callback, /await supabase\.rpc\("registrar_mi_actividad"\)/);
    assert.match(proxy, /request\.cookies\.get\("fa-act"\)/);
    assert.match(proxy, /await supabase\.rpc\("registrar_mi_actividad"\)/);
  });

  it("la barra del panel tiene la seccion Usuarios", () => {
    assert.match(nav, /\{ href: "\/admin\/usuarios", label: "Usuarios" \}/);
  });
});
