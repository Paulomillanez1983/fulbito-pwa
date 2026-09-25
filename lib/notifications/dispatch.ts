/**
 * El reparto: lee lo pendiente del buzon y lo entrega por cada canal.
 *
 * POR QUE FUERA DEL REQUEST
 * El alta solo escribe una fila en el buzon. Si el reparto fuera dentro del
 * request del alta, un SMTP lento haria tardar cuatro segundos la accion del
 * usuario, y si falla haria fallar el alta: la persona creeria que no se pudo
 * anotar cuando en realidad si. Este archivo corre por cron (y por el webhook de
 * la base), con reintentos y registro.
 *
 * EL CANAL "EN LA APP" NO ESTA ACA
 * Insertar la fila en `user_notifications` YA es notificar dentro de la app: la
 * tabla esta publicada en Realtime y la campanita reacciona sola al insert. No hay
 * nada que repartir, asi que ese canal sale gratis y no tiene codigo de envio.
 *
 * LO UNICO QUE NO SE PUEDE PERDER
 * Que un verde signifique que llego. Cada canal guarda su estado real:
 * `delivered_at` es entrega, `no_device` es "la persona no tiene con que recibirlo",
 * y `push_last_error` explica el resto. Si estos tres datos se mezclan, el tablero
 * vuelve a mentir.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { resolvePushConfig } from "@/lib/push-notifications";
import type { PushConfig } from "@/lib/push-notifications";

import { deliverByPush } from "./channels/push";
import {
  closeEmailTransport,
  deliverByEmail,
  emailConfigFromEnv,
  openEmailTransport,
  verifyEmailTransport
} from "./channels/email";
import {
  allowedByPreferences,
  attemptsExhausted,
  channelAllowedForLane,
  emailBatchSize,
  isNotificationCategory,
  laneForCategory,
  maxEmailAttempts,
  maxPushAttempts,
  nextAttemptAt,
  pushBatchSize
} from "./types";
import type { NotificationCategory, NotificationLane, PreferenceRow } from "./types";

export type PendingRow = {
  id: string;
  user_id: string | null;
  recipient_email: string | null;
  title: string;
  body: string;
  action_url: string | null;
  notification_type: string;
  category: string;
  lane: string;
  priority: string;
  /** Lo que agrupa: los avisos del mismo partido se reemplazan entre si. */
  group_key: string | null;
  push_attempts: number;
  email_attempts: number;
  expires_at: string | null;
};

export type ChannelTally = {
  attempted: number;
  delivered: number;
  failed: number;
  skipped: number;
  no_target: number;
};

export type DispatchSummary = {
  push: ChannelTally;
  email: ChannelTally;
  expired: number;
  errors: string[];
};

function emptyTally(): ChannelTally {
  return { attempted: 0, delivered: 0, failed: 0, skipped: 0, no_target: 0 };
}

/**
 * Lo que hay para repartir en un canal.
 *
 * Tres filtros que no son opcionales:
 * - `processed_at`/`emailed_at` nulos: ya salio, no se repite.
 * - el destinatario del canal existe: sin dispositivo o sin casilla no hay nada
 *   que hacer.
 * - `next_attempt_at` vencido: el reintento tiene su propia espera. Sin esto, un
 *   aviso que falla se reintenta en cada corrida y le pega al servicio de push (o a
 *   Gmail) en un bucle apretado, que es la forma mas rapida de que te bloqueen.
 */
async function selectPending(
  supabase: SupabaseClient,
  options: { doneColumn: string; targetColumn: string; nextColumn: string; limit: number; now: string }
): Promise<{ rows: PendingRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from("user_notifications")
    .select("id,user_id,recipient_email,title,body,action_url,notification_type,category,lane,priority,group_key,push_attempts,email_attempts,expires_at")
    .is(options.doneColumn, null)
    .not(options.targetColumn, "is", null)
    .or(`${options.nextColumn}.is.null,${options.nextColumn}.lte.${options.now}`)
    .order("created_at", { ascending: true })
    .limit(options.limit);

  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as PendingRow[], error: null };
}

/** Preferencias de todos los involucrados, en una sola consulta. */
async function loadPreferences(supabase: SupabaseClient, userIds: string[]) {
  const map = new Map<string, PreferenceRow[]>();
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  if (!unique.length) return map;

  const { data } = await supabase
    .from("notification_preferences")
    .select("user_id,category,in_app,push,email")
    .in("user_id", unique);

  for (const row of (data ?? []) as (PreferenceRow & { user_id: string })[]) {
    const current = map.get(row.user_id) ?? [];
    current.push({ category: row.category, in_app: row.in_app, push: row.push, email: row.email });
    map.set(row.user_id, current);
  }

  return map;
}

function categoryOf(row: PendingRow): NotificationCategory | null {
  return isNotificationCategory(row.category) ? row.category : null;
}

function laneOf(row: PendingRow): NotificationLane {
  const category = categoryOf(row);
  return category ? laneForCategory(category) : "transactional";
}

function isExpired(row: PendingRow, now: number) {
  if (!row.expires_at) return false;
  const value = new Date(row.expires_at).getTime();
  return Number.isFinite(value) && value <= now;
}

/**
 * Reparte lo pendiente.
 *
 * Se llama desde el cron (red de seguridad) y desde el webhook de la base
 * (entrega instantanea). Es idempotente: si dos corridas se pisan, la marca de
 * procesado y la clave de dedupe evitan el aviso duplicado.
 */
export async function dispatchPendingNotifications(
  supabase: SupabaseClient,
  options?: { pushLimit?: number; emailLimit?: number; now?: Date; pushConfig?: PushConfig | null }
): Promise<DispatchSummary> {
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const summary: DispatchSummary = { push: emptyTally(), email: emptyTally(), expired: 0, errors: [] };

  const pushConfig = options?.pushConfig !== undefined ? options.pushConfig : resolvePushConfig(process.env);

  const pushPending = await selectPending(supabase, {
    doneColumn: "processed_at",
    targetColumn: "user_id",
    nextColumn: "push_next_attempt_at",
    limit: options?.pushLimit ?? pushBatchSize,
    now: nowIso
  });
  if (pushPending.error) summary.errors.push(`No se pudo leer la cola de push: ${pushPending.error}`);

  const emailPending = await selectPending(supabase, {
    doneColumn: "emailed_at",
    targetColumn: "recipient_email",
    nextColumn: "email_next_attempt_at",
    limit: options?.emailLimit ?? emailBatchSize,
    now: nowIso
  });
  if (emailPending.error) summary.errors.push(`No se pudo leer la cola de mail: ${emailPending.error}`);

  const preferences = await loadPreferences(supabase, [
    ...pushPending.rows.map((row) => row.user_id || ""),
    ...emailPending.rows.map((row) => row.user_id || "")
  ]);

  // ---- PUSH ---------------------------------------------------------------
  for (const row of pushPending.rows) {
    summary.push.attempted += 1;

    if (isExpired(row, nowMs)) {
      summary.expired += 1;
      await markPush(supabase, row, { status: "skipped", detail: "El aviso vencio antes de salir.", done: true, nowIso });
      continue;
    }

    const category = categoryOf(row);
    if (!category) {
      await markPush(supabase, row, { status: "invalid", detail: `Categoria desconocida: "${row.category}".`, done: true, nowIso });
      summary.push.failed += 1;
      continue;
    }

    if (!channelAllowedForLane(laneOf(row), "push")) {
      await markPush(supabase, row, { status: "skipped", detail: "Las novedades no despiertan el telefono: salen por la app y por mail.", done: true, nowIso });
      summary.push.skipped += 1;
      continue;
    }

    if (!allowedByPreferences(preferences.get(row.user_id || ""), category, "push")) {
      await markPush(supabase, row, { status: "skipped", detail: "La persona apago el push para esta categoria.", done: true, nowIso });
      summary.push.skipped += 1;
      continue;
    }

    const outcome = await deliverByPush(supabase, pushConfig, {
      id: row.id,
      user_id: row.user_id,
      title: row.title,
      body: row.body,
      action_url: row.action_url,
      priority: row.priority,
      // Los avisos informativos del mismo tipo se reemplazan entre si: la bandeja no
      // se llena de repetidos. Los que piden accion se apilan.
      group: row.notification_type,
      // El tipo y la via viajan hasta el payload: de ahi sale el icono del aviso.
      notification_type: row.notification_type,
      category: row.category,
      // Y esto hace que la tarjeta del partido se actualice sola: los avisos del mismo
      // partido comparten etiqueta y el sistema reemplaza uno por otro en el mismo lugar.
      group_key: row.group_key
    });

    if (outcome.status === "delivered") {
      summary.push.delivered += 1;
      await markPush(supabase, row, { status: "delivered", detail: null, done: true, nowIso, delivered: true });
      continue;
    }

    if (outcome.status === "no_device") {
      summary.push.no_target += 1;
      await markPush(supabase, row, { status: "no_device", detail: outcome.detail, done: true, nowIso });
      continue;
    }

    // Fallo real: se reintenta con espera y, agotados los intentos, se deja de
    // intentar y queda visible como fallido.
    const attempts = row.push_attempts + 1;
    const exhausted = attemptsExhausted(attempts, maxPushAttempts);
    summary.push.failed += 1;
    if (outcome.detail) summary.errors.push(outcome.detail);
    await markPush(supabase, row, {
      status: "failed",
      detail: outcome.detail,
      done: exhausted,
      nowIso,
      attempts,
      nextAttempt: exhausted ? null : nextAttemptAt(attempts, now)
    });
  }

  // ---- MAIL ---------------------------------------------------------------
  if (emailPending.rows.length) {
    const emailConfig = emailConfigFromEnv();
    const { transport, error: transportError } = openEmailTransport(emailConfig);
    let transportReady = Boolean(transport);

    if (transportReady && transport) {
      const verified = await verifyEmailTransport(transport);
      if (!verified.ok) {
        // Credencial vencida: la tanda entera queda pendiente con UNA explicacion,
        // en vez de 20 filas fallidas por el mismo motivo.
        transportReady = false;
        summary.errors.push(verified.error ?? "No se pudo verificar el envio por mail.");
        for (const row of emailPending.rows) {
          await markEmail(supabase, row, {
            status: "failed",
            detail: verified.error,
            done: false,
            nowIso,
            attempts: row.email_attempts,
            nextAttempt: nextAttemptAt(row.email_attempts + 1, now)
          });
        }
      }
    }

    if (!transportReady) {
      summary.email.failed += emailPending.rows.length;
      if (transportError) summary.errors.push(transportError);
    } else {
      for (const row of emailPending.rows) {
        summary.email.attempted += 1;

        if (isExpired(row, nowMs)) {
          summary.expired += 1;
          await markEmail(supabase, row, { status: "skipped", detail: "El aviso vencio antes de salir.", done: true, nowIso });
          continue;
        }

        const category = categoryOf(row);
        if (!category) {
          await markEmail(supabase, row, { status: "failed", detail: `Categoria desconocida: "${row.category}".`, done: true, nowIso });
          summary.email.failed += 1;
          continue;
        }

        if (row.user_id && !allowedByPreferences(preferences.get(row.user_id), category, "email")) {
          await markEmail(supabase, row, { status: "skipped", detail: "La persona apago el mail para esta categoria.", done: true, nowIso });
          summary.email.skipped += 1;
          continue;
        }

        const outcome = await deliverByEmail(transport, emailConfig, {
          id: row.id,
          recipient_email: row.recipient_email,
          title: row.title,
          body: row.body,
          action_url: row.action_url,
          notification_type: row.notification_type,
          category: row.category
        });

        if (outcome.status === "sent") {
          summary.email.delivered += 1;
          await markEmail(supabase, row, { status: "sent", detail: null, done: true, nowIso, sent: true });
          continue;
        }

        if (outcome.status === "no_address") {
          summary.email.no_target += 1;
          await markEmail(supabase, row, { status: "no_address", detail: outcome.detail, done: true, nowIso });
          continue;
        }

        const attempts = row.email_attempts + 1;
        const exhausted = attemptsExhausted(attempts, maxEmailAttempts);
        summary.email.failed += 1;
        if (outcome.detail) summary.errors.push(outcome.detail);
        await markEmail(supabase, row, {
          status: "failed",
          detail: outcome.detail,
          done: exhausted,
          nowIso,
          attempts,
          nextAttempt: exhausted ? null : nextAttemptAt(attempts, now)
        });
      }
    }

    closeEmailTransport(transport);
  }

  return summary;
}

type MarkInput = {
  status: string;
  detail: string | null;
  done: boolean;
  nowIso: string;
  attempts?: number;
  nextAttempt?: string | null;
  /** El push llego a por lo menos un dispositivo. */
  delivered?: boolean;
  /** El mail salio del SMTP sin error. */
  sent?: boolean;
};

/**
 * Guarda que le paso al push.
 *
 * `pushed_at` se sigue escribiendo aunque el canal no haya entregado: el webhook
 * lo usa para no mandar dos veces el mismo aviso. Lo que cambia es que ya no es el
 * unico dato: `push_status`, `delivered_at` y `push_last_error` dicen la verdad.
 */
async function markPush(supabase: SupabaseClient, row: PendingRow, input: MarkInput) {
  const patch: Record<string, unknown> = {
    pushed_at: input.nowIso,
    push_status: input.status,
    push_last_error: input.detail,
    push_attempts: input.attempts ?? row.push_attempts + 1,
    push_next_attempt_at: input.nextAttempt ?? null
  };
  if (input.done) patch.processed_at = input.nowIso;
  if (input.delivered) patch.delivered_at = input.nowIso;
  await supabase.from("user_notifications").update(patch).eq("id", row.id);
}

async function markEmail(supabase: SupabaseClient, row: PendingRow, input: MarkInput) {
  const patch: Record<string, unknown> = {
    email_status: input.status,
    email_last_error: input.detail,
    email_attempts: input.attempts ?? row.email_attempts + 1,
    email_next_attempt_at: input.nextAttempt ?? null
  };
  if (input.done) patch.emailed_at = input.nowIso;
  if (input.sent) patch.email_last_error = null;
  await supabase.from("user_notifications").update(patch).eq("id", row.id);
}
