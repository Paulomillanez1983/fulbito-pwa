import { NextResponse, type NextRequest } from "next/server";

import { authorizeCronRequest } from "@/lib/cron-auth";
import { dispatchPendingNotifications } from "@/lib/notifications/dispatch";
import { emailDeliveryDiagnostic } from "@/lib/email-delivery";
import { pushDiagnostic } from "@/lib/push-notifications";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { probarProveedorDeCorreo } from "@/lib/notifications/channels/email";
import { avisarPendientesQueEsperan } from "@/lib/notifications/aging-run";
import { avisarSaludDePagos } from "@/lib/health/sweep";

/**
 * El disparador del reparto.
 *
 * Dos caminos, la misma funcion:
 * - El trigger de la base (`fulbito_push_on_notification`) pega apenas se encola
 *   un aviso: es lo que hace que el push llegue en segundos.
 * - El cron de Vercel pega una vez por dia como red de seguridad: si el webhook
 *   fallo, el aviso sale igual.
 *
 * Exporta GET ademas de POST a proposito: Vercel Cron pega con GET, y una ruta
 * que solo tenga POST devuelve 405 y el cron nunca corre.
 *
 * NO manda el mail ni el push dentro del request del alta: esto lo llama la base
 * o el cron, nunca la accion del usuario. Si el SMTP tarda cuatro segundos, los
 * tarda aca y no en la pantalla de quien se esta anotando.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** El reparto con SMTP puede tardar: hay que darle margen antes de que lo corten. */
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}

async function run(request: NextRequest) {
  const unauthorized = await authorizeCronRequest(request);
  if (unauthorized) return unauthorized;

  // La prueba periodica del proveedor de correo: si estaba en cuarentena por cupo o
  // por una desvinculacion y ya responde, vuelve solo al camino rapido. No frena el
  // reparto si falla: es un chequeo, no un requisito.
  await probarProveedorDeCorreo();

  const supabase = createSupabaseServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: "Falta SUPABASE_SERVICE_ROLE_KEY." }, { status: 503 });
  }

  const summary = await dispatchPendingNotifications(supabase);

  // El recordatorio de lo que quedo esperando. Avisa solo cuando un pendiente cruza un
  // escalon de espera, no todos los dias: si no, el aviso se aprende a ignorar. Va
  // despues del reparto para no demorar los avisos que ya estaban en la cola.
  const espera = await avisarPendientesQueEsperan(supabase);

  // La salud de los pagos: los errores del proveedor y las compras sin completar. El monitor
  // ya los detectaba, pero no avisaba nada y el administrador se enteraba solo si entraba a
  // mirar. Avisa una vez por cambio -no todos los dias- y cierra el aviso cuando la condicion
  // se resuelve, asi la bandeja no sigue mostrando un trabajo que ya no existe.
  const salud = await avisarSaludDePagos(supabase);

  // El estado de los canales viaja en la respuesta: sin esto, cuando alguien
  // pregunta "y a mi por que no me llego?", no hay nada que mirar.
  const health = {
    push: pushDiagnostic(process.env),
    email: emailDeliveryDiagnostic(process.env),
    espera,
    salud
  };

  return NextResponse.json({
    ok: summary.errors.length === 0,
    ...summary,
    health
  });
}
