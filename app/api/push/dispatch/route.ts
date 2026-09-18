import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { deliverPushForMessages } from "@/lib/push-server";
import { pushDiagnostic, resolvePushConfig } from "@/lib/push-notifications";
import type { NotifiableMessage } from "@/lib/push-notifications";
import { authorizeCronRequest } from "@/lib/cron-auth";

/**
 * Envio instantaneo de un aviso al telefono.
 *
 * Lo llama un webhook de base de datos de Supabase cuando se inserta una fila en
 * `user_notifications`. La alternativa era un cron cada minuto, pero el plan
 * Hobby de Vercel solo permite crons diarios: con el webhook el aviso sale al
 * instante y el cron queda como red de seguridad para lo que falle.
 *
 * Ventaja de fondo: no hay que tocar los lugares que insertan avisos. Cualquier
 * camino — panel, cron de renovaciones, cobro acreditado, campana de emails —
 * dispara el push solo, incluso si manana lo hace un trigger de la base.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WebhookPayload = {
  type?: unknown;
  table?: unknown;
  record?: Record<string, unknown> | null;
};

/** Lee el aviso del payload del webhook de Supabase. */
function readNotification(body: WebhookPayload): NotifiableMessage | null {
  const record = body.record;
  if (!record || typeof record !== "object") return null;
  if (typeof record.id !== "string" || typeof record.user_id !== "string") return null;

  return {
    id: record.id,
    user_id: record.user_id,
    title: typeof record.title === "string" ? record.title : "",
    body: typeof record.body === "string" ? record.body : "",
    action_url: typeof record.action_url === "string" ? record.action_url : null
  };
}

export async function POST(request: NextRequest) {
  const unauthorized = await authorizeCronRequest(request);
  if (unauthorized) return unauthorized;

  const config = resolvePushConfig(process.env);
  if (!config) {
    return NextResponse.json(
      { error: "Faltan las claves VAPID en Vercel.", missing: pushDiagnostic(process.env).missing },
      { status: 503 }
    );
  }

  const supabase = createSupabaseServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as WebhookPayload;
  const notification = readNotification(body);
  if (!notification) {
    return NextResponse.json(
      { error: "El cuerpo no trae un aviso valido. Se espera el payload del webhook de Supabase (un `record` con id y user_id)." },
      { status: 400 }
    );
  }

  // Si el aviso ya salio (por ejemplo el webhook se reintento), no se manda dos
  // veces: dos notificaciones iguales en el telefono es lo que hace que la gente
  // desactive los avisos.
  const { data: existing, error: readError } = await supabase
    .from("user_notifications")
    .select("id,pushed_at")
    .eq("id", notification.id)
    .maybeSingle();

  if (readError) return NextResponse.json({ error: readError.message }, { status: 400 });
  if (!existing) return NextResponse.json({ error: "Ese aviso no existe." }, { status: 404 });
  if (existing.pushed_at) return NextResponse.json({ ok: true, skipped: "ya enviado" });

  const summary = await deliverPushForMessages(supabase, config, [notification]);
  return NextResponse.json({ ok: true, ...summary });
}
