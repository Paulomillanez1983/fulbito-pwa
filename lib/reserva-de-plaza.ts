import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarPagosDeMercadoPago, getMercadoPagoPayment, getMercadoPagoPreapproval, getMercadoPagoPreapprovalPlan } from "@/lib/mercadopago";
import type { PaymentRequest } from "@/lib/types";

/*
 * LA RESERVA DE PLAZA DEL TORNEO: UNA SOLA FUENTE (16/10/2026).
 *
 * ---------------------------------------------------------------------------
 * QUE ES ESTO Y POR QUE VIVE ACA
 * ---------------------------------------------------------------------------
 *
 * Cuando alguien empieza a pagar para entrar a una copa, la ruta que crea la preferencia deja una fila en
 * `tournament_teams` con `status: "pending"`: la plaza queda RESERVADA mientras la persona paga. Esa fila
 * OCUPA lugar en el trigger del cupo (`app_private.validar_cupo_de_la_copa`), asi que el proximo equipo ve la
 * copa llena.
 *
 * EL DEFECTO QUE ESTE MODULO CIERRA. Si la persona abre el pago del ultimo lugar y lo abandona, la reserva
 * queda `pending` y bloquea el lugar. El mecanismo que la libera preguntandole el estado REAL a Mercado Pago
 * ya existia (`app/api/payments/mercadopago/reconcile-checkouts/route.ts`), pero corria UNA sola vez por dia:
 * `vercel.json` agenda esa reconciliacion como cron diario (`"10 12 * * *"`) y el plan del proyecto es Hobby,
 * que solo permite crons diarios (`docs/RUTAS-Y-APIS.md:585`). Un cupo muerto que dura un dia es el mismo
 * defecto que vinimos a cerrar.
 *
 * NO SE PUEDE SUBIR LA FRECUENCIA DEL CRON, y NO SE PUEDE LIBERAR A CIEGAS desde la base: ese cron ciego
 * (`app_private.expire_mercadopago_checkout_requests`) se apago a proposito
 * (`20260624143816_disable_blind_mercadopago_checkout_expiration.sql`) porque cancelaba mirando solo el dato
 * local, sin preguntarle al proveedor: un pago aprobado cuyo webhook todavia no llego se perdia.
 *
 * LA SOLUCION ES LIBERACION PEREZOSA Y VERIFICADA: en vez de esperar al cron, se liberan las reservas
 * VENCIDAS en el momento exacto en que le estorban a alguien, y SIEMPRE preguntandole a Mercado Pago. Si
 * nadie necesita el lugar, no hace falta liberarlo.
 *
 * ESTA ES LA FUENTE UNICA. Las cuatro piezas -el corte, la reconstruccion de la plaza, la liberacion de una
 * reserva y la liberacion de las vencidas de un torneo- se escriben UNA vez, aca. La reconciliacion IMPORTA
 * estas funciones en vez de tener su copia, y el guardia de la ruta que cobra llama a la liberacion perezosa.
 */

/**
 * DE DONDE SALE EL 20 (16/10/2026), Y POR QUE EL CORTE SIGUE SIENDO SEGURO.
 *
 * Es el plazo que pidio el dueno para devolver al cupo la plaza reservada mientras alguien paga. Es el numero
 * del dueno: se escribe UNA sola vez, aca, y lo importa quien lo necesite. Se cambia EL CORTE, no el
 * mecanismo: el cron ciego de la base sigue neutralizado a proposito (ver arriba).
 *
 * POR QUE SIGUE SIENDO SEGURO. El reloj NO cancela nada por si solo: lo unico que hace es decidir a partir de
 * cuando se le PREGUNTA el estado REAL a Mercado Pago. Si la persona pago y el webhook no entro, la respuesta
 * del proveedor es `approved` y el pago se aprueba IGUAL, aunque el reloj ya haya pasado los 20 minutos. Solo
 * se libera cuando el proveedor dice que NO esta aprobada. Por eso el corte no puede cortar un pago bueno: no
 * juzga, dispara la pregunta.
 */
/* El número vive en `lib/plazos.ts` para que lo pueda usar también el tablero, que es cliente.
   Se reexporta desde acá: todo lo que ya importaba de este archivo sigue igual. */
import { MINUTOS_DE_ESPERA } from "@/lib/plazos";
export { MINUTOS_DE_ESPERA };

/** Los estados con los que Mercado Pago da un cobro por aprobado, o en camino de aprobarse. */
const estadosQueAprueban = new Set(["approved", "authorized", "active"]);

export function valueAsString(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

export function metadataRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * LA PLAZA RESERVADA DEL TORNEO, SI ESTE PAGO RESERVO UNA (16/10/2026).
 *
 * La ruta que crea la preferencia dejo la plaza en `tournament_teams` con `status: "pending"` mientras la
 * persona paga. Para liberarla hace falta reconstruir las DOS mitades de la clave: el torneo (que viaja en el
 * metadata, igual que en `torneoDeInscripcion`) y el equipo (`target_id`). Si el equipo se crea dentro del
 * checkout no hay `target_id` todavia y no hay fila que liberar, asi que se devuelve `null` y no se toca nada.
 */
export function torneoReservadoDelPago(payment: PaymentRequest) {
  if (payment.plan_code !== "team_pro" || payment.target_type !== "team") return null;
  const teamId = valueAsString(payment.target_id).trim();
  if (!teamId) return null;
  const metadata = metadataRecord(payment.metadata);
  for (const clave of ["mercadopago_post_approval_team_enrollment", "mercadopago_fulfillment_draft"]) {
    const detalle = metadata[clave];
    if (!detalle || typeof detalle !== "object") continue;
    const tournamentId = valueAsString((detalle as Record<string, unknown>).tournamentId).trim();
    if (tournamentId) return { tournamentId, teamId };
  }
  return null;
}

/**
 * DEVUELVE AL CUPO LA PLAZA DE UN PAGO QUE NO SE VA A APROBAR (16/10/2026).
 *
 * Sin esto, un pago abandonado bloquea el lugar para siempre: la reserva queda `pending`, `pending` ocupa
 * lugar, y el proximo equipo ve la copa llena por un cobro que nunca paso. Se baja a `withdrawn`.
 *
 * EL GUARDIA SE CONSERVA: solo se toca la fila si SIGUE en `pending` (`.eq("status", "pending")`). Una plaza
 * ya `approved` -una inscripcion confirmada- no se toca NUNCA, ni por un vencimiento ni por una cancelacion.
 */
export async function liberarReservaDePlaza(supabase: SupabaseClient, payment: PaymentRequest) {
  const reserva = torneoReservadoDelPago(payment);
  if (!reserva) return;
  const { error } = await supabase
    .from("tournament_teams")
    .update({ status: "withdrawn" })
    .eq("tournament_id", reserva.tournamentId)
    .eq("team_id", reserva.teamId)
    .eq("status", "pending");
  if (error) throw error;
}

/**
 * EL PROVEEDOR CONTESTO Y DIJO QUE NO HAY NINGUN PAGO: RESPUESTA DEFINITIVA (16/10/2026).
 *
 * No es lo mismo que `null`. `null` es "no se pudo preguntar" -todavia no hay con que preguntar, o el
 * proveedor no contesto-: ante esa duda la plaza se CONSERVA. Este valor, en cambio, lo devuelve una
 * consulta que SI se hizo y que volvio VACIA: la persona abrio Checkout Pro y nunca pago. Es el caso MAS
 * COMUN -no hay `provider_payment_id` porque el cobro no existe-, y la respuesta es definitiva: ese cobro
 * no esta aprobado. Por eso NO pertenece a `estadosQueAprueban`: la liberacion lo da por no aprobado y
 * devuelve el lugar al cupo. Esa es, exactamente, la diferencia entre "no pude preguntar" -se conserva- y
 * "pregunte y me dijo que no hay pago" -se libera-, que es lo que separa este arreglo del cron ciego que
 * se apago el 24/06 (`20260624143816_disable_blind_mercadopago_checkout_expiration.sql`).
 */
const ESTADO_SIN_PAGOS = "sin_pagos_registrados";

/**
 * LE PREGUNTA A MERCADO PAGO EL ESTADO REAL DEL COBRO, igual que `providerPayloadFor` del reconcile.
 *
 * Se pregunta por el PAGO antes que por la suscripcion a proposito: una inscripcion viaja por Checkout Pro,
 * asi que el cobro puntual queda en `provider_payment_id` -el identificador inequivoco del cobro-. Devuelve
 * `null` cuando no hay con que preguntar: es la senal de "no se pudo determinar".
 */
async function estadoDelProveedor(payment: PaymentRequest): Promise<string | null> {
  const metadata = metadataRecord(payment.metadata);
  const planId = valueAsString(metadata.mercadopago_preapproval_plan_id);
  const preapprovalId = valueAsString(metadata.mercadopago_preapproval_id);

  if (payment.provider_payment_id) {
    const payload = await getMercadoPagoPayment(payment.provider_payment_id);
    return valueAsString(payload.status);
  }
  if (preapprovalId) {
    const payload = await getMercadoPagoPreapproval(preapprovalId);
    return valueAsString(payload.status);
  }
  if (payment.provider_subscription_id) {
    const planOnlyCheckout = metadata.mercadopago_checkout_kind === "preapproval_plan" && payment.provider_subscription_id === planId;
    const payload = planOnlyCheckout
      ? await getMercadoPagoPreapprovalPlan(payment.provider_subscription_id)
      : await getMercadoPagoPreapproval(payment.provider_subscription_id);
    return valueAsString(payload.status);
  }
  if (payment.provider_preference_id) {
    /*
     * EL CASO MAS COMUN: ABRIO EL CHECKOUT Y NO PAGO (16/10/2026).
     *
     * Cuando alguien abre Checkout Pro y lo abandona no queda NINGUN identificador de cobro -solo la
     * preferencia-, porque el pago nunca existio. Preguntar por el pago puntual, la suscripcion o el plan
     * es imposible: no hay ninguno de los tres. Lo unico que queda es `provider_preference_id`, y la unica
     * pregunta que se puede hacer es "¿alguien pago esta preferencia?". Antes esta rama caia en el `null`
     * de abajo y la plaza se conservaba SIEMPRE: el arreglo no cubria el caso que mas pasa. Se pregunta
     * buscando los pagos por su `external_reference`, que es como se creo la preferencia
     * (`externalReference: created.id`, en `app/api/payments/mercadopago/preference/route.ts`).
     *
     * Se aplica la MISMA clasificacion que el reconcile (`approvedStatuses`/`rejectedStatuses`/
     * `pendingStatuses`), con una sola regla: lo APROBADO se conserva, todo lo demas se libera. Por eso
     * aca solo se mira si algun pago quedo aprobado (usa `estadosQueAprueban`, que es la misma lista que
     * `approvedStatuses` del reconcile) y el resto lo decide la liberacion de mas abajo. La busqueda vacia
     * devuelve `ESTADO_SIN_PAGOS` -no aprobado-: el proveedor contesto que nadie pago se libera.
     */
    const externalReference = valueAsString(payment.external_reference || payment.id);
    const pagos = await buscarPagosDeMercadoPago(externalReference);
    if (pagos.length === 0) return ESTADO_SIN_PAGOS;
    const aprobado = pagos.find((pago) => estadosQueAprueban.has(valueAsString(pago.status)));
    return valueAsString((aprobado ?? pagos[0]).status);
  }
  return null;
}

/**
 * LIBERA, PARA UN TORNEO, LAS RESERVAS VENCIDAS QUE NO TIENEN UN PAGO APROBADO (16/10/2026).
 *
 * Se llama cuando la copa APARECE LLENA y alguien quiere pagar: en vez de esperar al cron diario, se le
 * devuelve al cupo la plaza que un pago abandonado dejo tomada. Si nadie necesita el lugar, no corre.
 *
 * SOLO DESDE UNA RUTA AUTENTICADA. NUNCA desde la landing publica de invitacion (`app/i/[code]`,
 * `lib/invite-preview.ts`): es una pagina publica y sin sesion, y no puede disparar consultas a Mercado Pago
 * -se podria abusar-. La unica via es el guardia de la ruta que cobra, que ya exige sesion.
 *
 * COMO DECIDE. Para cada reserva `pending` mas vieja que `MINUTOS_DE_ESPERA` busca su `payment_requests`
 * (mismo `plan_code = 'team_pro'`, `target_type = 'team'`, `target_id` = el equipo y el torneo en el metadata
 * -la misma reconstruccion que `torneoReservadoDelPago`, al reves-) y le PREGUNTA A MERCADO PAGO el estado
 * real. Libera SOLO las que NO estan aprobadas. Si el proveedor dice `approved`/`authorized`/`active` NO se
 * toca nada: ese pago esta en camino y su webhook puede llegar tarde. Si no se puede determinar o hay error
 * de red, tampoco se libera: ANTE LA DUDA, SE CONSERVA LA PLAZA.
 *
 * Devuelve cuantas libero.
 */
export async function liberarReservasVencidas(supabase: SupabaseClient, tournamentId: string): Promise<number> {
  if (!tournamentId) return 0;

  const corte = new Date(Date.now() - MINUTOS_DE_ESPERA * 60 * 1000).toISOString();
  const { data: reservas, error: reservasError } = await supabase
    .from("tournament_teams")
    .select("team_id")
    .eq("tournament_id", tournamentId)
    .eq("status", "pending")
    .lt("created_at", corte);
  if (reservasError) throw reservasError;

  let liberadas = 0;
  for (const reserva of (reservas ?? []) as Array<{ team_id?: string | null }>) {
    const teamId = valueAsString(reserva.team_id).trim();
    if (!teamId) continue;

    /* Al reves que `torneoReservadoDelPago`: del equipo a su pago, con el torneo como filtro del metadata. */
    const { data: pagos, error: pagosError } = await supabase
      .from("payment_requests")
      .select("*")
      .eq("plan_code", "team_pro")
      .eq("target_type", "team")
      .eq("target_id", teamId)
      .order("created_at", { ascending: false });
    if (pagosError) throw pagosError;

    const pago = ((pagos ?? []) as PaymentRequest[]).find((fila) => torneoReservadoDelPago(fila)?.tournamentId === tournamentId);
    if (!pago) continue; // sin pago asociado no hay a quien preguntarle: se conserva la plaza

    let estado: string | null = null;
    try {
      estado = await estadoDelProveedor(pago);
    } catch {
      estado = null; // error de red: ante la duda, se conserva
    }
    if (!estado) continue; // no se pudo determinar: se conserva
    if (estadosQueAprueban.has(estado)) continue; // esta, o va camino de estar, aprobado: NO se toca

    await liberarReservaDePlaza(supabase, pago);
    liberadas += 1;
  }

  return liberadas;
}
