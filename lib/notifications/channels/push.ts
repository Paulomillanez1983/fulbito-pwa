/**
 * Canal push: el aviso que suena en el bolsillo.
 *
 * Envuelve `lib/push-server.ts`, que ya existia y ya sabe hablar con el servicio
 * de push del navegador. Este archivo solo traduce: una fila del buzon entra, un
 * resultado de entrega sale.
 *
 * Los canales van detras de una interfaz comun para que agregar WhatsApp mas
 * adelante sea un archivo nuevo y no una refactorizacion de todo el reparto.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { deliverPushForMessage, removeExpiredSubscriptions } from "@/lib/push-server";
import type { PushConfig } from "@/lib/push-notifications";

export type ChannelOutcome = {
  status: "delivered" | "skipped" | "failed" | "no_device" | "invalid";
  detail: string | null;
  /** Cuantas veces hubo que borrar un dispositivo muerto en este envio. */
  expiredSubscriptions?: number;
};

export type PushTarget = {
  id: string;
  user_id: string | null;
  title: string;
  body: string;
  action_url?: string | null;
  /** `high` hace que el aviso no se vaya solo de la pantalla. */
  priority?: string | null;
  /** Etiqueta de agrupacion: los avisos informativos del mismo grupo se reemplazan. */
  group?: string | null;
  /**
   * De que se trata el aviso. De aca sale el icono que se ve en la bandeja.
   *
   * Medido en el telefono: sin estos dos campos, el push salia con la pelota aunque fuera
   * un pago o un aviso de soporte, porque el constructor del payload no tenia con que
   * decidir. Los dos tienen que llegar hasta `buildPushPayload`.
   */
  notification_type?: string | null;
  category?: string | null;
  /** Avisos del mismo grupo se reemplazan entre si: la tarjeta del partido en vivo. */
  group_key?: string | null;
};

/**
 * Manda un aviso por push.
 *
 * No decide si corresponde mandarlo: la categoria, la via y las preferencias ya
 * se resolvieron antes. Aca solo se entrega y se informa que paso.
 */
export async function deliverByPush(
  supabase: SupabaseClient,
  config: PushConfig | null,
  target: PushTarget
): Promise<ChannelOutcome> {
  if (!target.user_id) {
    // El caso "contacto" viene de gente sin cuenta: no hay dispositivo al que
    // mandarle nada. No es un error, es un canal que no aplica.
    return { status: "skipped", detail: "El aviso no tiene cuenta asociada: el push no aplica." };
  }

  if (!config) {
    // Faltan las claves VAPID: conviene que quede escrito en la fila y no que el
    // aviso desaparezca sin dejar rastro.
    return { status: "failed", detail: "Faltan las claves VAPID en el servidor." };
  }

  const result = await deliverPushForMessage(
    supabase,
    config,
    {
      id: target.id,
      user_id: target.user_id,
      title: target.title,
      body: target.body,
      action_url: target.action_url ?? null,
      priority: target.priority ?? "normal",
      // Sin estos dos, el aviso sale con el icono de Fulbito aunque sea un pago.
      notification_type: target.notification_type ?? null,
      category: target.category ?? null,
      group_key: target.group_key ?? null
    },
    { group: target.group ?? null }
  );

  const expiredSubscriptions = result.expiredEndpoints.length
    ? await removeExpiredSubscriptions(supabase, result.expiredEndpoints)
    : 0;

  if (result.status === "delivered") {
    return { status: "delivered", detail: null, expiredSubscriptions };
  }

  if (result.status === "no_device") {
    return {
      status: "no_device",
      detail: "La persona no tiene ningun dispositivo con las notificaciones activadas.",
      expiredSubscriptions
    };
  }

  if (result.status === "invalid") {
    return { status: "invalid", detail: result.errors[0] ?? "El aviso no se puede enviar.", expiredSubscriptions };
  }

  return {
    status: "failed",
    detail: result.errors[0] ?? "El servicio de push rechazo el envio.",
    expiredSubscriptions
  };
}
