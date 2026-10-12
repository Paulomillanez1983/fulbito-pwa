import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  P0.3 · LOS AMISTOSOS NO PUEDEN SER UNA LISTA PUBLICA (11/10/2026)

  El defecto: `public can read friendly matches` era `for select using (true)` SIN clausula `to`, o sea
  para todos los roles. Con la clave publica que viaja en el navegador, cualquiera podia listar la
  tabla entera y quedarse con cada `invite_code` -que abre el amistoso-, y los codigos reales son
  cortos y legibles (`bn15-mv1k8gxn-zc2f`), no cadenas largas imposibles de adivinar.

  Lo que se vigila:
    1. que la politica vieja se elimine y la nueva exija ser parte del amistoso (o que este abierto);
    2. que exista la funcion que resuelve por codigo, `security definer` y con `search_path` fijo,
       habilitada para quien no tiene sesion (es el camino del enlace `/f/<codigo>`);
    3. que el codigo de la app use esa funcion y no filtre la tabla.
*/

describe("P0.3 · los amistosos no son una lista publica", () => {
  const archivo = readdirSync(join(root, "supabase", "migrations")).find((nombre) =>
    nombre.includes("amistosos_dejan_de_ser_lista_publica")
  );
  assert.ok(archivo, "tiene que existir la migracion que saca la lectura publica de los amistosos");

  const sql = readFileSync(join(root, "supabase", "migrations", archivo), "utf8").replace(/\r\n/g, "\n");
  const cierreDelEncabezado = sql.indexOf("*/");
  const aperturaDeLaReversion = sql.indexOf("/*", cierreDelEncabezado + 2);
  const ejecutable = sql.slice(
    cierreDelEncabezado + 2,
    aperturaDeLaReversion === -1 ? undefined : aperturaDeLaReversion
  );

  it("elimina la lectura publica y la reemplaza por una que exige participar", () => {
    assert.match(ejecutable, /drop policy if exists "public can read friendly matches"/);
    assert.match(ejecutable, /create policy "los amistosos abiertos son publicos y cada uno ve los suyos"/);
    assert.match(ejecutable, /status = 'open'/);
    assert.match(ejecutable, /created_by = \(select auth\.uid\(\)\)/);
    assert.match(ejecutable, /app_private\.owns_team\(home_team_id\)/);
    assert.match(ejecutable, /app_private\.has_role\('admin'\)/);
    assert.doesNotMatch(ejecutable, /using \(true\)/);
  });

  it("agrega la funcion que resuelve el amistoso por su codigo", () => {
    assert.match(ejecutable, /create or replace function public\.resolver_amistoso_por_codigo\(codigo text\)/);
    assert.match(ejecutable, /security definer/);
    assert.match(ejecutable, /set search_path = public, pg_temp/);
    assert.match(ejecutable, /where invite_code = codigo/);
    assert.match(ejecutable, /grant execute on function public\.resolver_amistoso_por_codigo\(text\) to anon, authenticated/);
  });

  it("explica como revertirla", () => {
    assert.match(sql, /REVERSION/);
    assert.match(sql, /create policy "public can read friendly matches" on public\.friendly_matches for select using \(true\)/);
  });
});

describe("P0.3 · la app pide el amistoso por la funcion", () => {
  const fuente = read("lib/arena-data.ts");

  it("el camino del enlace usa la funcion y no filtra la tabla por codigo", () => {
    assert.match(fuente, /supabase\.rpc\("resolver_amistoso_por_codigo", \{ codigo: normalizedFriendlyCode \}\)/);
    assert.doesNotMatch(
      fuente,
      /supabase\.from\("friendly_matches"\)\.select\("\*"\)\.eq\("invite_code"/,
      "no puede quedar una lectura de la tabla por codigo: era el camino que permitia listarlos"
    );
  });
});
