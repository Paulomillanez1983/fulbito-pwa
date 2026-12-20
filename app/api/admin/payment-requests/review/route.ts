import { NextResponse, type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";
import { fulfillApprovedPayment, notifyPaymentReview, paymentReviewMessage } from "@/lib/payment-fulfillment";
import type { PaymentMessage, PaymentRequest } from "@/lib/types";

/*
 * De donde puede venir una aprobacion o un rechazo. Antes se podia "Aprobar Pro" sobre un
 * `checkout_pending` (un pago de Mercado Pago que todavia no confirmo), o sobre un `rejected` o un
 * `cancelled`: quedaban beneficios dados sin cobro real. Solo se revisa lo que espera revision.
 */
const APROBABLE = new Set(["pending_review"]);
const RECHAZABLE = new Set(["pending_review"]);

export async function POST(request: NextRequest) {
  const { supabase, userId, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const body = await request.json();
  const requestId = String(body.requestId || "").trim();
  const status = String(body.status || "").trim();
  const note = String(body.note || "").trim();

  if (!requestId) return NextResponse.json({ error: "Falta la solicitud." }, { status: 400 });
  if (status !== "approved" && status !== "rejected") return NextResponse.json({ error: "Estado invalido." }, { status: 400 });

  const { data: existing, error: existingError } = await supabase
    .from("payment_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();

  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 400 });
  if (!existing) return NextResponse.json({ error: "No se encontro el comprobante." }, { status: 404 });

  if (status === "approved" && !APROBABLE.has(String(existing.status))) {
    return NextResponse.json(
      { error: `Solo se puede aprobar una solicitud pendiente de revision (esta esta en ${existing.status}).` },
      { status: 409 }
    );
  }
  if (status === "rejected" && !RECHAZABLE.has(String(existing.status))) {
    return NextResponse.json(
      { error: `Solo se puede rechazar una solicitud pendiente de revision (esta esta en ${existing.status}).` },
      { status: 409 }
    );
  }

  const { data: reviewed, error: reviewError } = await supabase
    .from("payment_requests")
    .update({
      status,
      admin_note: note || (status === "approved" ? "Comprobante validado." : "Comprobante no validado."),
      reviewed_by: userId,
      reviewed_at: new Date().toISOString()
    })
    .eq("id", requestId)
    .select()
    .single();

  if (reviewError) return NextResponse.json({ error: reviewError.message }, { status: 400 });

  let fulfilledRequest = (reviewed ?? existing) as PaymentRequest;
  if (status === "approved") {
    try {
      fulfilledRequest = await fulfillApprovedPayment({ existing: existing as PaymentRequest, reviewerId: userId, supabase });
    } catch (falla) {
      const detalle = falla instanceof Error ? falla.message : "No se pudo activar el beneficio.";
      /*
       * El comprobante quedo aprobado pero sin beneficio. Se marca `approved_activation_pending`
       * para que el monitor lo muestre y aparezca la accion de acreditar el beneficio (la misma
       * marca que usa la acreditacion manual cuando falla la entrega). Si no, la fila quedaba
       * aprobada a medias y sin boton de reparacion.
       */
      await supabase
        .from("payment_requests")
        .update({
          provider_status: "approved_activation_pending",
          admin_note: `Comprobante aprobado, pero la entrega fallo: ${detalle}`
        })
        .eq("id", requestId);

      return NextResponse.json(
        { error: `El comprobante quedo aprobado pero la entrega fallo: ${detalle} La fila quedo en la cola con la accion de acreditar el beneficio.` },
        { status: 400 }
      );
    }
  } else if (status === "rejected" && existing.plan_code === "tournament_pro" && existing.target_type === "tournament" && existing.target_id) {
    await supabase
      .from("tournaments")
      .update({
        commercial_origin: "paid_tournament_pro",
        commercial_status: "unverified",
        commercial_source_payment_request_id: existing.id,
        commercial_note: note || "Comprobante de Torneo Pro rechazado."
      })
      .eq("id", existing.target_id);
  }

  let message: PaymentMessage | null = null;
  let avisoDeNotificacion: string | null = null;
  try {
    message = await notifyPaymentReview({
      existing: fulfilledRequest,
      messageBody: paymentReviewMessage(fulfilledRequest, status, note),
      reviewerId: userId,
      status,
      supabase
    });
  } catch (falla) {
    /* El pago ya esta aprobado y entregado: un fallo del aviso no cambia el resultado. */
    avisoDeNotificacion = falla instanceof Error ? falla.message : "No se pudo notificar el pago.";
  }

  return NextResponse.json({
    request: fulfilledRequest,
    message,
    aviso: avisoDeNotificacion
  });
}
