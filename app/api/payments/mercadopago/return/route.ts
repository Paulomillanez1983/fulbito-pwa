import { NextResponse, type NextRequest } from "next/server";
import { fulfillApprovedPayment, notifyPaymentReview, paymentReviewMessage } from "@/lib/payment-fulfillment";
import { getMercadoPagoPayment, getMercadoPagoPreapproval, mercadoPagoAccessToken } from "@/lib/mercadopago";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { PaymentRequest } from "@/lib/types";

function valueAsString(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function redirectHome(request: NextRequest, paymentStatus: string) {
  const url = new URL("/", request.nextUrl.origin);
  url.searchParams.set("payment", paymentStatus);
  return NextResponse.redirect(url);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error || "Error desconocido");
}

function metadataRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function roundedAmount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Math.round(Number(value));
  return null;
}

/**
 * Importe que Mercado Pago dice haber cobrado. El webhook usa la misma regla; aca se repite para que
 * el retorno no apruebe un pago cuyo importe no coincida con el de la solicitud.
 */
function paymentPaidAmount(payload: Record<string, unknown>) {
  const direct = roundedAmount(payload.transaction_amount);
  if (direct !== null) return direct;
  const autoRecurring = payload.auto_recurring;
  if (autoRecurring && typeof autoRecurring === "object") {
    return roundedAmount((autoRecurring as Record<string, unknown>).transaction_amount);
  }
  return null;
}

function actualPreapprovalReference(payload: Record<string, unknown> | null) {
  if (!payload) return "";
  return valueAsString(payload.preapproval_id)
    || valueAsString(payload.subscription_id);
}

function planReference(payload: Record<string, unknown> | null) {
  if (!payload) return "";
  return valueAsString(payload.preapproval_plan_id)
    || valueAsString(payload.preference_id);
}

export async function GET(request: NextRequest) {
  if (!mercadoPagoAccessToken()) return redirectHome(request, "mercadopago-config-error");

  const service = createSupabaseServiceClient();
  if (!service) return redirectHome(request, "mercadopago-server-error");

  const paymentRequestId = request.nextUrl.searchParams.get("payment_request_id");
  const returnedPreapprovalId = request.nextUrl.searchParams.get("preapproval_id") || "";
  const returnedPreapprovalPlanId = request.nextUrl.searchParams.get("preapproval_plan_id") || "";
  const preferenceId = request.nextUrl.searchParams.get("preference_id") || returnedPreapprovalId || returnedPreapprovalPlanId;
  const collectionId = request.nextUrl.searchParams.get("collection_id") || request.nextUrl.searchParams.get("payment_id");

  let query = service.from("payment_requests").select("*");
  if (paymentRequestId) {
    query = query.eq("id", paymentRequestId);
  } else if (preferenceId) {
    query = query.eq("provider_subscription_id", preferenceId);
  } else {
    return redirectHome(request, "mercadopago-missing-reference");
  }

  const { data: requestRow, error: requestError } = await query.maybeSingle();
  if (requestError || !requestRow) return redirectHome(request, "mercadopago-request-not-found");

  const existing = requestRow as PaymentRequest;
  const existingMetadata = metadataRecord(existing.metadata);
  const storedPlanId = valueAsString(existingMetadata.mercadopago_preapproval_plan_id);
  const storedPreapprovalId = valueAsString(existingMetadata.mercadopago_preapproval_id);
  const planCheckout = existingMetadata.mercadopago_checkout_kind === "preapproval_plan" || (storedPlanId && storedPlanId === existing.provider_subscription_id);
  const storedSubscriptionId = existing.provider_subscription_id && existing.provider_subscription_id !== storedPlanId ? existing.provider_subscription_id : "";
  const subscriptionIdToFetch = returnedPreapprovalId || storedPreapprovalId || storedSubscriptionId || (!planCheckout ? existing.provider_subscription_id || "" : "");
  const subscriptionReturn = !collectionId && Boolean(subscriptionIdToFetch);
  const providerPayload = collectionId
    ? await getMercadoPagoPayment(collectionId).catch((error) => {
      console.error("[mercadopago-return-payment]", { error: error instanceof Error ? error.message : String(error), collectionId });
      return null;
    })
    : subscriptionReturn
      ? await getMercadoPagoPreapproval(subscriptionIdToFetch).catch((error) => {
      if (existing.provider_status === "active") {
        console.warn("[mercadopago-return-preapproval-cached]", { error: error instanceof Error ? error.message : String(error), subscriptionId: subscriptionIdToFetch });
        return {
          id: subscriptionIdToFetch,
          status: "active",
          external_reference: existing.external_reference ?? existing.id,
          recovered_from_cached_provider_status: true
        };
      }
      console.error("[mercadopago-return-preapproval]", { error: error instanceof Error ? error.message : String(error), subscriptionId: subscriptionIdToFetch });
      return null;
    })
      : null;
  if (!providerPayload) {
    await service
      .from("payment_requests")
      .update({
        provider_event_type: "return",
        provider_status: "checkout_returned_without_approval",
        webhook_received_at: new Date().toISOString()
      })
      .eq("id", existing.id)
      .eq("status", "checkout_pending");
    return redirectHome(request, "mercadopago-pending");
  }

  const status = valueAsString(providerPayload.status) || request.nextUrl.searchParams.get("collection_status") || "unknown";
  /*
   * El retorno es publico: cualquiera puede llamarlo con su payment_request_id y el collection_id de
   * OTRO pago aprobado. La aprobacion solo vale si el pago que informa Mercado Pago apunta a esta
   * solicitud (external_reference == id) y si el importe coincide, igual que en el webhook.
   */
  const payloadRecord = providerPayload as Record<string, unknown>;
  const paidReference = valueAsString(payloadRecord.external_reference);
  const expectedReferences = [existing.id, valueAsString(existing.external_reference)].filter(Boolean);
  const referenceMismatch = Boolean(collectionId) && !(paidReference && expectedReferences.includes(paidReference));
  const paidAmount = collectionId ? paymentPaidAmount(payloadRecord) : null;
  const expectedAmount = Math.round(Number(existing.amount) || 0);
  const amountMismatch = Boolean(collectionId) && paidAmount !== null && expectedAmount > 0 && paidAmount !== expectedAmount;
  const paymentMismatch = referenceMismatch || amountMismatch;
  const approved = !paymentMismatch && (status === "approved" || status === "authorized" || status === "active");
  const rejected = !paymentMismatch && ["rejected", "cancelled", "refunded", "charged_back", "paused"].includes(status);
  const payloadPreapprovalId = collectionId ? actualPreapprovalReference(providerPayload) : valueAsString(providerPayload.id);
  const payloadPlanId = returnedPreapprovalPlanId || planReference(providerPayload) || storedPlanId;
  const nextPreapprovalId = returnedPreapprovalId || payloadPreapprovalId || storedPreapprovalId;
  const nextMetadata = {
    ...existingMetadata,
    ...(payloadPlanId ? { mercadopago_preapproval_plan_id: payloadPlanId } : {}),
    ...(nextPreapprovalId && nextPreapprovalId !== payloadPlanId ? { mercadopago_preapproval_id: nextPreapprovalId } : {})
  };
  const updates: Partial<PaymentRequest> & Record<string, unknown> = {
    provider_event_type: subscriptionReturn ? "preapproval_return" : collectionId ? "payment_return" : "return",
    provider_payment_id: collectionId || existing.provider_payment_id,
    provider_status: paymentMismatch ? (referenceMismatch ? "reference_mismatch" : "amount_mismatch") : status,
    provider_payload: providerPayload,
    metadata: nextMetadata,
    webhook_received_at: new Date().toISOString()
  };

  if (nextPreapprovalId && nextPreapprovalId !== payloadPlanId) {
    updates.provider_subscription_id = nextPreapprovalId;
  } else if (preferenceId && !existing.provider_subscription_id) {
    updates.provider_subscription_id = preferenceId;
  }
  if (approved) {
    updates.status = "approved";
    updates.reviewed_at = new Date().toISOString();
    updates.admin_note = subscriptionReturn ? "Suscripcion autorizada por Mercado Pago." : "Pago aprobado automaticamente por Mercado Pago.";
  } else if (rejected) {
    updates.status = "rejected";
    updates.admin_note = `Mercado Pago informo estado ${status}.`;
  }

  if (paymentMismatch) {
    updates.admin_note = referenceMismatch
      ? "Mercado Pago devolvio un pago que no corresponde a esta solicitud (referencia distinta o faltante). No se acredito."
      : `Mercado Pago informo un importe de ${paidAmount} pero el plan esperaba ${expectedAmount}. No se acredito: requiere revision manual.`;
  }

  const { data: updated, error: updateError } = await service
    .from("payment_requests")
    .update(updates)
    .eq("id", existing.id)
    .select()
    .single();
  if (updateError || !updated) return redirectHome(request, "mercadopago-update-error");

  const needsFulfillment = existing.status !== "approved" || (!existing.target_id && Boolean(existing.metadata?.mercadopago_fulfillment_draft));
  if (approved && needsFulfillment) {
    try {
      const fulfilled = await fulfillApprovedPayment({ existing: updated as PaymentRequest, reviewerId: null, supabase: service });
      await notifyPaymentReview({
        existing: fulfilled,
        messageBody: paymentReviewMessage(fulfilled, "approved"),
        reviewerId: null,
        status: "approved",
        supabase: service
      });
    } catch (error) {
      const message = errorMessage(error);
      console.error("[mercadopago-return-fulfillment]", {
        paymentRequestId: existing.id,
        error: message
      });
      await service
        .from("payment_requests")
        .update({
          provider_status: "approved_activation_pending",
          admin_note: `Mercado Pago aprobado. Activacion pendiente: ${message}`,
          webhook_received_at: new Date().toISOString()
        })
        .eq("id", existing.id);
      return redirectHome(request, "mercadopago-activation-pending");
    }
  }

  return redirectHome(request, approved ? "mercadopago-approved" : rejected ? "mercadopago-failure" : "mercadopago-pending");
}
