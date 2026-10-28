import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

const RUTA = leer("app/api/tournaments/[tournamentId]/route.ts");
const ZONA = leer("components/torneo/zona-delicada-del-torneo.tsx");
const MIGRACION = leer("supabase/migrations/20261028140000_borrar_torneo_de_verdad.sql");

/*
  BORRAR UN TORNEO TIENE QUE BORRARLO (28/10/2026).

  ===========================================================================
  LO QUE PASABA
  ===========================================================================
  El endpoint validaba todo —sesión, que quien pide organice el torneo, que no haya equipos ni partidos—
  y después hacía `.delete().eq("id", id)` sin mirar cuántas filas borró.

  `tournaments` tiene RLS activo y **no tenía ninguna política de DELETE**. Con RLS activo y sin
  política, Postgres no borra nada y **no devuelve error**. Resultado: la API respondía
  `{deleted: true}`, la pantalla escribía "El torneo se elimino." y el torneo seguía ahí.

  No era un problema de permisos de un usuario: no se podía borrar ningún torneo, nunca, para nadie.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. El endpoint comprueba que borró (`.select("id")` devuelve las filas afectadas).
  2. Si no borró nada, responde 409 con un mensaje claro: no un 200 mentiroso.
  3. Existe la política de DELETE y es solo para quien organiza o un admin — **no** para el dueño de la
     cancha, que sí puede editarlo pero no debería poder borrar el torneo de otro.
  4. La pantalla solo anuncia el borrado después de `response.ok`.
 */

describe("el endpoint comprueba que borró", () => {
  it("pide las filas afectadas después de borrar", () => {
    assert.match(
      RUTA,
      /\.from\("tournaments"\)\s*\n\s*\.delete\(\)\s*\n\s*\.eq\("id", tournamentId\)\s*\n\s*\.select\("id"\)/,
      "volvió a borrar sin comprobar cuántas filas se fueron"
    );
  });

  it("si no borró nada, lo dice con 409 en vez de festejar", () => {
    assert.match(RUTA, /if \(!borrados\?\.length\)/);
    assert.match(RUTA, /falta el permiso de borrado/);
    assert.match(RUTA, /\{ status: 409 \}/);
  });

  it("no devuelve `deleted: true` antes de saber si borró", () => {
    /* Se busca la RESPUESTA, no la palabra: el comentario del arreglo menciona `deleted: true` y también
       matchearía. */
    const borrado = RUTA.indexOf('.select("id")');
    const respuesta = RUTA.indexOf("return NextResponse.json({ deleted: true");
    assert.ok(borrado > 0, "no pide las filas afectadas");
    assert.ok(respuesta > borrado, "la respuesta de éxito quedó antes de la comprobación");
  });
});

describe("la política de borrado es la que faltaba", () => {
  it("existe, es de DELETE y para usuarios con sesión", () => {
    assert.match(MIGRACION, /create policy "el organizador borra su torneo"/);
    assert.match(MIGRACION, /for delete/);
    assert.match(MIGRACION, /to authenticated/);
  });

  it("deja borrar al organizador y al admin", () => {
    assert.match(MIGRACION, /app_private\.has_role\('admin'\)/);
    assert.match(MIGRACION, /t\.organizer_id = auth\.uid\(\)/);
  });

  it("no le da el borrado al dueño de la cancha", () => {
    /* `can_manage_tournament` incluye al dueño de la sede. Sirve para editar; para borrar es demasiado:
       prestar la cancha no puede costar el torneo. Se mira el `using`, no el archivo entero, porque el
       comentario de la migración lo nombra para explicar justamente por qué NO se usa. */
    assert.doesNotMatch(MIGRACION, /using \(\s*app_private\.can_manage_tournament/);
  });
});

describe("la pantalla no anuncia un borrado que no ocurrió", () => {
  it("primero mira la respuesta, después escribe el mensaje", () => {
    const control = ZONA.indexOf("if (!response.ok) throw");
    const mensaje = ZONA.indexOf("El torneo se elimino.");
    assert.ok(control > 0, "no valida la respuesta del servidor");
    assert.ok(mensaje > control, "anuncia el borrado antes de saber si salió bien");
  });

  it("muestra el error del servidor, no un texto genérico", () => {
    assert.match(ZONA, /payload\.error \|\|/);
  });
});
