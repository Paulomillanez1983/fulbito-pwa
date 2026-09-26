/**
 * Los textos de cada aviso, en un solo lugar.
 *
 * POR QUE UN ARCHIVO SOLO DE TEXTOS
 * Cuando cada pantalla escribe su propio mensaje, la misma situacion termina
 * contada de tres maneras distintas y nadie puede revisar como le habla Fulbito a
 * la gente. Aca esta el texto; quien emite solo dice QUE paso.
 *
 * DOS DUEÑOS, UN TEXTO
 * Los avisos de habilitacion de cuenta los emite un trigger de la base (asi salen
 * sin importar por donde entro el cambio) y los de contacto y soporte los emite el
 * codigo. Una funcion de Postgres no puede importar TypeScript, asi que el texto de
 * la habilitacion vive en la migracion y su frase clave esta repetida aca abajo:
 * hay un test que compara las dos y falla si se separan. Es la unica forma de que
 * no se desincronicen sin darse cuenta.
 */

import type { NotificationCategory } from "./types";

export type NotificationPriority = "low" | "normal" | "high";

export type NotificationDraft = {
  title: string;
  body: string;
  notificationType: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  actionUrl: string;
  /**
   * Datos del hecho que no pueden ir en la direccion.
   *
   * El id de un ticket no entra en el link: `isTabId` rechaza cualquier pestaña que no
   * exista, asi que meterlo a la fuerza dejaria a la persona en la pantalla de inicio.
   * Va aca, que es donde el aviso guarda a que se refiere.
   */
  metadata?: Record<string, unknown>;
};

/** La casilla de administracion. Confirmada con el dueño: es con "b". */
export const adminMailbox = "fulbitoarena@gmail.com";

/**
 * Donde el admin resuelve una ficha.
 *
 * OJO: estas rutas tienen que EXISTIR. Un aviso que lleva a una pantalla que no
 * existe es peor que un aviso sin link: la persona lo toca, no pasa nada, y deja de
 * confiar en los avisos. Hay un test que recorre cada `actionUrl` de este archivo y
 * verifica que la ruta exista en `app/`.
 */
export const adminProfessorsUrl = "/admin/profesores";

/** El panel del admin. Es donde estan las novedades que hay que mirar. */
export const adminPanelUrl = "/admin";

/**
 * Donde el admin revisa los pagos: la cola de comprobantes.
 *
 * Apuntaba a `/admin/precios`, que es la pantalla de planes y promociones. Un importe que no
 * coincide o una activacion que fallo no se arreglan en la lista de precios: se arreglan en la
 * cola, que es donde esta la solicitud concreta y el boton para acreditarla a mano. Ademas
 * `/admin/precios` es otra pantalla, asi que el aviso sacaba al admin de donde tiene que
 * trabajar. Coincide con lo que declara el contrato de avisos para estos dos tipos.
 */
export const adminPaymentsUrl = "/admin#pagos";

/**
 * El pago llego con un importe que no coincide con el plan.
 *
 * No se acredita el beneficio (defensa en profundidad: aunque el checkout ya valida el
 * importe, no se otorga nada si el proveedor informa otra cosa) y queda para revision
 * manual. Hasta hoy eso solo se veia entrando al panel: el admin se enteraba cuando el
 * comprador reclamaba, y mientras tanto habia plata cobrada sin beneficio entregado.
 */
export function paymentAmountMismatchForAdmin(input: {
  planLabel: string;
  paidAmount: number;
  expectedAmount: number;
  requesterName?: string | null;
}): NotificationDraft {
  const quien = (input.requesterName || "").trim();
  return {
    title: "Pago con importe que no coincide",
    body: `Mercado Pago informo ${input.paidAmount} pero ${input.planLabel} esperaba ${input.expectedAmount}${quien ? ` (${quien})` : ""}. No se acredito el beneficio y queda para revision manual.`,
    notificationType: "admin_payment_amount_mismatch",
    category: "account",
    priority: "high",
    actionUrl: adminPaymentsUrl
  };
}

/**
 * El pago se aprobo pero el beneficio no se pudo activar.
 *
 * Es el peor de los tres casos del dinero: la persona pago y no tiene lo que pago, y la
 * unica huella era un `console.error` en los registros de Vercel. Avisar al admin es
 * urgente; avisar a la persona tambien, porque si no sabe que le estamos por activar el
 * beneficio lo mas probable es que pague de nuevo o inicie un reclamo.
 */
export function paymentActivationPendingForAdmin(input: {
  planLabel: string;
  detail: string;
  requesterName?: string | null;
}): NotificationDraft {
  const quien = (input.requesterName || "").trim();
  return {
    title: "Pago aprobado, activacion pendiente",
    // Dice cual es la accion, no "revisá el panel": el aviso aburre si manda a buscar. La accion
    // vive en el propio pago de la cola, y aparece solo cuando el pago esta aprobado y el
    // beneficio no se entrego.
    body: `${input.planLabel}${quien ? ` de ${quien}` : ""} se cobro bien pero la activacion fallo: ${input.detail}. Verifica el cobro en Mercado Pago y usa Acreditar el beneficio en ese pago, en la cola: la persona ya pago.`,
    notificationType: "admin_payment_activation_pending",
    category: "account",
    priority: "high",
    actionUrl: adminPaymentsUrl
  };
}

export function paymentActivationPendingForUser(input: { planLabel: string }): NotificationDraft {
  return {
    title: "Recibimos tu pago",
    body: `Tu ${input.planLabel} se acredito, pero la activacion quedo pendiente de nuestro lado. Ya lo estamos viendo y no hace falta que pagues de nuevo.`,
    notificationType: "payment_activation_pending",
    category: "account",
    priority: "high",
    actionUrl: "/app"
  };
}

/** Donde el dueño de la ficha ve como quedo. */
export const ownerProfessorUrl = "/app?tab=professors";

/**
 * Donde el admin ve las consultas de gente que no tiene cuenta.
 *
 * Apunta al panel, no a un `/admin/contacto` que no existe: mientras no haya una
 * bandeja de contacto propia, la novedad llega al panel y a la casilla. Cuando la
 * bandeja exista, se cambia este valor y el test del link lo va a exigir.
 */
export const adminContactUrl = "/admin";

/**
 * Frases clave de la habilitacion de cuenta, espejo de la migracion
 * `20260925000000_notifications_infrastructure.sql`.
 *
 * El test `notifications-infrastructure.test.mjs` verifica que cada una de estas
 * frases siga apareciendo en la migracion. Si alguien cambia el texto en un lado y
 * no en el otro, el test lo dice antes de que salga a produccion.
 */
export const professorEventPhrases = {
  verifiedTitle: "ya esta publicado",
  verifiedBody: "quedo verificada. Ya aparece en la busqueda y en el mapa de Fulbito.",
  rejectedTitle: "no fue aprobado",
  rejectedBody: "no paso la verificacion. Motivo: ",
  rejectedBodyWithoutReason: "no paso la verificacion. Escribinos y lo revisamos de nuevo.",
  suspendedTitle: "quedo suspendido",
  suspendedBody: "quedo suspendida por el equipo de Fulbito.",
  pausedTitle: "quedo en pausa",
  pausedBody: "quedo en pausa y no se muestra en la busqueda. Podes reactivarla cuando quieras.",
  pendingTitle: "volvio a revision",
  pendingBody: "quedo otra vez en revision. Te avisamos apenas la resolvamos.",
  adminPendingTitle: "Nueva ficha para verificar"
} as const;

/**
 * Contacto: llega al admin. Es el unico caso sin usuario: quien escribe no tiene
 * cuenta, asi que el aviso va dirigido a la casilla y no a una campanita.
 */
export function contactReceivedForAdmin(input: {
  name: string;
  email: string;
  message: string;
  topic?: string | null;
}): NotificationDraft {
  const nombre = input.name.trim() || "Alguien";
  const asunto = (input.topic || "").trim();
  return {
    title: "Consulta nueva en la web",
    // El mensaje va COMPLETO, sin recortar. Para el admin el mail es el canal, y un
    // mensaje recortado a un adelanto no se puede contestar: obliga a entrar a la base
    // a leer el resto. El recorte se hace recien en el push, que tiene otro limite.
    body: `${nombre} (${input.email.trim()}) escribio${asunto ? ` sobre ${asunto}` : ""}:\n\n${input.message.trim()}`,
    notificationType: "admin_contact_message",
    category: "contact",
    priority: "high",
    actionUrl: adminContactUrl
  };
}

/**
 * Contacto: acuse de recibo para quien escribio.
 *
 * Sin esto, la persona que manda una consulta no tiene ninguna señal de que
 * llego. Es la diferencia entre "escribi y no pasa nada" y "me contestan".
 */
export function contactAcknowledgementForSender(input: { name: string }): NotificationDraft {
  const nombre = input.name.trim();
  return {
    title: "Recibimos tu mensaje",
    body: `${nombre ? `${nombre}, ` : ""}gracias por escribirnos. Te contestamos a este mismo correo en las proximas horas.`,
    notificationType: "contact_acknowledged",
    category: "contact",
    priority: "normal",
    actionUrl: "/"
  };
}

/** Soporte: aviso al admin de que hay un pedido nuevo. */
export function supportTicketForAdmin(input: { title: string; requesterName?: string | null; ticketId: string }): NotificationDraft {
  const quien = (input.requesterName || "").trim();
  return {
    title: "Pedido de soporte nuevo",
    body: `${quien ? `${quien}: ` : ""}${input.title.trim() || "Sin titulo"}`,
    notificationType: "support_request",
    category: "support",
    priority: "high",
    actionUrl: adminPanelUrl,
    metadata: { ticket_id: input.ticketId }
  };
}

/**
 * Soporte: aviso al usuario de que le respondieron.
 *
 * Es el unico caso de ida y vuelta: no alcanza con avisar, hay que poder
 * responder y que la respuesta notifique al otro lado. El aviso lleva el hilo
 * adentro para que se pueda seguir la conversacion.
 */
export function supportReplyForUser(input: { ticketId: string; title: string; reply: string }): NotificationDraft {
  return {
    title: "Te respondimos",
    body: `${input.title.trim() || "Tu consulta"}: ${summary(input.reply)}`,
    notificationType: "support_reply",
    category: "support",
    priority: "high",
    // `/app#soporte` abre el panel de soporte sobre la app. No es una pestaña -`soporte` no esta
    // en la lista del shell y `isTabId` la rechazaria en silencio-, es una ancla que la app lee al
    // cargar para abrir la conversacion. Tiene que coincidir con el contrato de destinos
    // (`registry.ts`), y el test lo exige.
    actionUrl: "/app#soporte",
    metadata: { ticket_id: input.ticketId }
  };
}

/**
 * Frases clave de las invitaciones entre personas, espejo de la migracion
 * `20260925010000_user_invites.sql`.
 *
 * Los dos avisos de una invitacion (al invitado cuando llega, al invitador cuando
 * responden) los emite la base, porque el estado de la invitacion cambia por
 * funciones de la base y no por una pantalla. El texto vive en la migracion y estas
 * frases quedan aca para que el test pueda comparar las dos puntas.
 */
export const inviteEventPhrases = {
  receivedTitle: " te invito ",
  receivedBodyFallback: "Entra y respondes en un toque.",
  acceptedTitle: " acepto tu invitacion",
  declinedTitle: " no va a poder",
  declinedBody: "No hay problema: podes invitar a otra persona cuando quieras."
} as const;

/**
 * Frases clave del alta en un equipo, espejo de
 * `20260925020000_social_loop.sql`.
 *
 * Es el momento en el que el sistema deja de ser de una sola direccion: hasta que la
 * persona no esta dentro, no hay nada que avisar entre las dos. A partir de ahi hay
 * dos cuentas y dos apps, y el push funciona.
 */
export const teamEventPhrases = {
  joinedTitle: " se sumo a ",
  joinedBody: "Ya lo tenes en el plantel.",
  welcomeTitle: "Ya estas en ",
  welcomeBody: "Te sumaron al plantel."
} as const;

/** Cuantas invitaciones puede mandar una persona por dia antes de que se corte. */
export const maxInvitesPerDay = 50;

/** Cuanto dura una invitacion. Nada queda vivo para siempre. */
export const inviteExpiryDays = 14;

/**
 * El link de una invitacion dirigida.
 *
 * Lleva el codigo, no el email: el link se reenvia por WhatsApp y no puede llevar
 * la casilla de la persona adentro.
 */
export function inviteUrl(code: string) {
  const clean = (code || "").trim();
  return clean ? `/i/${encodeURIComponent(clean)}` : "/";
}

/** Como se nombra cada tipo de invitacion. */
export function inviteKindLabel(kind: string) {
  switch (kind) {
    case "team_player":
      return "Jugador de un equipo";
    case "team_staff":
      return "Staff de un torneo";
    case "tournament_team":
      return "Equipo en un torneo";
    default:
      return "Invitacion";
  }
}

/** Un adelanto del mensaje, sin cortarlo a mitad de palabra. */
function summary(value: string, max = 140) {
  const clean = (value || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 3).trimEnd()}...`;
}
