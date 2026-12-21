import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

const migracion = "supabase/migrations/20261221150000_eventos_del_embudo.sql";

describe("Fase 4c · eventos del embudo", () => {
  it("la migracion crea app_events con RLS y sin politicas (solo service_role lee)", () => {
    assert.ok(existsSync(join(root, migracion)), "falta la migracion de app_events");
    const sql = leer(migracion);
    assert.match(sql, /create table if not exists public\.app_events/i);
    assert.match(sql, /alter table public\.app_events enable row level security/i);
    assert.doesNotMatch(sql, /create policy/i, "app_events no lleva politicas: la lee solo el service_role");
  });

  it("registrar_evento es security definer con search_path fijo y toma auth.uid()", () => {
    const sql = leer(migracion);
    assert.match(sql, /function public\.registrar_evento\(p_evento text, p_props jsonb default '\{\}'::jsonb\)/i);
    assert.match(sql, /security definer/i);
    assert.match(sql, /set search_path = public, pg_temp/i);
    assert.match(sql, /auth\.uid\(\)/);
    assert.match(sql, /revoke all on function public\.registrar_evento\(text, jsonb\) from public/i);
    assert.match(sql, /grant execute on function public\.registrar_evento\(text, jsonb\) to anon, authenticated/i);
  });

  it("sin sesion solo se admite login_error", () => {
    const sql = leer(migracion);
    assert.match(sql, /if auth\.uid\(\) is null and v_evento <> 'login_error' then\s+return;/);
  });

  it("el cliente registra sin poder romper la pantalla", () => {
    const eventos = leer("lib/eventos.ts");
    assert.match(eventos, /export async function registrarEvento/);
    assert.match(eventos, /try \{[\s\S]*?supabase\.rpc\("registrar_evento", \{ p_evento: evento, p_props: props \}\)[\s\S]*?\} catch \{/);
  });

  it("el alta registra paywall_seen y team_created_free; el login registra ok y error", () => {
    const pasos = leer("components/equipo/alta-de-equipo-pasos.tsx");
    assert.match(pasos, /registrarEvento\("paywall_seen"\)/);
    assert.match(pasos, /registrarEvento\("team_created_free"\)/);
    const callback = leer("app/auth/callback/route.ts");
    assert.match(callback, /p_evento: "login_ok"/);
    assert.match(callback, /p_evento: "login_error"/);
  });

  it("la pantalla de usuarios lee app_events y muestra el embudo", () => {
    const pagina = leer("app/admin/usuarios/page.tsx");
    assert.match(pagina, /from\("app_events"\)/);
    assert.match(pagina, /ENTRADAS_DEL_EMBUDO/);
    assert.match(pagina, /Embudo/);
  });
});
