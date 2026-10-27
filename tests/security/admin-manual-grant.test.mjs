import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  esAcreditacionAMano,
  esMesAcreditable,
  mensajeDeAcreditacion,
  metadataDeAcreditacion,
  mesesAcreditables,
  motivoMinimoDeAcreditacion,
  motivoValido,
  planParaTipo,
  textoDeMeses,
  tiposAcreditables,
  tituloDeAcreditacion
} from "../../lib/admin-grant.ts";
import { mergePaymentPlans, paymentPlans } from "../../lib/payments.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const ruta = read("app/api/admin/grants/route.ts");
const modulo = read("lib/admin-grant.ts");
const panel = read("components/admin-payments-panel.tsx");
const pantalla = read("components/admin-manual-grant.tsx");
const credito = read("app/api/admin/payment-requests/credit/route.ts");
const shell = read("app/admin/admin-shell.css");
const globals = read("app/globals.css");

/** El cuerpo de una regla de CSS, para poder afirmar sobre lo que declara. */
function cuerpo(fuente, selector) {
  const escapado = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const encontrado = fuente.match(new RegExp(`${escapado} \\{([^}]*)\\}`));
  assert.ok(encontrado, `falta la regla ${selector}`);
  return encontrado[1];
}

describe("que se puede acreditar, y con que plan", () => {
  it("el plan sale del catalogo, buscado por el tipo de objetivo", () => {
    // La pantalla no manda el plan: manda sobre que se acredita. Es la unica forma de que el
    // catalogo siga siendo la autoridad sobre que se vende y que no.
    assert.equal(planParaTipo("team")?.code, "team_pro");
    assert.equal(planParaTipo("tournament")?.code, "tournament_pro");
    assert.equal(planParaTipo("sponsor")?.code, "sponsor");
    assert.equal(planParaTipo("venue")?.code, "featured_venue");
    assert.equal(planParaTipo("professor")?.code, "professor_pro");
  });

  it("hay un plan por cada tipo acreditable, y ninguno de mas", () => {
    const tipos = tiposAcreditables();
    assert.equal(tipos.length, paymentPlans.length, "cada plan tiene su tipo y cada tipo su plan");
    for (const plan of paymentPlans) {
      assert.ok(tipos.includes(plan.targetType), `el tipo ${plan.targetType} falta en la lista`);
    }
  });

  it("Tienda PRO no se puede acreditar, y lo decide el catalogo", () => {
    // Tienda PRO se saco del catalogo a proposito, con el motivo escrito al lado (ver
    // `paymentPlans`). La acreditacion a mano no puede ser la puerta por la que vuelva a entrar:
    // como no hay plan para ese tipo, el tipo queda inhabilitado, sin ninguna lista aparte.
    assert.equal(planParaTipo("store"), null);
    assert.equal(tiposAcreditables().includes("store"), false);
    assert.equal(paymentPlans.some((plan) => plan.code === "store_pro"), false);
    // Y no hay ninguna mencion suelta en la ruta ni en la pantalla: nada que se pueda reencender
    // sin pasar por el catalogo.
    assert.doesNotMatch(ruta, /store_pro/);
    assert.doesNotMatch(pantalla, /store_pro/);
  });

  it("la ruta no acepta un plan que venga en el cuerpo del pedido", () => {
    assert.match(ruta, /const plan = planParaTipo\(tipo\);/);
    assert.match(ruta, /if \(!plan\) \{/);
    assert.doesNotMatch(ruta, /body\.planCode/);
  });
});

describe("la persona y el objetivo", () => {
  it("el objetivo tiene que ser de la persona elegida", () => {
    // Es la misma comprobacion que hace el cobro antes de entregar. Sin esto quedaria un beneficio
    // colgado sobre algo ajeno: nadie lo puede usar y la ficha cuenta algo que no paso.
    /* El credito sin equipo (21/10/2026) metio un ternario antes de la consulta: si no hay objetivo y el
       tipo es `team`, el duenio es la persona que se acredita. Para el resto de los tipos la consulta
       sigue siendo la misma, y el control de duenio de abajo no se movio. */
    assert.match(ruta, /const sinObjetivo = !objetivoId && tipo === "team";/);
    assert.match(ruta, /: await duenioDelObjetivo\(supabase, tipo, objetivoId\);/);
    assert.match(ruta, /if \(objetivo\.ownerId !== profileId\) \{/);
  });

  it("se comprueba antes de escribir, no despues", () => {
    const control = ruta.indexOf("await duenioDelObjetivo(");
    const escritura = ruta.indexOf('.from("payment_requests")');
    assert.ok(control > 0 && escritura > 0);
    assert.ok(control < escritura, "la comprobacion de duenio va antes del insert");
  });
});

describe("por cuanto tiempo", () => {
  it("los meses son una lista corta, no un numero libre", () => {
    // Un campo libre en una pantalla que entrega beneficios sin cobrar es un error esperando.
    assert.deepEqual([...mesesAcreditables], [1, 3, 6, 12]);
    for (const mes of [1, 3, 6, 12]) assert.equal(esMesAcreditable(mes), true);
    for (const otro of [0, 2, 5, 13, 60, -3]) assert.equal(esMesAcreditable(otro), false);
    for (const otro of ["", "seis", null, undefined, {}]) assert.equal(esMesAcreditable(otro), false);
  });

  it("no ofrece mas meses de los que el otorgamiento entrega", () => {
    // Prometer trece y entregar doce seria peor que no ofrecer trece.
    const otorgamiento = read("lib/payment-fulfillment.ts");
    assert.match(otorgamiento, /const maxPaidCoverageMonths = 12;/);
    assert.equal(Math.max(...mesesAcreditables), 12);
  });

  it("la cobertura se escribe con las claves que ya lee el otorgamiento", () => {
    const plan = planParaTipo("tournament");
    const anual = metadataDeAcreditacion({
      adminId: "admin-1",
      ahora: "2026-09-25T12:00:00.000Z",
      meses: 6,
      motivo: "MP 15000 del 25/9, verificado en la cuenta",
      plan
    });
    assert.equal(anual.coverage_months, 6);
    assert.equal(anual.paid_months, 6);
    assert.equal(anual.billing_period, "annual", "es la llave que deja pasar mas de un mes");

    const mensual = metadataDeAcreditacion({
      adminId: "admin-1",
      ahora: "2026-09-25T12:00:00.000Z",
      meses: 1,
      motivo: "MP 15000 del 25/9, verificado en la cuenta",
      plan
    });
    assert.equal(mensual.coverage_months, 1);
    assert.equal(mensual.billing_period, "monthly");
  });

  it("la metadata no trae bonificaciones ni descuentos que nadie prometio", () => {
    const metadata = metadataDeAcreditacion({
      adminId: "admin-1",
      ahora: "2026-09-25T12:00:00.000Z",
      meses: 3,
      motivo: "Transferencia del 20/9, esta en la cuenta",
      plan: planParaTipo("team")
    });
    assert.equal(metadata.free_months, 0);
    assert.equal(metadata.annual_savings, 0);
    assert.equal(metadata.renewal_discount_percent, null);
    assert.equal(metadata.founder_venue_promo, false);
  });

  it("la marca distingue una acreditacion a mano de un comprobante del usuario", () => {
    const metadata = metadataDeAcreditacion({
      adminId: "admin-1",
      ahora: "2026-09-25T12:00:00.000Z",
      meses: 1,
      motivo: "MP 15000 del 25/9, verificado en la cuenta",
      plan: planParaTipo("team")
    });
    assert.equal(esAcreditacionAMano({ metadata }), true);
    assert.equal(esAcreditacionAMano({ metadata: {} }), false);
    assert.equal(esAcreditacionAMano({}), false);
    assert.equal(metadata.manual_grant_by, "admin-1");
    assert.equal(metadata.manual_grant_months, 1);
  });

  it("nombra el mes en singular y en plural como se lee", () => {
    assert.equal(textoDeMeses(1), "1 mes");
    assert.equal(textoDeMeses(6), "6 meses");
  });
});

describe("el motivo", () => {
  it("es obligatorio y tiene un minimo", () => {
    assert.equal(motivoMinimoDeAcreditacion, 12);
    assert.equal(motivoValido(""), false);
    assert.equal(motivoValido("ok"), false);
    assert.equal(motivoValido("   ok   "), false);
    assert.equal(motivoValido("MP 15000 del 25/9"), true);
    assert.equal(motivoValido("             "), false, "espacios no son un motivo");
  });

  it("se guarda con el nombre de quien lo hizo", () => {
    assert.match(ruta, /admin_note: `Acreditado a mano: \$\{motivo\}`/);
    // El motivo viaja a la metadata por el modulo que arma la cobertura, no escrito en la ruta:
    // ahi queda junto al otorgamiento, donde una reescritura posterior de `admin_note` no lo pisa.
    assert.match(modulo, /manual_grant_reason: motivo/);
    assert.match(modulo, /manual_grant_by: adminId/);
    assert.match(ruta, /reviewed_by: userId/);
    assert.match(ruta, /reviewed_at: ahora/);
  });

  it("no se le manda al usuario: es la nota interna de quien verifico el cobro", () => {
    // El motivo dice numeros de operacion y cuentas. Lo que la persona necesita saber es que se le
    // entrego, que fue a mano y hasta cuando vale.
    const mensaje = mensajeDeAcreditacion({
      meses: 3,
      objetivoNombre: "Rayo de Barrio",
      planLabel: "Equipo Pro"
    });
    assert.match(mensaje, /Acreditamos a mano Equipo Pro de Rayo de Barrio/);
    assert.match(mensaje, /3 meses/);
    assert.doesNotMatch(mensaje, /MP |Mercado Pago 15000|cuenta del banco/i);
  });
});

describe("la fila que queda", () => {
  it("es un pago en cero, aprobado y manual", () => {
    // Cero porque no se cobra nada nuevo: la plata que esto representa entro por afuera. Aprobado
    // porque la entrega ya se decidio, y manual porque no hay ningun proveedor atras.
    assert.match(ruta, /amount: 0,/);
    assert.match(ruta, /status: "approved",/);
    assert.match(ruta, /payment_provider: "manual",/);
    assert.match(ruta, /requester_id: profileId,/);
  });

  it("entrega por el mismo camino que un pago: no hay una segunda forma de dar beneficios", () => {
    assert.match(ruta, /import \{ fulfillApprovedPayment, notifyPaymentReview \} from "@\/lib\/payment-fulfillment";/);
    assert.match(ruta, /await fulfillApprovedPayment\(\{ existing: pago, reviewerId: userId, supabase \}\);/);
  });

  it("avisa a la persona, y si el aviso falla no se cae el beneficio", () => {
    const despuesDeEntregar = ruta.slice(ruta.indexOf("await fulfillApprovedPayment"));
    assert.match(despuesDeEntregar, /await notifyPaymentReview\(/);
    assert.match(despuesDeEntregar, /catch \{/);
    assert.match(despuesDeEntregar, /aviso = null;/);
  });

  it("devuelve hasta cuando vale, que es lo que el administrador acaba de decidir", () => {
    // El otorgamiento extiende desde lo que ya habia: si el beneficio estaba vigente, la
    // acreditacion suma meses. Sin leer la fecha resultante, nadie sabe que quedo.
    assert.match(ruta, /\.from\("account_entitlements"\)/);
    assert.match(ruta, /venceEl: entitlement\?\.expires_at \?\? null/);
  });

  it("si la entrega falla, la fila queda visible y reparable en la misma cola", () => {
    // Si quedara aprobada y sin beneficio, sin ninguna marca, seria trabajo entregado a medias y
    // sin señal. Se marca como entrega pendiente, que es el estado que el monitor cuenta y que
    // hace aparecer la accion de reparar en la cola de pagos.
    assert.match(ruta, /provider_status: "approved_activation_pending",/);
    assert.match(credito, /provider_status: payment\.provider_status === "approved_activation_pending"/);
    assert.match(panel, /\{esActivacionPendiente\(request\) \? \(/);
  });
});

describe("la pantalla", () => {
  it("busca por nombre o correo, con un minimo de letras", () => {
    // El padron entero en pantalla no sirve para elegir: hay que saber de antemano donde esta el
    // que se busca. El correo esta porque es lo que aparece en el banco y en Mercado Pago.
    assert.match(pantalla, /const busquedaMinima = 3;/);
    assert.match(pantalla, /if \(texto\.length < busquedaMinima\) \{/);
    assert.match(pantalla, /\/api\/admin\/grants\?query=/);
    assert.match(pantalla, /placeholder="Buscar por nombre o correo"/);
    assert.match(ruta, /buscarPersonasConObjetivos\((?:supabase|lector), consulta\)/);
  });

  it("se elige marcando el objetivo, no en un desplegable", () => {
    // "Rayo" se reconoce de un vistazo y "Equipo Pro" no: el nombre del equipo, del torneo o de la
    // campana es el dato que se verifica contra el pago.
    assert.match(pantalla, /type="radio"/);
    assert.match(pantalla, /name="objetivo"/);
    assert.doesNotMatch(pantalla, /<select/);
  });

  it("los objetivos que ofrece salen de la misma lista que acepta la ruta", () => {
    /* La llamada se escribio en varias lineas cuando Equipo Pro paso a mostrarse siempre (el caso mas
       comun es acreditarle a alguien que todavia no creo el equipo), asi que el salto de linea es parte
       de la forma actual del codigo. */
    /* Entre el `filter(` y la flecha hay un comentario que explica por qué Equipo Pro se muestra
       siempre. La aserción pedía que no hubiera NADA en el medio, así que un comentario —justo el que
       documenta la regla— la hacía fallar. Se tolera el comentario; lo que se sigue exigiendo es la
       regla exacta. */
    assert.match(
      pantalla,
      /tiposAcreditables\(\)\s*\.filter\(\s*(?:\/\*[\s\S]*?\*\/\s*)?\(tipo\) => tipo === "team" \|\| \(elegida\.objetivos\[tipo\]\?\.length \?\? 0\) > 0\s*\)/
    );
    assert.match(ruta, /if \(!esTipoDeObjetivo\(tipo\)\)/);
  });

  it("no deja confirmar sin motivo ni durante el envio", () => {
    assert.match(pantalla, /const puedeAcreditar = Boolean\(elegida && elegido && plan && motivoValido\(motivo\)\) && !enviando;/);
    assert.match(pantalla, /disabled=\{!puedeAcreditar\}/);
  });

  it("la fila nueva entra a la cola de pagos en el momento", () => {
    // Si la entrega fallo, la fila llega marcada: tiene que verse sin refrescar, porque ahi vive
    // la accion de reintentar la entrega.
    assert.match(pantalla, /onAcreditado\(resultado\.request\)/);
    assert.match(panel, /<AdminManualGrant onAcreditado=\{addRequest\} onAviso=\{setNotice\} \/>/);
    assert.match(panel, /function addRequest\(next: PaymentRequest\) \{/);
  });

  it("esta en la barra de secciones, a un toque", () => {
    assert.match(panel, /\{ href: "#acreditar", label: "Acreditar", meta: "beneficios a mano", Icon: HandCoins \}/);
    assert.match(pantalla, /<section className="admin-grant" id="acreditar">/);
  });

  it("no se confunde con aprobar ni con rechazar", () => {
    // No es una decision sobre el comprobante de alguien: es crear el registro de un cobro que se
    // verifico afuera. Va en el celeste de las acciones del administrador.
    assert.match(cuerpo(globals, ".payment-status--manual"), /rgba\(52,201,255/);
    assert.doesNotMatch(cuerpo(globals, ".payment-status--manual"), /rgba\(66,230,140/);
  });

  it("la etiqueta del cobro no la llama transferencia", () => {
    // Una acreditacion a mano no es un comprobante cargado por el usuario ni pasa por Mercado
    // Pago: antes se mostraba como "Transferencia", que describe algo que no paso.
    const etiqueta = panel.slice(panel.indexOf("function paymentProviderLabel"), panel.indexOf("function AdminPaymentMonitor"));
    assert.ok(etiqueta.indexOf("esAcreditacionAMano(request)") < etiqueta.indexOf("esPagoDeMercadoPago(request)"));
    assert.match(etiqueta, /return "Acreditado a mano";/);
  });
});

describe("todo lo que se toca, en el telefono", () => {
  it("los controles nuevos traen el piso de 44 puesto", () => {
    // La lista del piso general es para lo que ya existia: lo que se agrega trae su piso desde el
    // dia uno, y asi no hay que acordarse de sumarlo despues.
    for (const selector of [
      ".admin-grant__personas > li > button",
      ".admin-grant__grupo > label",
      ".admin-grant__meses button",
      ".admin-grant__confirmar"
    ]) {
      assert.match(cuerpo(shell, selector), /min-height: var\(--toque\)/, `${selector} sin piso`);
    }
  });

  it("los meses entran en una linea en pantalla de telefono", () => {
    assert.match(cuerpo(shell, ".admin-grant__meses > div"), /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  });
});

describe("acreditar a mano escribe con la clave de servicio (la politica no deja filas ajenas)", () => {
  it("la ruta usa el cliente privilegiado, y sigue verificando el admin ANTES de escribir", () => {
    /*
      EL DEFECTO, REPORTADO DESDE EL PANEL CON EL ERROR A LA VISTA:

        new row violates row-level security policy for table "payment_requests"

      La fila que crea una acreditacion es un pago a nombre de OTRA persona: `requester_id` es la persona
      elegida, no el admin que acredita. Y la politica de la tabla solo deja crear pagos PROPIOS:

        "users can create own payment requests" ... with check (requester_id = auth.uid())

      Con la sesion del admin eso no se cumple NUNCA -el id del admin no es el de la persona acreditada-,
      asi que ninguna acreditacion a mano podia entrar: el formulario fallaba siempre.

      Y eso arrastraba todo lo demas: el plan es lo que habilita las fotos de jugador, asi que sin poder
      acreditar no hay Equipo Pro, sin Equipo Pro no hay fotos, y sin fotos la ficha del jugador queda con
      las iniciales y la card del gol tambien.

      Se arregla dandole a la ruta el permiso de ESCRITURA que le falta -la clave de servicio-, despues de
      verificar, como ya hacia, que quien acredita es el admin principal. Es el mismo camino que usan otras
      rutas de admin que escriben en nombre de otros (`api/admin/escudos`, `api/admin/stream-safety/review`).
    */
    assert.match(ruta, /import \{ createSupabaseServiceClient \} from "@\/lib\/supabase\/server";/);
    assert.match(ruta, /const escritor = createSupabaseServiceClient\(\);/);

    // Si falta la clave se corta con un mensaje claro, en vez de volver a la sesion del admin y repetir el
    // error opaco de RLS.
    assert.ok(ruta.includes("Falta la clave de servicio para poder acreditar"), "sin clave de servicio tiene que avisar claro");

    // La fila ajena se escribe con el cliente privilegiado: el alta y la marca de entrega fallida.
    assert.match(ruta, /await escritor\s*\n\s*\.from\("payment_requests"\)\s*\n\s*\.insert\(/);
    assert.match(ruta, /await escritor\s*\n\s*\.from\("payment_requests"\)\s*\n\s*\.update\(/);

    // Y el orden importa: primero se verifica el admin, despues se escribe. La clave de servicio saltea TODAS
    // las politicas, asi que no puede existir un camino donde se escriba antes de comprobar quien es.
    const verificaAdmin = ruta.indexOf("requirePrimaryAdmin()");
    const escribe = ruta.indexOf("await escritor");
    assert.ok(verificaAdmin > -1 && escribe > -1 && verificaAdmin < escribe, "primero se verifica el admin, despues se escribe");
  });
});

/*
  UN PRECIO QUE NO SALIO DE LA BASE NO ES UN PRECIO: ES UN RECUERDO.

  Caso real y medido en produccion (2026-10-05). El dueño reporto que la app mostraba "Equipo Pro /
  Identidad del club / 5.000". La base de datos tenia **17.999** desde el 25/09. La causa: cuando la
  lista de ajustes llegaba VACIA, `mergePaymentPlans` devolvia los precios escritos a mano en
  `lib/payments.ts` —los que sembro la primera migracion— y la tarjeta los imprimia **como si fueran
  el precio real**, sin ninguna senal.

  No era solo Equipo Pro: en ese mismo camino Torneo Pro se mostraba a 15.000 en vez de 29.999.
  Sponsor y Cancha destacada coincidian de casualidad (sus dos valores son iguales), asi que ahi no
  se notaba: la peor clase de error, el que solo se ve a veces.
*/
describe("precios que no salieron de la base", () => {
  const ajusteDeLaBase = {
    plan_code: "team_pro",
    title: "Equipo Pro",
    kicker: "Identidad del club",
    description: "x",
    amount: 17999,
    features: [],
    is_active: true,
    sort_order: 10
  };

  it("con la fila de la base, muestra el precio real y lo marca como confirmado", () => {
    const plan = mergePaymentPlans([ajusteDeLaBase], []).find((item) => item.code === "team_pro");
    assert.equal(plan.amount, 17999, "el precio de la base manda sobre el escrito a mano");
    assert.equal(plan.amountConfirmed, true);
  });

  it("sin la fila cargada, el plan NO se ofrece (no se puede comprar un precio que no se leyo)", () => {
    /*
      Taparlo en la tarjeta no alcanzaba: medido en el telefono, la MISMA pantalla seguia mostrando
      "$ 5.000" cuatro veces y un anual de "$ 55.000" calculado sobre ese valor viejo. Si el precio no
      se pudo leer, el plan se omite: no hay forma de cobrarlo bien.
    */
    const plan = mergePaymentPlans([], []).find((item) => item.code === "team_pro");
    assert.equal(plan, undefined, "sin precio confirmado el plan no se ofrece");

    // El editor del panel SI necesita verlo: es la pantalla donde se carga el precio.
    const enElEditor = mergePaymentPlans([], [], { allowUnconfirmedPrices: true }).find(
      (item) => item.code === "team_pro"
    );
    assert.ok(enElEditor, "el editor tiene que verlo para poder cargarlo");
    assert.equal(enElEditor.amountConfirmed, false);
    // El numero viejo sigue en el objeto, pero marcado: ya no puede pasar por precio leido.
    assert.equal(enElEditor.amount, 5000);
  });

  it("la tarjeta del plan no imprime un numero cuando el precio no esta confirmado", () => {
    const tarjeta = read("components/payment-plan-card-shell.tsx");
    assert.match(tarjeta, /plan\.amountConfirmed === false \?/);
    assert.match(tarjeta, /no pudimos cargar el precio/);
    /* Y el aviso va ANTES de imprimir el monto: con la rama al reves, el numero se dibujaria igual y el
       aviso quedaria muerto, que es exactamente el error que esto viene a evitar. */
    assert.ok(
      tarjeta.indexOf("plan.amountConfirmed === false") < tarjeta.indexOf("formatPaymentMoney(plan.amount)"),
      "la guarda tiene que estar antes de imprimir el monto"
    );
  });

  it("una fila desactivada sigue OCULTANDO el plan (eso no cambia)", () => {
    const plan = mergePaymentPlans([{ ...ajusteDeLaBase, is_active: false }], []).find(
      (item) => item.code === "team_pro"
    );
    assert.equal(plan, undefined, "con la fila apagada el plan no se ofrece");
  });
});

describe("deshacer una acreditacion hecha a mano", () => {
  const ruta = read("app/api/admin/grants/reverse/route.ts");
  const componente = read("components/admin-manual-grant.tsx");

  it("solo revierte lo que se acredito a mano: un cobro se reembolsa por su canal", () => {
    assert.match(ruta, /payment_provider !== "manual"/);
  });

  it("exige administrador primario, como el resto del panel", () => {
    assert.match(ruta, /requirePrimaryAdmin\(\)/);
  });

  it("borra el beneficio y deja el pago ANULADO, no borrado", () => {
    assert.match(ruta, /from\("account_entitlements"\)\.delete\(\)/);
    assert.match(ruta, /status: "cancelled"/);
    assert.doesNotMatch(
      ruta,
      /from\("payment_requests"\)\s*\.delete\(\)/,
      "la fila del pago es el registro de que se hizo y de que se deshizo"
    );
  });

  it("la confirmacion dice la consecuencia: un equipo puede perder el Pro", () => {
    assert.match(componente, /ese equipo pierde el Equipo Pro/);
  });

  it("el boton vive en la tarjeta de resultado y manda el id del pago", () => {
    assert.match(componente, /\/api\/admin\/grants\/reverse/);
    assert.match(componente, /paymentRequestId: acreditado\.pagoId/);
  });

  it("la respuesta de acreditar devuelve el id del pago, que es lo que permite deshacer", () => {
    const alta = read("app/api/admin/grants/route.ts");
    assert.match(alta, /pagoId: pago\.id/);
  });
});
