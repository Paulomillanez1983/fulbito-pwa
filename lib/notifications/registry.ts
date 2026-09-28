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

/**
 * Como se llama cada seccion, en un solo lugar.
 *
 * La barra del panel y la bandeja nombran las mismas secciones. Con dos listas de nombres,
 * el dia que una cambie la otra sigue diciendo lo viejo y la persona ve dos nombres para la
 * misma cosa. Se escribe sin tildes, como el resto de los textos de la interfaz.
 */
export const notificationSectionNames: Record<NotificationSection, string> = {
  operacion: "Operacion",
  comercial: "Comercial",
  contenido: "Contenido",
  sistema: "Sistema",
  app: "La app"
};

/** El nombre de una seccion, o null si el aviso no pertenece al panel. */
export function notificationSectionNameOf(notificationType: string | null | undefined): string | null {
  const seccion = notificationContractFor(notificationType)?.seccion ?? null;
  if (!seccion || seccion === "app") return null;
  return notificationSectionNames[seccion];
}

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
  // Los dos peores casos del dinero: hay plata cobrada y ningun beneficio entregado. Son de
  // la misma cola que un comprobante -se revisan y se acreditan a mano-, no de la lista de
  // precios: por eso derivan adonde esta la cola y no a la pantalla de planes.
  admin_payment_amount_mismatch: {
    familia: "pago",
    seccion: "comercial",
    ruta: "/admin#pagos",
    asunto: "Pago con importe que no coincide"
  },
  admin_payment_activation_pending: {
    familia: "pago",
    seccion: "comercial",
    ruta: "/admin#pagos",
    asunto: "Pago cobrado sin beneficio activado"
  },
  // Los dos avisos de salud. Los emite el barrido diario de `lib/health/`, y solo cuando la
  // condicion cambio: el mismo problema, con el mismo tamano, se avisa una vez. El destino es
  // el monitor porque es la pantalla que muestra esos numeros y la que tiene el boton de
  // reconciliar, que es la accion que los resuelve.
  admin_salud_proveedor: {
    familia: "pago",
    seccion: "comercial",
    ruta: "/admin#monitor-pagos",
    asunto: "Mercado Pago devolvio operaciones con error"
  },
  admin_salud_vencidos: {
    familia: "pago",
    seccion: "comercial",
    ruta: "/admin#monitor-pagos",
    asunto: "Compras sin completar en Mercado Pago"
  },
  support_request: {
    familia: "soporte",
    seccion: "operacion",
    ruta: "/admin#soporte",
    asunto: "Consulta de un usuario"
  },
  // Llega desde el formulario publico, sin cuenta: viaja por mail y queda en el buzon. El
  // panel es el destino canonico cuando se lee desde cualquier otra pantalla; leido desde el
  // propio panel no se muestra boton, porque seria un boton que no lleva a ningun lado.
  admin_contact_message: {
    familia: "mensaje",
    seccion: "operacion",
    ruta: "/admin",
    asunto: "Consulta nueva en la web"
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
    // El hilo vive en el panel de soporte, y ese panel ahora tiene destino propio: `/app#soporte`
    // lo abre sobre la app. Antes no habia ninguno -el hilo se leia dentro del menu de cuenta y no
    // tenia enlace-, asi que el aviso de "te respondimos" llegaba con un boton que no llevaba a la
    // conversacion, o sin boton. Un aviso que avisa de algo que no se puede ir a leer no sirve.
    ruta: "/app#soporte",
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

  // --- Transmisiones con menores: consentimiento del tutor y revision de seguridad. ---
  // El TIPO dice QUE CLASE de aviso es; el ESTADO (aprobado, rechazado, revocado) viaja en el
  // titulo y en los datos. Por eso son tres tipos y no nueve: un estado nuevo no obliga a
  // declarar nada nuevo aca, y el emisor puede usar un literal verificable en vez de armar el
  // tipo concatenando el estado (que la prueba de destinos no podria revisar).
  stream_consent_answered: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=matches",
    asunto: "Consentimiento para transmitir"
  },
  stream_safety_pending: {
    familia: "pelota",
    seccion: "contenido",
    ruta: "/admin",
    asunto: "Transmision para revisar"
  },
  stream_safety_reviewed: {
    familia: "pelota",
    seccion: "app",
    ruta: "/app?tab=matches",
    asunto: "Revision de seguridad de tu transmision"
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
