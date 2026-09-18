import { NextResponse, type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";
import { fulfillApprovedPayment, notifyPaymentReview, paymentReviewMessage } from "@/lib/payment-fulfillment";
import type { PaymentMessage, PaymentRequest } from "@/lib/types";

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

  let fulfilledRequest = existing as PaymentRequest;
  if (status === "approved") {
    try {
      fulfilledRequest = await fulfillApprovedPayment({ existing: existing as PaymentRequest, reviewerId: userId, supabase });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo activar el beneficio." }, { status: 400 });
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

  let message: PaymentMessage;
  try {
    message = await notifyPaymentReview({
      existing: fulfilledRequest,
      messageBody: paymentReviewMessage(fulfilledRequest, status, note),
      reviewerId: userId,
      status,
      supabase
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo notificar el pago." }, { status: 400 });
  }

  return NextResponse.json({
    request: reviewed as PaymentRequest,
    message
  });
}
