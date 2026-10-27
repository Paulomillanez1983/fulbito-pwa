import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/* Lo que se fija es el CODIGO, no lo que el codigo cuenta de si mismo: los comentarios de la ruta
   nombran `paid_tournament_pro` y `pending_payment` para explicar el defecto que se arreglo. */
const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const ruta = sinComentarios(leer("app/api/tournaments/route.ts"));
const entradaCategoria = leer("lib/team-category-input.ts");
const bonus = leer("lib/tournament-bonus.ts");
const paginaClub = leer("app/club/page.tsx");
const listaDelClub = leer("components/club-tournaments.tsx");
const migracionEsMiClub = leer("supabase/migrations/20260929170000_club_gestiona_sus_equipos.sql");

/**
 * EL CLUB CREA SUS TORNEOS GRATIS.
 *
 * LA REGLA DEL DUEÑO: "Los clubes si pueden crear torneos gratis". El ingreso no viene del club que
 * organiza, viene del EQUIPO que juega (`team_pro`). Hasta hoy un torneo de club nacia como
 * `paid_tournament_pro` con `commercial_status = 'pending_payment'`, y su panel lo mostraba como
 * "Pago pendiente" por un cobro que nunca correspondio.
 *
 * Lo que fijan estas pruebas es que ese cobro salga del camino del club, y -lo que se rompe sin que
 * nadie lo note- que los OTROS caminos comerciales sigan existiendo igual: la cancha PRO, el profesor
 * PRO, el administrador, el torneo de una persona y el de una federacion o una liga.
 */

const TIPOS_CLUB = ["institucion", "escuela", "club"];

describe("el torneo de un club no queda pendiente de pago", () => {
  it("la ruta reconoce la ficha de club con la MISMA lista que el resto de la app", () => {
    /* Una sola idea de que es un club: `TIPOS_CON_EQUIPOS`, que usan tambien el panel del club y la
       funcion `app_private.es_mi_club` de la base. Un club no es una lista nueva en la ruta. */
    assert.match(
      entradaCategoria,
      /* `profesor` entra en esta lista desde el 25/10/2026 (commit `63b1264`): un profe dirige su equipo
         y tambien crea torneos gratis. Lo que la prueba cuida sigue igual: que sea UNA sola lista, la
         misma que usan el panel del club y `app_private.es_mi_club`, y no una copia nueva en la ruta. */
      /export const TIPOS_CON_EQUIPOS = \["institucion", "escuela", "club", "profesor"\];/,
      "la lista de fichas que agrupan equipos cambio"
    );
    assert.match(ruta, /import \{ TIPOS_CON_EQUIPOS \} from "@\/lib\/team-category-input";/);
    assert.match(ruta, /TIPOS_CON_EQUIPOS\.includes\(String\(ficha\.kind\)\)/);
    /* Y la ficha tiene que ser de quien crea el torneo: no se le cree al navegador. */
    assert.match(ruta, /if \(!ficha \|\| ficha\.owner_id !== userId\) return false;/);
  });

  it("el club pasa a `club_included`, no a `paid_tournament_pro`", () => {
    assert.match(ruta, /commercialMode = "club_included";/);
    /* Y solo pisa el modo "pago": si ya habia cancha/profesor/admin, ese modo se respeta. */
    assert.match(
      ruta,
      /if \(organizationId && commercialMode === "paid_tournament_pro" && await esUnClubDeLaCuenta\(supabase, auth\.user\.id, organizationId\)\) \{/
    );
  });

  it("el insert NO lo deja en `pending_payment`", () => {
    /*
     * Esta es la linea que decide el defecto: con el origen del club, el estado es `active` -no
     * `pending_payment`-, y la respuesta NO pide pago. Si alguien vuelve a atar el estado a la palabra
     * "pago", esto falla.
     */
    /*
     * LA FORMA CAMBIO EL 26/10/2026 Y EL FONDO ES MAS ESTRICTO, NO MENOS. Antes se exigia la terna
     * "si es pago -> pending_payment": eso dejaba la puerta abierta a que CUALQUIER origen no reconocido
     * naciera impago, y por ahi entraban un usuario comun, una federacion y una liga. Ahora el estado es
     * active sin condicion: no existe origen capaz de producir pending_payment ni requiresPayment true.
     */
    assert.match(ruta, /commercial_status: "active",/);
    assert.match(ruta, /requiresPayment: false,/);
    assert.doesNotMatch(ruta, /pending_payment/, "ningun origen puede volver a marcar una copa como impaga");
    assert.match(ruta, /includedByClub: commercialMode === "club_included",/);
  });

  it("el panel del club deja de decir 'Pago pendiente'", () => {
    /* El cartel sale de `commercial_status`. Con el torneo `active`, no se dibuja. */
    assert.match(paginaClub, /pagoPendiente: fila\.commercial_status === "pending_payment"/);
    assert.match(
      listaDelClub,
      /\{torneo\.pagoPendiente \? <span className="club-torneos-pago">Pago pendiente<\/span> : null\}/
    );
  });

  it("el hub reconoce el origen del club como beneficio, no como un torneo sin pagar", () => {
    /* Sin esto, el mismo torneo que el panel del club da por gratis apareceria en el hub pidiendo pago. */
    assert.match(bonus, /export const ORIGENES_BONIFICADOS = new Set\(\[[^\]]*"club_included"[^\]]*\]\);/);
  });
});

describe("los otros caminos de cobro siguen existiendo", () => {
  it("cancha PRO, profesor PRO y administrador quedan intactos", () => {
    for (const aguja of [
      'commercialMode = "professor_pro_included";',
      "const institucionConPlan = await hasActiveProfessorPro(supabase, auth.user.id, organizationId);",
      'commercialMode = "admin_grant";',
      "esAdministradorPrincipal(supabase, auth.user.id, auth.user.email)",
      'commercialMode === "venue_pro_included"',
      "hasActiveVenuePro(supabase, auth.user.id, venueId)",
      'commercialMode === "venue_pro_included" ? venueId : null',
      '...(commercialMode === "professor_pro_included" ? { commercial_source_professor_id: professorId } : {})'
    ]) {
      assert.ok(ruta.includes(aguja), `la ruta perdio un camino de cobro: ${aguja}`);
    }
  });

  it("una federacion o una liga NO se tratan como club", () => {
    /* Organizan competencia, pero su torneo sigue el camino comercial de siempre. */
    for (const otro of ["federacion", "liga", "profesor"]) {
      assert.ok(!TIPOS_CLUB.includes(otro), `${otro} no puede contar como club`);
    }
    /* La comprobacion de club es exactamente la de las tres fichas que agrupan equipos. */
    assert.match(migracionEsMiClub, /kind in \('institucion', 'escuela', 'club'\)/);
  });

  it("el torneo de una persona sin institucion sigue igual", () => {
    /* `organizationId` nulo no entra a ninguna rama institucional: el insert de siempre. */
    assert.match(ruta, /const organizationId = String\(body\.organizationId \|\| ""\)\.trim\(\) \|\| null;/);
    assert.match(ruta, /if \(campos\.organization_id\) Object\.assign\(payload, institucionDelTorneo\);/);
  });
});

describe("la base lo permite: el enum y la puerta de entrada", () => {
  const archivos = readdirSync(join(root, "supabase", "migrations"))
    .filter((nombre) => nombre.endsWith(".sql"))
    .sort();

  const archivoEnum = archivos.find((nombre) =>
    leer(join("supabase", "migrations", nombre)).includes("add value if not exists 'club_included'")
  );
  const archivoPolitica = archivos.find((nombre) =>
    leer(join("supabase", "migrations", nombre)).includes('create policy "club owners can create club tournaments"')
  );

  it("el valor del enum se agrega con `add value if not exists` (idempotente)", () => {
    assert.ok(archivoEnum, "falta la migracion que agrega 'club_included' al enum");
    assert.match(
      leer(join("supabase", "migrations", archivoEnum)),
      /alter type public\.tournament_commercial_origin add value if not exists 'club_included';/
    );
  });

  it("el valor se agrega en una migracion ANTERIOR a la que lo usa", () => {
    /* Postgres no acepta un valor de enum dentro de la misma transaccion que lo crea: van en dos
       archivos, y el del valor primero. Es la misma convencion que `professor_pro_included`. */
    assert.ok(archivoPolitica, "falta la politica que deja al club crear su torneo");
    assert.ok(
      archivoEnum < archivoPolitica,
      "el valor del enum se agrega despues de la migracion que lo usa"
    );
  });

  it("hay una politica de INSERT acotada al club, y es aditiva", () => {
    const sql = leer(join("supabase", "migrations", archivoPolitica));
    /* Idempotente: la segunda corrida no puede fallar por una politica que ya existe. */
    assert.match(sql, /drop policy if exists "club owners can create club tournaments" on public\.tournaments;/);
    assert.match(sql, /on public\.tournaments for insert/);
    assert.match(sql, /organizer_id = \(select auth\.uid\(\)\)/);
    assert.match(sql, /organization_id is not null/);
    assert.match(sql, /commercial_origin = 'club_included'/);
    assert.match(sql, /commercial_status = 'active'/);
    /* Acotada con la MISMA funcion que el codigo: solo la ficha propia y solo si es un club. */
    assert.match(sql, /app_private\.es_mi_club\(organization_id\)/);
  });
});
