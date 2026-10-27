import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const rutaCategoria = leer("app/api/teams/categoria/route.ts");
const rutaAfiliacion = leer("app/api/clubes/afiliacion/route.ts");
const rutaCuerpoTecnico = leer("app/api/clubes/cuerpo-tecnico/route.ts");
const panelClub = leer("components/club-panel.tsx");
const paginaClub = leer("app/club/page.tsx");
const afiliacion = leer("components/club-affiliation.tsx");
const editorCategoria = leer("components/club-team-category-editor.tsx");
const editorCuerpo = leer("components/club-staff-editor.tsx");
const puente = leer("lib/panel-api.ts");

const migracionEquipos = leer("supabase/migrations/20260929170000_club_gestiona_sus_equipos.sql");
const migracionCuerpo = leer("supabase/migrations/20260929180000_cuerpo_tecnico.sql");

/**
 * LA INFRAESTRUCTURA OPERABLE: todo lo que hace falta para usarla, no solo para mirarla.
 *
 * POR QUE ESTE ARCHIVO EXISTE
 *
 * La entrega anterior dejo el club y la federacion FUNCIONANDO PARA MIRAR y con tres agujeros que solo
 * se ven cuando alguien la usa de verdad:
 *
 *   1) No habia NINGUNA forma de afiliar un club a una federacion desde la app. `parent_id` existia en
 *      el modelo y el panel de la federacion quedaba vacio para siempre. La pantalla estaba bien: el
 *      dato no tenia como llegar.
 *   2) No habia forma de corregir la categoria de un equipo que ya existia. Un club con categorias
 *      cargadas de antes del catalogo veia el error y no tenia con que sacarlo.
 *   3) El cuerpo tecnico no tenia ni tabla, y la pestana mostraba un texto explicando que faltaba.
 *
 * Lo que fijan estas pruebas es que los tres caminos existan, que validen en el servidor y que el
 * rechazo se pueda DISTINGUIR de un exito.
 */

describe("afiliar un club a una federacion", () => {
  it("existe la puerta y escribe `parent_id`", () => {
    assert.match(rutaAfiliacion, /update\(\{ parent_id: federacionId \}\)/);
    // Y se puede deshacer: mandar la federacion vacia.
    assert.match(rutaAfiliacion, /update\(\{ parent_id: null \}\)/);
  });

  it("solo afilia el dueno del club, y el destino tiene que ser una federacion", () => {
    assert.match(rutaAfiliacion, /if \(club\.owner_id !== user\.id\)/);
    assert.match(rutaAfiliacion, /Solo el dueno del club puede afiliarlo\./);
    /*
     * La cadena real es federacion -> liga -> club: el padre que se puede elegir depende de quien es el
     * hijo (una liga cuelga de una federacion; un club, de una liga o de una federacion).
     */
    assert.match(rutaAfiliacion, /const padresPosibles = PADRES_DE\[tipoHijo\];/);
    assert.match(rutaAfiliacion, /liga: \["federacion"\]/);
    assert.match(rutaAfiliacion, /if \(!padresPosibles\.includes\(String\(federacion\.kind\)\)\)/);
    // Un club no puede ser su propia federacion; la base tambien lo impide, pero el error se explica.
    assert.match(rutaAfiliacion, /if \(federacionId === clubId\)/);
    // Un profe no se afilia a nada: su ficha es de una persona, no de una institucion.
    assert.match(rutaAfiliacion, /if \(!padresPosibles\) \{/);
    assert.match(rutaAfiliacion, /Una ficha de profe no se afilia: solo un club, una escuela o una liga\./);
  });

  it("un rechazo de RLS no se puede confundir con un exito", () => {
    /*
     * Esta es la trampa que hay que dejar escrita: con RLS, un update que no pasa la politica NO da
     * error, afecta CERO filas. Un endpoint que mire solo `error` devolveria "listo" sin haber escrito
     * nada, y el usuario no tendria como saber que no se guardo.
     */
    assert.match(rutaAfiliacion, /\.select\("id,parent_id"\)/);
    assert.match(rutaAfiliacion, /if \(!afiliado \|\| afiliado\.length === 0\)/);
  });

  it("el selector vive en el panel del club, que es quien decide", () => {
    assert.match(panelClub, /<ClubAffiliation/);
    assert.match(afiliacion, /\/api\/clubes\/afiliacion/);
    // Y se puede deshacer desde la pantalla: desafiliar es un boton, no un pedido de soporte.
    assert.match(afiliacion, /Desafiliar/);
    assert.match(afiliacion, /afiliar\(""\)/);
  });
});

describe("corregir la categoria de un equipo que ya existe", () => {
  it("existe la ruta y usa la MISMA validacion que el alta", () => {
    assert.match(rutaCategoria, /import \{ readCategoria \} from "@\/lib\/team-category-input";/);
    assert.match(rutaCategoria, /const categoria = await readCategoria\(datos, supabase, user\.id\);/);
    /* Arma el mismo formulario que recibe el alta: si validara por su cuenta, las dos puertas
       terminarian aceptando cosas distintas. */
    assert.match(rutaCategoria, /datos\.set\("organizationId", organizationId\)/);
  });

  it("un equipo de amigos no puede tener categoria suelta", () => {
    /* Si se aceptara, un equipo suelto apareceria en los cruces de una federacion a la que no pertenece. */
    assert.match(rutaCategoria, /Un equipo de amigos no tiene categoria: elegi de que club es\./);
  });

  it("un rechazo de RLS no se puede confundir con un exito", () => {
    assert.match(rutaCategoria, /\.select\("id,organization_id,birth_year_from/);
    assert.match(rutaCategoria, /if \(!actualizado \|\| actualizado\.length === 0\)/);
    assert.match(rutaCategoria, /No podes cambiarle la categoria a ese equipo\./);
  });

  it("el panel puede corregirla desde la lista de equipos", () => {
    assert.match(panelClub, /<ClubTeamCategoryEditor/);
    assert.match(editorCategoria, /\/api\/teams\/categoria/);
    /* Arranca en la categoria que el equipo ya tiene: un editor que abre en blanco invita a cargar
       cualquier cosa y a pisar un dato que estaba bien. */
    assert.match(editorCategoria, /ageGroupKey: equipo\.age_group_key \?\? ""/);
  });
});

describe("el cuerpo tecnico de una categoria", () => {
  it("la tabla existe, con sus roles y sin repetir a la misma persona", () => {
    assert.match(migracionCuerpo, /create table if not exists public\.team_staff/);
    assert.match(migracionCuerpo, /references public\.teams\(id\) on delete cascade/);
    assert.match(migracionCuerpo, /role in \('coach', 'assistant', 'delegate', 'kinesiologist', 'staff'\)/);
    // La misma persona dos veces en el mismo rol del mismo equipo es una carga repetida, no un dato.
    assert.match(migracionCuerpo, /create unique index if not exists team_staff_equipo_persona_rol_idx/);
    assert.match(migracionCuerpo, /lower\(display_name\)/);
  });

  it("el nombre es obligatorio y la cuenta en la app no", () => {
    /* En un club de barrio el DT no siempre tiene cuenta; pedirle que se registre dejaria el dato vacio. */
    assert.match(migracionCuerpo, /display_name text not null/);
    assert.match(migracionCuerpo, /profile_id uuid references public\.profiles\(id\) on delete set null/);
  });

  it("puede cargarlo quien dirige ese equipo hoy", () => {
    assert.match(migracionCuerpo, /create or replace function app_private\.puede_dirigir\(equipo uuid\)/);
    assert.match(migracionCuerpo, /t\.owner_id = auth\.uid\(\)/);
    assert.match(migracionCuerpo, /app_private\.es_mi_club\(t\.organization_id\)/);
    // La politica de escritura esta acotada por esa funcion, no abierta a cualquiera con sesion.
    assert.match(migracionCuerpo, /using \(app_private\.puede_dirigir\(team_id\)\)/);
    assert.match(migracionCuerpo, /with check \(app_private\.puede_dirigir\(team_id\)\)/);
    // Y la lectura es publica, como el plantel.
    assert.match(migracionCuerpo, /create policy "team staff is public"/);
  });

  it("la ruta valida el rol, el duplicado y el rechazo de RLS", () => {
    assert.match(rutaCuerpoTecnico, /const ROLES_VALIDOS = \["coach", "assistant", "delegate", "kinesiologist", "staff"\];/);
    assert.match(rutaCuerpoTecnico, /if \(!ROLES_VALIDOS\.includes\(role\)\)/);
    assert.match(rutaCuerpoTecnico, /if \(error\.code === CLAVE_REPETIDA\)/);
    assert.match(rutaCuerpoTecnico, /if \(!borrado \|\| borrado\.length === 0\)/);
    // Autoriza el dueno del equipo o el del club, y lo explica en castellano.
    assert.match(rutaCuerpoTecnico, /Solo el dueno del equipo o del club puede cargar su cuerpo tecnico\./);
  });

  it("se carga por categoria desde el panel", () => {
    assert.match(panelClub, /<ClubStaffEditor/);
    assert.match(editorCuerpo, /\/api\/clubes\/cuerpo-tecnico/);
    assert.match(editorCuerpo, /\{ key: "coach", label: "DT" \}/);
    // Y la pantalla trae el cuerpo tecnico cargado, no solo la lista de equipos.
    assert.match(paginaClub, /from\("team_staff"\)/);
  });
});

describe("el club puede gestionar los equipos que son suyos", () => {
  it("la base lo permite, sin quitarle nada al dueno del equipo", () => {
    /*
     * Hasta esta fecha, `teams` solo dejaba actualizar al DUENO DEL EQUIPO: un club no podia corregir
     * una categoria que hubiera cargado otra persona. Es aditivo: en Postgres las politicas permisivas
     * se suman con OR, asi que la del dueno del equipo sigue valiendo igual.
     */
    assert.match(migracionEquipos, /create policy "club owners can manage their teams"/);
    assert.match(migracionEquipos, /on public\.teams for update/);
    // El `with check` es lo que impide usar el update para mudar un equipo a un club ajeno.
    assert.match(migracionEquipos, /with check \(organization_id is not null and app_private\.es_mi_club\(organization_id\)\)/);
    // Y sigue sin haber DELETE: nadie borra un equipo.
    assert.ok(!migracionEquipos.toLowerCase().includes("for delete"), "el club no puede borrar equipos");
  });

  it("la migracion es aditiva y usa la funcion sin recursion", () => {
    const sinComentarios = migracionEquipos
      .split("\n")
      .filter((linea) => !linea.trim().startsWith("--"))
      .join("\n")
      .toLowerCase();
    for (const prohibido of ["drop table", "drop policy", "delete from", "update public", "truncate", "alter column", "rename "]) {
      assert.ok(!sinComentarios.includes(prohibido), `la migracion contiene "${prohibido.trim()}"`);
    }
    assert.match(migracionEquipos, /create or replace function app_private\.es_mi_club\(club uuid\)/);
    assert.match(migracionEquipos, /security definer/);
    assert.match(migracionEquipos, /set search_path = ''/);
    // Las dos funciones privadas nuevas se cierran al publico, como el resto de `app_private`.
    for (const archivo of [migracionEquipos, migracionCuerpo]) {
      assert.match(archivo, /revoke all on function app_private\.\w+\(uuid\) from anon;/);
      assert.match(archivo, /grant execute on function app_private\.\w+\(uuid\) to authenticated;/);
    }
  });
});

describe("el puente entre las pantallas y las rutas", () => {
  it("los tres formularios mandan por el mismo lado y no inventan el resultado", () => {
    assert.match(puente, /await fetch\(url, \{ method: "POST", body: cuerpo \}\)/);
    /* Si la API contesta con error, se levanta: sin esto, un rechazo se veria como "listo". */
    assert.match(puente, /if \(!respuesta\.ok\)/);
    for (const componente of [afiliacion, editorCategoria, editorCuerpo]) {
      assert.ok(componente.includes('from "@/lib/panel-api"'), "un componente no usa el puente comun");
      assert.match(componente, /window\.location\.reload\(\)/);
    }
  });
});
