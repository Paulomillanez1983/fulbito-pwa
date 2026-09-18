/**
 * Notificaciones push de Fulbito.
 *
 * El problema que resuelve: un aviso se guarda en `user_notifications`, pero
 * hasta ahora solo lo veia quien abria la app. Esto agrega el tramo que falta:
 * mandarlo al telefono por el servicio de push del navegador, aunque la app este
 * cerrada.
 *
 * `public/sw.js` ya tenia el manejador de `push` y el de `notificationclick`
 * desde antes. Lo que faltaba era la suscripcion del dispositivo y el envio.
 *
 * Este archivo es logica pura — sin `web-push`, sin red, sin leer variables de
 * entorno directamente — para poder testearla sin credenciales.
 */

/** Icono y etiqueta que usa el service worker si el payload no los trae. */
export const pushIcon = "/assets/icon-192.png";
export const pushDefaultTag = "fulbito-notification";

/** Cuantos avisos drena el cron de respaldo en una corrida. */
export const pushDrainBatchSize = 50;

/** Cuantos caracteres entran comodos en una notificacion antes de cortarse. */
export const pushBodyLimit = 140;

export type PushConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

export type PushDiagnostic = {
  configured: boolean;
  subject: string;
  missing: string[];
};

export type NotifiableMessage = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  action_url?: string | null;
};

export type PushPayload = {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  url: string;
};

/**
 * Las claves VAPID son de servidor. La publica viaja al navegador porque el
 * navegador la necesita para suscribirse, pero se la damos por API en vez de
 * empaquetarla con un `NEXT_PUBLIC_`: asi la privada no puede filtrarse por
 * accidente al bundle.
 */
export function resolvePushConfig(env: Record<string, string | undefined>): PushConfig | null {
  const publicKey = (env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (env.VAPID_SUBJECT || "").trim() || "mailto:fulbitoarena@gmail.com";
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}

export function pushDiagnostic(env: Record<string, string | undefined>): PushDiagnostic {
  const missing: string[] = [];
  if (!(env.VAPID_PUBLIC_KEY || "").trim()) missing.push("VAPID_PUBLIC_KEY");
  if (!(env.VAPID_PRIVATE_KEY || "").trim()) missing.push("VAPID_PRIVATE_KEY");
  return {
    configured: missing.length === 0,
    subject: (env.VAPID_SUBJECT || "").trim() || "mailto:fulbitoarena@gmail.com",
    missing
  };
}

/**
 * Solo rutas internas. Una notificacion puede abrir cualquier URL: si se cuela
 * un valor absoluto o `//otro-sitio.com`, el usuario termina en una pagina ajena
 * que parece de Fulbito. Es un vector clasico de phishing, asi que se descarta.
 */
export function safePushUrl(value: string | null | undefined) {
  const raw = (value || "").trim();
  if (!raw) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export function truncatePushBody(value: string, max = pushBodyLimit) {
  const clean = (value || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 3).trimEnd()}...`;
}

/**
 * La forma exacta que espera `readPushPayload` del service worker: si cambia
 * una clave aca hay que cambiarla alla.
 */
export function buildPushPayload(message: NotifiableMessage, options?: { tag?: string }): PushPayload {
  return {
    title: (message.title || "").trim() || "Fulbito Arena",
    body: truncatePushBody(message.body) || "Tenes una novedad en Fulbito.",
    icon: pushIcon,
    badge: pushIcon,
    tag: options?.tag || `${pushDefaultTag}-${message.id}`,
    url: safePushUrl(message.action_url)
  };
}

/**
 * El servicio de push contesta 404 o 410 cuando esa suscripcion ya no existe
 * (desinstalaron, borraron los datos, cambiaron de navegador). No es un error a
 * reintentar: hay que borrar la fila o se acumulan dispositivos muertos.
 */
export function isExpiredSubscription(statusCode: unknown) {
  return statusCode === 404 || statusCode === 410;
}

/**
 * Los errores de web-push vienen con statusCode en ingles. Traducirlos importa:
 * si el admin ve "Unauthorized" no sabe que hay que regenerar las suscripciones.
 */
export function readablePushError(error: unknown) {
  const status = typeof (error as { statusCode?: unknown } | null)?.statusCode === "number"
    ? (error as { statusCode: number }).statusCode
    : 0;
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "Error desconocido al enviar el aviso.";

  if (status === 401 || status === 403) {
    return "Las claves VAPID no coinciden con la suscripcion guardada. Si se regeneraron las claves, los usuarios tienen que volver a activar las notificaciones: las suscripciones viejas quedan invalidas.";
  }
  if (status === 413) {
    return "El aviso es demasiado grande para el servicio de push. Acorta el texto.";
  }
  if (status === 429) {
    return "El servicio de push pidio bajar el ritmo. El aviso queda pendiente y se reintenta en la proxima corrida.";
  }
  if (status >= 500) {
    return "El servicio de push de Google o Apple fallo. El aviso queda pendiente y se reintenta en la proxima corrida.";
  }
  return raw.slice(0, 300);
}

/** Un aviso sin destinatario no se puede enviar: no tiene sentido reintentarlo. */
export function isDeliverableNotification(message: Partial<NotifiableMessage> | null | undefined) {
  if (!message) return false;
  return typeof message.id === "string"
    && typeof message.user_id === "string"
    && typeof message.title === "string"
    && typeof message.body === "string";
}
