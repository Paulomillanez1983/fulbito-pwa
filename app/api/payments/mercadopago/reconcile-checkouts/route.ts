import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fulfillApprovedPayment, notifyPaymentReview, paymentReviewMessage } from "@/lib/payment-fulfillment";
import { getMercadoPagoPayment, getMercadoPagoPreapproval, getMercadoPagoPreapprovalPlan, mercadoPagoAccessToken } from "@/lib/mercadopago";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { PaymentRequest } from "@/lib/types";

const approvedStatuses = new Set(["approved", "authorized", "active"]);
const rejectedStatuses = new Set(["rejected", "cancelled", "refunded", "charged_back", "paused"]);
const pendingStatuses = new Set(["pending", "in_process", "in_mediation", "preapproval_created", "checkout_created"]);

function valueAsString(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function metadataRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function providerPayloadFor(payment: PaymentRequest) {
  const metadata = metadataRecord(payment.metadata);
  const planId = valueAsString(metadata.mercadopago_preapproval_plan_id);
  const preapprovalId = valueAsString(metadata.mercadopago_preapproval_id);
  const planOnlyCheckout = metadata.mercadopago_checkout_kind === "preapproval_plan" && payment.provider_subscription_id === planId && !preapprovalId;

  if (preapprovalId) {
    return {
      eventType: "preapproval_reconcile",
      checkoutPlanOnly: false,
      payload: await getMercadoPagoPreapproval(preapprovalId)
    };
  }

  if (payment.provider_subscription_id) {
    if (planOnlyCheckout) {
      return {
        eventType: "preapproval_plan_reconcile",
        checkoutPlanOnly: true,
        payload: await getMercadoPagoPreapprovalPlan(payment.provider_subscription_id)
      };
    }
    if (payment.provider_status === "active") {
      return {
        eventType: "preapproval_reconcile_cached",
        checkoutPlanOnly: false,
        payload: {
          id: payment.provider_subscription_id,
          status: "active",
          external_reference: payment.external_reference ?? payment.id,
          recovered_from_cached_provider_status: true
        }
      };
    }
    return {
      eventType: "preapproval_reconcile",
      checkoutPlanOnly: false,
      payload: await getMercadoPagoPreapproval(payment.provider_subscription_id)
    };
  }
  if (payment.provider_payment_id) {
    return {
      eventType: "payment_reconcile",
      checkoutPlanOnly: false,
      payload: await getMercadoPagoPayment(payment.provider_payment_id)
    };
  }
  return null;
}

/**
 * LA PLAZA RESERVADA DEL TORNEO, SI ESTE PAGO RESERVO UNA (16/10/2026).
 *
 * La ruta que crea la preferencia dejo la plaza en `tournament_teams` con `status: "pending"` mientras la
 * persona paga. Para liberarla hace falta reconstruir las DOS mitades de la clave: el torneo (que viaja en el
 * metadata, igual que en `torneoDeInscripcion`) y el equipo (`target_id`). Si el equipo se crea dentro del
 * checkout no hay `target_id` todavia y no hay fila que liberar, asi que se devuelve `null` y no se toca nada.
 */
function torneoReservadoDelPago(payment: PaymentRequest) {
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
async function liberarReservaDePlaza(supabase: SupabaseClient, payment: PaymentRequest) {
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

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!expected) return NextResponse.json({ error: "CRON_SECRET no esta configurado." }, { status: 503 });
  if (authHeader !== `Bearer ${expected}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!mercadoPagoAccessToken()) return NextResponse.json({ error: "MERCADOPAGO_ACCESS_TOKEN no esta configurado." }, { status: 503 });

  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY no esta configurado." }, { status: 503 });

  /*
   * EL CORTE ES 20 MINUTOS (16/10/2026).
   *
   * Es el plazo que pidio el dueno para devolver al cupo la plaza reservada mientras alguien paga. Se cambia
   * EL CORTE, no el mecanismo: el cron ciego de la base (`app_private.expire_mercadopago_checkout_requests`)
   * sigue neutralizado a proposito (`20260624143816_disable_blind_mercadopago_checkout_expiration.sql`), porque
   * cancelaba a ciegas mirando solo el dato local.
   *
   * POR QUE SIGUE SIENDO SEGURO. El reloj NO cancela nada por si solo: lo unico que hace es decidir a partir
   * de cuando se le PREGUNTA el estado REAL a Mercado Pago (`providerPayloadFor`). Si la persona pago y el
   * webhook no entro, la respuesta del proveedor es `approved` y el pago se aprueba IGUAL, aunque el reloj ya
   * haya pasado los 20 minutos. Solo se vence o se cancela cuando el proveedor dice que NO esta aprobada. Por
   * eso el corte no puede cortar un pago bueno: no juzga, dispara la pregunta.
   */
  const cutoff = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("payment_requests")
    .select("*")
    .eq("payment_provider", "mercadopago")
    .in("status", ["checkout_pending", "pending_review"])
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const result = {
    checked: 0,
    approved: 0,
    rejected: 0,
    cancelled: 0,
    stillPending: 0,
    errors: [] as Array<{ id: string; error: string }>
  };

  for (const row of (data ?? []) as PaymentRequest[]) {
    result.checked += 1;
    try {
      const provider = await providerPayloadFor(row);
      if (!provider) {
        const { error: updateError } = await supabase
          .from("payment_requests")
          .update({
            status: "cancelled",
            provider_event_type: "checkout_reconcile",
            provider_status: "checkout_expired_without_provider",
            admin_note: "Checkout Mercado Pago vencido sin identificador de proveedor.",
            webhook_received_at: new Date().toISOString()
          })
          .eq("id", row.id)
          .eq("status", "checkout_pending");
        if (updateError) throw updateError;
        /* Vencido sin identificador de proveedor: el cobro no existe, la plaza vuelve al cupo. */
        await liberarReservaDePlaza(supabase, row);
        result.cancelled += 1;
        continue;
      }

      const status = valueAsString(provider.payload.status) || "unknown";
      const providerCanApprove = !provider.checkoutPlanOnly && approvedStatuses.has(status);
      const providerCanReject = !provider.checkoutPlanOnly && rejectedStatuses.has(status);
      const updates: Partial<PaymentRequest> & Record<string, unknown> = {
        provider_event_type: provider.eventType,
        provider_status: status,
        provider_payload: provider.payload,
        webhook_received_at: new Date().toISOString()
      };

      /*
       * La plaza reservada se libera cuando el pago NO va a aprobar: al rechazar/cancelar el proveedor y al
       * vencer sin aprobacion. NUNCA en la rama aprobada -ahi la plaza se CONSUME, no se suelta-.
       */
      let liberaLaPlaza = false;
      if (providerCanApprove) {
        updates.status = "approved";
        updates.reviewed_at = new Date().toISOString();
        updates.admin_note = "Mercado Pago reconciliado como aprobado.";
      } else if (providerCanReject) {
        updates.status = "rejected";
        updates.admin_note = `Mercado Pago reconciliado como ${status}.`;
        liberaLaPlaza = true;
      } else if (provider.checkoutPlanOnly || pendingStatuses.has(status) || status === "unknown") {
        updates.status = "cancelled";
        updates.provider_status = provider.checkoutPlanOnly
          ? "checkout_expired_preapproval_plan"
          : status === "unknown" ? "checkout_expired_unknown" : `checkout_expired_${status}`;
        updates.admin_note = "Checkout Mercado Pago vencido sin aprobacion.";
        liberaLaPlaza = true;
      } else {
        result.stillPending += 1;
      }

      const { data: updated, error: updateError } = await supabase
        .from("payment_requests")
        .update(updates)
        .eq("id", row.id)
        .select()
        .single();
      if (updateError || !updated) throw updateError ?? new Error("No se pudo actualizar la solicitud.");

      /*
       * UN PAGO QUE NO SE APRUEBA SUELTA SU PLAZA. Se libera al VENCER (corte sin aprobacion del proveedor) y
       * al RECHAZAR/CANCELAR el proveedor: en los dos casos el cobro no va a aprobar y el lugar tiene que volver
       * al cupo. El guardia real vive en `liberarReservaDePlaza`, que solo baja a `withdrawn` una fila que SIGUE
       * en `pending`: una plaza `approved` no se toca jamas.
       */
      if (liberaLaPlaza) await liberarReservaDePlaza(supabase, updated as PaymentRequest);

      if (providerCanApprove) {
        const fulfilled = await fulfillApprovedPayment({ existing: updated as PaymentRequest, reviewerId: null, supabase });
        await notifyPaymentReview({
          existing: fulfilled,
          messageBody: paymentReviewMessage(fulfilled, "approved"),
          reviewerId: null,
          status: "approved",
          supabase
        });
        result.approved += 1;
      } else if (providerCanReject) {
        result.rejected += 1;
      } else if (provider.checkoutPlanOnly || pendingStatuses.has(status) || status === "unknown") {
        result.cancelled += 1;
      }
    } catch (error) {
      result.errors.push({
        id: row.id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  return NextResponse.json(result);
}
