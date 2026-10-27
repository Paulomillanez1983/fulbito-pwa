import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

import { paymentActivationPendingForAdmin } from "../../lib/notifications/templates.ts";
import { notificationRegistry } from "../../lib/notifications/registry.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const ruta = read("app/api/admin/payment-requests/credit/route.ts");
const panel = read("components/admin-payments-panel.tsx");

describe("acreditar a mano un pago cobrado y sin entregar", () => {
  it("es una accion del administrador principal, no de cualquiera", () => {
    // Entrega un beneficio sin cobro nuevo: el permiso tiene que ser el mas alto que hay.
    assert.match(ruta, /import \{ requirePrimaryAdmin \} from "@\/lib\/admin-server"/);
    assert.match(ruta, /const \{ supabase, userId, error \} = await requirePrimaryAdmin\(\)/);
    assert.match(ruta, /if \(error \|\| !supabase\) return error;/);
  });

  it("no es una via para aprobar sin querer", () => {
    // Solo acredita lo que ya figura aprobado. Si alguien se equivoca de fila, lo peor que puede
    // pasar es entregar un beneficio que ya estaba pagado.
    assert.match(ruta, /if \(payment\.status !== "approved"\) \{/);
    assert.match(ruta, /todavia no figura como aprobado\. Aprobalo primero en la cola/);
    // Y no toca el estado: la acreditacion no aprueba ni rechaza nada.
    assert.doesNotMatch(ruta, /\.update\(\{\s*status,/);
  });

  it("entrega por el mismo camino que la aprobacion: no hay una segunda forma de dar beneficios", () => {
    // Si tuviera su propia logica de entrega, el dia que cambie la de verdad esta quedaria atras
    // y habria dos maneras distintas de otorgar lo mismo.
    assert.match(ruta, /import \{ fulfillApprovedPayment, notifyPaymentReview, paymentReviewMessage \} from "@\/lib\/payment-fulfillment"/);
    assert.match(ruta, /await fulfillApprovedPayment\(\{ existing: payment, reviewerId: userId, supabase \}\)/);
    // Y es idempotente por pago: dos clics seguidos no extienden el beneficio dos veces.
    assert.match(read("lib/payment-fulfillment.ts"), /const claimed = await claimFulfillment\((?:supabase|escritor|lector), payment\);\s*\n\s*if \(!claimed\) return payment;/);
  });

  it("saca la marca de entrega pendiente, sea de donde sea el cobro", () => {
    // Si quedara, el monitor seguiria contando plata cobrada sin beneficio entregado, que es
    // justo lo que este boton acaba de resolver.
    // La marca significa "aprobado y sin entregar", y acaba de entregarse. Vale para los dos
    // origenes: una acreditacion a mano cuya entrega fallo -ver `app/api/admin/grants/route.ts`-
    // queda en el mismo estado, y tiene que salir del contador con la misma accion.
    assert.match(ruta, /provider_status: payment\.provider_status === "approved_activation_pending"/);
    assert.match(ruta, /\? \(payment\.payment_provider === "mercadopago" \? "approved" : null\)/);
    // Y el contador del monitor mira el estado de entrega, no el proveedor: "cobrado y sin
    // entregar" no es una condicion de Mercado Pago, es una condicion del beneficio.
    assert.match(panel, /const activationPending = requests\.filter\(esActivacionPendiente\)\.length/);
  });

  it("deja registrado quien lo hizo, cuando y por que", () => {
    // La verificacion de que el cobro existe la hace la persona afuera, en el panel de Mercado
    // Pago: el sistema no puede inventarla, pero puede exigir que quede escrito quien la hizo.
    assert.match(ruta, /admin_note: note \|\| "Beneficio acreditado a mano por el administrador\."/);
    assert.match(ruta, /reviewed_by: userId/);
    assert.match(ruta, /reviewed_at: new Date\(\)\.toISOString\(\)/);
  });

  it("avisa a la persona, y si el aviso falla no se cae el beneficio", () => {
    // Pago, espero y ya tiene lo que pago: hay que decircelo, porque la unica senal que tuvo fue
    // una demora. Pero el aviso va despues de entregar y no puede deshacer la entrega.
    const despuesDeEntregar = ruta.slice(ruta.indexOf("await fulfillApprovedPayment"));
    assert.match(despuesDeEntregar, /await notifyPaymentReview\(/);
    assert.match(despuesDeEntregar, /catch \{/);
    assert.match(despuesDeEntregar, /\/\/ El beneficio ya esta entregado: que falle el aviso no puede deshacerlo\./);
    // La respuesta no depende del aviso: devuelve el pago acreditado aunque el aviso sea null.
    assert.match(despuesDeEntregar, /return NextResponse\.json\(\{\s*\n\s*request: updated as PaymentRequest,\s*\n\s*message: aviso,/);
  });
});

describe("la accion en la cola", () => {
  it("aparece solo cuando el pago esta cobrado y el beneficio no se entrego", () => {
    // Es el unico estado en el que aprobar no hace nada -el pago ya figura aprobado- y
    // reconciliar tampoco sirve, porque no hay ningun estado nuevo que preguntar.
    assert.match(panel, /\{esActivacionPendiente\(request\) \? \(/);
    assert.match(panel, /Acreditar el beneficio/);
    assert.match(panel, /onClick=\{\(\) => creditPayment\(request\)\}/);
    // Con el beneficio entregado no hay nada que reintentar: el boton no esta.
    assert.match(panel, /\) : null\}/);
  });

  it("llama a la ruta nueva y recarga la fila con lo que devuelve", () => {
    assert.match(panel, /fetch\("\/api\/admin\/payment-requests\/credit"/);
    assert.match(panel, /replaceRequest\(result\.request\)/);
    assert.match(panel, /setNotice\("Beneficio acreditado y usuario notificado\."\)/);
  });

  it("no se ve igual que aprobar o rechazar", () => {
    // No es una decision sobre un comprobante: es reparar una entrega que fallo. Si se viera
    // igual que aprobar, se confundiria con aprobar.
    const css = read("app/globals.css");
    const regla = css.match(/\.admin-review-actions \.admin-credit-button \{([^}]*)\}/);
    assert.ok(regla, "falta el estilo de la accion de acreditar");
    assert.match(regla[1], /rgba\(66, 230, 140/);
    assert.doesNotMatch(regla[1], /linear-gradient\(135deg, #ffe786/);
  });
});

describe("el aviso que manda a esta accion", () => {
  it("dice cual es la accion y lleva a donde esta", () => {
    const aviso = paymentActivationPendingForAdmin({ detail: "no se pudo otorgar", planLabel: "Equipo Pro", requesterName: "Rayo" });
    assert.match(aviso.body, /Acreditar el beneficio/, "el aviso tiene que decir que hacer");
    assert.match(aviso.body, /Verifica el cobro en Mercado Pago/);
    assert.doesNotMatch(aviso.body, /revis[aá] el panel/i);
    assert.equal(aviso.priority, "high", "es plata cobrada sin entregar: interrumpe");

    // Y el aviso lleva a la cola, que es donde vive la accion.
    assert.equal(notificationRegistry.admin_payment_activation_pending.ruta, aviso.actionUrl);
    assert.match(aviso.actionUrl, /^\/admin#pagos$/);
  });
});
