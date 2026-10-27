import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * UN EQUIPO GRATIS EXISTE. LO QUE NO HACE ES COMPETIR NI VERSE PRO.
 *
 * Esta prueba reemplaza a la anterior, que exigia que NO existiera ningun equipo gratis. Ese
 * invariante se derogo a proposito, y el motivo esta en el modelo del negocio: la oferta (profes,
 * escuelas, clubes, federaciones, canchas) crea torneos gratis y trae equipos, y la demanda paga. Pero
 * con la pared en la PUERTA, la demanda no entraba: para que un equipo existiera habia que pagar
 * primero, y en un producto que necesita densidad —un equipo solo juega si hay rivales— eso impedia
 * justamente la densidad.
 *
 * LO QUE NO SE DEROGO, Y ES LO QUE ESTA PRUEBA AHORA PROTEGE
 *
 *  1. COMPETIR ES DE EQUIPO PRO. La inscripcion sigue exigiendo un beneficio vigente. Si esto se
 *     rompe, el unico ingreso del negocio se pierde por ese agujero.
 *
 *  2. LAS IMAGENES SON DE EQUIPO PRO. Y no es una decision comercial arbitraria: las imagenes son el
 *     COSTO real de la app —el propio codigo lo dice en el candado de Equipo Pro, "para cuidar
 *     Supabase"—. Un equipo gratis sin imagenes cuesta literalmente cero de almacenar. Si el alta
 *     gratuita empezara a escribir campos de imagen, el gratuito dejaria de ser gratis de verdad.
 *
 *  3. EL ALTA GRATUITA NO ENTREGA BENEFICIOS. No debe crear filas en `account_entitlements`: si las
 *     creara, un equipo gratis tendria Equipo Pro sin pagarlo y el punto 1 quedaria en el aire.
 *
 * El camino pago no se toco y sigue existiendo: al confirmarse el pago, el borrador `kind: "team"`
 * crea el equipo (`materializeDraftTarget`) y `mercadopago_post_approval_team_enrollment` lo inscribe.
 */
const apiTeams = read("app/api/teams/route.ts");
const apiTournamentTeams = read("app/api/tournament-teams/route.ts");
const arenaActions = read("components/arena-actions.tsx");
const arenaExperience = read("components/arena-experience.tsx");
const fulfillment = read("lib/payment-fulfillment.ts");

describe("Un equipo se crea gratis: la pared ya no esta en la puerta", () => {
  it("la API de equipos crea el equipo", () => {
    assert.match(
      apiTeams,
      /\.from\("teams"\)[\s\S]{0,60}?\.insert\(/,
      "POST /api/teams dejo de crear el equipo: volvimos a exigir pago para que un equipo exista"
    );
  });

  it("pero el alta gratuita NO carga imagenes: el escudo es de Equipo Pro", () => {
    for (const campo of ["badge_url", "badge_icon_url", "badge_card_url", "photo_url", "crest_url"]) {
      assert.doesNotMatch(
        apiTeams,
        new RegExp(campo),
        `el alta gratuita escribe ${campo}: las imagenes son el costo real de la app y son de Equipo Pro`
      );
    }
  });

  it("el alta gratuita NO entrega Equipo Pro", () => {
    /*
      ESTA PRUEBA CAMBIA DE FORMA, NO DE FONDO (25/10/2026).
      Antes prohibia la palabra `account_entitlements` en la ruta, y eso confundia dos cosas distintas:
      CREAR un beneficio y ENGanchar uno que ya existe. Desde el credito sin equipo, el admin puede
      acreditarle Equipo Pro a alguien que todavia no tiene equipo: el beneficio queda con `target_id`
      vacio y `app/api/teams/route.ts` le pone el id del primer equipo que la persona crea, para que el
      credito no habilite dos. Eso NO entrega nada gratis: solo ata un beneficio ya otorgado.
      Lo que se prohibe ahora es lo que de verdad crearia Equipo Pro sin pagarlo: insertar o hacer
      upsert de una fila nueva.
    */
    assert.doesNotMatch(
      apiTeams,
      /from\("account_entitlements"\)\s*\.\s*(insert|upsert)/,
      "el alta gratuita escribe un beneficio nuevo: un equipo gratis quedaria con Equipo Pro sin pagarlo"
    );
    assert.match(
      apiTeams,
      /from\("account_entitlements"\)[\s\S]{0,400}\.is\("target_id", null\)/,
      "el enganche perdio su condicion: solo puede atar un credito que todavia no tiene equipo"
    );
    assert.match(
      apiTeams,
      /from\("account_entitlements"\)\.update\(\{ target_id: creado\.id \}\)/,
      "el enganche tiene que escribir el equipo en el credito, no crear ni reescribir el beneficio"
    );
  });

  it("el alta gratuita NO inscribe en el torneo: competir sigue siendo de Equipo Pro", () => {
    assert.doesNotMatch(
      apiTeams,
      /from\("tournament_teams"\)/,
      "el alta gratuita volvio a inscribir en el torneo, que era el unico camino para competir sin pagar"
    );
  });

  it("la API le dice a la pantalla que para competir hace falta Equipo Pro", () => {
    assert.match(
      apiTeams,
      /competirRequierePro/,
      "el alta gratuita no avisa que la inscripcion requiere Equipo Pro: el usuario no sabe como competir"
    );
  });

  it("el alta de equipo vive en UN solo lugar y la crea por la API", () => {
    assert.match(
      arenaActions,
      /fetch\("\/api\/teams"/,
      "arena-actions no crea el equipo: el alta gratuita no es alcanzable desde la pantalla"
    );
  });

  it("el panel de amistosos NO tiene un segundo alta: deriva a la pestana Equipo", () => {
    /*
      Esto existio y se elimino. Habia un formulario en linea —nombre, sigla y barrio— con su propio
      boton, que ademas decia "Continuar con Equipo Pro" y pedia pagar antes de que el equipo existiera.
      Dos altas para lo mismo terminan desincronizadas: es lo que venia pasando.
    */
    assert.doesNotMatch(
      arenaExperience,
      /fetch\("\/api\/teams"/,
      "el panel de amistosos volvio a crear equipos por su cuenta: el alta tiene que vivir en un solo lugar"
    );
    assert.match(
      arenaExperience,
      /onCreateTeam=\{openPersonalSquad\}/,
      "el panel de amistosos no lleva a la pestana Equipo cuando al usuario le falta el equipo"
    );
  });

  it("el alta no manda al pago para poder crear el equipo", () => {
    const alta = arenaActions.match(/function createTeam\([\s\S]*?\n  \}/)?.[0] ?? "";
    assert.ok(alta, "no se pudo leer el alta de equipo en arena-actions");
    assert.doesNotMatch(
      alta,
      /"fulbito:open-payment-plan"/,
      "el alta volvio a exigir el pago para crear el equipo"
    );
  });

  it("el camino pago sigue creando el equipo: no se cerro lo unico que cobra", () => {
    assert.match(
      fulfillment,
      /draft\.kind === "team"/,
      "el pago de Equipo Pro ya no materializa el equipo"
    );
    assert.match(
      fulfillment,
      /mercadopago_post_approval_team_enrollment/,
      "el pago de Equipo Pro ya no inscribe el equipo en el torneo"
    );
  });
});

describe("Ningun equipo compite gratis: la inscripcion exige Equipo Pro vigente", () => {
  it("la API de inscripcion comprueba el beneficio antes de inscribir", () => {
    assert.match(
      apiTournamentTeams,
      /from\("account_entitlements"\)/,
      "la inscripcion no mira los beneficios: un equipo vencido podria competir gratis"
    );
    assert.match(
      apiTournamentTeams,
      /\.eq\("plan_code", "team_pro"\)/,
      "la inscripcion no exige el plan Equipo Pro"
    );
  });

  it("el vencimiento se respeta: un Equipo Pro vencido no inscribe", () => {
    assert.match(
      apiTournamentTeams,
      /expires_at/,
      "la inscripcion no mira el vencimiento del beneficio"
    );
    assert.match(
      apiTournamentTeams,
      /tieneEquipoPro/,
      "la inscripcion no decide nada con el beneficio comprobado"
    );
  });

  it("la inscripcion paga no pasa por la ruta controlada, asi que no se puede romper", () => {
    // El flujo pago inscribe desde `applyPostApprovalActions`, no desde `/api/tournament-teams`.
    assert.match(
      fulfillment,
      /from\("tournament_teams"\)/,
      "la inscripcion paga desaparecio: revisar que la ruta controlada no la haya absorbido"
    );
  });
});
