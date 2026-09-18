import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildPushPayload,
  isDeliverableNotification,
  isExpiredSubscription,
  readablePushError
} from "@/lib/push-notifications";
import type { NotifiableMessage, PushConfig } from "@/lib/push-notifications";

/**
 * El envio propiamente dicho, compartido por el webhook (instantaneo) y el cron
 * de respaldo. Vive aparte para que las dos rutas hagan exactamente lo mismo:
 * si la logica se duplicara, una quedaria desactualizada y los avisos saldrian
 * distinto segun por donde pasaron.
 *
 * Usa el cliente de servicio porque recorre las suscripciones de cualquier
 * usuario; las politicas de fila no aplican a este camino.
 */

export type PushDeliverySummary = {
  attempted: number;
  sent: number;
  failed: number;
  withoutDevice: number;
  removedSubscriptions: number;
  errors: string[];
};

export async function deliverPushForMessages(
  supabase: SupabaseClient,
  config: PushConfig,
  messages: NotifiableMessage[]
): Promise<PushDeliverySummary> {
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);

  const summary: PushDeliverySummary = {
    attempted: 0,
    sent: 0,
    failed: 0,
    withoutDevice: 0,
    removedSubscriptions: 0,
    errors: []
  };

  const deliveredIds: string[] = [];
  const expiredEndpoints: string[] = [];

  for (const message of messages) {
    if (!isDeliverableNotification(message)) continue;
    summary.attempted += 1;

    const { data: subscriptions } = await supabase
      .from("push_subscriptions")
      .select("endpoint,p256dh,auth")
      .eq("user_id", message.user_id);

    const devices = subscriptions ?? [];

    // Sin ningun dispositivo suscripto no hay a donde mandar. Se marca igual
    // para no volver a mirarlo en cada corrida: la lista de novedades de la app
    // sigue siendo el canal para esa persona.
    if (!devices.length) {
      summary.withoutDevice += 1;
      deliveredIds.push(message.id);
      continue;
    }

    let delivered = false;

    for (const device of devices) {
      try {
        await webpush.sendNotification(
          { endpoint: String(device.endpoint), keys: { p256dh: String(device.p256dh), auth: String(device.auth) } },
          JSON.stringify(buildPushPayload(message))
        );
        delivered = true;
        summary.sent += 1;
      } catch (error) {
        if (isExpiredSubscription((error as { statusCode?: unknown } | null)?.statusCode)) {
          // El dispositivo ya no existe: no es un error a reintentar.
          expiredEndpoints.push(String(device.endpoint));
          continue;
        }
        summary.failed += 1;
        const reason = readablePushError(error);
        if (!summary.errors.includes(reason)) summary.errors.push(reason);
      }
    }

    // Se marca solo si salio por al menos un dispositivo. Si fallo en todos,
    // queda pendiente y la proxima corrida lo reintenta.
    if (delivered) deliveredIds.push(message.id);
  }

  if (deliveredIds.length) {
    await supabase
      .from("user_notifications")
      .update({ pushed_at: new Date().toISOString() })
      .in("id", deliveredIds);
  }

  if (expiredEndpoints.length) {
    const { error } = await supabase.from("push_subscriptions").delete().in("endpoint", expiredEndpoints);
    if (!error) summary.removedSubscriptions = expiredEndpoints.length;
  }

  return summary;
}
