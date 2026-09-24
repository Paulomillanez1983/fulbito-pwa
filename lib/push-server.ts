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
 *
 * DOS NIVELES A PROPOSITO
 * - `deliverPushForMessage` manda UN aviso y devuelve que paso. No toca la base:
 *   asi lo puede usar el despachador, que lleva el estado de cada canal.
 * - `deliverPushForMessages` mantiene la firma que ya usan el webhook y el cron.
 */

export type PushDeliverySummary = {
  attempted: number;
  sent: number;
  failed: number;
  withoutDevice: number;
  removedSubscriptions: number;
  errors: string[];
};

/**
 * Que le paso a un aviso en el canal push.
 *
 * `no_device` es un estado propio y NO significa entregado: significa que la
 * persona no tiene ningun dispositivo suscripto. Antes ese caso se marcaba igual
 * que una entrega exitosa ("se marca igual para no volver a mirarlo"), y el
 * resultado fue un tablero en verde durante tres meses con una sola suscripcion en
 * todo el sistema y cero notificaciones entregadas.
 */
export type PushMessageResult = {
  status: "delivered" | "no_device" | "failed" | "invalid";
  sent: number;
  failed: number;
  expiredEndpoints: string[];
  errors: string[];
};

/** Dispositivos suscriptos de una persona. */
async function loadDevices(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth")
    .eq("user_id", userId);

  return data ?? [];
}

/**
 * Manda un aviso a todos los dispositivos de su dueño.
 * No escribe en la base: devuelve el resultado y quien llama decide que guardar.
 */
export async function deliverPushForMessage(
  supabase: SupabaseClient,
  config: PushConfig,
  message: NotifiableMessage,
  presentation?: { group?: string | null }
): Promise<PushMessageResult> {
  const result: PushMessageResult = { status: "failed", sent: 0, failed: 0, expiredEndpoints: [], errors: [] };

  if (!isDeliverableNotification(message)) {
    result.status = "invalid";
    result.errors.push("El aviso no tiene destinatario o le falta el texto.");
    return result;
  }

  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);

  const devices = await loadDevices(supabase, message.user_id);
  if (!devices.length) {
    result.status = "no_device";
    return result;
  }

  const payload = JSON.stringify(buildPushPayload(message, { group: presentation?.group ?? null }));
  let delivered = false;

  for (const device of devices) {
    try {
      await webpush.sendNotification(
        { endpoint: String(device.endpoint), keys: { p256dh: String(device.p256dh), auth: String(device.auth) } },
        payload
      );
      delivered = true;
      result.sent += 1;
    } catch (error) {
      if (isExpiredSubscription((error as { statusCode?: unknown } | null)?.statusCode)) {
        // El dispositivo ya no existe: no es un error a reintentar.
        result.expiredEndpoints.push(String(device.endpoint));
        continue;
      }
      result.failed += 1;
      const reason = readablePushError(error);
      if (!result.errors.includes(reason)) result.errors.push(reason);
    }
  }

  result.status = delivered ? "delivered" : "failed";
  return result;
}

/** Borra las suscripciones que el servicio de push ya dio por muertas. */
export async function removeExpiredSubscriptions(supabase: SupabaseClient, expiredEndpoints: string[]) {
  if (!expiredEndpoints.length) return 0;
  const { error } = await supabase.from("push_subscriptions").delete().in("endpoint", expiredEndpoints);
  return error ? 0 : expiredEndpoints.length;
}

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
  const withoutDeviceIds: string[] = [];
  const expiredEndpoints: string[] = [];
  const now = new Date().toISOString();

  for (const message of messages) {
    if (!isDeliverableNotification(message)) continue;
    summary.attempted += 1;

    const result = await deliverPushForMessage(supabase, config, message);
    summary.sent += result.sent;
    summary.failed += result.failed;
    for (const reason of result.errors) {
      if (!summary.errors.includes(reason)) summary.errors.push(reason);
    }
    for (const endpoint of result.expiredEndpoints) {
      if (!expiredEndpoints.includes(endpoint)) expiredEndpoints.push(endpoint);
    }

    if (result.status === "no_device") {
      summary.withoutDevice += 1;
      // Se marca igual para no volver a mirarlo en cada corrida: la lista de
      // novedades de la app sigue siendo el canal para esa persona. Lo que NO se
      // hace es marcarlo como entregado, que era el origen del falso verde.
      withoutDeviceIds.push(message.id);
    }

    if (result.status === "delivered") deliveredIds.push(message.id);
  }

  // `pushed_at` es "ya se proceso" (el webhook lo usa para no mandar dos veces) y
  // `processed_at` es lo que mira el despachador para no reintentar eternamente.
  const processedIds = [...deliveredIds, ...withoutDeviceIds];
  if (processedIds.length) {
    await supabase
      .from("user_notifications")
      .update({ pushed_at: now, processed_at: now, push_attempts: 1 })
      .in("id", processedIds);
  }

  if (withoutDeviceIds.length) {
    await supabase
      .from("user_notifications")
      .update({ push_status: "no_device" })
      .in("id", withoutDeviceIds);
  }

  // `delivered_at` es el unico dato que significa que llego al telefono.
  if (deliveredIds.length) {
    await supabase
      .from("user_notifications")
      .update({ push_status: "delivered", delivered_at: now, push_last_error: null })
      .in("id", deliveredIds);
  }

  if (expiredEndpoints.length) {
    summary.removedSubscriptions = await removeExpiredSubscriptions(supabase, expiredEndpoints);
  }

  return summary;
}
