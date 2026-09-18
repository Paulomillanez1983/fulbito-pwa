import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { deliverPushForMessages } from "@/lib/push-server";
import { pushDiagnostic, pushDrainBatchSize, resolvePushConfig } from "@/lib/push-notifications";
import type { NotifiableMessage } from "@/lib/push-notifications";
import { authorizeCronRequest } from "@/lib/cron-auth";

/**
 * Red de seguridad del push.
 *
 * El envio normal es instantaneo por el webhook de Supabase. Esto existe para lo
 * que se quedo atras: avisos insertados antes de configurar el push, envios que
 * fallaron, o filas que el webhook no llego a procesar.
 *
 * Exporta GET ademas de POST a proposito: Vercel Cron pega con GET, y una ruta
 * que solo tenga POST devuelve 405 y el cron nunca corre.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return drain(request);
}

export async function POST(request: NextRequest) {
  return drain(request);
}

async function drain(request: NextRequest) {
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

  // Solo los que nunca salieron. Los que fallaron quedan sin `pushed_at`, asi que
  // se reintentan solos en la proxima corrida.
  const { data: pending, error } = await supabase
    .from("user_notifications")
    .select("id,user_id,title,body,action_url")
    .is("pushed_at", null)
    .order("created_at", { ascending: true })
    .limit(pushDrainBatchSize);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (!pending?.length) {
    return NextResponse.json({ ok: true, pending: 0, message: "No hay avisos pendientes de enviar." });
  }

  const summary = await deliverPushForMessages(supabase, config, pending as NotifiableMessage[]);
  return NextResponse.json({ ok: true, ...summary });
}
