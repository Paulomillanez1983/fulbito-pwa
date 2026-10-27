import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

/**
 * NADIE PAGA EL ULTIMO LUGAR DOS VECES: LA PLAZA SE RESERVA AL EMPEZAR A PAGAR.
 *
 * ---------------------------------------------------------------------------
 * EL DEFECTO QUE ESTA PRUEBA CUSTODIA
 * ---------------------------------------------------------------------------
 *
 * El dueno lo dijo con estas palabras: "un torneo de 8 equipos... solamente van a poder jugar los 8 primeros
 * que se inscriban y paguen". El guardia del paso anterior NO alcanzaba: es una FOTO del cupo. Entre que se lee
 * y que Mercado Pago aprueba el pago pasa TODO el tiempo que la persona tarda en pagar. Dos equipos podian
 * pasar el guardia a la vez, pagar los dos, y al segundo la base le cortaba la inscripcion DESPUES de aprobado
 * el pago (`lib/payment-fulfillment.ts:440-460` y el relanza de `:735-738`): pago, no tiene Equipo Pro y no
 * juega, y la plata no vuelve.
 *
 * Lo unico que cierra la carrera es RESERVAR la plaza mientras se paga. Y como el cupo decide plata, la
 * decision tiene que tomarla LA BASE en una sola operacion atomica: el upsert en `tournament_teams` con
 * `status: "pending"`, que ocupa lugar en el trigger `app_private.validar_cupo_de_la_copa` (migracion
 * `20261016150000_cupos_reales_y_herencia_pro_del_jugador.sql`).
 *
 * ---------------------------------------------------------------------------
 * LO QUE SE EXIGE (y donde)
 * ---------------------------------------------------------------------------
 *
 *   1. La ruta que cobra (`app/api/payments/mercadopago/preference/route.ts:232-256`) reserva la plaza con un
 *      upsert sobre la clave real `tournament_id,team_id` y `status: "pending"`, SOLO cuando el pago es de
 *      inscripcion y el equipo ya existe (`torneoDelPago && targetId`).
 *   2. El rechazo por cupo (trigger con `errcode = 'P0001'`, en `error.code` o `error.message`) devuelve el
 *      MISMO 409 de producto: `CODIGO_TORNEO_COMPLETO` / `MENSAJE_TORNEO_COMPLETO` (route.ts:250-252).
 *   3. La reserva va DESPUES del chequeo de "ya tenes un pago pendiente" y ANTES de crear la preferencia de
 *      cobro: nadie viaja a Mercado Pago sin su plaza tomada.
 *   4. Si el cobro no llega a existir -falla la preferencia-, la reserva se LIBERA a `withdrawn`
 *      (route.ts:318-331): una plaza de un pago que nunca paso no puede bloquear el lugar.
 *   5. La aprobacion CONSUME la reserva, no crea otra: el upsert de `status: "approved"` va sobre la MISMA
 *      clave (`lib/payment-fulfillment.ts:452-465`), sin `insert` suelto que deje una segunda fila.
 *
 * NOTA DE ORDEN, para que no sorprenda a quien lea el diff: la reserva corre DESPUES del `insert` de
 * `payment_requests` y no antes. No es un descuido: la politica de INSERT de `payment_requests` -la que protege
 * la via de transferencia- termina en `and not app_private.la_copa_del_pago_esta_llena(metadata)`, y esa funcion
 * cuenta `approved` + `pending` del torneo. Reservando PRIMERO el ultimo lugar, la cuenta llega justo al cupo y
 * la politica rechazaria el propio `payment_requests`: el equipo que gano el ultimo lugar no podria pagar nunca.
 * Reservando DESPUES, el insert todavia no ve la reserva, y la operacion que decide la carrera sigue siendo el
 * trigger del upsert. El motivo completo esta escrito en `preference/route.ts:207-219`.
 */

const preferencia = leer("app/api/payments/mercadopago/preference/route.ts");
const fulfillment = leer("lib/payment-fulfillment.ts");

describe("la plaza se reserva al empezar a pagar", () => {
  it("reserva en `tournament_teams` con status pending sobre la clave real", () => {
    assert.match(
      preferencia,
      /\.from\("tournament_teams"\)\s*\.upsert\(\s*\{ tournament_id: torneoDelPago, team_id: targetId, status: "pending" \},\s*\{ onConflict: "tournament_id,team_id" \}\s*\)/,
      "la ruta que cobra no reserva la plaza: dos equipos podrian pagar el ultimo lugar a la vez"
    );
  });

  it("solo reserva cuando el pago es de inscripcion y el equipo ya existe", () => {
    assert.match(
      preferencia,
      /if \(torneoDelPago && targetId\) \{/,
      "la reserva no esta acotada a la inscripcion de un equipo existente: podria tocar cancha, torneo propio, equipo suelto, sponsor o profesor"
    );
    assert.match(
      preferencia,
      /const torneoDelPago = torneoDeInscripcion\(planCode, targetType, metadata\);/,
      "no se reconoce el pago de inscripcion antes de reservar"
    );
  });

  it("el rechazo por cupo lo decide la base y vuelve como el 409 de producto", () => {
    assert.match(preferencia, /function esCupoLleno/, "no hay una deteccion del rechazo por cupo del trigger");
    assert.match(preferencia, /error\.code === "P0001"/, "no se reconoce el errcode P0001 del trigger de la copa");
    assert.match(
      preferencia,
      /error: MENSAJE_TORNEO_COMPLETO/,
      "el rechazo por cupo no devuelve el mensaje de producto: volveria el volcado tecnico del trigger"
    );
    assert.match(
      preferencia,
      /code: CODIGO_TORNEO_COMPLETO/,
      "el rechazo por cupo no devuelve el codigo de producto 'torneo_completo'"
    );
    assert.match(preferencia, /\{ status: 409 \}/, "el rechazo por cupo no corta con 409");
  });

  it("reserva despues del chequeo de pago pendiente y ANTES de cobrar", () => {
    const chequeo = preferencia.indexOf("Ya tenes un pago pendiente");
    const reserva = preferencia.search(/\.from\("tournament_teams"\)\s*\.upsert\(/);
    const cobro = preferencia.indexOf("await createMercadoPagoPreference(");
    assert.ok(chequeo > -1, "no se encontro el chequeo de 'ya tenes un pago pendiente'");
    assert.ok(reserva > -1, "no se encontro la reserva de la plaza");
    assert.ok(cobro > -1, "no se encontro la creacion de la preferencia de cobro");
    assert.ok(
      chequeo < reserva,
      "la reserva corrio ANTES del chequeo de pago pendiente: esa ruta podria cortar y dejar una reserva huerfana"
    );
    assert.ok(reserva < cobro, "se viaja a Mercado Pago sin la plaza reservada: la carrera sigue abierta");
  });

  it("libera la reserva si la preferencia no se pudo crear", () => {
    const falla = preferencia.indexOf("mercadoPagoFriendlyError(error)");
    const libera = preferencia.indexOf('status: "withdrawn"');
    assert.ok(falla > -1, "no se encontro el manejo del fallo de la preferencia");
    assert.ok(libera > -1, "no se libera la reserva cuando el cobro no llega a existir");
    assert.ok(
      libera > falla,
      "el unico `withdrawn` de la ruta tiene que estar en el catch de la preferencia, no en otro lado"
    );
    assert.match(
      preferencia,
      /\.eq\("status", "pending"\)/,
      "la liberacion no se acota a una reserva `pending`: podria pisar una plaza aprobada"
    );
  });
});

describe("la aprobacion consume la reserva, no crea otra", () => {
  it("pasa a approved la fila que ya existe, con el mismo onConflict", () => {
    assert.match(
      fulfillment,
      /\.from\("tournament_teams"\)\s*\.upsert\(\s*\{ tournament_id: tournamentId, team_id: payment\.target_id, status: "approved" \},\s*\{ onConflict: "tournament_id,team_id" \}\s*\)/,
      "la aprobacion no escribe sobre la misma clave: dejaria la reserva `pending` y una segunda fila `approved`"
    );
  });

  it("no deja una segunda fila: la inscripcion nunca es un insert suelto", () => {
    assert.doesNotMatch(
      fulfillment,
      /\.from\("tournament_teams"\)\s*\.insert\(/,
      "hay un alta directa de inscripcion: podria duplicar la fila de una reserva existente"
    );
  });
});
