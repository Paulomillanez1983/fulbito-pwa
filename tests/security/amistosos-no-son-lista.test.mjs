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
  P0.3 · LOS AMISTOSOS NO PUEDEN SER UNA LISTA PUBLICA (11/10/2026)

  El defecto: `public can read friendly matches` era `for select using (true)` SIN clausula `to`, o sea
  para todos los roles. Con la clave publica que viaja en el navegador, cualquiera podia listar la
  tabla entera y quedarse con cada `invite_code` -que abre el amistoso-, y los codigos reales son
  cortos y legibles (`bn15-mv1k8gxn-zc2f`), no cadenas largas imposibles de adivinar.

  LA LECCION QUE ESTAS PRUEBAS DEJAN FIJADA, y salio de un error real en la base:

      ERROR: 42501: permission denied for function owns_team

  Una politica que se evalua para `anon` NO puede llamar funciones que `anon` no tiene permiso de
  ejecutar: no devuelve falso, falla la consulta entera y el usuario se queda sin lista. Por eso la
  lectura publica se escribe SIN funciones (`status = 'open'`) y las condiciones con ayudantes viven en
  una politica aparte, `to authenticated`.
*/

describe("P0.3 · los amistosos no son una lista publica", () => {
  const primera = leerMigracion("amistosos_dejan_de_ser_lista_publica");
  const correccion = leerMigracion("amistosos_publicos_sin_depender_de_funciones");

  it("saca la lectura publica: la politica vieja se elimina y no queda ningun `using (true)`", () => {
    assert.match(primera.ejecutable, /drop policy if exists "public can read friendly matches"/);
    assert.doesNotMatch(primera.ejecutable, /using \(true\)/);
  });

  it("la politica que evalua el rol anonimo no llama a ninguna funcion", () => {
    assert.match(correccion.ejecutable, /create policy "los amistosos abiertos son publicos"/);
    assert.match(correccion.ejecutable, /using \(status = 'open'\)/);
    const publica = correccion.ejecutable.slice(
      correccion.ejecutable.indexOf('create policy "los amistosos abiertos son publicos"'),
      correccion.ejecutable.indexOf('create policy "cada equipo ve sus amistosos"')
    );
    assert.doesNotMatch(
      publica,
      /app_private\./,
      "si esta politica llama a app_private.*, el rol anonimo recibe 42501 en vez de una lista"
    );
    assert.doesNotMatch(publica, /to authenticated/, "esta politica es para todos los roles");
  });

  it("las condiciones con ayudantes viven en una politica aparte, para el rol autenticado", () => {
    assert.match(correccion.ejecutable, /create policy "cada equipo ve sus amistosos"/);
    assert.match(correccion.ejecutable, /to authenticated/);
    assert.match(correccion.ejecutable, /created_by = \(select auth\.uid\(\)\)/);
    assert.match(correccion.ejecutable, /app_private\.owns_team\(home_team_id\)/);
    assert.match(correccion.ejecutable, /app_private\.has_role\('admin'\)/);
  });

  it("deja la funcion que resuelve el amistoso por su codigo, habilitada sin sesion", () => {
    assert.match(primera.ejecutable, /create or replace function public\.resolver_amistoso_por_codigo\(codigo text\)/);
    assert.match(primera.ejecutable, /security definer/);
    assert.match(primera.ejecutable, /set search_path = public, pg_temp/);
    assert.match(primera.ejecutable, /where invite_code = codigo/);
    assert.match(primera.ejecutable, /grant execute on function public\.resolver_amistoso_por_codigo\(text\) to anon, authenticated/);
  });

  it("las dos migraciones explican como revertirse", () => {
    assert.match(primera.sql, /REVERSION/);
    assert.match(correccion.sql, /REVERSION/);
  });
});

describe("P0.3 · la app pide el amistoso por la funcion", () => {
  const fuente = readFileSync(join(root, "lib", "arena-data.ts"), "utf8").replace(/\r\n/g, "\n");

  it("el camino del enlace usa la funcion y no filtra la tabla por codigo", () => {
    assert.match(fuente, /supabase\.rpc\("resolver_amistoso_por_codigo", \{ codigo: normalizedFriendlyCode \}\)/);
    assert.doesNotMatch(
      fuente,
      /supabase\.from\("friendly_matches"\)\.select\("\*"\)\.eq\("invite_code"/,
      "no puede quedar una lectura de la tabla por codigo: era el camino que permitia listarlos"
    );
  });
});
