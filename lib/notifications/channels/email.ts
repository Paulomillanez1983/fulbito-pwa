/**
 * Canal mail: el aviso que queda y se puede leer despues.
 *
 * Envuelve `lib/email-delivery.ts` (logica pura, ya testeada) y agrega el envio
 * real por SMTP (Gmail o un proveedor del dominio).
 *
 * UNA CONEXION PARA TODA LA TANDA
 * Abrir una conexion SMTP por mail es lento y Gmail corta al que se conecta
 * demasiadas veces. Por eso el transporte se crea una vez y se reusa: el
 * despachador abre, manda la tanda, cierra.
 *
 * `verify()` antes de empezar: con una credencial vencida, sin esto los 20
 * mensajes se marcan fallidos uno por uno con el mismo error en vez de que la
 * tanda entera se caiga con un mensaje que explica que pasa.
 */

import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

import {
  buildEmailFromHeader,
  buildEmailHtml,
  buildEmailReplyTo,
  isSendableEmail,
  readableSmtpError,
  smtpProviderFromConfig,
  resolveEmailDeliveryConfig,
  resolveEmailFallbackConfig,
  shouldFallBackToGmail,
  fulbitoEmailDefaultHost
} from "@/lib/email-delivery";
import type { EmailDeliveryConfig } from "@/lib/email-delivery";
import { notificationIconFor } from "@/lib/notifications/icons";

export type EmailChannelOutcome = {
  status: "sent" | "skipped" | "failed" | "no_address";
  detail: string | null;
};

export type EmailTarget = {
  id: string;
  recipient_email: string | null;
  title: string;
  body: string;
  action_url?: string | null;
  /** El tipo de aviso: define la imagen del mail, igual que en el push. */
  notification_type?: string | null;
  category?: string | null;
};

// El servidor y el puerto ya no estan fijos aca: salen de la configuracion
// resuelta, que puede ser el Gmail historico o un proveedor del dominio.

/** Deja listo el envio, o explica por que no se puede. */
export function openEmailTransport(config: EmailDeliveryConfig | null) {
  if (!config) {
    return { transport: null, error: "Falta GMAIL_APP_PASSWORD en el servidor (o SMTP_PASS si usas un proveedor): no se pueden mandar mails todavia." };
  }

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.login, pass: config.password }
  });

  return { transport, error: null as string | null };
}

/** Los datos del mail. El remitente sale del helper dueño, nunca de quien llama. */
function armarMensaje(config: EmailDeliveryConfig, target: EmailTarget, destino: string) {
  return {
    from: buildEmailFromHeader(config.user),
    replyTo: buildEmailReplyTo(config.replyToAddress),
    to: destino,
    subject: target.title,
    text: target.body,
    html: buildEmailHtml(target.body, {
      preheader: target.title,
      title: target.title,
      iconPath: notificationIconFor(target.notification_type, target.category),
      actionUrl: target.action_url
    })
  };
}

/** Credencial en condiciones. Si falla, toda la tanda se cae con una explicacion. */
export async function verifyEmailTransport(transport: Transporter) {
  try {
    await transport.verify();
    return { ok: true, error: null as string | null };
  } catch (error) {
    return { ok: false, error: readableSmtpError(error) };
  }
}

/**
 * Manda un aviso por mail.
 *
 * El remitente NO se arma aca ni en la pantalla de nadie: sale de
 * `buildEmailFromHeader`, cuyo unico dueño es `lib/email-delivery.ts`. Si el
 * nombre del remitente se pudiera elegir desde el panel, terminaria saliendo el
 * nombre configurado en el cliente de correo de quien lo mando.
 */
export async function deliverByEmail(
  transport: Transporter | null,
  config: EmailDeliveryConfig | null,
  target: EmailTarget
): Promise<EmailChannelOutcome> {
  if (!transport || !config) {
    return { status: "failed", detail: "El envio por mail no esta configurado en el servidor." };
  }

  const destino = (target.recipient_email || "").trim();
  if (!destino) {
    // El caso "contacto" puede quedar sin casilla si el formulario no la trae. No
    // es un error a reintentar: no hay a donde mandarlo.
    return { status: "no_address", detail: "El aviso no tiene casilla de destino." };
  }
  if (!isSendableEmail(destino)) {
    return { status: "failed", detail: `La casilla "${destino}" no tiene forma de email.` };
  }

  try {
    await transport.sendMail(armarMensaje(config, target, destino));
    return { status: "sent", detail: null };
  } catch (error) {
    const detalle = readableSmtpError(error, smtpProviderFromConfig(config));
    // Respaldo automatico: el mismo aviso sale por el Gmail de siempre. Se hace
    // una sola vez y queda anotado en el detalle, para que el problema no se pierda.
    const respaldoConfig = resolveEmailFallbackConfig(process.env);
    if (!respaldoConfig || config.host === fulbitoEmailDefaultHost || !shouldFallBackToGmail(error)) {
      return { status: "failed", detail: detalle };
    }
    const respaldo = openEmailTransport(respaldoConfig);
    if (!respaldo.transport) return { status: "failed", detail: detalle };
    try {
      await respaldo.transport.sendMail(armarMensaje(respaldoConfig, target, destino));
      return { status: "sent", detail: `Salio por el respaldo de Gmail porque el proveedor fallo: ${detalle}` };
    } catch (respaldoError) {
      return {
        status: "failed",
        detail: `${detalle} | El respaldo de Gmail tambien fallo: ${readableSmtpError(respaldoError)}`
      };
    } finally {
      closeEmailTransport(respaldo.transport);
    }
  }
}

/** Lee la configuracion del entorno. Un solo archivo toca la credencial. */
export function emailConfigFromEnv() {
  return resolveEmailDeliveryConfig(process.env);
}

export function closeEmailTransport(transport: Transporter | null) {
  try {
    transport?.close();
  } catch {
    // Cerrar es best-effort: si falla, la conexion se cae sola.
  }
}
