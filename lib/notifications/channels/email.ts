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
  emailFallbackReason,
  fulbitoEmailDefaultHost
} from "@/lib/email-delivery";
import {
  enCuarentena,
  limpiarCuarentenaDelProveedor,
  readEmailProviderHealth,
  registrarFalloDelProveedor
} from "@/lib/email-provider-state";
import type { EmailDeliveryConfig } from "@/lib/email-delivery";
import { notificationIconFor, notificationLabelFor } from "@/lib/notifications/icons";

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
  const familia = notificationLabelFor(target.notification_type, target.category);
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
      familyLabel: familia.etiqueta,
      actionLabel: familia.accion,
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

  const respaldoConfig = resolveEmailFallbackConfig(process.env);
  const esProveedor = config.host !== fulbitoEmailDefaultHost;
  const salud = await readEmailProviderHealth();
  const ahora = new Date();

  /** El mismo aviso, por el buzon de Gmail. Se hace una sola vez por aviso. */
  const enviarPorRespaldo = async (motivo: string) => {
    if (!respaldoConfig) return { status: "failed" as const, detail: motivo };
    const respaldo = openEmailTransport(respaldoConfig);
    if (!respaldo.transport) return { status: "failed" as const, detail: motivo };
    try {
      await respaldo.transport.sendMail(armarMensaje(respaldoConfig, target, destino));
      return { status: "sent" as const, detail: `Salio por el respaldo de Gmail: ${motivo}` };
    } catch (respaldoError) {
      return {
        status: "failed" as const,
        detail: `${motivo} | El respaldo de Gmail tambien fallo: ${readableSmtpError(respaldoError)}`
      };
    } finally {
      closeEmailTransport(respaldo.transport);
    }
  };

  // Si el proveedor esta en cuarentena vigente no se lo intenta: el aviso sale por el
  // respaldo sin pagar la espera. Cuando la cuarentena expire, el proximo aviso lo
  // prueba de nuevo y, si responde, vuelve solo al camino rapido con el dominio propio.
  if (esProveedor && enCuarentena(salud, ahora)) {
    const hasta = salud?.quarantinedUntil || "sin fecha";
    return enviarPorRespaldo(`el proveedor esta en cuarentena hasta ${hasta}`);
  }

  try {
    await transport.sendMail(armarMensaje(config, target, destino));
    // Respondio: si venia de una racha mala, la cuarentena se limpia sola.
    if (esProveedor && salud && (salud.consecutiveFailures > 0 || salud.quarantinedUntil)) {
      await limpiarCuarentenaDelProveedor(ahora);
    }
    return { status: "sent", detail: null };
  } catch (error) {
    const detalle = readableSmtpError(error, smtpProviderFromConfig(config));
    const motivo = emailFallbackReason(error);
    if (!esProveedor || !respaldoConfig || !motivo) {
      return { status: "failed", detail: detalle };
    }
    const cuarentena = await registrarFalloDelProveedor(motivo, detalle, ahora);
    const desde = cuarentena ? ` y queda en cuarentena hasta ${cuarentena.quarantinedUntil}` : "";
    return enviarPorRespaldo(`el proveedor fallo por ${motivo}${desde}: ${detalle}`);
  }
}

/**
 * La prueba periodica del proveedor, para que la cuarentena no sea para siempre.
 *
 * La llama el cron diario. Si estaba en cuarentena, intenta autenticarse: cuando
 * responde, limpia la cuarentena y el proximo aviso vuelve a salir por el camino
 * rapido. Si no responde, no hace nada: el ultimo aviso ya renovo su espera.
 */
export async function probarProveedorDeCorreo(
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date()
) {
  const config = resolveEmailDeliveryConfig(env);
  if (!config || config.host === fulbitoEmailDefaultHost) {
    return { proveedor: "gmail", enCuarentena: false, recuperado: false };
  }
  const salud = await readEmailProviderHealth();
  if (!enCuarentena(salud, now)) {
    return { proveedor: config.host, enCuarentena: false, recuperado: false };
  }
  const intento = openEmailTransport(config);
  if (!intento.transport) {
    return { proveedor: config.host, enCuarentena: true, recuperado: false };
  }
  try {
    await intento.transport.verify();
    await limpiarCuarentenaDelProveedor(now);
    return { proveedor: config.host, enCuarentena: false, recuperado: true };
  } catch {
    return { proveedor: config.host, enCuarentena: true, recuperado: false };
  } finally {
    closeEmailTransport(intento.transport);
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
