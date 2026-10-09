import { NextResponse, type NextRequest } from "next/server";
import { createMercadoPagoPreapprovalPlan, mercadoPagoAccessToken, mercadoPagoEnabledForUser, mercadoPagoFriendlyError } from "@/lib/mercadopago";
import { mergePaymentPlans, planesQueLaCuentaYaUso } from "@/lib/payments";
import { readJsonObject } from "@/lib/request-json";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BillingPlanCode, BillingPlanSetting, BillingPromotion, PaymentRequest } from "@/lib/types";

const allowedPlanCodes: BillingPlanCode[] = ["team_pro", "tournament_pro", "featured_venue"];
const allowedTargetTypes = ["team", "tournament", "venue"] as const;
type SubscriptionTargetType = typeof allowedTargetTypes[number];

function isPlanCode(value: string): value is BillingPlanCode {
  return allowedPlanCodes.includes(value as BillingPlanCode);
}

function isTargetType(value: string): value is SubscriptionTargetType {
  return allowedTargetTypes.includes(value as SubscriptionTargetType);
}

function hasFulfillmentDraft(metadata: Record<string, unknown>) {
  const draft = metadata.mercadopago_fulfillment_draft;
  if (!draft || typeof draft !== "object") return false;
  const kind = (draft as Record<string, unknown>).kind;
  return kind === "team" || kind === "tournament" || kind === "venue";
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Tenes que entrar con Google." }, { status: 401 });
  if (!mercadoPagoAccessToken()) {
    return NextResponse.json({ error: "Mercado Pago no esta configurado." }, { status: 503 });
  }
  if (!mercadoPagoEnabledForUser(auth.user.email)) {
    return NextResponse.json({ error: "Mercado Pago esta en pruebas internas. Para usuarios sigue como Proximamente." }, { status: 403 });
  }

  const { body, response: bodyError } = await readJsonObject(request);
  if (bodyError) return bodyError;
  const planCode = String(body.planCode || "");
  const targetType = String(body.targetType || "");
  const targetId = String(body.targetId || "").trim() || null;
  const title = String(body.title || "").trim();
  const amount = Math.round(Number(body.amount || 0));
  const note = String(body.note || "").trim();
  const metadata = typeof body.metadata === "object" && body.metadata ? body.metadata as Record<string, unknown> : {};
  const hasDraftTarget = hasFulfillmentDraft(metadata);

  if (!isPlanCode(planCode)) return NextResponse.json({ error: "Plan invalido para suscripcion." }, { status: 400 });
  if (!isTargetType(targetType)) return NextResponse.json({ error: "Destino invalido." }, { status: 400 });
  if (!targetId && !hasDraftTarget) return NextResponse.json({ error: "La suscripcion necesita un beneficio existente o un borrador para crear despues del pago." }, { status: 400 });
  if (!title) return NextResponse.json({ error: "Falta el titulo de la suscripcion." }, { status: 400 });
  if (amount <= 0) return NextResponse.json({ error: "La suscripcion automatica aplica solo a importes mayores a cero." }, { status: 400 });
  if (String(metadata.billing_period || "monthly") !== "monthly") {
    return NextResponse.json({ error: "La suscripcion automatica es mensual. Para anual usa pago unico." }, { status: 400 });
  }

  const [settingsResult, promotionsResult] = await Promise.all([
    /* Sin filtro is_active: mergePaymentPlans necesita ver la fila desactivada para OCULTAR el plan.
       Filtrandola, una fila apagada se ve igual que una que no existe y cae al precio del codigo. */
    supabase.from("billing_plan_settings").select("*").order("sort_order", { ascending: true }),
    supabase.from("billing_promotions").select("*").eq("is_active", true)
  ]);
  if (settingsResult.error) return NextResponse.json({ error: settingsResult.error.message }, { status: 400 });
  if (promotionsResult.error) return NextResponse.json({ error: promotionsResult.error.message }, { status: 400 });
  /*
    LA MISMA CUENTA VE EL MISMO PRECIO QUE EL SERVIDOR LE COBRA (09/10/2026).

    La promo de primer mes es UNA VEZ POR CUENTA: si esta cuenta ya uso el plan, no se le vuelve a
    aplicar. La ruta de pago unico (`preference/route.ts`) ya lo resuelve asi; esta -la suscripcion
    mensual- no lo hacia, y por eso podia aceptar el importe CON descuento de una cuenta que ya lo
    habia usado (`amount !== plan.amount` comparaba contra el precio ya rebajado). Se reusa la MISMA
    consulta y la MISMA funcion que la ruta de pago unico: beneficios de la cuenta (vigentes o vencidos)
    y solicitudes aprobadas. No hay una segunda forma de calcular lo mismo.
  */
  const [entitlementsResult, approvedPaymentsResult] = await Promise.all([
    supabase.from("account_entitlements").select("plan_code").eq("owner_id", auth.user.id),
    supabase.from("payment_requests").select("plan_code").eq("requester_id", auth.user.id).eq("status", "approved")
  ]);
  const planesYaUsados = planesQueLaCuentaYaUso(
    (entitlementsResult.data ?? []) as Array<{ plan_code: BillingPlanCode }>,
    (approvedPaymentsResult.data ?? []) as Array<{ plan_code: BillingPlanCode; status: string }>
  );
  const plans = mergePaymentPlans(
    (settingsResult.data ?? []) as BillingPlanSetting[],
    (promotionsResult.data ?? []) as BillingPromotion[],
    { planesYaUsados }
  );
  const plan = plans.find((item) => item.code === planCode);
  if (!plan) return NextResponse.json({ error: "El plan no esta activo." }, { status: 400 });
  if (amount !== plan.amount) return NextResponse.json({ error: "El importe no coincide con el precio mensual vigente." }, { status: 400 });

  let existingQuery = supabase
    .from("payment_requests")
    .select("id")
    .eq("requester_id", auth.user.id)
    .eq("plan_code", planCode)
    .eq("target_type", targetType)
    .in("status", ["checkout_pending", "pending_review", "approved"])
    .limit(1);
  existingQuery = targetId ? existingQuery.eq("target_id", targetId) : existingQuery.is("target_id", null);
  const existing = await existingQuery.maybeSingle();
  if (existing.error) return NextResponse.json({ error: existing.error.message }, { status: 400 });
  if (existing.data) return NextResponse.json({ error: "Ya existe una solicitud o suscripcion activa para este beneficio." }, { status: 409 });

  const { data: created, error: createError } = await supabase
    .from("payment_requests")
    .insert({
      requester_id: auth.user.id,
      plan_code: planCode,
      target_type: targetType,
      target_id: targetId,
      title,
      amount,
      payer_note: note || "Suscripcion mensual iniciada con Mercado Pago.",
      status: "checkout_pending",
      metadata: {
        ...metadata,
        billing_period: "monthly",
        billing_model: "recurring",
        payment_provider: "mercadopago",
        auto_debit_requested: true
      },
      payment_provider: "mercadopago",
      provider_status: "checkout_created"
    })
    .select()
    .single();
  if (createError) return NextResponse.json({ error: createError.message }, { status: 400 });

  const siteOrigin = request.nextUrl.origin;
  try {
    const preapprovalPlan = await createMercadoPagoPreapprovalPlan({
      reason: title,
      amount,
      externalReference: created.id,
      backUrl: `${siteOrigin}/api/payments/mercadopago/return?payment_request_id=${encodeURIComponent(created.id)}`
    });
    const checkoutUrl = preapprovalPlan.init_point || preapprovalPlan.sandbox_init_point || null;
    if (!checkoutUrl) throw new Error("Mercado Pago no devolvio un enlace de checkout para la suscripcion.");
    const { data: updated, error: updateError } = await supabase
      .from("payment_requests")
      .update({
        provider_subscription_id: preapprovalPlan.id,
        provider_status: preapprovalPlan.status || "preapproval_plan_created",
        external_reference: created.id,
        checkout_url: checkoutUrl,
        metadata: {
          ...(created.metadata ?? {}),
          mercadopago_checkout_kind: "preapproval_plan",
          mercadopago_preapproval_plan_id: preapprovalPlan.id
        }
      })
      .eq("id", created.id)
      .select()
      .single();
    if (updateError) throw updateError;
    return NextResponse.json({ request: updated as PaymentRequest, preapprovalPlan, checkoutUrl });
  } catch (error) {
    const friendlyError = mercadoPagoFriendlyError(error);
    console.error("[mercadopago-subscription]", {
      error: friendlyError,
      planCode,
      targetType,
      targetId,
      requestId: created.id
    });
    await supabase
      .from("payment_requests")
      .update({
        status: "cancelled",
        provider_status: "preapproval_error",
        admin_note: friendlyError
      })
      .eq("id", created.id);
    const configurationError = /modo prueba|cuenta de prueba|comprador|credenciales|email|habilito la suscripcion/i.test(friendlyError);
    const temporaryProviderError = /temporal|normaliza|proba nuevamente/i.test(friendlyError);
    return NextResponse.json({ error: friendlyError }, { status: configurationError ? 400 : temporaryProviderError ? 503 : 502 });
  }
}
