import { NextResponse, type NextRequest } from "next/server";

import { requirePrimaryAdmin } from "@/lib/admin-server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * REVERTIR UNA ACREDITACION HECHA A MANO (26/10/2026)
 *
 * POR QUE EXISTE
 *
 * Acreditar a mano es un acto de un solo sentido y sin red: se elige una persona de una lista, se
 * confirma, y no habia forma de volver atras. La evidencia de que eso se paga caro ya estaba en la
 * base: tres acreditaciones de Equipo Pro en el mismo minuto (22-oct, 19:01), porque el operador no
 * veia el resultado y volvia a apretar. Hoy el panel muestra el estado antes de otorgar y el servidor
 * rechaza el duplicado, pero si se acredita a la persona equivocada -o por los meses equivocados- no
 * habia remedio.
 *
 * QUE HACE, EXACTAMENTE
 *
 *   1. Solo acepta pagos `payment_provider = 'manual'` y `status = 'approved'`. Un cobro real no se
 *      revierte desde aca: eso es un reembolso y tiene su propio camino.
 *   2. Borra los beneficios que nacieron de ESE pago (`source_payment_request_id`). Se borran y no se
 *      vencen: un beneficio vencido sigue contando para el candado del primer mes ("ya tuvo el plan"),
 *      y esta acreditacion nunca deberia haber existido.
 *   3. Deja el pago en `cancelled`, no lo borra. La fila es el registro de que alguien lo hizo y de que
 *      alguien lo deshizo; si desaparece, la proxima vez no hay nada que mirar.
 *
 * LO QUE NO HACE
 *
 * No toca equipos, torneos ni partidos. Si el beneficio ya se habia enganchado a un equipo, ese equipo
 * pierde el Pro -por eso el panel avisa antes- pero el equipo sigue existiendo con su plantel intacto.
 */
export async function POST(request: NextRequest) {
  const { supabase, userId, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const body = await request.json().catch(() => ({}));
  const paymentRequestId = String((body as { paymentRequestId?: string }).paymentRequestId || "").trim();
  if (!paymentRequestId) {
    return NextResponse.json({ error: "Falta la acreditacion a revertir." }, { status: 400 });
  }

  /* La fila es de otra persona: se lee y se escribe con la clave de servicio, igual que la entrega. */
  const escritor = createSupabaseServiceClient() ?? supabase;

  const { data: pago, error: lecturaError } = await escritor
    .from("payment_requests")
    .select("id,requester_id,plan_code,status,payment_provider,admin_note,metadata")
    .eq("id", paymentRequestId)
    .maybeSingle();

  if (lecturaError) return NextResponse.json({ error: lecturaError.message }, { status: 500 });
  if (!pago) return NextResponse.json({ error: "Esa acreditacion no existe." }, { status: 404 });

  if (pago.payment_provider !== "manual") {
    return NextResponse.json(
      { error: "Solo se pueden revertir las acreditaciones hechas a mano. Un cobro se reembolsa por su canal." },
      { status: 400 }
    );
  }
  if (pago.status !== "approved") {
    return NextResponse.json({ error: "Esa acreditacion ya no esta vigente." }, { status: 400 });
  }

  const { data: beneficios, error: beneficiosError } = await escritor
    .from("account_entitlements")
    .select("id,target_id")
    .eq("source_payment_request_id", paymentRequestId);

  if (beneficiosError) return NextResponse.json({ error: beneficiosError.message }, { status: 500 });

  const ids = (beneficios ?? []).map((fila) => fila.id);
  if (ids.length) {
    const { error: borradoError } = await escritor.from("account_entitlements").delete().in("id", ids);
    if (borradoError) return NextResponse.json({ error: borradoError.message }, { status: 500 });
  }

  const ahora = new Date().toISOString();
  const notaPrevia = (pago.admin_note || "").trim();
  const nota = `${notaPrevia}${notaPrevia ? ". " : ""}Revertido a mano el ${ahora.slice(0, 10)}.`;

  const { error: marcadoError } = await escritor
    .from("payment_requests")
    .update({
      status: "cancelled",
      admin_note: nota,
      metadata: {
        ...((pago.metadata as Record<string, unknown> | null) ?? {}),
        revertido: { por: userId, el: ahora }
      }
    })
    .eq("id", paymentRequestId);

  if (marcadoError) return NextResponse.json({ error: marcadoError.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    /* Cuantos equipos perdieron el Pro con esto: el panel lo muestra como consecuencia, no como sorpresa. */
    equiposAfectados: (beneficios ?? []).filter((fila) => Boolean(fila.target_id)).length
  });
}
