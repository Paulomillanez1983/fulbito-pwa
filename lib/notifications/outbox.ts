/**
 * La unica forma de encolar un aviso.
 *
 * POR QUE UNA BANDEJA DE SALIDA
 * Si el alta manda el mail y el push en el mismo momento en que la persona toca
 * "Publicar": si el SMTP tarda cuatro segundos, el alta tarda cuatro segundos; si
 * falla, el alta FALLA y el usuario cree que no se pudo anotar cuando en realidad
 * si. Con el buzon, el alta solo escribe una fila (rapido, local, en su misma
 * transaccion) y el reparto se ocupa despues, con reintentos.
 *
 * Nada fuera de este archivo deberia insertar en `user_notifications`. Si aparece
 * un insert suelto, ese aviso se pierde el dedupe, la via y el estado de entrega.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { isSendableEmail } from "@/lib/email-delivery";
import {
  isNotificationCategory,
  laneForCategory,
  normalizeDedupeKey,
  type NotificationCategory,
  type NotificationLane
} from "./types";

export type OutboxPriority = "low" | "normal" | "high";

export type OutboxInput = {
  /** Cuenta que lo recibe. Nulo en los casos que vienen de gente sin cuenta. */
  userId?: string | null;
  /** Casilla que lo recibe. Obligatoria si no hay `userId`. */
  recipientEmail?: string | null;
  title: string;
  body: string;
  notificationType: string;
  category: NotificationCategory;
  priority?: OutboxPriority;
  actionUrl?: string | null;
  metadata?: Record<string, unknown>;
  /**
   * Clave de idempotencia. Dos avisos con la misma clave son el mismo hecho: el
   * segundo se ignora en vez de llegar dos veces al telefono.
   */
  dedupeKey?: string | null;
  createdBy?: string | null;
  expiresAt?: string | null;
};

export type OutboxRow = {
  user_id: string | null;
  recipient_email: string | null;
  recipient_kind: "user" | "email";
  title: string;
  body: string;
  notification_type: string;
  category: NotificationCategory;
  lane: NotificationLane;
  priority: OutboxPriority;
  action_url: string | null;
  metadata: Record<string, unknown>;
  dedupe_key: string | null;
  created_by: string | null;
  expires_at: string | null;
  status: "unread";
};

export type EnqueueResult = {
  ok: boolean;
  id?: string;
  /** La clave ya existia: el aviso no se repitio. No es un error. */
  duplicate?: boolean;
  error?: string;
};

/**
 * Que le falta a un aviso para poder encolarse.
 *
 * Devuelve la lista de problemas, no un booleano: cuando algo no sale hay que
 * poder decir QUE, y "no se pudo" no sirve para arreglar nada.
 */
export function validateOutboxInput(input: Partial<OutboxInput> | null | undefined): string[] {
  const problems: string[] = [];
  if (!input) return ["No hay aviso."];

  const userId = (input.userId || "").trim();
  const email = (input.recipientEmail || "").trim();

  if (!userId && !email) problems.push("El aviso no tiene destinatario: ni cuenta ni casilla.");
  if (!userId && email && !isSendableEmail(email)) problems.push("La casilla de destino no tiene forma de email.");
  if (!(input.title || "").trim()) problems.push("El aviso no tiene titulo.");
  if (!(input.body || "").trim()) problems.push("El aviso no tiene texto.");
  if (!(input.notificationType || "").trim()) problems.push("El aviso no tiene tipo.");
  if (!isNotificationCategory(input.category)) problems.push("El aviso no tiene una categoria valida.");

  return problems;
}

/** Arma la fila del buzon. Pura: se puede testear sin base de datos. */
export function buildOutboxRow(input: OutboxInput): OutboxRow | null {
  if (validateOutboxInput(input).length) return null;

  const userId = (input.userId || "").trim();
  const email = (input.recipientEmail || "").trim();
  const category = input.category;

  return {
    user_id: userId || null,
    recipient_email: email || null,
    recipient_kind: userId ? "user" : "email",
    title: input.title.trim(),
    body: input.body.trim(),
    notification_type: input.notificationType.trim(),
    category,
    // La via no se elige a mano: se deriva de la categoria. Si se pudiera elegir,
    // tarde o temprano alguien manda una campana por la via transaccional y quema
    // la reputacion del envio para todos.
    lane: laneForCategory(category),
    priority: input.priority || "normal",
    action_url: (input.actionUrl || "").trim() || null,
    metadata: input.metadata || {},
    dedupe_key: normalizeDedupeKey(input.dedupeKey),
    created_by: (input.createdBy || "").trim() || null,
    expires_at: (input.expiresAt || "").trim() || null,
    status: "unread"
  };
}

/**
 * Escribe el aviso en el buzon.
 *
 * Insertar aca YA es notificar dentro de la app: la tabla esta publicada en
 * Realtime y la campanita reacciona al insert. Los otros canales (push, mail) los
 * reparte el despachador despues, fuera del request de quien llama.
 *
 * El dedupe se resuelve con el indice unico: si la clave ya existe, la base
 * ignora la fila y esto devuelve `duplicate`. Es el caso normal cuando el webhook
 * se reintenta, no un error.
 */
export async function enqueueNotification(
  supabase: SupabaseClient,
  input: OutboxInput
): Promise<EnqueueResult> {
  const problems = validateOutboxInput(input);
  if (problems.length) return { ok: false, error: problems.join(" ") };

  const row = buildOutboxRow(input);
  if (!row) return { ok: false, error: "El aviso no se pudo armar." };

  const { data, error } = await supabase
    .from("user_notifications")
    .upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true })
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  // Con `ignoreDuplicates` y una clave repetida, Postgres no devuelve fila.
  if (!data) return { ok: true, duplicate: true };

  return { ok: true, id: (data as { id: string }).id };
}

/**
 * Encola el mismo aviso para todos los admins con cuenta.
 *
 * Se les avisa por `user_id` (para que suene la campanita y el push) y ademas a la
 * casilla cuando el caso lo pide, porque un mail no depende de que la persona
 * tenga la app abierta.
 */
export async function enqueueForAdmins(
  supabase: SupabaseClient,
  input: Omit<OutboxInput, "userId"> & { mailbox?: string | null }
): Promise<{ ok: boolean; queued: number; duplicates: number; errors: string[] }> {
  const errors: string[] = [];
  let queued = 0;
  let duplicates = 0;

  const { data, error } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
  if (error) return { ok: false, queued: 0, duplicates: 0, errors: [error.message] };

  const admins = (data ?? []) as { user_id: string }[];
  if (!admins.length) {
    // Sin admins con cuenta el aviso no puede quedar solo en la base: para eso
    // existe la casilla.
    if (!input.mailbox) {
      return { ok: false, queued: 0, duplicates: 0, errors: ["No hay administradores con cuenta ni casilla de respaldo."] };
    }
  }

  for (const admin of admins) {
    const result = await enqueueNotification(supabase, {
      ...input,
      userId: admin.user_id,
      recipientEmail: input.mailbox ?? input.recipientEmail ?? null,
      dedupeKey: input.dedupeKey ? `${input.dedupeKey}:${admin.user_id}` : null
    });
    if (result.ok && result.duplicate) duplicates += 1;
    else if (result.ok) queued += 1;
    else if (result.error) errors.push(result.error);
  }

  if (!admins.length && input.mailbox) {
    const fallback = await enqueueNotification(supabase, {
      ...input,
      userId: null,
      recipientEmail: input.mailbox
    });
    if (fallback.ok && fallback.duplicate) duplicates += 1;
    else if (fallback.ok) queued += 1;
    else if (fallback.error) errors.push(fallback.error);
  }

  return { ok: errors.length === 0, queued, duplicates, errors };
}
