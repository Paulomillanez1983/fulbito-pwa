import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * EL RETORNO DE MERCADO PAGO NO PUEDE APROBAR UN PAGO AJENO.
 *
 * `/api/payments/mercadopago/return` es publica (un GET que vuelve del checkout) y usa el cliente
 * de servicio. Antes aprobaba la solicitud con solo mirar el estado del pago que le pasaban por
 * `collection_id`: cualquiera podia pagar el plan mas barato una vez y reusar ese mismo pago para
 * aprobar otra solicitud propia mas cara. El webhook ya validaba referencia e importe; el retorno no.
 *
 * Esta prueba fija que el retorno haga las dos validaciones antes de aprobar:
 *   1. que el pago apunte a esta solicitud (external_reference == id de la solicitud),
 *   2. que el importe pagado coincida con el de la solicitud.
 * Si falla cualquiera de las dos, la solicitud no se aprueba y queda marcada para revision.
 */
const route = read("app/api/payments/mercadopago/return/route.ts");

describe("retorno de Mercado Pago: no aprueba un pago que no es de la solicitud", () => {
  it("compara la referencia del pago con el id de la solicitud", () => {
    assert.match(route, /const paidReference = valueAsString\(payloadRecord\.external_reference\)/);
    assert.match(route, /const expectedReferences = \[existing\.id, valueAsString\(existing\.external_reference\)\]\.filter\(Boolean\)/);
    assert.match(route, /const referenceMismatch = Boolean\(collectionId\) && !\(paidReference && expectedReferences\.includes\(paidReference\)\)/);
  });

  it("compara el importe pagado con el importe de la solicitud", () => {
    assert.match(route, /function paymentPaidAmount\(payload: Record<string, unknown>\)/);
    assert.match(route, /const paidAmount = collectionId \? paymentPaidAmount\(payloadRecord\) : null/);
    assert.match(route, /const expectedAmount = Math\.round\(Number\(existing\.amount\) \|\| 0\)/);
    assert.match(route, /const amountMismatch = Boolean\(collectionId\) && paidAmount !== null && expectedAmount > 0 && paidAmount !== expectedAmount/);
  });

  it("solo aprueba si no hay desajuste de referencia ni de importe", () => {
    assert.match(route, /const paymentMismatch = referenceMismatch \|\| amountMismatch/);
    assert.match(route, /const approved = !paymentMismatch && \(status === "approved" \|\| status === "authorized" \|\| status === "active"\)/);
    assert.ok(!/const approved = status === "approved" \|\| status === "authorized"/.test(route), "la aprobacion volvio a depender solo del estado");
  });

  it("deja la solicitud marcada para revision cuando el pago no corresponde", () => {
    assert.match(route, /provider_status: paymentMismatch \? \(referenceMismatch \? "reference_mismatch" : "amount_mismatch"\) : status/);
    assert.match(route, /if \(paymentMismatch\) \{/);
    assert.match(route, /No se acredito/);
  });

  it("la suscripcion (preapproval) no queda atrapada por la validacion de pago unico", () => {
    assert.match(route, /Boolean\(collectionId\) && !\(paidReference/);
    assert.match(route, /const subscriptionReturn = !collectionId && Boolean\(subscriptionIdToFetch\)/);
  });
});
