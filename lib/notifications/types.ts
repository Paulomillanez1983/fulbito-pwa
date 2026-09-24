/**
 * Vocabulario del sistema de notificaciones de Fulbito.
 *
 * Todo lo que el resto del codigo necesita nombrar una sola vez: los cuatro casos
 * que pidio el dueño, las dos vias que no se mezclan, los canales, y los estados
 * de entrega.
 *
 * Es logica pura (sin red, sin Supabase, sin variables de entorno) para poder
 * testearla sin credenciales, igual que `push-notifications.ts` y
 * `email-delivery.ts`.
 */

/**
 * Los cuatro casos de negocio. No es una lista de conveniencia: cada uno tiene
 * reglas de entrega distintas.
 * - `account`: habilitacion de cuenta. Urgente, no se puede apagar.
 * - `support`: soporte. Es el unico de ida y vuelta (necesita hilo).
 * - `contact`: formulario publico. Viene de gente SIN cuenta.
 * - `promo`: campanas. Es el unico que se puede apagar y el unico con tope.
 */
export const notificationCategories = ["account", "support", "contact", "promo", "social"] as const;
export type NotificationCategory = (typeof notificationCategories)[number];

/**
 * `social` es la quinta, y se agrego cuando aparecio el grafo: invitaciones entre
 * personas. Una invitacion de un amigo no es una campana (nadie la pidio a un
 * tercero) ni una novedad de producto: es un aviso personal y esperado, por la via
 * transaccional. Categoria propia para que alguien pueda silenciar "invitaciones de
 * equipo" sin silenciar "me aprobaron la cuenta".
 */

/**
 * Las dos vias. Mezclarlas quema la reputacion del envio: un pico de mails
 * masivos desde el mismo remitente hace que Gmail empiece a tratar como
 * sospechoso todo lo que sale de ahi, incluidos los mails de habilitacion de
 * cuenta, que son los que mas importan. Cuando eso pasa no se arregla apagando
 * las campanas: la reputacion tarda semanas en volver.
 */
export const notificationLanes = ["transactional", "marketing"] as const;
export type NotificationLane = (typeof notificationLanes)[number];

export const notificationChannels = ["in_app", "push", "email"] as const;
export type NotificationChannel = (typeof notificationChannels)[number];

/** Estado real de cada canal. `no_device` no es lo mismo que `delivered`. */
export type PushStatus = "pending" | "delivered" | "no_device" | "failed" | "skipped" | "invalid";
export type EmailStatus = "pending" | "sent" | "failed" | "skipped" | "no_address";

/**
 * Hasta cuantos reintentos por canal. Pasado el tope la fila deja de reintentarse
 * y queda visible como fallida: reintentar para siempre contra un servicio que
 * rechaza es la forma mas rapida de que te bloqueen la cuenta.
 */
export const maxPushAttempts = 5;
export const maxEmailAttempts = 5;

/** Cuantos avisos drena cada canal en una corrida. */
export const pushBatchSize = 50;
export const emailBatchSize = 20;

/** Espera entre reintentos, en segundos: 1 min, 5 min, 15 min, 1 h, 3 h. */
export const retryBackoffSeconds = [60, 300, 900, 3600, 10800] as const;

export function laneForCategory(category: NotificationCategory): NotificationLane {
  return category === "promo" ? "marketing" : "transactional";
}

export function isTransactional(category: NotificationCategory) {
  return laneForCategory(category) === "transactional";
}

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === "string" && (notificationCategories as readonly string[]).includes(value);
}

/**
 * Una campana no despierta a nadie en el bolsillo.
 *
 * El push interrumpe: suena, vibra y queda en la pantalla de bloqueo. Un aviso
 * transaccional se justifica ("te aprobaron la cuenta"), una promocion no. Las
 * campanas salen por campanita y por mail, que son canales que la persona elige
 * cuando mirar.
 */
export function channelAllowedForLane(lane: NotificationLane, channel: NotificationChannel) {
  if (lane === "transactional") return true;
  return channel !== "push";
}

/** Lo que ve la persona en el centro de novedades. */
export function categoryLabel(category: NotificationCategory) {
  switch (category) {
    case "account":
      return "Cuenta";
    case "support":
      return "Soporte";
    case "contact":
      return "Contacto";
    case "promo":
      return "Novedades";
    case "social":
      return "Invitaciones";
  }
}

/**
 * Espera antes del proximo intento, segun cuantos ya hubo.
 * `attempts` es la cantidad de intentos YA hechos (0 = todavia no se intento).
 */
export function backoffSeconds(attempts: number) {
  const index = Math.max(0, Math.min(retryBackoffSeconds.length - 1, Math.floor(attempts) - 1));
  return retryBackoffSeconds[index];
}

export function nextAttemptAt(attempts: number, now: Date = new Date()) {
  return new Date(now.getTime() + backoffSeconds(attempts) * 1000).toISOString();
}

/** Ya no se reintenta mas: hay que dejarlo visible como fallido. */
export function attemptsExhausted(attempts: number, max = maxPushAttempts) {
  return attempts >= max;
}

/**
 * Normaliza la clave de idempotencia.
 *
 * La clave la arma quien emite (`professor-status:<id>:<estado>`, por ejemplo).
 * Se pasa a minusculas y se le sacan los espacios de los bordes para que dos
 * emisiones del mismo hecho no generen dos avisos por una diferencia de mayuscula.
 */
export function normalizeDedupeKey(value: string | null | undefined, max = 200): string | null {
  const clean = (value || "").trim().toLowerCase();
  if (!clean) return null;
  return clean.slice(0, max);
}

/**
 * Preferencias de una persona para una categoria.
 * `null` en un campo significa que nunca eligio nada.
 */
export type PreferenceRow = {
  category: string;
  in_app: boolean;
  push: boolean;
  email: boolean;
};

/**
 * Aplica las preferencias.
 *
 * Dos reglas que no se negocian:
 * - Sin fila de preferencias, lo transaccional se asume permitido: nadie tiene que
 *   configurar nada para enterarse de que le aprobaron la cuenta.
 * - `promo` sin fila se asume APAGADO. El silencio no se pide dos veces; la
 *   promocion si. Es tambien lo que evita el primer mail que hace que alguien
 *   marque "esto es spam".
 *
 * La funcion de Postgres `app_private.notification_allowed` aplica esta misma
 * regla para los avisos que decide la base; el despachador la aplica aca. Hay un
 * test que verifica que las dos digan lo mismo.
 */
export function allowedByPreferences(
  preferences: PreferenceRow[] | null | undefined,
  category: NotificationCategory,
  channel: NotificationChannel
): boolean {
  const row = (preferences ?? []).find((item) => item.category === category);
  const fallback = category === "promo" ? false : true;
  if (!row) return fallback;
  if (channel === "in_app") return row.in_app;
  if (channel === "push") return row.push;
  return row.email;
}

/**
 * Si un aviso se tiene que ver.
 *
 * Se llama desde el servidor (al armar la lista inicial) y desde la campanita (cuando
 * llega uno nuevo en vivo), asi que la regla tiene que ser una sola: si estuviera
 * escrita dos veces, un aviso podria aparecer al llegar y desaparecer al recargar.
 *
 * Un aviso vencido es el caso que importa: el recordatorio de un partido que ya se
 * jugo no tiene que seguir en la campanita.
 */
export function isVisibleNotification(
  notification: { status?: string | null; expires_at?: string | null },
  now: number = Date.now()
) {
  if (notification.status === "dismissed") return false;
  if (!notification.expires_at) return true;
  const expiresAt = new Date(notification.expires_at).getTime();
  return !Number.isFinite(expiresAt) || expiresAt > now;
}

/**
 * Si un aviso es para la persona y no una tarea del admin.
 *
 * Fulbito tiene dos campanitas en la barra: la del admin (tareas operativas: pagos por
 * revisar, consultas, fichas nuevas) y la de la persona (lo que le paso a ella). Si un
 * aviso apareciera en las dos, el admin veria dos veces lo mismo y no sabria cual de
 * las dos le falta mirar.
 *
 * La division no es una lista que hay que mantener: los avisos operativos se emiten con
 * el prefijo `admin_` (y `support_request`, que es un pedido que hay que atender). Todo
 * lo demas es de la persona.
 */
export function isPersonalNotification(notification: { notification_type?: string | null }) {
  const tipo = notification.notification_type || "";
  return !tipo.startsWith("admin_") && tipo !== "support_request";
}

/** Claves de idempotencia de los eventos emitidos por la base. */
export function professorCreatedDedupeKey(professorId: string, adminId: string) {
  return normalizeDedupeKey(`professor-created:${professorId}:${adminId}`);
}

export function professorStatusDedupeKey(professorId: string, status: string) {
  return normalizeDedupeKey(`professor-status:${professorId}:${status}`);
}
