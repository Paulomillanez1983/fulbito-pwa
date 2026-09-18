import { NextResponse, type NextRequest } from "next/server";
import { cancelMercadoPagoPreapproval, getMercadoPagoPreapproval, mercadoPagoAccessToken } from "@/lib/mercadopago";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import type { PaymentRequest } from "@/lib/types";

const approvedStatuses = new Set(["approved", "authorized"]);
const rejectedStatuses = new Set(["rejected", "cancelled", "refunded", "charged_back", "paused"]);
const cancellableLocalStatuses = ["pending_review", "checkout_pending"] as const;

function valueAsString(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function metadataRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Tenes que entrar con Google." }, { status: 401 });
  const service = createSupabaseServiceClient();
  if (!service) {
    console.error("[mercadopago-cancel-checkout-config]", {
      error: "missing_supabase_service_role",
      requesterId: auth.user.id
    });
    return NextResponse.json({
      error: "Falta configurar la clave privada de Supabase para limpiar checkouts pendientes.",
      reason: "missing_supabase_service_role"
    }, { status: 503 });
  }

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const paymentRequestId = String(body.paymentRequestId || "").trim();
  if (!paymentRequestId) return NextResponse.json({ error: "Falta paymentRequestId." }, { status: 400 });

  const { data: existingData, error: existingError } = await service
    .from("payment_requests")
    .select("*")
    .eq("id", paymentRequestId)
    .eq("requester_id", auth.user.id)
    .maybeSingle();
  if (existingError) {
    console.error("[mercadopago-cancel-checkout-select]", {
      error: existingError.message,
      paymentRequestId,
      requesterId: auth.user.id
    });
    return NextResponse.json({ error: existingError.message, reason: "select_failed" }, { status: 400 });
  }
  if (!existingData) return NextResponse.json({ cancelled: false, reason: "not_found" }, { status: 404 });

  const existing = existingData as PaymentRequest;
  if (existing.status === "pending_review") {
    const { data: updated, error: updateError } = await service
      .from("payment_requests")
      .update({
        status: "cancelled",
        admin_note: "Usuario cancelo una solicitud pendiente para volver a probar el flujo de pago.",
        webhook_received_at: new Date().toISOString()
      })
      .eq("id", existing.id)
      .eq("requester_id", auth.user.id)
      .eq("status", "pending_review")
      .select()
      .maybeSingle();
    if (updateError || !updated) {
      console.error("[mercadopago-cancel-manual-request]", {
        error: updateError?.message || "missing_updated_row",
        paymentRequestId: existing.id,
        requesterId: auth.user.id,
        currentStatus: existing.status
      });
      return NextResponse.json({
        error: updateError?.message || "No se pudo cancelar la solicitud.",
        reason: updateError ? "update_failed" : "not_updated",
        status: existing.status
      }, { status: updateError ? 400 : 409 });
    }

    return NextResponse.json({ cancelled: true, request: updated as PaymentRequest });
  }

  if (existing.status !== "checkout_pending" || existing.payment_provider !== "mercadopago") {
    return NextResponse.json({ cancelled: false, status: existing.status, reason: "not_pending" });
  }

  let providerPayload: Record<string, unknown> | null = null;
  let providerStatus = "checkout_abandoned_by_user";
  const metadata = metadataRecord(existing.metadata);
  const planId = valueAsString(metadata.mercadopago_preapproval_plan_id);
  const preapprovalId = valueAsString(metadata.mercadopago_preapproval_id);
  const subscriptionId = preapprovalId || (existing.provider_subscription_id && existing.provider_subscription_id !== planId ? existing.provider_subscription_id : "");

  if (subscriptionId && mercadoPagoAccessToken()) {
    providerPayload = await getMercadoPagoPreapproval(subscriptionId).catch((error) => {
      console.error("[mercadopago-cancel-checkout-status]", {
        error: error instanceof Error ? error.message : String(error),
        paymentRequestId: existing.id,
        subscriptionId
      });
      return null;
    });
    providerStatus = valueAsString(providerPayload?.status) || providerStatus;
    if (approvedStatuses.has(providerStatus)) {
      return NextResponse.json({
        cancelled: false,
        status: providerStatus,
        reason: "provider_already_approved",
        error: "Mercado Pago ya aprobo esta suscripcion. Actualiza la pantalla."
      }, { status: 409 });
    }
    if (!rejectedStatuses.has(providerStatus)) {
      providerPayload = await cancelMercadoPagoPreapproval(subscriptionId).catch((error) => {
        console.error("[mercadopago-cancel-checkout-provider]", {
          error: error instanceof Error ? error.message : String(error),
          paymentRequestId: existing.id,
          subscriptionId
        });
        return providerPayload;
      });
      providerStatus = valueAsString(providerPayload?.status) || "checkout_abandoned_by_user";
    }
  }

  const { data: updated, error: updateError } = await service
    .from("payment_requests")
    .update({
      status: "cancelled",
      provider_event_type: "user_abandoned_checkout",
      provider_status: providerStatus === "cancelled" ? "checkout_cancelled_by_user" : providerStatus,
      provider_payload: providerPayload ?? {
        status: providerStatus,
        reason: "user_abandoned_checkout",
        source: "fulbito_cancel_checkout"
      },
      admin_note: "Usuario volvio a Fulbito sin aprobar Mercado Pago.",
      webhook_received_at: new Date().toISOString()
    })
    .eq("id", existing.id)
    .eq("requester_id", auth.user.id)
    .in("status", [...cancellableLocalStatuses])
    .select()
    .maybeSingle();
  if (updateError || !updated) {
    console.error("[mercadopago-cancel-checkout-update]", {
      error: updateError?.message || "missing_updated_row",
      paymentRequestId: existing.id,
      requesterId: auth.user.id,
      currentStatus: existing.status,
      providerStatus
    });
    return NextResponse.json({
      error: updateError?.message || "No se pudo cancelar el checkout.",
      reason: updateError ? "update_failed" : "not_updated",
      status: existing.status,
      providerStatus
    }, { status: updateError ? 400 : 409 });
  }

  return NextResponse.json({ cancelled: true, request: updated as PaymentRequest });
}
