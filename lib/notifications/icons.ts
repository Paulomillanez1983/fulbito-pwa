/**
 * El icono del aviso, segun de que se trate.
 *
 * POR QUE
 * Antes todos los avisos salian con el mismo cuadrado de la app. En la bandeja, un pago
 * aprobado y una respuesta de soporte se veian IGUALES: habia que leer para saber de que se
 * trataba, que es justo lo que un icono tiene que evitar.
 *
 * COMO
 * Se decide por el tipo del aviso, que ya viene escrito en cada emision (`notification_type`),
 * y no por una lista cerrada: si se agrega un tipo nuevo, cae en la familia que le
 * corresponde por su nombre. Lo que no se reconoce va a la pelota, que es el icono de
 * Fulbito: un aviso sin tema conocido no puede salir sin icono.
 *
 * POR QUE LA DIRECCION LLEVA VERSION (`?v=`)
 * Los archivos de `/assets/` se sirven con `cache-control: max-age=604800`: siete dias. Cuando
 * se cambio el dibujo de los iconos, el telefono siguio mostrando los viejos por una semana,
 * porque la direccion era la misma. Con la version en la direccion, un icono nuevo es una
 * direccion nueva y el telefono lo baja si o si. Si se vuelven a cambiar los dibujos, hay que
 * subir ese numero (y el nombre del cache del service worker).
 *
 * Los PNG los genera `scripts/render-notification-icons.mjs` con los mismos trazos de
 * `lucide` que usa la app, asi que la familia no se despega de la interfaz.
 */

/** El icono de la barra de estado: la pelota en silueta. Es de Fulbito, no del tema. */
export const notificationBadge = "/assets/notification-badge.png?v=30";

export const notificationIcons = {
  /** El partido, el torneo, el resultado: el icono de Fulbito. */
  pelota: "/assets/notification-pelota.png?v=30",
  pago: "/assets/notification-pago.png?v=30",
  perfil: "/assets/notification-perfil.png?v=30",
  soporte: "/assets/notification-soporte.png?v=30",
  mensaje: "/assets/notification-mensaje.png?v=30",
  cancha: "/assets/notification-cancha.png?v=30",
  tienda: "/assets/notification-tienda.png?v=30",
  gente: "/assets/notification-gente.png?v=30",
  recordatorio: "/assets/notification-recordatorio.png?v=30",
  novedad: "/assets/notification-novedad.png?v=30"
} as const;

export type NotificationIconName = keyof typeof notificationIcons;

/**
 * El orden importa: gana la primera regla que coincide. Por eso lo mas especifico va antes
 * que lo generico (`suspension` antes que `player`, `renewal` antes que `novedad`).
 */
const reglas: Array<{ nombre: NotificationIconName; coincide: RegExp }> = [
  // La plata y las renovaciones que la piden.
  { nombre: "pago", coincide: /pago|payment|renewal|renovac|cupon|coupon|amount|importe|refund|devoluc|incident/ },
  // La ficha de profe y su verificacion.
  { nombre: "perfil", coincide: /professor|profesor|perfil|profile|tutor|verif|habilita/ },
  { nombre: "soporte", coincide: /support|soporte|ticket|reclamo/ },
  { nombre: "mensaje", coincide: /contact|contacto|mensaje|message|mail|correo|consulta/ },
  { nombre: "cancha", coincide: /venue|cancha|complejo|club/ },
  { nombre: "tienda", coincide: /store|tienda|shop|oferta|producto/ },
  // Lo que tiene fecha: suspensiones, vencimientos, recordatorios.
  { nombre: "recordatorio", coincide: /suspension|suspend|expir|venc|reminder|recordatorio|deadline/ },
  { nombre: "novedad", coincide: /campaign|campana|promo|novedad|news|aviso_masivo/ },
  // OJO con "team": un torneo que registra un equipo (`tournament_team_registered`) es una
  // cosa de la cancha, no una invitacion. Con "team" en esta regla, el aviso del torneo
  // salia con el icono de gente. Por eso "team|equipo" vive en la regla de la pelota.
  // Tampoco va "friend": `friendly_accepted` (un amistoso) contiene "friend" y se llevaba el
  // icono de gente. Las invitaciones ya entran por "invit".
  { nombre: "gente", coincide: /invit|invite|sumate|roster|plantel|jugador|player|miembro/ },
  // Lo deportivo: resultados, torneos, partidos, equipos.
  { nombre: "pelota", coincide: /result|match|partido|tournament|torneo|league|liga|goal|gol|team|equipo|court|amistoso|friendly/ }
];

/** Cuando el tipo no dice nada, la categoria ayuda. `promo` nunca es de cuenta. */
const porCategoria: Record<string, NotificationIconName> = {
  promo: "novedad",
  social: "gente",
  support: "soporte",
  contact: "mensaje",
  account: "pelota"
};

/**
 * La familia del aviso, antes que su icono.
 *
 * Existe para que la imagen y el texto no se puedan desincronizar: el mail usa
 * la familia para la etiqueta y para el texto del boton, y el icono sale de la
 * misma decision.
 */
export function notificationFamilyFor(notificationType?: string | null, category?: string | null): NotificationIconName {
  const tipo = String(notificationType || "").toLowerCase();
  for (const regla of reglas) {
    if (regla.coincide.test(tipo)) return regla.nombre;
  }
  const nombrePorCategoria = porCategoria[String(category || "").toLowerCase()];
  return nombrePorCategoria || "pelota";
}

export function notificationIconFor(notificationType?: string | null, category?: string | null) {
  return notificationIcons[notificationFamilyFor(notificationType, category)];
}

/**
 * Como se llama cada familia y que dice el boton, en una sola tabla.
 *
 * El aviso tiene que entenderse de un vistazo: "Pagos" con "Revisar el pago"
 * dice mas que un cuerpo de texto sin encabezado.
 */
export const notificationFamilias: Record<NotificationIconName, { etiqueta: string; accion: string }> = {
  pelota: { etiqueta: "Partidos y torneos", accion: "Ver el partido" },
  pago: { etiqueta: "Pagos", accion: "Revisar el pago" },
  perfil: { etiqueta: "Tu perfil", accion: "Ver mi perfil" },
  soporte: { etiqueta: "Soporte", accion: "Responder en Fulbito" },
  mensaje: { etiqueta: "Mensajes", accion: "Leer el mensaje" },
  cancha: { etiqueta: "Canchas", accion: "Ver la cancha" },
  tienda: { etiqueta: "Tiendas", accion: "Ver la tienda" },
  gente: { etiqueta: "Equipo", accion: "Ver el equipo" },
  recordatorio: { etiqueta: "Recordatorio", accion: "Ver los detalles" },
  novedad: { etiqueta: "Novedades", accion: "Ver en Fulbito" }
};

export function notificationLabelFor(notificationType?: string | null, category?: string | null) {
  return notificationFamilias[notificationFamilyFor(notificationType, category)];
}

/**
 * La misma familia, dicha para quien administra.
 *
 * POR QUE HAY DOS
 * La tabla de arriba le habla a la persona: "Tu perfil", "Ver mi perfil". Puesta sobre la
 * ficha de un profe que hay que verificar, esa etiqueta dice otra cosa de la que hay que
 * hacer. En el panel una ficha es trabajo, no un perfil propio; un comprobante es plata por
 * revisar, no un pago hecho.
 *
 * POR QUE NO ES UNA LISTA APARTE
 * Las familias son las mismas y la decision de cual corresponde ya esta tomada en la tabla de
 * arriba. Aca solo cambia el modo de decirlo, y la prueba
 * `tests/security/notification-board.test.mjs` exige que las dos tablas tengan exactamente
 * las mismas familias: agregar una familia nueva sin decir como se llama en el panel rompe
 * la prueba en vez de aparecer en blanco.
 */
export const notificationFamiliasPanel: Record<NotificationIconName, { etiqueta: string; accion: string }> = {
  pelota: { etiqueta: "Partidos", accion: "Ver el partido" },
  pago: { etiqueta: "Pagos", accion: "Revisar el pago" },
  perfil: { etiqueta: "Fichas", accion: "Ver la ficha" },
  soporte: { etiqueta: "Consultas", accion: "Responder la consulta" },
  mensaje: { etiqueta: "Mensajes", accion: "Leer el mensaje" },
  cancha: { etiqueta: "Canchas", accion: "Ver la cancha" },
  tienda: { etiqueta: "Tiendas", accion: "Ver la tienda" },
  gente: { etiqueta: "Equipos", accion: "Ver el equipo" },
  recordatorio: { etiqueta: "Vencimientos", accion: "Ver el detalle" },
  novedad: { etiqueta: "Novedades", accion: "Ver la novedad" }
};
