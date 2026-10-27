import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const migracion = leer("supabase/migrations/20260929200000_torneo_de_la_institucion_y_su_categoria.sql");
const rutaTorneos = leer("app/api/tournaments/route.ts");
const rutaInscripcion = leer("app/api/tournament-teams/route.ts");
const modelos = leer("lib/tournament-models.ts");
const panelClub = leer("components/club-panel.tsx");
const paginaClub = leer("app/club/page.tsx");
const panelFederacion = leer("components/federation-panel.tsx");
const formulario = leer("components/torneo-form.tsx");
const listaDelClub = leer("components/club-tournaments.tsx");

/**
 * EL TORNEO DE UNA INSTITUCION, DE UNA CATEGORIA, CON CUPO — Y PARA LOS DOS CASOS.
 *
 * El objetivo es que la misma base sirva para un grupo de amigos que arma una copa entre equipos
 * amigos Y para un club, una escuela o una federacion que organiza por categoria. La evaluacion del
 * motor encontro que lo segundo no se podia ni escribir:
 *
 *   1) El torneo era de una PERSONA: `organizer_id -> profiles` y nada mas. El club entraba solo como
 *      fuente comercial del plan, asi que sus paneles no tenian "mis torneos".
 *   2) El torneo NO SABIA DE QUE CATEGORIA ERA: cero columnas de edad, genero o banda. Un club organiza
 *      LA 2013, no "un torneo", y una federacion cruza ESA CATEGORIA entre sus clubes. El cruce por
 *      banda que ya existia no tenia donde guardarse.
 *   3) El CUPO ERA DECORATIVO: ninguna de las dos vias de inscripcion miraba `max_teams`.
 *   4) La pantalla ofrecia tamanos que la ruta rechazaba (12 y 24 de la copa con zonas).
 *
 * Y ademas: que nada de esto haya tocado el camino del grupo de amigos, que es el que hoy tiene datos.
 */

describe("el torneo es de una institucion y de una categoria", () => {
  it("la institucion que organiza queda guardada, sin destruir la copa si desaparece", () => {
    assert.match(migracion, /add column if not exists organization_id uuid references public\.professors\(id\) on delete set null/);
    /* `set null` y no `cascade`: una copa jugada es historia, no se borra porque se borre una ficha. */
    assert.ok(
      !/organization_id uuid references public\.professors\(id\) on delete cascade/.test(migracion),
      "borrar la institucion no puede borrar las copas que organizo"
    );
    assert.match(migracion, /create index if not exists tournaments_organization_id_idx/);
  });

  it("la categoria usa LAS MISMAS columnas que un equipo", () => {
    /* Si el torneo y el equipo no hablaran el mismo idioma, no se podrian comparar. */
    for (const columna of [
      "add column if not exists age_group_key text",
      "add column if not exists birth_year_from integer",
      "add column if not exists birth_year_to integer",
      "add column if not exists gender text",
      "add column if not exists discipline text",
      "add column if not exists category_label text",
      "add column if not exists allow_one_year_exception boolean not null default false"
    ]) {
      assert.ok(migracion.includes(columna), `falta la columna ${columna}`);
    }
    for (const restriccion of [
      "tournaments_categoria_banda_coherente",
      "tournaments_categoria_genero_valido",
      "tournaments_categoria_disciplina_valida",
      "tournaments_categoria_etiqueta_larga"
    ]) {
      assert.ok(migracion.includes(restriccion), `falta la restriccion ${restriccion}`);
    }
  });

  it("el modelo con nombre tambien se guarda", () => {
    /* Sin esto el panel no puede decir "Copa con zonas", que es lo que la persona eligio. */
    assert.match(migracion, /add column if not exists model_key text/);
    assert.match(rutaTorneos, /import \{ MODELOS_DE_TORNEO, tamanosValidos \} from "@\/lib\/tournament-models";/);
    assert.match(rutaTorneos, /if \(modelKey && MODELOS_DE_TORNEO\.some\(\(modelo\) => modelo\.id === modelKey\)\)/);
  });
});

describe("el cupo deja de ser decorativo", () => {
  it("se controla en la tabla, no en una ruta", () => {
    /*
     * La politica de `tournament_teams` deja insertar al dueno del equipo, asi que hay mas de una
     * puerta de entrada: un control en la ruta no veria a la que no pasa por ella.
     */
    assert.match(migracion, /create or replace function app_private\.validar_cupo_de_la_copa\(\)/);
    assert.match(migracion, /create trigger tournament_teams_cupo/);
    assert.match(migracion, /before insert on public\.tournament_teams/);
    assert.match(migracion, /if anotados >= el_cupo then/);
    // El mismo equipo volviendo a entrar (un upsert) no ocupa un lugar nuevo.
    assert.match(migracion, /and team_id <> new\.team_id/);
    assert.match(migracion, /Esta copa ya tiene sus % equipos/);
  });
});

describe("la categoria decide quien puede jugar", () => {
  it("el trigger compara la banda y no se rompe con los nulos", () => {
    assert.match(migracion, /create or replace function app_private\.validar_categoria_de_la_copa\(\)/);
    assert.match(migracion, /create trigger tournament_teams_categoria/);
    // Una copa sin categoria no valida nada (el caso del grupo de amigos).
    assert.match(migracion, /if la_copa\.id is null\s*\n\s*or \(la_copa\.birth_year_from is null and la_copa\.birth_year_to is null\) then/);
    // Un equipo sin banda no puede afirmar que juega esta categoria.
    assert.match(migracion, /Ese equipo no tiene categoria por edad/);
    // La excepcion de un ano, solo si el organizador la habilito.
    assert.match(migracion, /if not cruce_por_banda and la_copa\.allow_one_year_exception then/);
    // Y la banda SIN TECHO (los historicos) tiene que significar "sin limite", no "cero".
    assert.match(migracion, /coalesce\(la_copa\.birth_year_to, 2100\)/);
    assert.match(migracion, /coalesce\(la_copa\.birth_year_from, 1930\)/);
  });

  it("la regla completa vive en un solo lugar y el trigger es el piso", () => {
    /* El trigger mira la banda; genero y disciplina los aplica la API con `compitenEnLaMismaCategoria`. */
    assert.match(migracion, /que es donde tiene la doctrina y las pruebas de comportamiento/);
    assert.match(rutaInscripcion, /import \{ compitenEnLaMismaCategoria, seasonYear \} from "@\/lib\/categories";/);
    assert.match(rutaInscripcion, /const compite = compitenEnLaMismaCategoria\(/);
    assert.match(rutaInscripcion, /permitirExcepcionDeUnAno: torneo\.allow_one_year_exception === true/);
  });

  it("la API valida ANTES de inscribir, en las dos vias", () => {
    assert.match(rutaInscripcion, /async function motivoParaNoInscribir\(/);
    /* La via con invitacion: el RPC escribe al aceptar, asi que hay que resolver la invitacion antes. */
    assert.match(rutaInscripcion, /\.rpc\("resolve_invite_link", \{\s*\n\s*invite_code: inviteCode/);
    assert.match(rutaInscripcion, /resolvedTournamentId = String\(invitacion\.tournament_id\);/);
    const llamadas = rutaInscripcion.match(/await motivoParaNoInscribir\(supabase, resolvedTournamentId, team\)/g) ?? [];
    assert.equal(llamadas.length, 2, "las dos vias de inscripcion tienen que validar la categoria");
  });

  it("le habla al dueno del EQUIPO y no al dueno del club", () => {
    /* El texto era correcto cuando un equipo ERA un club. Ahora que los clubes existen, desinforma. */
    assert.match(rutaInscripcion, /Solo el dueno del equipo puede inscribirlo en esta copa\./);
    assert.ok(
      !rutaInscripcion.includes("Solo el dueno del club puede inscribirlo"),
      "quedo el texto viejo, que le habla al dueno equivocado"
    );
  });
});

describe("la creacion: la institucion, por la misma puerta de la categoria", () => {
  it("acepta una federacion como organizadora, ademas de club y escuela", () => {
    /* Y una liga tambien organiza: es la que corre la competencia de su zona. */
    assert.match(rutaTorneos, /const TIPOS_ORGANIZADORES = \["institucion", "escuela", "federacion", "liga", "club", "profesor"\];/);
    assert.match(rutaTorneos, /import \{ readCategoria \} from "@\/lib\/team-category-input";/);
    assert.match(rutaTorneos, /tipos: TIPOS_ORGANIZADORES/);
    /* UNA FEDERACION SI ORGANIZA, Y UN PROFE TAMBIEN DESDE EL 25/10/2026.
       El mensaje "Una ficha de profe no organiza torneos institucionales" se fue con el cambio que dejo
       al profe crear torneos gratis (commit `63b1264`): dirige su equipo y arma la copa. La lista de
       arriba incluye a los dos, y lo que queda afuera -una ficha que no organiza competencia- se explica
       con el mensaje que la ruta le pasa a `readCategoria`. */
    assert.match(
      rutaTorneos,
      /mensajeDelTipo: "Esa ficha no puede organizar torneos: elegi un club, una escuela, un profesor o una federacion\."/
    );
  });

  it("la categoria se valida con la MISMA funcion que la de un equipo", () => {
    /* Una sola idea de que es una categoria valida, en toda la app. */
    assert.match(rutaTorneos, /const categoria = await readCategoria\(datosCategoria, supabase, auth\.user\.id, \{/);
    assert.match(rutaTorneos, /if \(categoria\.error\)/);
  });

  it("si la institucion tiene su plan, el torneo viene incluido: lo decide el servidor", () => {
    /*
     * Que el modo comercial lo declare el cliente esta bien cuando el cliente es el formulario de
     * compra, pero no puede ser la fuente de verdad de si un plan esta pago.
     */
    assert.match(rutaTorneos, /if \(organizationId && commercialMode === "paid_tournament_pro"\) \{/);
    assert.match(rutaTorneos, /const institucionConPlan = await hasActiveProfessorPro\(supabase, auth\.user\.id, organizationId\);/);
    assert.match(rutaTorneos, /commercialMode = "professor_pro_included";/);
  });

  it("el torneo de amigos sigue siendo el mismo insert", () => {
    /* Las columnas nuevas entran SOLO cuando hay institucion: ni una de mas en el camino de siempre. */
    assert.match(rutaTorneos, /if \(campos\.organization_id\) Object\.assign\(payload, institucionDelTorneo\);/);
    for (const columna of ["organizer_id: auth.user.id", "slug: `", "status: \"registration\"", "max_teams: maxTeams"]) {
      assert.ok(rutaTorneos.includes(columna), `el insert perdio ${columna}`);
    }
  });
});

describe("la regla de tamanos vive en los modelos y no en una lista", () => {
  it("la ruta no tiene su propia lista de tamanos", () => {
    /*
     * El defecto concreto que se arreglo: `world_cup` aceptaba 8, 16 y 32 a mano, la pantalla ofrecia
     * 12 y 24, y los modelos los declaran. Es la prueba que lo habria atrapado.
     */
    assert.match(rutaTorneos, /return tamanosValidos\(format\)\.includes\(maxTeams\) \? maxTeams : null;/);
    assert.match(modelos, /export function tamanosValidos\(formato: TournamentFormat\): number\[\]/);
    assert.ok(
      !/const allowed = format === "world_cup"/.test(rutaTorneos),
      "volvio la lista de tamanos escrita a mano en la ruta"
    );
  });

  it("el formulario ofrece los tamanos del modelo elegido", () => {
    assert.match(formulario, /const tamanos = useMemo\(\(\) => \[\.\.\.modelo\.tamanos\], \[modelo\]\);/);
    assert.match(formulario, /import \{ MODELOS_DE_TORNEO \} from "@\/lib\/tournament-models";/);
  });
});

describe("las pantallas: el club y la federacion, con el mismo formulario", () => {
  it("el panel del club tiene su solapa de copas", () => {
    assert.match(panelClub, /\{ key: "torneos" as const, label: "Torneos" \}/);
    assert.match(panelClub, /<ClubTournaments/);
    assert.match(paginaClub, /\.eq\("organization_id", club\.id\)/);
    assert.match(paginaClub, /from\("tournaments"\)/);
  });

  it("la federacion crea la copa de la categoria que cruzo", () => {
    /* Es el cierre del circulo: el cruce por banda ya tenia la lista y no tenia donde guardarla. */
    assert.match(panelFederacion, /<TorneoForm/);
    /* La cabeza: federacion o liga, la que este mirando el panel. */
    assert.match(panelFederacion, /organizationId=\{cabeza\.id\}/);
    assert.match(panelFederacion, /ageGroupKey: entryForTeam\(elegida\.equipos\[0\], temporada\)\?\.key \?\? ""/);
    assert.match(panelFederacion, /excepcionInicial=\{excepcionDeUnAno\}/);
  });

  it("un solo formulario para las dos instituciones", () => {
    /* Dos formularios casi iguales serian dos lugares donde arreglar lo mismo. */
    const usos = [panelClub, panelFederacion].filter((archivo) => archivo.includes("<TorneoForm"));
    assert.equal(usos.length, 1, "solo la federacion monta el formulario directamente; el club lo hace por su lista");
    assert.match(listaDelClub, /<TorneoForm/);
  });

  it("nada de esto entro en la pantalla que esta contra el tope de peso", () => {
    assert.ok(statSync(join(root, "components/arena-experience.tsx")).size < 270000);
    const app = leer("components/arena-experience.tsx");
    for (const nombre of ["TorneoForm", "ClubTournaments"]) {
      assert.ok(!app.includes(nombre), `${nombre} entro en arena-experience.tsx`);
    }
  });
});

describe("la migracion es aditiva", () => {
  it("aplicarla no cambia una sola fila", () => {
    /* Las escrituras viven adentro de los triggers, que se ejecutan cuando alguien inscribe un equipo. */
    const antesDeLasFunciones = migracion.split("create or replace function")[0].toLowerCase();
    for (const prohibido of ["insert into public", "update public", "delete from", "drop table", "truncate", "alter column", "rename "]) {
      assert.ok(
        !antesDeLasFunciones.includes(prohibido),
        `la migracion escribe "${prohibido.trim()}" fuera de las funciones de validacion`
      );
    }
  });

  it("las funciones de validacion son security definer con search_path vacio", () => {
    for (const funcion of ["validar_categoria_de_la_copa", "validar_cupo_de_la_copa"]) {
      const bloque = migracion.slice(migracion.indexOf(`function app_private.${funcion}`));
      assert.match(bloque, /security definer/);
      assert.match(bloque, /set search_path = ''/);
    }
    // Y no quedan ejecutables por el publico: son de la base, no de cualquiera con sesion.
    assert.match(migracion, /revoke all on function app_private\.validar_categoria_de_la_copa\(\) from public;/);
    assert.match(migracion, /revoke all on function app_private\.validar_cupo_de_la_copa\(\) from public;/);
  });
});
