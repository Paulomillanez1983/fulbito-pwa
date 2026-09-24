"use server";

import { headers } from "next/headers";

import {
  looksLikeBot,
  normalizeEmail,
  normalizeMessage,
  rateLimitMessage,
  sanitizeSenderName,
  senderFingerprint,
  validateContactInput
} from "@/lib/contact";
import { enqueueForAdmins, enqueueNotification } from "@/lib/notifications/outbox";
import { adminMailbox, contactAcknowledgementForSender, contactReceivedForAdmin } from "@/lib/notifications/templates";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * La consulta de alguien que no tiene cuenta.
 *
 * ES EL UNICO PUNTO DE ENTRADA PUBLICO DE FULBITO
 * No hay sesion, no hay usuario, y cualquiera puede llamarlo desde afuera. Todo lo que
 * hace esta pensado para eso:
 *
 *  1. La trampa invisible corta a los robots que completan todo. Se les responde lo
 *     mismo que a una persona: decirles "te detecte" solo les enseña a hacerlo mejor.
 *  2. El tope se aplica en la BASE y no aca. Si estuviera en el codigo, un pedido
 *     directo a la API con la clave publica lo saltearia. Ademas la base es la que
 *     sabe cuantos mensajes entraron.
 *  3. No se manda el mail en este request. Se encola en el buzon y lo reparte el
 *     despachador: un SMTP lento no puede hacer fallar el formulario de nadie.
 *  4. El acuse de recibo le sale a la direccion que escriba cualquiera, asi que sin
 *     tope Fulbito seria un relay para mandar correo a direcciones ajenas. Con el tope
 *     (2 por casilla por dia, 30 por hora en total) deja de servir para eso.
 *
 * El mensaje se GUARDA antes de avisar. Si el mail falla, la consulta no se pierde: es
 * la unica copia que hay y tiene que quedar.
 */

export type ContactResult = { ok: boolean; message: string };

export async function enviarConsulta(input: {
  name: string;
  email: string;
  topic?: string | null;
  message: string;
  honeypot?: string | null;
}): Promise<ContactResult> {
  // 1. La trampa. Respuesta identica a la buena, para no enseñar nada.
  if (looksLikeBot(input)) {
    return { ok: true, message: "Gracias, recibimos tu mensaje." };
  }

  // 2. Validacion. Se devuelve el primer problema y no la lista entera: es un
  // formulario, no un informe.
  const problemas = validateContactInput(input);
  if (problemas.length) return { ok: false, message: problemas[0] };

  const supabase = createSupabaseServiceClient();
  if (!supabase) return { ok: false, message: "Fulbito no esta configurado en este entorno." };

  const nombre = sanitizeSenderName(input.name);
  const email = normalizeEmail(input.email);
  const mensaje = normalizeMessage(input.message);
  const tema = (input.topic || "").trim() || null;

  // 3. La huella del origen, para el tope por origen. No se guarda la IP.
  const cabeceras = await headers();
  const ip = (cabeceras.get("x-forwarded-for") || "").split(",")[0].trim() || cabeceras.get("x-real-ip") || "";
  const fingerprint = senderFingerprint(ip, cabeceras.get("user-agent") || "", process.env.CONTACT_FINGERPRINT_SALT || "");

  // 4. El tope, preguntandole a la base.
  const { data: motivo, error: errorTope } = await supabase.rpc("contact_rate_limit_check", {
    target_email: email,
    target_fingerprint: fingerprint
  });

  if (errorTope) {
    // Si el tope no se puede evaluar, no se deja pasar: un formulario publico sin tope
    // es un cañon de mails apuntado a la casilla de Fulbito. Es preferible que alguien
    // reintente a que la casilla quede quemada.
    return { ok: false, message: "No pudimos recibir tu mensaje en este momento. Probá de nuevo en un rato." };
  }

  if (motivo) {
    // El motivo ya viene escrito en castellano desde la base. Se traduce igual para no
    // depender del texto de la base y para no exponer detalles internos.
    return { ok: false, message: rateLimitMessage(motivo === "email" ? "email" : motivo === "global" ? "global" : "fingerprint") };
  }

  // 5. Se guarda primero: es la unica copia del mensaje.
  const { data: guardado, error: errorInsert } = await supabase
    .from("contact_messages")
    .insert({ name: nombre, email, topic: tema, message: mensaje, sender_fingerprint: fingerprint })
    .select("id")
    .single();

  if (errorInsert || !guardado) {
    return { ok: false, message: "No pudimos recibir tu mensaje en este momento. Probá de nuevo en un rato." };
  }

  const contactId = (guardado as { id: string }).id;

  // 6. Se encola el aviso al admin: campanita y push por `user_id`, mail por la casilla.
  const paraAdmin = contactReceivedForAdmin({ name: nombre, email, message: mensaje, topic: tema });
  await enqueueForAdmins(supabase, {
    title: paraAdmin.title,
    body: paraAdmin.body,
    notificationType: paraAdmin.notificationType,
    category: paraAdmin.category,
    priority: paraAdmin.priority,
    actionUrl: paraAdmin.actionUrl,
    metadata: { contact_message_id: contactId, sender_email: email, topic: tema },
    dedupeKey: `contact-received:${contactId}`,
    mailbox: adminMailbox
  });

  // 7. Y el acuse de recibo. Sin esto, quien escribe desde afuera no tiene ninguna
  // señal de que llego: es la diferencia entre "escribi y no pasa nada" y "me
  // contestan". El texto NO repite el mensaje: el cuerpo lo escribio un desconocido, y
  // repetirlo seria usar el mail de Fulbito para mandar texto de otro.
  const acuse = contactAcknowledgementForSender({ name: nombre });
  await enqueueNotification(supabase, {
    userId: null,
    recipientEmail: email,
    title: acuse.title,
    body: acuse.body,
    notificationType: acuse.notificationType,
    category: acuse.category,
    priority: acuse.priority,
    actionUrl: acuse.actionUrl,
    metadata: { contact_message_id: contactId },
    dedupeKey: `contact-ack:${contactId}`
  });

  return { ok: true, message: "Gracias. Te contestamos a ese mismo mail en las proximas horas." };
}
