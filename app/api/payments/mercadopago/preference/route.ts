import { NextResponse, type NextRequest } from "next/server";
import { CODIGO_TORNEO_COMPLETO, MENSAJE_TORNEO_COMPLETO, lugarEnElTorneo } from "@/lib/lugar-en-el-torneo";
import { createMercadoPagoPreference, mercadoPagoAccessToken, mercadoPagoEnabledForUser, mercadoPagoFriendlyError, mercadoPagoPayerEmail } from "@/lib/mercadopago";
import { mergePaymentPlans, planesQueLaCuentaYaUso, resolveMercadoPagoMetadata } from "@/lib/payments";
import { readJsonObject } from "@/lib/request-json";
import { liberarReservasVencidas } from "@/lib/reserva-de-plaza";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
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

/**
 * ¿La base rechazo la RESERVA DE PLAZA por CUPO? (16/10/2026).
 *
 * El trigger `app_private.validar_cupo_de_la_copa` levanta la excepcion con `errcode = 'P0001'`; segun por
 * donde viaje, el codigo aparece en `error.code` o queda dentro de `error.message`. Se miran los DOS, para no
 * confundir "la copa esta llena" -que es una respuesta de producto- con cualquier otro fallo de la base, que
 * NO tiene que disfrazarse de copa llena. El texto del trigger ("ya tiene sus N equipos") es la segunda red,
 * por si el codigo no llegara.
 */
function esCupoLleno(error: { code?: string | null; message?: string | null } | null) {
  if (!error) return false;
  return error.code === "P0001" || /P0001|ya tiene sus \d+ equipos/.test(`${error.message ?? ""}`);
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
      /*
       * LA COPA APARECE LLENA: PRIMERO SE DEVUELVE AL CUPO LA PLAZA QUE UN PAGO ABANDONADO DEJO TOMADA (16/10/2026).
       *
       * ESTO NO ES UN ATAJO PARA SALTEAR EL CUPO. Es exactamente lo contrario: es lo que devuelve al cupo una
       * plaza que un pago abandonado dejo reservada. Una reserva `tournament_teams.pending` OCUPA lugar, y
       * hasta hoy solo la liberaba la reconciliacion, que corre UNA vez por dia (plan Hobby,
       * `docs/RUTAS-Y-APIS.md:585`): el ultimo lugar quedaba bloqueado hasta 24 h por un cobro que nunca paso,
       * y el proximo equipo que SI quiere pagar recibia "copa completa".
       *
       * SE LIBERA PREGUNTANDOLE A MERCADO PAGO, no a ciegas: `liberarReservasVencidas` solo baja a `withdrawn`
       * las reservas vencidas cuyo cobro el proveedor NO da por aprobado; ante la duda o un error de red, la
       * conserva. Asi, un pago aprobado cuyo webhook todavia no llego NO se pierde.
       *
       * SOLO CUANDO LA COPA APARECE LLENA Y SOLO DESDE UNA RUTA AUTENTICADA. No se corre en cada request -es
       * mas caro y no hace falta-, y no se llama desde la landing publica de invitacion (`app/i/[code]`,
       * `lib/invite-preview.ts`): esa pagina es publica y sin sesion, y no puede disparar consultas a Mercado
       * Pago porque se podria abusar.
       *
       * SE VUELVE A MEDIR DESPUES DE LIBERAR: si aparecio lugar, el pago sigue normalmente; solo si sigue
       * llena se responde el 409 de producto. SI LA LIBERACION FALLA, NO SE ROMPE EL PAGO: la base sigue
       * siendo el ultimo guardia (regla de la casa: no tengamos retrocesos).
       *
       * La liberacion toca reservas de OTROS equipos, asi que va con la clave de servicio -la sesion del que
       * paga no puede escribir la fila de otro-. La ruta ya exige sesion (`auth.user`), que es lo que la
       * mantiene fuera del alcance de quien no esta logueado.
       */
      const supabaseDelCupo = createSupabaseServiceClient() ?? supabase;
      await liberarReservasVencidas(supabaseDelCupo, torneoDelPago).catch(() => 0);
      const lugarTrasLiberar = await lugarEnElTorneo(supabase, torneoDelPago).catch(() => null);
      if (lugarTrasLiberar && !lugarTrasLiberar.hayLugar) {
        return NextResponse.json({ error: MENSAJE_TORNEO_COMPLETO, code: CODIGO_TORNEO_COMPLETO }, { status: 409 });
      }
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

  /*
   * RESERVAR LA PLAZA ANTES DE COBRAR (16/10/2026).
   *
   * EL DEFECTO QUE ESTO CIERRA. El guardia de arriba es una FOTO: entre que se lee el cupo y que Mercado Pago
   * aprueba el pago pasa TODO el tiempo que la persona tarda en pagar, y en el medio entra cualquier otro
   * equipo. Dos equipos podian pasar el guardia a la vez, pagar los dos, y al segundo la base le cortaba la
   * inscripcion DESPUES de aprobado el pago (`applyPostApprovalActions`) y se relanzaba: pago, no tiene Equipo
   * Pro y no juega, y la plata no vuelve.
   *
   * LA PLAZA QUEDA RESERVADA MIENTRAS SE PAGA. Se hace un upsert en `tournament_teams` con `status: "pending"`
   * sobre su clave real (`tournament_id,team_id`). `pending` OCUPA lugar en el trigger de la copa
   * (`app_private.validar_cupo_de_la_copa`), asi que al segundo equipo que intente el ultimo lugar lo rechaza
   * LA BASE en una sola operacion -errcode `P0001`-, sin ventana entre leer y escribir: el codigo no puede
   * carrerear contra si mismo. La aprobacion despues escribe `approved` sobre ESTA MISMA fila (mismo
   * `onConflict`), asi que la reserva se CONSUME y nunca queda una segunda.
   *
   * SE RESERVA CON LA SESION DEL USUARIO, no con service role: la politica de INSERT de `tournament_teams` es
   * `app_private.owns_team(team_id) or app_private.can_manage_tournament(tournament_id)`, y quien paga es el
   * dueno del equipo.
   *
   * -----
   * POR QUE LA RESERVA VA DESPUES DEL INSERT DE `payment_requests` (16/10/2026).
   *
   * El pedido era reservar ANTES del insert. Se probo y no se puede, y el motivo hay que dejarlo escrito
   * porque ya no se ve leyendo el codigo solo: la politica de INSERT de `payment_requests` -la que protege la
   * via de TRANSFERENCIA- termina en `and not app_private.la_copa_del_pago_esta_llena(metadata, target_id)`.
   * Esa funcion cuenta `approved` + `pending` del torneo EXCLUYENDO la fila del propio equipo, justamente para
   * que un equipo con su plaza reservada no se bloquee a si mismo. Con la version anterior de esa funcion
   * -sin el `target_id`- reservar PRIMERO habria hecho que la cuenta llegara al cupo y la politica rechazara
   * el propio `payment_requests`: el equipo que gano el ultimo lugar no podia pagar nunca.
   *
   * CON LA FUNCION CORREGIDA, LOS DOS ORDENES FUNCIONAN. Se deja DESPUES porque es el orden verificado y no
   * hay motivo para tocar la ruta de la plata, y porque la invariante que importa se cumple igual:
   * NADIE VIAJA A MERCADO PAGO SIN SU PLAZA TOMADA -la reserva va antes de crear la preferencia, no antes de
   * la solicitud-. Si la reserva se cae por cupo, se cancela la solicitud recien creada y se devuelve el MISMO
   * 409 de producto.
   * -----
   *
   * ORDEN: despues del chequeo de "ya tenes un pago pendiente" y ANTES de crear la preferencia de cobro. La
   * regla que importa es "reservar antes de COBRAR": nadie viaja a Mercado Pago sin su plaza tomada.
   *
   * SOLO CUANDO EL EQUIPO YA EXISTE (`targetId`): si el equipo se crea dentro del checkout todavia no hay
   * `team_id` que reservar, y esa fila la sigue creando la aprobacion como siempre.
   *
   * LA VIA DE TRANSFERENCIA NO PASA POR ACA: esa solicitud la inserta el NAVEGADOR contra `payment_requests`
   * (`components/user-menu.tsx`), sin ruta nuestra, asi que no se le puede reservar plaza desde el codigo. Su
   * unico guardia es la politica de la tabla, `app_private.la_copa_del_pago_esta_llena`, que ya vive en la
   * migracion del cupo.
   */
  let plazaReservada: { tournamentId: string; teamId: string } | null = null;
  if (torneoDelPago && targetId) {
    const { error: reservaError } = await supabase
      .from("tournament_teams")
      .upsert(
        { tournament_id: torneoDelPago, team_id: targetId, status: "pending" },
        { onConflict: "tournament_id,team_id" }
      );
    if (reservaError) {
      /* No se puede reservar el lugar: se cancela la solicitud recien creada para no dejarla colgada. */
      await supabase
        .from("payment_requests")
        .update({
          status: "cancelled",
          provider_status: "tournament_full",
          admin_note: esCupoLleno(reservaError) ? MENSAJE_TORNEO_COMPLETO : reservaError.message
        })
        .eq("id", created.id);
      if (esCupoLleno(reservaError)) {
        return NextResponse.json({ error: MENSAJE_TORNEO_COMPLETO, code: CODIGO_TORNEO_COMPLETO }, { status: 409 });
      }
      return NextResponse.json({ error: reservaError.message }, { status: 400 });
    }
    plazaReservada = { tournamentId: torneoDelPago, teamId: targetId };
  }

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
    /*
     * LIBERAR LA RESERVA SI EL COBRO NI EMPEZO (16/10/2026). Si la preferencia no se pudo crear, este pago
     * nunca va a existir: dejar la plaza reservada la bloquearia para siempre y el proximo equipo veria la copa
     * llena por un cobro que no paso. Se libera la MISMA fila que reservamos, y solo si sigue en `pending`
     * -jamas una `approved`-.
     */
    if (plazaReservada) {
      await supabase
        .from("tournament_teams")
        .update({ status: "withdrawn" })
        .eq("tournament_id", plazaReservada.tournamentId)
        .eq("team_id", plazaReservada.teamId)
        .eq("status", "pending");
    }
    return NextResponse.json({ error: friendlyError }, { status: 502 });
  }
}
