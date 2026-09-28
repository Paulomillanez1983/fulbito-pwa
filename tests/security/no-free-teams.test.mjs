import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/**
 * TODOS LOS EQUIPOS SON EQUIPO PRO. NO HAY EQUIPOS GRATIS.
 *
 * Esta es la regla central del modelo: la oferta (profes, escuelas, clubes, federaciones, canchas)
 * crea torneos y ligas gratis, y la demanda (los equipos) paga. Si un equipo puede existir o competir
 * sin pagar, la regla no se cumple y el unico ingreso del negocio se pierde por ese agujero.
 *
 * Habia DOS agujeros, no uno:
 *
 *  1. El alta: `POST /api/teams` insertaba el equipo sin cobrar y lo inscribia en el torneo con
 *     `status: "approved"`. Era el unico camino por el que un equipo gratuito podia existir.
 *
 *  2. La inscripcion: `POST /api/tournament-teams` inscribia un equipo ya existente sin mirar ningun
 *     pago. Cerrar solo el alta no alcanzaba: un equipo con el Equipo Pro VENCIDO seguia pudiendo
 *     competir, porque la inscripcion es el momento en que recibe el valor.
 *
 * El camino pago no se toca y no hay que construirlo: ya existe. Al confirmarse el pago, el borrador
 * `kind: "team"` crea el equipo (`materializeDraftTarget`) y `mercadopago_post_approval_team_enrollment`
 * lo inscribe. Lo que habia que hacer era dejar de esquivarlo.
 */
const apiTeams = read("app/api/teams/route.ts");
const apiTournamentTeams = read("app/api/tournament-teams/route.ts");
const arenaActions = read("components/arena-actions.tsx");
const arenaExperience = read("components/arena-experience.tsx");
const fulfillment = read("lib/payment-fulfillment.ts");

describe("Ningun equipo es gratis: el alta es la compra", () => {
  it("la API de equipos no crea equipos: no hay insert sin pago", () => {
    assert.doesNotMatch(
      apiTeams,
      /\.from\("teams"\)\s*\n?\s*\.insert\(/,
      "POST /api/teams volvio a insertar un equipo sin cobrar: es el camino gratis que hay que cerrar"
    );
  });

  it("la API de equipos responde que hace falta Equipo Pro, en vez de crear", () => {
    assert.match(apiTeams, /team_pro_required/, "no avisa que el equipo requiere Equipo Pro");
    assert.match(apiTeams, /status: 402/, "no devuelve un estado de pago requerido");
  });

  it("no queda ninguna inscripcion gratis en el alta de equipos", () => {
    assert.doesNotMatch(
      apiTeams,
      /from\("tournament_teams"\)\s*\n?\s*\.upsert\(/,
      "el alta de equipos volvio a inscribir en el torneo sin comprobar el pago"
    );
  });

  it("los dos formularios de alta llevan al pago en vez de crear el equipo", () => {
    for (const [nombre, fuente] of [
      ["arena-actions", arenaActions],
      ["arena-experience", arenaExperience]
    ]) {
      assert.doesNotMatch(
        fuente,
        /fetch\("\/api\/teams"/,
        `${nombre} volvio a llamar al alta gratuita de equipos`
      );
      /* El evento lleva el plan Y el nombre ya escrito: al equipo se le pide el nombre una sola vez,
         y el formulario de pago lo recibe cargado en vez de hacerlo escribir de nuevo. */
      assert.match(
        fuente,
        /"fulbito:open-payment-plan"[\s\S]{0,140}?planCode: "team_pro"/,
        `${nombre} no lleva al pago de Equipo Pro cuando alguien quiere crear un equipo`
      );
      assert.match(
        fuente,
        /planCode: "team_pro",\s*teamName[\s:,\}]/,
        `${nombre} no arrastra el nombre del equipo al pago: el usuario tendria que escribirlo dos veces`
      );
    }
  });

  it("el camino pago sigue creando el equipo: no se cerro lo unico que cobra", () => {
    assert.match(
      fulfillment,
      /draft\.kind === "team"/,
      "el pago de Equipo Pro ya no materializa el equipo: sin esto no hay forma de tener equipo"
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
      /plan_code"?,?\s*\)?\s*\n?\s*\.eq\("plan_code", "team_pro"\)|\.eq\("plan_code", "team_pro"\)/,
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
