import { NextResponse, type NextRequest } from "next/server";

import { requirePrimaryAdmin } from "@/lib/admin-server";
import { fulfillApprovedPayment, notifyPaymentReview, paymentReviewMessage } from "@/lib/payment-fulfillment";
import type { PaymentRequest } from "@/lib/types";

/**
 * ACREDITAR A MANO UN PAGO QUE YA SE COBRO
 *
 * EL CASO QUE RESUELVE
 *
 * El peor de los tres problemas del dinero: la persona pago, Mercado Pago aprobo, y la activacion
 * del beneficio fallo. Hasta hoy eso dejaba una fila en el panel que decia "MP activacion
 * pendiente", el pago ya figuraba como aprobado -asi que el boton de aprobar quedaba apagado- y no
 * habia ninguna forma de reintentar la entrega. La unica salida era tocar la base a mano.
 *
 * POR QUE NO ALCANZA CON RECONCILIAR
 *
 * Reconciliar vuelve a preguntarle el estado a Mercado Pago. Sirve cuando el estado no llego, pero
 * no cuando el estado llego bien y lo que fallo fue entregar el beneficio: ahi el pago ya esta
 * aprobado y no hay nada nuevo que preguntar. Son dos fallas distintas y necesitan dos acciones
 * distintas.
 *
 * Y TAMBIEN REPARA UNA ACREDITACION A MANO
 *
 * El mismo estado lo produce una acreditacion a mano cuya entrega fallo (ver
 * `app/api/admin/grants/route.ts`): la fila queda aprobada, marcada y sin beneficio. Es el mismo
 * problema, asi que se repara con la misma accion: no hay una segunda forma de reintentar una
 * entrega.
 *
 * POR QUE NO ES UNA VIA PARA APROBAR SIN QUERER
 *
 * Solo acredita lo que YA figura aprobado. Un pago sin aprobar se rechaza con un mensaje que dice
 * que hacer: primero se aprueba en la cola, despues se acredita. Asi, si alguien se equivoca de
 * fila, lo peor que puede pasar es entregar un beneficio que ya estaba pagado.
 *
 * QUE DEJA REGISTRADO
 *
 * Quien lo hizo, cuando y por que. La verificacion de que el pago se cobro la hace la persona
 * afuera, en el panel de Mercado Pago: el sistema no puede inventarla, pero puede exigir que quede
 * escrito quien la hizo.
 *
 * Y es idempotente: `fulfillApprovedPayment` reclama el pago antes de entregar, asi que dos clics
 * seguidos -o un clic y un webhook repetido- no extienden el beneficio dos veces.
 */
export async function POST(request: NextRequest) {
  const { supabase, userId, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const body = await request.json();
  const requestId = String(body.requestId || "").trim();
  const note = String(body.note || "").trim();

  if (!requestId) return NextResponse.json({ error: "Falta el pago." }, { status: 400 });

  const { data: existing, error: existingError } = await supabase
    .from("payment_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();

  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 400 });
  if (!existing) return NextResponse.json({ error: "No se encontro el pago." }, { status: 404 });

  const payment = existing as PaymentRequest;

  if (payment.status !== "approved") {
    return NextResponse.json(
      { error: "Ese pago todavia no figura como aprobado. Aprobalo primero en la cola y despues acreditalo." },
      { status: 400 }
    );
  }

  try {
    await fulfillApprovedPayment({ existing: payment, reviewerId: userId, supabase });
  } catch (falla) {
    return NextResponse.json(
      { error: falla instanceof Error ? falla.message : "No se pudo acreditar el beneficio." },
      { status: 400 }
    );
  }

  // La marca de entrega pendiente se saca SIEMPRE, no solo cuando el cobro vino de Mercado Pago.
  // La marca significa "aprobado y sin entregar", y acaba de entregarse: si quedara, el monitor
  // seguiria contando plata cobrada sin beneficio, que es justo lo que este boton resolvio. Para
  // Mercado Pago el estado que corresponde despues de entregar es `approved`; una acreditacion a
  // mano no tiene proveedor al que rendirle cuentas, asi que queda sin estado de proveedor.
  const { data: updated, error: updateError } = await supabase
    .from("payment_requests")
    .update({
      provider_status: payment.provider_status === "approved_activation_pending"
        ? (payment.payment_provider === "mercadopago" ? "approved" : null)
        : payment.provider_status,
      admin_note: note || "Beneficio acreditado a mano por el administrador.",
      reviewed_by: userId,
      reviewed_at: new Date().toISOString()
    })
    .eq("id", requestId)
    .select()
    .single();

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });

  // A la persona hay que decircelo: pago, espero, y ya tiene lo que pago. Sin este aviso, la
  // unica señal que tuvo fue una demora.
  let aviso = null;
  try {
    aviso = await notifyPaymentReview({
      existing: updated as PaymentRequest,
      messageBody: note || "Acreditamos tu pago y el beneficio ya esta activo.",
      reviewerId: userId,
      status: "approved",
      supabase
    });
  } catch {
    // El beneficio ya esta entregado: que falle el aviso no puede deshacerlo.
    aviso = null;
  }

  return NextResponse.json({
    request: updated as PaymentRequest,
    message: aviso,
    revisado: paymentReviewMessage(updated as PaymentRequest, "approved", note)
  });
}
