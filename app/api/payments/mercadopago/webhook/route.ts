import { NextResponse, type NextRequest } from "next/server";
import { fulfillApprovedPayment, notifyPaymentIncident, notifyPaymentReview, paymentReviewMessage } from "@/lib/payment-fulfillment";
import { getMercadoPagoPayment, getMercadoPagoPreapproval, getMercadoPagoPreapprovalPlan, mercadoPagoAccessToken, mercadoPagoWebhookSecret, verifyMercadoPagoSignature } from "@/lib/mercadopago";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { PaymentRequest } from "@/lib/types";

function valueAsString(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function paymentStatus(payload: Record<string, unknown>) {
  return valueAsString(payload.status) || "unknown";
}

function paymentExternalReference(payload: Record<string, unknown>) {
  return valueAsString(payload.external_reference);
}

function paymentPreferenceId(payload: Record<string, unknown>) {
  const order = payload.order;
  if (order && typeof order === "object" && "id" in order) return valueAsString((order as Record<string, unknown>).id);
  return valueAsString(payload.preference_id);
}

function paymentSubscriptionReference(payload: Record<string, unknown>) {
  return valueAsString(payload.preapproval_id)
    || valueAsString(payload.subscription_id);
}

function paymentPlanReference(payload: Record<string, unknown>) {
  return valueAsString(payload.preapproval_plan_id)
    || valueAsString(payload.preference_id);
}

function preapprovalExternalReference(payload: Record<string, unknown>) {
  return valueAsString(payload.external_reference);
}

function isPreapprovalEvent(value: string) {
  return ["preapproval", "subscription_preapproval", "preapproval_subscription"].includes(value);
}

function isPreapprovalPlanEvent(value: string) {
  return value === "preapproval_plan";
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error || "Error desconocido");
}

/**
 * Importe que efectivamente pago el comprador, segun Mercado Pago.
 * Sirve para no acreditar un beneficio cuyo importe no coincide con el del plan.
 */
function providerPaidAmount(payload: Record<string, unknown>) {
  function asRoundedAmount(value: unknown) {
    if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Math.round(Number(value));
    return null;
  }

  const direct = asRoundedAmount(payload.transaction_amount);
  if (direct !== null) return direct;

  const autoRecurring = payload.auto_recurring;
  if (autoRecurring && typeof autoRecurring === "object") {
    return asRoundedAmount((autoRecurring as Record<string, unknown>).transaction_amount);
  }
  return null;
}

async function readWebhookPayload(request: NextRequest) {
  const fromQuery = request.nextUrl.searchParams.get("data.id") || request.nextUrl.searchParams.get("id");
  const topicFromQuery = request.nextUrl.searchParams.get("topic") || request.nextUrl.searchParams.get("type");
  if (fromQuery) return { id: fromQuery, topic: topicFromQuery || "" };
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const data = body?.data;
  const id = data && typeof data === "object" && "id" in data ? valueAsString((data as Record<string, unknown>).id) : valueAsString(body?.id);
  return { id, topic: valueAsString(body?.type) || valueAsString(body?.topic) || topicFromQuery || "" };
}

export async function POST(request: NextRequest) {
  if (!mercadoPagoAccessToken()) return NextResponse.json({ error: "Mercado Pago no esta configurado." }, { status: 503 });
  const signatureDataId = request.nextUrl.searchParams.get("data.id") || request.nextUrl.searchParams.get("id");
  const { id: eventId, topic } = await readWebhookPayload(request);
  if (!eventId) return NextResponse.json({ ok: true, ignored: "missing_event_id" });

  // Sin el secreto, la verificacion devuelve `false` para CUALQUIER firma -incluida una de verdad-,
  // asi que el webhook respondia 401 y una falla de configuracion se veia exactamente igual que un
  // ataque: el unico rastro era un 401 en el log, indistinguible del ruido. Falta de configuracion y
  // firma invalida son dos cosas distintas. Se responde 503 (el mismo criterio que ya usan las lineas
  // de arriba para lo que falta configurar) para que se distinga, para que el motivo quede escrito, y
  // porque Mercado Pago reintenta los 5xx: cuando el secreto vuelva a estar, el reintento acredita el
  // pago en vez de perderlo. El 401 queda reservado para la firma que no valida.
  if (!mercadoPagoWebhookSecret()) {
    console.error("[mercadopago-webhook-config]", {
      reason: "MERCADOPAGO_WEBHOOK_SECRET no esta configurado: ninguna firma puede validarse."
    });
    return NextResponse.json(
      { error: "El webhook no esta configurado en el servidor.", code: "webhook_secret_missing" },
      { status: 503 }
    );
  }

  const signatureOk = verifyMercadoPagoSignature({
    dataId: signatureDataId,
    requestId: request.headers.get("x-request-id"),
    signatureHeader: request.headers.get("x-signature")
  });
  if (!signatureOk) return NextResponse.json({ error: "Firma invalida.", code: "invalid_signature" }, { status: 401 });

  const supabase = createSupabaseServiceClient();
  if (!supabase) return NextResponse.json({ error: "Supabase service role no esta configurado." }, { status: 500 });

  const preapprovalPlanEvent = isPreapprovalPlanEvent(topic);
  const preapprovalEvent = isPreapprovalEvent(topic);
  const providerPayload = preapprovalPlanEvent
    ? await getMercadoPagoPreapprovalPlan(eventId)
    : preapprovalEvent
      ? await getMercadoPagoPreapproval(eventId)
      : await getMercadoPagoPayment(eventId);
  const externalReference = (preapprovalEvent || preapprovalPlanEvent) ? preapprovalExternalReference(providerPayload) : paymentExternalReference(providerPayload);
  const subscriptionReference = preapprovalPlanEvent ? eventId : preapprovalEvent ? eventId : paymentSubscriptionReference(providerPayload);
  const planReference = preapprovalPlanEvent ? eventId : paymentPlanReference(providerPayload);
  const status = paymentStatus(providerPayload);
  if (!externalReference && !subscriptionReference && !planReference) {
    return NextResponse.json({ ok: true, ignored: "missing_external_reference", status, topic });
  }

  let requestRow: unknown = null;
  if (externalReference) {
    const { data, error } = await supabase.from("payment_requests").select("*").eq("external_reference", externalReference).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    requestRow = data;
  }
  if (!requestRow) {
    for (const reference of [subscriptionReference, planReference].filter(Boolean)) {
      const { data, error } = await supabase.from("payment_requests").select("*").eq("provider_subscription_id", reference).maybeSingle();
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      if (data) {
        requestRow = data;
        break;
      }
    }
  }
  if (!requestRow) return NextResponse.json({ ok: true, ignored: "payment_request_not_found", externalReference, subscriptionReference });

  const existing = requestRow as PaymentRequest;
  const metadata = existing.metadata && typeof existing.metadata === "object" ? existing.metadata : {};
  const nextPreapprovalId = !preapprovalPlanEvent ? subscriptionReference || valueAsString(metadata.mercadopago_preapproval_id) : valueAsString(metadata.mercadopago_preapproval_id);
  const nextPlanId = planReference || valueAsString(metadata.mercadopago_preapproval_plan_id);
  const updates: Partial<PaymentRequest> & Record<string, unknown> = {
    provider_event_type: topic || (preapprovalEvent || preapprovalPlanEvent ? "preapproval" : "payment"),
    provider_payment_id: (preapprovalEvent || preapprovalPlanEvent) ? existing.provider_payment_id : eventId,
    provider_preference_id: existing.provider_preference_id || (!(preapprovalEvent || preapprovalPlanEvent) ? paymentPreferenceId(providerPayload) : null),
    provider_subscription_id: nextPreapprovalId || existing.provider_subscription_id || nextPlanId || null,
    provider_status: status,
    provider_payload: providerPayload,
    metadata: {
      ...metadata,
      ...(nextPlanId ? { mercadopago_preapproval_plan_id: nextPlanId, mercadopago_checkout_kind: "preapproval_plan" } : {}),
      ...(nextPreapprovalId ? { mercadopago_preapproval_id: nextPreapprovalId } : {})
    },
    webhook_received_at: new Date().toISOString()
  };
  // Defensa en profundidad: aunque el checkout ya valida el importe contra el
  // precio del plan, no se acredita nada si lo que informo el proveedor no coincide.
  const paidAmount = providerPaidAmount(providerPayload);
  const expectedAmount = Math.round(Number(existing.amount) || 0);
  const amountMismatch = paidAmount !== null && expectedAmount > 0 && paidAmount !== expectedAmount;

  const approvedByProvider = !preapprovalPlanEvent && !amountMismatch
    && (status === "approved" || status === "authorized" || status === "active");
  if (approvedByProvider) {
    updates.status = "approved";
    updates.reviewed_at = new Date().toISOString();
    updates.admin_note = preapprovalEvent ? "Suscripcion autorizada por Mercado Pago." : "Pago aprobado automaticamente por Mercado Pago.";
  } else if (amountMismatch && !preapprovalPlanEvent) {
    // No se aprueba ni se otorga el beneficio: queda para revision manual.
    updates.provider_status = "amount_mismatch";
    updates.admin_note = `Mercado Pago informo un importe de ${paidAmount} pero el plan esperaba ${expectedAmount}. Requiere revision manual.`;
  } else if (!preapprovalPlanEvent && ["rejected", "cancelled", "refunded", "charged_back", "paused"].includes(status)) {
    updates.status = "rejected";
    updates.admin_note = `Mercado Pago informo estado ${status}.`;
  }

  const { data: updated, error: updateError } = await supabase
    .from("payment_requests")
    .update(updates)
    .eq("id", existing.id)
    .select()
    .single();
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });

  // El importe que no coincide queda para revision manual, y hasta hoy eso solo se veia
  // entrando al panel: el admin se enteraba cuando el comprador reclamaba. Se avisa
  // despues de guardar, para que el aviso y el estado digan lo mismo.
  if (updates.provider_status === "amount_mismatch") {
    try {
      await notifyPaymentIncident({
        detail: String(updates.admin_note || ""),
        existing: updated as PaymentRequest,
        kind: "amount_mismatch",
        paidAmount,
        supabase
      });
    } catch (error) {
      // Que no se pueda avisar no puede tumbar el webhook: el estado del pago ya quedo
      // guardado, y fallar aca haria que Mercado Pago reintente por algo que no es suyo.
      console.error("[mercadopago-webhook-notify-mismatch]", { paymentRequestId: existing.id, error: errorMessage(error) });
    }
  }

  const needsFulfillment = existing.status !== "approved" || (!existing.target_id && Boolean(existing.metadata?.mercadopago_fulfillment_draft));
  if (approvedByProvider && needsFulfillment) {
    try {
      const fulfilled = await fulfillApprovedPayment({ existing: updated as PaymentRequest, reviewerId: null, supabase });
      await notifyPaymentReview({
        existing: fulfilled,
        messageBody: paymentReviewMessage(fulfilled, "approved"),
        reviewerId: null,
        status: "approved",
        supabase
      });
    } catch (error) {
      const message = errorMessage(error);
      console.error("[mercadopago-webhook-fulfillment]", {
        paymentRequestId: existing.id,
        eventId,
        topic,
        error: message
      });
      await supabase
        .from("payment_requests")
        .update({
          provider_status: "approved_activation_pending",
          admin_note: `Mercado Pago aprobado. Activacion pendiente: ${message}`,
          webhook_received_at: new Date().toISOString()
        })
        .eq("id", existing.id);

      // La persona pago y no tiene el beneficio: la unica huella era este `console.error`.
      // Se avisa a los dos lados — al admin para que lo resuelva a mano, y a la persona
      // para que no pague de nuevo ni inicie un reclamo.
      try {
        await notifyPaymentIncident({
          detail: message,
          existing: updated as PaymentRequest,
          kind: "activation_pending",
          supabase
        });
      } catch (notifyError) {
        console.error("[mercadopago-webhook-notify-pending]", { paymentRequestId: existing.id, error: errorMessage(notifyError) });
      }

      return NextResponse.json({ ok: true, status, topic, paymentRequestId: existing.id, activationPending: true });
    }
  }

  return NextResponse.json({ ok: true, status, topic, paymentRequestId: existing.id });
}

export async function GET(request: NextRequest) {
  return POST(request);
}
