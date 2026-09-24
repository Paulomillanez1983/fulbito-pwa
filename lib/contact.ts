/**
 * Contacto: el unico canal que le falta a alguien que no tiene cuenta.
 *
 * Todo lo de aca es logica pura: sin red, sin base, sin variables de entorno. Se puede
 * probar entero sin credenciales, y eso importa porque este es el unico punto de
 * entrada publico de Fulbito: si algo se rompe aca, se rompe para cualquiera.
 */

/** Sobre que puede escribir alguien. Es una lista corta a proposito: menos opciones, menos dudas. */
export const contactTopics = [
  "Quiero sumar mi cancha",
  "Quiero sumar mi club o escuela",
  "Tengo un problema con un pago",
  "Soy de un torneo o liga",
  "Otra consulta"
] as const;

export type ContactInput = {
  name: string;
  email: string;
  topic?: string | null;
  message: string;
  /** Campo invisible: una persona no lo ve, un robot lo completa. */
  honeypot?: string | null;
};

export const contactLimits = {
  nameMax: 80,
  emailMax: 160,
  messageMin: 10,
  messageMax: 2000,
  /** Cuantos mensajes por hora puede recibir Fulbito en total. */
  maxPerHourGlobal: 30,
  /** Cuantos mensajes por dia puede mandar la misma casilla. */
  maxPerEmailPerDay: 2,
  /** Cuantos mensajes por hora puede mandar el mismo origen (ip + navegador). */
  maxPerFingerprintPerHour: 3
} as const;

/** Un largo razonable para un nombre. */
export function sanitizeSenderName(value: string, max = 40) {
  return (value || "")
    // Un nombre no tiene saltos de linea ni etiquetas: si vinieran, es un intento de
    // meter algo en el mail de otra persona.
    .replace(/[<>\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function normalizeEmail(value: string) {
  return (value || "").trim().toLowerCase().slice(0, contactLimits.emailMax);
}

/** El mensaje tal como se guarda: sin espacios de mas, con el largo acotado. */
export function normalizeMessage(value: string, max = contactLimits.messageMax) {
  return (value || "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

/**
 * Que le falta al mensaje para poder recibirse.
 * Devuelve la lista de problemas: cuando algo no sale hay que poder decir QUE.
 */
export function validateContactInput(input: Partial<ContactInput> | null | undefined): string[] {
  const problems: string[] = [];
  if (!input) return ["No hay mensaje."];

  const nombre = sanitizeSenderName(input.name || "");
  const email = normalizeEmail(input.email || "");
  const mensaje = normalizeMessage(input.message || "");

  if (!nombre) problems.push("Falta tu nombre.");
  if (!email) problems.push("Falta tu mail.");
  else if (!/^[^@\s]+@[^@.\s]+(\.[^@.\s]+)+$/.test(email)) problems.push("El mail no parece un mail.");
  if (!mensaje) problems.push("Falta el mensaje.");
  else if (mensaje.length < contactLimits.messageMin) problems.push("Contanos un poco mas: el mensaje es muy corto.");
  if (input.topic && !(contactTopics as readonly string[]).includes(String(input.topic))) {
    problems.push("El tema elegido no es valido.");
  }

  return problems;
}

/**
 * Un robot completa lo que no ve. La respuesta es la misma que si hubiera salido bien:
 * decirle "te detecte" solo le enseña a hacerlo mejor.
 */
export function looksLikeBot(input: Partial<ContactInput> | null | undefined, now = Date.now()) {
  if (!input) return true;
  if ((input.honeypot || "").trim().length > 0) return true;
  // Un formulario que no vio nadie: si no hay momento de carga, es un pedido directo.
  return now <= 0;
}

/**
 * Huella del origen (ip + navegador), con sal.
 *
 * POR QUE SE GUARDA ESTO Y NO LA IP
 * Para el tope hace falta poder contar cuantos mensajes mando el mismo origen. La IP
 * cruda es un dato personal que no hace falta para eso: la huella alcanza para
 * distinguir un origen de otro y no se puede leer como una direccion.
 *
 * FNV-1a: corto, sin dependencias, mismo resultado en todos lados. No es una funcion
 * criptografica y no pretende serlo: lo que protege es la privacidad, no un secreto.
 */
export function senderFingerprint(ip: string, userAgent: string, salt: string) {
  const base = `${salt || "fulbito"}|${(ip || "").trim()}|${(userAgent || "").trim().slice(0, 200)}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < base.length; index += 1) {
    hash ^= base.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * Cuantos mensajes ya mando este origen, para el tope.
 * Puro: recibe los conteos, no los busca.
 */
export function rateLimitExceeded(counts: { lastHourGlobal: number; lastDayForEmail: number; lastHourForFingerprint: number }) {
  if (counts.lastHourGlobal >= contactLimits.maxPerHourGlobal) return "global";
  if (counts.lastDayForEmail >= contactLimits.maxPerEmailPerDay) return "email";
  if (counts.lastHourForFingerprint >= contactLimits.maxPerFingerprintPerHour) return "fingerprint";
  return null;
}

/** El texto que le explica a la persona por que no se pudo, sin detalles internos. */
export function rateLimitMessage(limit: "global" | "email" | "fingerprint") {
  switch (limit) {
    case "global":
      return "Fulbito esta recibiendo muchas consultas en este momento. Probá de nuevo en un rato.";
    case "email":
      return "Ya nos escribiste con esta casilla hace poco. Te contestamos por mail.";
    default:
      return "Mandaste varios mensajes seguidos. Esperá un rato antes de mandar otro.";
  }
}
