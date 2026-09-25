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

// Import relativo a proposito: la suite corre estos modulos con Node pelado, que no conoce
// el alias `@/`. Con el alias, la prueba entera del archivo no carga.
import { notificationBadge, notificationIconFor, notificationIcons } from "./notifications/icons.ts";

/** Icono y etiqueta que usa el service worker si el payload no los trae. */
// La pelota del aviso: es el icono de Fulbito y el que se usa cuando el tema no se
// reconoce. Los PNG salen de los SVG que estan al lado
// (`scripts/render-notification-icons.mjs`): el dibujo es el mismo que usa la app.
export const pushIcon = notificationIcons.pelota;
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
  /** `high` es lo que hace que el aviso no se vaya solo de la pantalla. */
  priority?: string | null;
  /** De que se trata el aviso. De aca sale el icono: ver `lib/notifications/icons.ts`. */
  notification_type?: string | null;
  /** La via a la que pertenece el aviso. Ayuda cuando el tipo no dice nada. */
  category?: string | null;
  /**
   * Avisos que se reemplazan entre si en la bandeja: el partido que va cambiando de
   * marcador es siempre el MISMO aviso, actualizado. Ver el bloque de la etiqueta mas abajo.
   */
  group_key?: string | null;
};

export type PushAction = {
  action: string;
  title: string;
};

export type PushPayload = {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  url: string;
  /** Presentacion en el telefono. Es lo que separa un aviso pobre de uno "nivel Uber". */
  priority: PushPriority;
  /** Si el aviso espera a que la persona lo toque en vez de desaparecer solo. */
  requireInteraction: boolean;
  /** Patron de vibracion en milisegundos. Vacio = no vibra. */
  vibrate: number[];
  /** Botones que se pueden tocar sin abrir la app. */
  actions: PushAction[];
  /** Que el aviso vuelva a sonar aunque se repita la etiqueta. */
  renotify: boolean;
};

export type PushPriority = "low" | "normal" | "high";

/**
 * El icono chico de la barra de estado tiene que ser monocromo: Android lo pinta.
 *
 * El comentario ya decia esto, pero el valor era el icono a color de la app: se veia una
 * mancha. Ahora es la pelota en silueta (aro y paneles, sin relleno).
 */
export const pushBadge = notificationBadge;

/**
 * Cuanto vibra y como se comporta cada prioridad.
 *
 * Un aviso de cuenta aprobada se gana interrumpir; una novedad no. La diferencia
 * esta en estos numeros: sin vibracion y sin quedarse en pantalla, el aviso se
 * pierde entre los demas y parece que no llego.
 */
const presentationByPriority: Record<PushPriority, { vibrate: number[]; requireInteraction: boolean }> = {
  high: { vibrate: [220, 110, 220, 110, 320], requireInteraction: true },
  normal: { vibrate: [140, 90, 140], requireInteraction: false },
  low: { vibrate: [], requireInteraction: false }
};

function normalizePriority(value: string | null | undefined): PushPriority {
  return value === "high" || value === "low" ? value : "normal";
}

/**
 * Huella corta y estable del destinatario, para la etiqueta del aviso.
 *
 * POR QUE NO VA EL UUID PELADO
 * La etiqueta viaja dentro de la notificacion y queda en el telefono. En un
 * dispositivo compartido (dos personas que usan el mismo navegador) una etiqueta
 * con el id de la cuenta es un identificador legible que no hace falta exponer.
 * Lo unico que se necesita es que sea distinta para cada persona.
 *
 * FNV-1a: ocho caracteres, sin dependencias, mismo resultado en el servidor y en
 * el service worker.
 */
export function pushScope(value: string) {
  const clean = (value || "").trim();
  if (!clean) return "";
  let hash = 0x811c9dc5;
  for (let index = 0; index < clean.length; index += 1) {
    hash ^= clean.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** La etiqueta no admite separadores: se deja solo lo que identifica. */
function slugifyTagPart(value: string) {
  return (value || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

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
export function buildPushPayload(
  message: NotifiableMessage,
  options?: { tag?: string; group?: string | null }
): PushPayload {
  const priority = normalizePriority(message.priority);
  const presentation = presentationByPriority[priority];
  const url = safePushUrl(message.action_url);

  /**
   * Que los avisos se apilen o se reemplacen es una decision de producto, no un
   * detalle: si se apilan todos, la bandeja se llena de ruido y la persona apaga
   * los avisos; si se reemplazan todos, un aviso que exigia accion desaparece
   * cuando llega el siguiente.
   *
   * Lo que pide accion se apila (etiqueta propia por aviso) y lo informativo se
   * reemplaza (etiqueta por grupo).
   *
   * LA ETIQUETA LLEVA EL DESTINATARIO, y no es un detalle cosmetico: la etiqueta
   * se compara por origen, no por cuenta. Si dos personas usaran el mismo
   * dispositivo, un aviso con la misma etiqueta REEMPLAZA al de la otra y la
   * segunda persona termina viendo el aviso de la primera. Con la huella del
   * destinatario adelante, cada uno tiene su propia bandeja.
   */
  const scope = pushScope(message.user_id);
  /**
   * LA TARJETA QUE SE ACTUALIZA SOLA (el partido en vivo)
   *
   * Cuando el aviso trae `group_key`, la etiqueta se arma con eso SIEMPRE, sin mirar la
   * prioridad. Eso es lo que hace que el marcador se REEMPLACE en el mismo lugar en vez de
   * apilar una notificacion por cada gol, y que el resultado final tampoco quede como una
   * tarjeta aparte: el sistema cambia el texto de la que ya estaba.
   *
   * El final sale con prioridad alta, y eso mantiene `renotify`: la tarjeta se reemplaza Y
   * vuelve a avisar, que es lo que corresponde cuando termina el partido.
   */
  const grupoEstable = typeof message.group_key === "string" && message.group_key.trim()
    ? message.group_key.trim()
    : null;
  const tag = options?.tag
    || (grupoEstable && scope
      ? `${pushDefaultTag}-${scope}-${slugifyTagPart(grupoEstable)}`
      : options?.group && scope && priority !== "high"
        ? `${pushDefaultTag}-${scope}-${slugifyTagPart(options.group)}`
        : `${pushDefaultTag}-${message.id}`);

  return {
    title: (message.title || "").trim() || "Fulbito Arena",
    body: truncatePushBody(message.body) || "Tenes una novedad en Fulbito.",
    // El icono dice de que se trata ANTES de leer: un pago, el soporte, una invitacion y un
    // resultado de partido no pueden verse iguales. El tema sale del propio tipo del aviso.
    icon: notificationIconFor(message.notification_type, message.category),
    badge: pushBadge,
    tag,
    url,
    priority,
    requireInteraction: presentation.requireInteraction,
    vibrate: presentation.vibrate,
    // Botones para resolver sin abrir la app. Solo tiene sentido si hay a donde ir.
    actions: url === "/" ? [] : [{ action: "open", title: "Ver" }, { action: "later", title: "Despues" }],
    renotify: priority === "high"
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
