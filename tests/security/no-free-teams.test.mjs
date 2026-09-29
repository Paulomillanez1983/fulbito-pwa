import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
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
    assert.doesNotMatch(
      apiTeams,
      /account_entitlements/,
      "el alta gratuita toca los beneficios: un equipo gratis quedaria con Equipo Pro sin pagarlo"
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

  it("los dos formularios de alta crean el equipo por la API", () => {
    for (const [nombre, fuente] of [
      ["arena-actions", arenaActions],
      ["arena-experience", arenaExperience]
    ]) {
      assert.match(
        fuente,
        /fetch\("\/api\/teams"/,
        `${nombre} no crea el equipo: el alta gratuita no es alcanzable desde la pantalla`
      );
    }
  });

  it("ninguno de los dos formularios manda al pago para poder crear el equipo", () => {
    for (const [nombre, fuente] of [
      ["arena-actions", arenaActions],
      ["arena-experience", arenaExperience]
    ]) {
      const alta = fuente.match(/function create(Team|InlineTeam)\([\s\S]*?\n  \}/)?.[0] ?? "";
      assert.ok(alta, `no se pudo leer el alta de equipo en ${nombre}`);
      assert.doesNotMatch(
        alta,
        /"fulbito:open-payment-plan"/,
        `${nombre} volvio a exigir el pago para crear el equipo`
      );
    }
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
