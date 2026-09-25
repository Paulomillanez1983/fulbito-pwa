/**
 * EL CONTRATO DE LOS AVISOS: CADA AVISO TIENE UN DESTINO, Y ES UNO SOLO
 *
 * EL PROBLEMA QUE RESUELVE
 *
 * Un aviso sin destino obliga a la persona a buscarlo a mano, y un aviso que lleva a
 * la pantalla donde ya esta es peor que no tener boton (ver `destination.ts`, donde
 * esto ya esta medido en produccion). Pero el problema de fondo es otro: si el destino
 * de cada aviso se decide en el emisor, en el panel y en el mail por separado, tarde o
 * temprano se desincronizan y nadie se entera hasta que un usuario toca un boton que no
 * hace nada.
 *
 * LA REGLA
 *
 * Este archivo es la unica lista. Cada tipo de aviso declara, en un solo renglon:
 *   - su familia (la misma que decide el icono, la etiqueta y el texto del boton)
 *   - la seccion del panel donde vive el asunto
 *   - la ruta canonica a la que deriva
 *
 * La prueba `tests/security/notification-destinations.test.mjs` compara esta tabla
 * contra las llamadas reales de los emisores en las migraciones. Si un emisor manda un
 * aviso a una ruta distinta de la declarada aca, la prueba falla: no se puede cambiar un
 * destino sin cambiar el otro. Esa es la sincronizacion, verificada por maquina y no por
 * memoria de nadie.
 *
 * QUE NO HACE
 *
 * No reemplaza a `destination.ts`: ese modulo sigue siendo el guardian que decide si un
 * destino sirve para mostrar el boton. Este declara cual es el destino correcto; aquel
 * valida que el que llego sea usable.
 */

import type { NotificationIconName } from "@/lib/notifications/icons";

/** Las secciones del panel. Ver la especificacion de UX: cada cosa en su mundo. */
export const notificationSections = ["operacion", "comercial", "contenido", "sistema", "app"] as const;

export type NotificationSection = (typeof notificationSections)[number];

export type NotificationContract = {
  /** La familia: de aca salen el icono, la etiqueta y el texto del boton. */
  familia: NotificationIconName;
  /** Donde vive el asunto: una seccion del panel, o la app si el aviso es de la persona. */
  seccion: NotificationSection;
  /**
   * La ruta canonica, o null cuando ninguna pantalla resuelve el aviso.
   *
   * Null es una respuesta valida y honesta: un aviso de "te respondimos la consulta"
   * que lleva a la pantalla donde la persona ya esta es peor que no tener boton (ver
   * `destination.ts`). Cuando es null hay que decir por que.
   */
  ruta: string | null;
  /** Obligatorio cuando `ruta` es null: por que este aviso no lleva a ningun lado. */
  sinDestinoPor?: string;
  /** Como se llama el asunto en la bandeja del administrador. */
  asunto: string;
};

/**
 * Los avisos que derivan al panel del administrador, y los que derivan a la app.
 *
 * Las rutas de los que hoy emiten los triggers estan verificadas contra las migraciones
 * por la prueba automatica. Las de los que todavia insertan directo en la tabla se
 * declaran aca igual: cuando ese emisor pase por el escritor unico, la prueba empieza a
 * compararlo solo.
 */
export const notificationRegistry: Record<string, NotificationContract> = {
  // --- Trabajo del administrador: fichas a verificar ---
  admin_venue_pending: {
    familia: "cancha",
    seccion: "contenido",
    ruta: "/admin/canchas",
    asunto: "Cancha nueva para verificar"
  },
  admin_store_pending: {
    familia: "tienda",
    seccion: "contenido",
    ruta: "/admin/tiendas",
    asunto: "Comercio nuevo para verificar"
  },
  admin_professor_pending: {
    familia: "perfil",
    seccion: "contenido",
    ruta: "/admin/profesores",
    asunto: "Ficha de profe para verificar"
  },

  // --- Trabajo del administrador: plata y soporte ---
  admin_payment_request: {
    familia: "pago",
    seccion: "comercial",
    ruta: "/admin#pagos",
    asunto: "Comprobante para revisar"
  },
  support_request: {
    familia: "soporte",
    seccion: "operacion",
    ruta: "/admin#soporte",
    asunto: "Consulta de un usuario"
  },

  // --- Avisos de la persona: derivan a la app, no al panel ---
  result_submitted: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=league",
    asunto: "Resultado cargado"
  },
  tournament_team_registered: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=league",
    asunto: "Equipo anotado en el torneo"
  },
  player_suspended: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=league",
    asunto: "Sancion cargada"
  },
  player_suspension_revoked: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=league",
    asunto: "Sancion sin efecto"
  },
  friendly_accepted: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=matches",
    asunto: "Amistoso aceptado"
  },
  match_score: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=matches",
    asunto: "Cambio el marcador"
  },
  support_reply: {
    familia: "soporte",
    seccion: "app",
    // Todavia no hay una pantalla del hilo de soporte: vive en el panel de cuenta y no
    // tiene enlace directo. Mandarlo a /app seria mandarlo a donde la persona ya esta.
    ruta: null,
    sinDestinoPor: "El hilo de soporte se lee en el panel de cuenta y todavia no tiene enlace directo.",
    asunto: "Respuesta a tu consulta"
  },
  campaign: {
    familia: "novedad",
    seccion: "app",
    // El destino de una campaña lo define cada campaña: puede apuntar a canchas, a
    // profesores o a un torneo. Fijarlo aca seria inventar uno generico, y el generico
    // es justamente el que no lleva a ningun lado.
    ruta: null,
    sinDestinoPor: "Depende de cada campaña: lo define quien la manda, no un valor fijo.",
    asunto: "Novedad de Fulbito"
  },

  // --- Recordatorios de lo que quedo esperando. Los emite el barrido diario, uno por
  // seccion, para no mezclar la plata con las fichas. ---
  admin_pendientes_comercial: {
    familia: "pago",
    seccion: "comercial",
    ruta: "/admin",
    asunto: "Pagos esperando revision"
  },
  admin_pendientes_contenido: {
    familia: "perfil",
    seccion: "contenido",
    ruta: "/admin",
    asunto: "Fichas esperando verificacion"
  },
  admin_pendientes_operacion: {
    familia: "soporte",
    seccion: "operacion",
    ruta: "/admin",
    asunto: "Consultas esperando respuesta"
  },
  admin_pendientes_sistema: {
    familia: "recordatorio",
    seccion: "sistema",
    ruta: "/admin",
    asunto: "Pendientes del sistema"
  }
};

/** El contrato de un tipo de aviso, o null si todavia no esta declarado. */
export function notificationContractFor(notificationType: string | null | undefined): NotificationContract | null {
  const tipo = String(notificationType || "").trim();
  if (!tipo) return null;
  return notificationRegistry[tipo] ?? null;
}

/** La seccion del panel a la que pertenece un aviso, o null si no esta declarado. */
export function notificationSectionOf(notificationType: string | null | undefined): NotificationSection | null {
  return notificationContractFor(notificationType)?.seccion ?? null;
}

/** La ruta canonica de un tipo de aviso. Es la unica respuesta valida a "a donde lleva". */
export function notificationRouteOf(notificationType: string | null | undefined): string | null {
  return notificationContractFor(notificationType)?.ruta ?? null;
}
