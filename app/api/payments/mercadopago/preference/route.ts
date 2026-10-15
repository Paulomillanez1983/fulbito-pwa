import { NextResponse, type NextRequest } from "next/server";
import { CODIGO_TORNEO_COMPLETO, MENSAJE_TORNEO_COMPLETO, lugarEnElTorneo } from "@/lib/lugar-en-el-torneo";
import { createMercadoPagoPreference, mercadoPagoAccessToken, mercadoPagoEnabledForUser, mercadoPagoFriendlyError, mercadoPagoPayerEmail } from "@/lib/mercadopago";
import { mergePaymentPlans, planesQueLaCuentaYaUso, resolveMercadoPagoMetadata } from "@/lib/payments";
import { readJsonObject } from "@/lib/request-json";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BillingPlanCode, BillingPlanSetting, BillingPromotion, PaymentRequest } from "@/lib/types";

// Agregar una vertical nueva obliga a sumarla en LOS DOS lugares: si falta el plan,
// el checkout responde "Plan invalido"; si falta el destino, "Destino invalido".
// Los comercios NO estan aca a proposito: el directorio es gratis y no se cobra.
const allowedPlanCodes: BillingPlanCode[] = ["team_pro", "tournament_pro", "featured_venue", "sponsor", "professor_pro"];
const allowedTargetTypes = ["team", "tournament", "venue", "sponsor", "professor"] as const;

function isPlanCode(value: string): value is BillingPlanCode {
  return allowedPlanCodes.includes(value as BillingPlanCode);
}

function isTargetType(value: string): value is PaymentRequest["target_type"] {
  return allowedTargetTypes.includes(value as PaymentRequest["target_type"]);
}

function validAmountForPlan(amount: number, monthlyAmount: number, metadata: Record<string, unknown>) {
  const billingPeriod = String(metadata.billing_period || "monthly");
  if (billingPeriod === "annual") return amount === monthlyAmount * 11;
  return amount === monthlyAmount;
}

/*
 * ¿ESTE PAGO ES PARA ENTRAR A UNA COPA? (15/10/2026).
 *
 * El guardia del cupo solo puede aplicar cuando la solicitud apunta a inscribir un equipo en un torneo. Eso
 * viaja en DOS llaves del metadata, las dos legitimas del cliente y las que despues lee la aprobacion
 * (`applyPostApprovalActions`): `mercadopago_post_approval_team_enrollment` cuando el equipo ya existe, y
 * `mercadopago_fulfillment_draft` cuando el equipo se crea dentro del checkout. Los otros pagos -cancha,
 * torneo propio, equipo suelto, sponsor, profesor- no traen ninguna de las dos, asi que el guardia no los
 * toca: no hay retroceso en esos caminos.
 */
function torneoDeInscripcion(planCode: string, targetType: string, metadata: Record<string, unknown>): string | null {
  if (planCode !== "team_pro" || targetType !== "team") return null;
  for (const clave of ["mercadopago_post_approval_team_enrollment", "mercadopago_fulfillment_draft"]) {
    const detalle = metadata[clave];
    if (!detalle || typeof detalle !== "object") continue;
    const tournamentId = (detalle as Record<string, unknown>).tournamentId;
    if (typeof tournamentId === "string" && tournamentId.trim()) return tournamentId.trim();
  }
  return null;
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
  // Se guarda aparte y NUNCA se persiste tal cual: el metadata final lo construye
  // `resolveMercadoPagoMetadata`, que deriva en el servidor la duracion del beneficio.
  const clientMetadata = typeof body.metadata === "object" && body.metadata ? body.metadata as Record<string, unknown> : {};

  if (!isPlanCode(planCode)) return NextResponse.json({ error: "Plan invalido." }, { status: 400 });
  if (!isTargetType(targetType)) return NextResponse.json({ error: "Destino invalido." }, { status: 400 });
  if (!title) return NextResponse.json({ error: "Falta el titulo del pago." }, { status: 400 });
  if (amount <= 0) return NextResponse.json({ error: "Mercado Pago solo aplica a importes mayores a cero." }, { status: 400 });

  const [settingsResult, promotionsResult] = await Promise.all([
    /* Sin filtro is_active: mergePaymentPlans necesita ver la fila desactivada para OCULTAR el plan.
       Filtrandola, una fila apagada se ve igual que una que no existe y cae al precio del codigo. */
    supabase.from("billing_plan_settings").select("*").order("sort_order", { ascending: true }),
    supabase.from("billing_promotions").select("*").eq("is_active", true)
  ]);
  if (settingsResult.error) return NextResponse.json({ error: settingsResult.error.message }, { status: 400 });
  if (promotionsResult.error) return NextResponse.json({ error: promotionsResult.error.message }, { status: 400 });
  /*
    LA MISMA CUENTA VE EL MISMO PRECIO QUE EL SERVIDOR LE COBRA (08/10/2026).

    La promo de primer mes es UNA VEZ POR CUENTA: si esta cuenta ya uso el plan, no se le aplica. El cliente
    ya dejo de ofrecerla (`planesQueLaCuentaYaUso`, en `lib/payments.ts`); si el servidor la aplicara igual,
    el importe que manda la pantalla -el precio liso- no coincidiria con el que el servidor calcula -el 50%-
    y el cobro se caeria con "El importe no coincide con el precio vigente del plan". Se resuelve con las DOS
    huellas de la cuenta: beneficios (vigentes o vencidos) y pagos aprobados.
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
  const metadata = resolveMercadoPagoMetadata(plan, clientMetadata);
  if (!validAmountForPlan(amount, plan.amount, metadata)) {
    return NextResponse.json({ error: "El importe no coincide con el precio vigente del plan." }, { status: 400 });
  }

  /*
   * NO SE EMPIEZA A PAGAR PARA ENTRAR A UNA COPA SIN LUGAR (15/10/2026).
   *
   * El defecto que esto corta: hoy la inscripcion ocurre DESPUES de aprobar el pago y, con la copa llena, el
   * trigger de la base la corta, no se crea el beneficio y se relanza: el equipo pago, no tiene Equipo Pro y
   * no juega, y la plata no vuelve. Aca se corta ANTES: sin lugar, no se crea la preferencia ni se cobra un
   * peso, y la persona recibe el motivo en castellano en vez del volcado tecnico del trigger.
   *
   * Solo aplica cuando el pago apunta a ENTRAR a un torneo (`torneoDeInscripcion`); los otros caminos no
   * traen la copa en el metadata y siguen exactamente igual. El criterio vive en UN solo lugar
   * (`lib/lugar-en-el-torneo.ts`), que es el mismo que usan la ruta de inscripcion y la pantalla.
   *
   * SI EL CUPO NO SE PUEDE LEER, NO SE BLOQUEA EL PAGO: un fallo de lectura no puede frenar un cobro
   * legitimo. La base sigue siendo el ultimo guardia (regla de la casa: no tengamos retrocesos).
   */
  const torneoDelPago = torneoDeInscripcion(planCode, targetType, metadata);
  if (torneoDelPago) {
    const lugar = await lugarEnElTorneo(supabase, torneoDelPago).catch(() => null);
    if (lugar && !lugar.hayLugar) {
      return NextResponse.json({ error: MENSAJE_TORNEO_COMPLETO, code: CODIGO_TORNEO_COMPLETO }, { status: 409 });
    }
  }

  const existing = await supabase
    .from("payment_requests")
    .select("id")
    .eq("requester_id", auth.user.id)
    .eq("plan_code", planCode)
    .in("status", ["checkout_pending", "pending_review"])
    .limit(1)
    .maybeSingle();
  if (existing.error) return NextResponse.json({ error: existing.error.message }, { status: 400 });
  if (existing.data) return NextResponse.json({ error: "Ya tenes un pago pendiente para este plan." }, { status: 409 });

  const { data: created, error: createError } = await supabase
    .from("payment_requests")
    .insert({
      requester_id: auth.user.id,
      plan_code: planCode,
      target_type: targetType,
      target_id: targetId,
      title,
      amount,
      status: "checkout_pending",
      payer_note: note || "Pago iniciado con Mercado Pago.",
      metadata: {
        ...metadata,
        payment_provider: "mercadopago",
        mercadopago_checkout_kind: "checkout_pro"
      },
      payment_provider: "mercadopago",
      provider_status: "checkout_created"
    })
    .select()
    .single();
  if (createError) return NextResponse.json({ error: createError.message }, { status: 400 });

  const siteOrigin = request.nextUrl.origin;
  try {
    const returnUrl = `${siteOrigin}/api/payments/mercadopago/return?payment_request_id=${encodeURIComponent(created.id)}`;
    /*
     * LO QUE EL PAGADOR LEE EN LA PANTALLA DE MERCADO PAGO
     *
     * Medido en el telefono: ahi solo aparecia "Equipo Pro - Villa C" y el importe. Ni que incluia ni
     * por cuanto tiempo, en el momento exacto en que la persona decide pagar.
     *
     * `description` se arma con el periodo y con lo que el plan realmente incluye, y se recorta para
     * no pasarse del limite del campo. `statementDescriptor` es aparte: es como aparece el cobro en
     * el resumen de la tarjeta, y declararlo evita que el pagador vea un texto irreconocible y lo
     * desconozca.
     */
    const periodo = metadata.billing_period === "annual" ? "Anual (12 meses)" : "Mensual";
    const description = `${periodo}. ${plan.description ?? ""}`.trim().slice(0, 240);

    const preference = await createMercadoPagoPreference({
      title,
      description,
      statementDescriptor: "FULBITOARENA",
      amount,
      purpose: "wallet_purchase",
      externalReference: created.id,
      payerEmail: mercadoPagoPayerEmail(auth.user.email),
      successUrl: returnUrl,
      failureUrl: returnUrl,
      pendingUrl: returnUrl,
      notificationUrl: `${siteOrigin}/api/payments/mercadopago/webhook`,
      metadata: {
        payment_request_id: created.id,
        plan_code: planCode,
        target_type: targetType,
        target_id: targetId
      }
    });
    const checkoutUrl = preference.init_point || preference.sandbox_init_point || null;
    const { data: updated, error: updateError } = await supabase
      .from("payment_requests")
      .update({
        provider_preference_id: preference.id,
        provider_status: "preference_created",
        external_reference: created.id,
        checkout_url: checkoutUrl
      })
      .eq("id", created.id)
      .select()
      .single();
    if (updateError) throw updateError;
    return NextResponse.json({ request: updated as PaymentRequest, preference, checkoutUrl });
  } catch (error) {
    const friendlyError = mercadoPagoFriendlyError(error);
    await supabase
      .from("payment_requests")
      .update({
        status: "cancelled",
        provider_status: "preference_error",
        admin_note: friendlyError
      })
      .eq("id", created.id);
    return NextResponse.json({ error: friendlyError }, { status: 502 });
  }
}
