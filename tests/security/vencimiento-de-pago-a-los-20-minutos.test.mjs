import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8");

/**
 * EL PAGO VENCE A LOS 20 MINUTOS, PERO EL RELOJ NO CANCELA: PREGUNTA.
 *
 * ---------------------------------------------------------------------------
 * POR QUE 20 MINUTOS Y POR QUE SIGUE SIENDO SEGURO
 * ---------------------------------------------------------------------------
 *
 * El dueno pidio 20 minutos para devolver al cupo la plaza reservada mientras alguien paga
 * (`app/api/payments/mercadopago/preference/route.ts`). Se cambia EL CORTE, no el mecanismo: el cron ciego de
 * la base (`app_private.expire_mercadopago_checkout_requests`) sigue neutralizado a proposito
 * (`20260624143816_disable_blind_mercadopago_checkout_expiration.sql`), porque cancelaba mirando SOLO el dato
 * local, sin preguntarle nada al proveedor.
 *
 * Lo que hace este cron (`app/api/payments/mercadopago/reconcile-checkouts/route.ts:125-139`) es bien distinto:
 * el corte de 20 minutos solo decide A PARTIR DE CUANDO se le pregunta a Mercado Pago el estado REAL
 * (`providerPayloadFor`). Si la persona pago y el webhook no entro, la respuesta es `approved` y el pago se
 * aprueba IGUAL, aunque el reloj ya haya pasado los 20 minutos. Un pago aprobado que llega tarde se respeta; el
 * corte no juzga, dispara la pregunta.
 *
 * ---------------------------------------------------------------------------
 * LO QUE SE EXIGE (y donde)
 * ---------------------------------------------------------------------------
 *
 *   1. El corte es 20 minutos, no 45 (route.ts:139).
 *   2. La decision sigue dependiendo del estado REAL del proveedor, no del dato local (route.ts:162-184).
 *   3. Al VENCER o CANCELAR una solicitud se LIBERA la plaza: se baja a `withdrawn` la reserva `pending`
 *      (route.ts:103-113 y las llamadas de :177, :196-211 y :230).
 *   4. NUNCA se toca una fila `approved` ni un pago `approved`/`authorized`: la liberacion solo baja filas que
 *      SIGUEN en `pending`, y la rama que aprueba no libera nada.
 */

const reconcile = leer("app/api/payments/mercadopago/reconcile-checkouts/route.ts");

describe("el vencimiento del checkout es a los 20 minutos", () => {
  it("el corte es 20 minutos y ya no 45", () => {
    assert.match(
      reconcile,
      /new Date\(Date\.now\(\) - 20 \* 60 \* 1000\)/,
      "el corte ya no es de 20 minutos: una plaza reservada quedaria tomada de mas"
    );
    assert.doesNotMatch(
      reconcile,
      /45 \* 60 \* 1000/,
      "quedo el corte viejo de 45 minutos: el dueno pidio 20"
    );
  });

  it("la decision depende del estado REAL del proveedor, no del dato local", () => {
    assert.match(reconcile, /async function providerPayloadFor/, "no se consulta al proveedor antes de decidir");
    assert.match(
      reconcile,
      /payload: await getMercadoPagoPayment\(payment\.provider_payment_id\)/,
      "no se pregunta el estado real del pago a Mercado Pago"
    );
    assert.match(
      reconcile,
      /const status = valueAsString\(provider\.payload\.status\)/,
      "la decision no mira el estado que devuelve el proveedor"
    );
    assert.match(
      reconcile,
      /const providerCanApprove = !provider\.checkoutPlanOnly && approvedStatuses\.has\(status\)/,
      "la aprobacion no se deriva del estado del proveedor: un pago bueno podria caerse por el reloj"
    );
    assert.match(reconcile, /updates\.status = "approved";/, "el reloj no puede aprobar a ciegas ni dejar de aprobar");
    /* La ruta PUEDE nombrar el cron ciego en un comentario; lo que no puede es LLAMARLO. */
    assert.doesNotMatch(
      reconcile,
      /\.rpc\(\s*["'`]expire_mercadopago_checkout_requests/,
      "no se puede reactivar el cron ciego de la base que cancelaba sin preguntar"
    );
  });

  it("al vencer o cancelar, la plaza vuelve al cupo", () => {
    assert.match(reconcile, /async function liberarReservaDePlaza/, "no hay forma de liberar la plaza reservada");
    assert.match(
      reconcile,
      /\.from\("tournament_teams"\)\s*\.update\(\{ status: "withdrawn" \}\)/,
      "la liberacion no baja la reserva a `withdrawn`: el lugar quedaria bloqueado para siempre"
    );
    assert.match(reconcile, /\.eq\("status", "pending"\)/, "la liberacion no se acota a la reserva `pending`");
    const marcas = reconcile.match(/liberaLaPlaza = true/g) ?? [];
    assert.equal(
      marcas.length,
      2,
      "se tiene que liberar tanto al VENCER sin aprobacion como al RECHAZAR/CANCELAR el proveedor"
    );
    assert.match(
      reconcile,
      /if \(liberaLaPlaza\) await liberarReservaDePlaza\(supabase, updated as PaymentRequest\);/,
      "no se libera la plaza despues de marcar la solicitud como vencida/rechazada"
    );
    assert.match(
      reconcile,
      /await liberarReservaDePlaza\(supabase, row\);/,
      "el vencimiento sin identificador de proveedor no devuelve la plaza al cupo"
    );
  });

  it("nunca toca una plaza ya vendida ni un pago aprobado/autorizado", () => {
    assert.match(
      reconcile,
      /const approvedStatuses = new Set\(\["approved", "authorized", "active"\]\)/,
      "se perdio la lista de estados que aprueban"
    );
    const aprueba = reconcile.indexOf("if (providerCanApprove) {");
    const rechaza = reconcile.indexOf("} else if (providerCanReject) {");
    assert.ok(aprueba > -1 && rechaza > aprueba, "no se encontro la rama que aprueba");
    const ramaAprobada = reconcile.slice(aprueba, rechaza);
    assert.doesNotMatch(
      ramaAprobada,
      /liberaLaPlaza = true/,
      "la rama que aprueba libera la plaza: un pago bueno perderia su lugar"
    );
    const libera = reconcile.indexOf("async function liberarReservaDePlaza");
    const fin = reconcile.indexOf("export async function GET");
    const cuerpo = reconcile.slice(libera, fin);
    assert.match(
      cuerpo,
      /\.eq\("status", "pending"\);/,
      "la liberacion no esta acotada a filas `pending`: podria pisar una plaza `approved`"
    );
  });
});
