import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/**
 * NO SE PUEDE EMPEZAR A PAGAR PARA ENTRAR A UN TORNEO SIN LUGAR.
 *
 * ---------------------------------------------------------------------------
 * EL DEFECTO QUE ESTA PRUEBA CUSTODIA
 * ---------------------------------------------------------------------------
 *
 * Hasta hoy se podia PAGAR por entrar a una copa llena y descubrir despues que no se juega. En el camino
 * pago la inscripcion ocurre DESPUES de aprobar el pago (`lib/payment-fulfillment.ts:440-460`) y ahi el
 * trigger de la base corta la inscripcion, NO se crea el beneficio y se relanza (`:735-738`): el equipo
 * pago, no tiene Equipo Pro y no juega. La plata no vuelve.
 *
 * La unica forma de que eso no pase es CORTAR EL COBRO ANTES: si el torneo no tiene lugar, no se puede ni
 * empezar a pagar. Y como el cupo decide plata, el criterio tiene que estar en UN SOLO lugar para que las
 * tres piezas -la ruta que cobra, la ruta que inscribe y la pantalla- no puedan discrepar.
 *
 * ---------------------------------------------------------------------------
 * LO QUE SE EXIGE
 * ---------------------------------------------------------------------------
 *
 *   1. UNA fuente de verdad del cupo, en `lib/lugar-en-el-torneo.ts`, con los estados que ocupan lugar
 *      (`approved` y `pending`; `pending` esta pagando AHORA y tiene que reservar su lugar).
 *   2. La ruta que CREA LA PREFERENCIA (`app/api/payments/mercadopago/preference/route.ts:131-136`) corta
 *      ANTES de crear la solicitud de pago, y solo cuando el pago apunta a ENTRAR a un torneo (los otros
 *      caminos -cancha, torneo propio, equipo suelto- no se tocan).
 *   3. La ruta de INSCRIPCION (`app/api/tournament-teams/route.ts:184-185` y `:197-198`) devuelve el mismo
 *      codigo y mensaje ANTES de intentar el insert, en vez de depender del texto del trigger.
 *   4. La pantalla dice "el torneo esta completo" reusando la rama de error que ya existia
 *      (`components/invitacion/wizard-de-aceptacion.tsx:1139-1147`).
 *   5. EL CRITERIO NO SE DUPLICA: el literal de estados que ocupan lugar vive UNICAMENTE en el lib.
 */

const fuente = leer("lib/lugar-en-el-torneo.ts");
const preferencia = leer("app/api/payments/mercadopago/preference/route.ts");
const inscripcion = leer("app/api/tournament-teams/route.ts");
const wizard = leer("components/invitacion/wizard-de-aceptacion.tsx");
const pantalla = leer("components/arena-experience.tsx");

describe("el cupo de la copa: una sola fuente de verdad", () => {
  it("la fuente de verdad declara el cupo, los ocupados y si hay lugar", () => {
    assert.match(
      fuente,
      /export const ESTADOS_QUE_OCUPAN_LUGAR = \["approved", "pending"\]/,
      "no esta declarado que estados OCUPAN lugar: `pending` tiene que reservar, o dos equipos pagan el ultimo lugar"
    );
    assert.match(fuente, /export async function lugarEnElTorneo\(/, "no hay una funcion que lea el lugar de la copa");
    assert.match(fuente, /export function lugarSegunInscripciones\(/, "no hay una funcion pura reutilizable por la pantalla");
    assert.match(fuente, /cupo: number;/, "el lugar no devuelve el cupo");
    assert.match(fuente, /ocupados: number;/, "el lugar no devuelve los ocupados");
    assert.match(fuente, /hayLugar: boolean;/, "el lugar no dice si hay lugar");
    assert.match(fuente, /from\("tournaments"\)[\s\S]{0,80}select\("max_teams"\)/, "la fuente no lee el cupo de `tournaments.max_teams`");
  });

  it("el codigo y el mensaje de 'copa completa' salen del mismo lugar para las tres piezas", () => {
    assert.match(
      fuente,
      /export const CODIGO_TORNEO_COMPLETO = "torneo_completo"/,
      "no hay un codigo unico de 'copa completa'"
    );
    assert.match(fuente, /export const MENSAJE_TORNEO_COMPLETO =/, "no hay un mensaje unico de 'copa completa'");
    /* La ruta que cobra, la que inscribe y el wizard importan de la fuente unica: nadie escribe su copia. */
    assert.match(
      preferencia,
      /import \{[^}]*lugarEnElTorneo[^}]*\} from "@\/lib\/lugar-en-el-torneo"/,
      "la ruta que cobra no usa la fuente unica del cupo"
    );
    assert.match(
      inscripcion,
      /import \{[^}]*lugarEnElTorneo[^}]*\} from "@\/lib\/lugar-en-el-torneo"/,
      "la ruta que inscribe no usa la fuente unica del cupo"
    );
    assert.match(
      wizard,
      /import \{[^}]*MENSAJE_TORNEO_COMPLETO[^}]*\} from "@\/lib\/lugar-en-el-torneo"/,
      "el wizard no usa el mensaje unico: la pantalla podria decir algo distinto que el servidor"
    );
    assert.match(
      pantalla,
      /lugarSegunInscripciones/,
      "la pantalla no calcula el lugar con el MISMO criterio que el servidor"
    );
  });

  it("el criterio no se reescribe fuera del lib", () => {
    /*
     * Se busca el literal del array. Si alguien vuelve a escribir "approved y pending" en una ruta o en la
     * pantalla, el dia que cambie el criterio -por ejemplo, dejar de contar `pending`- quedaria desincronizado
     * sin que nada lo delate.
     */
    for (const [nombre, texto] of [
      ["la ruta que cobra", preferencia],
      ["la ruta que inscribe", inscripcion],
      ["el wizard", wizard],
      ["la pantalla", pantalla]
    ]) {
      assert.doesNotMatch(
        texto,
        /"approved"\s*,\s*"pending"/,
        `${nombre} reescribio el criterio del cupo en vez de usar la fuente unica`
      );
    }
  });
});

describe("la ruta que cobra: sin lugar no se crea la preferencia", () => {
  it("corta ANTES de crear la solicitud de pago", () => {
    const guardia = preferencia.indexOf("lugarEnElTorneo(supabase, torneoDelPago)");
    const crea = preferencia.indexOf(".insert(");
    assert.ok(guardia > -1, "la ruta que cobra no consulta el lugar de la copa");
    assert.ok(crea > -1, "no se encontro donde la ruta crea la solicitud de pago");
    assert.ok(
      guardia < crea,
      "el guardia de cupo corrio DESPUES de crear la solicitud: la preferencia ya se creo y el cobro puede empezar"
    );
    assert.match(
      preferencia,
      /code: CODIGO_TORNEO_COMPLETO/,
      "la ruta no devuelve el codigo de producto 'torneo_completo'"
    );
    assert.match(
      preferencia,
      /error: MENSAJE_TORNEO_COMPLETO/,
      "la ruta no devuelve el mensaje de producto: volveria el volcado tecnico del trigger"
    );
  });

  it("solo aplica cuando el pago apunta a ENTRAR a un torneo", () => {
    /*
     * El guardia NO puede tocar los otros caminos de pago (cancha, torneo propio, equipo suelto, sponsor,
     * profesor). Por eso el plan y el destino se miran primero, y la copa se busca en las DOS llaves del
     * metadata que usa la aprobacion post-pago.
     */
    assert.match(
      preferencia,
      /if \(planCode !== "team_pro" \|\| targetType !== "team"\) return null;/,
      "el guardia no se limita a los pagos de Equipo Pro para un equipo: podria tocar otros caminos"
    );
    assert.match(
      preferencia,
      /mercadopago_post_approval_team_enrollment/,
      "el guardia no mira la copa del pago cuando el equipo ya existe"
    );
    assert.match(
      preferencia,
      /mercadopago_fulfillment_draft/,
      "el guardia no mira la copa del pago cuando el equipo se crea dentro del checkout"
    );
  });
});

describe("la ruta que inscribe: mismo codigo y mensaje, ANTES del insert", () => {
  it("no depende del texto del trigger", () => {
    const revisa = inscripcion.indexOf("respuestaSiLaCopaEstaLlena");
    const upsert = inscripcion.indexOf(".upsert(");
    const rpc = inscripcion.indexOf('.rpc("accept_tournament_team_invite"');
    assert.ok(revisa > -1, "la ruta que inscribe no revisa el cupo");
    assert.ok(upsert > -1, "no se encontro el alta directa de la inscripcion");
    assert.ok(rpc > -1, "no se encontro la aceptacion del RPC de invitacion");
    /* Las dos vias de inscripcion (invitacion y alta directa) tienen que revisar el cupo antes de escribir. */
    const revisiones = inscripcion.match(/respuestaSiLaCopaEstaLlena\(supabase, resolvedTournamentId\)/g) ?? [];
    assert.equal(revisiones.length, 2, "las DOS vias de inscripcion tienen que revisar el cupo antes de escribir");
    assert.ok(
      inscripcion.lastIndexOf("respuestaSiLaCopaEstaLlena") < upsert,
      "el guardia de cupo corrio DESPUES del alta: la inscripcion ya se intento y disparo el trigger"
    );
    assert.ok(
      inscripcion.indexOf("respuestaSiLaCopaEstaLlena") < rpc,
      "el guardia de cupo corrio DESPUES de aceptar la invitacion: el RPC ya escribio la inscripcion"
    );
    assert.match(inscripcion, /code: CODIGO_TORNEO_COMPLETO/, "la ruta no devuelve el mismo codigo que la de pago");
    assert.match(inscripcion, /error: MENSAJE_TORNEO_COMPLETO/, "la ruta no devuelve el mismo mensaje que la de pago");
  });
});

describe("la pantalla: el wizard sabe decir 'el torneo esta completo'", () => {
  it("reusa la rama de error que ya existia, sin rediseñar la pantalla", () => {
    assert.match(wizard, /torneoCompleto\?: boolean;/, "el wizard no tiene el estado de copa completa");
    assert.match(wizard, /if \(problema \|\| copaLlena \|\| !invitacion\)/, "el estado no entra por la rama de aviso que ya existia");
    assert.match(wizard, /El torneo está completo/, "el carril de copa completa no dice que el torneo esta completo");
    assert.match(wizard, /invitacion-wizard__panel/, "el cartel no reusa el panel de la rama de error");
    assert.match(wizard, /MENSAJE_TORNEO_COMPLETO/, "el cartel no usa el mensaje unico del servidor");
  });

  it("se prende tambien si la ruta contesta torneo_completo", () => {
    assert.match(
      wizard,
      /json\.code === CODIGO_TORNEO_COMPLETO[\s\S]{0,40}setCopaCompleta\(true\)/,
      "si la copa se llena mientras se mira, el wizard no muestra el mismo cartel"
    );
  });

  it("la pantalla grande le pasa el dato al wizard con el criterio compartido", () => {
    assert.match(pantalla, /torneoCompleto=\{copaLlena\}/, "la pantalla no le pasa el estado de copa completa al wizard");
    assert.match(
      pantalla,
      /lugarSegunInscripciones\(\s*torneo\.max_teams,/,
      "la pantalla calcula el cupo con un criterio propio en vez de la fuente unica"
    );
  });
});
