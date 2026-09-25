import { NextResponse, type NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { requirePrimaryAdmin } from "@/lib/admin-server";
import {
  buildEmailFromHeader,
  buildEmailHtml,
  buildEmailReplyTo,
  emailBatchSize,
  emailDeliveryDiagnostic,
  emailMaxBatchesPerRequest,
  fulbitoEmailFromName,
  isSendableEmail,
  readableSmtpError,
  resolveEmailDeliveryConfig,
  smtpProviderFromConfig,
  resolveEmailFallbackConfig,
  emailFallbackReason,
  fulbitoEmailDefaultHost,
  type EmailDeliveryConfig
} from "@/lib/email-delivery";
import { notificationIconFor, notificationLabelFor } from "@/lib/notifications/icons";

/**
 * Envio de los emails del admin por SMTP (Gmail o un proveedor del dominio).
 *
 * Vive en el servidor y no en el navegador por dos razones de seguridad:
 * 1. La contraseña de aplicacion de Gmail es un secreto: si estuviera en el
 *    cliente cualquiera la lee desde el bundle.
 * 2. El `From` lo fija el codigo, asi el destinatario siempre ve
 *    "Fulbito Arena" y nunca el nombre configurado en el cliente de correo.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// El servidor y el puerto salen de la configuracion resuelta, no de aca:
// puede ser el Gmail historico o un proveedor transaccional del dominio.

type SendOutcome = { id: string; email: string; status: "sent" | "failed"; error?: string };

function buildTransport(config: EmailDeliveryConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.login, pass: config.password },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 25000
  });
}

/**
 * El panel consulta esto al abrir para saber si el envio esta listo. Devuelve el
 * remitente tal cual lo va a ver el destinatario, no un booleano abstracto.
 */
export async function GET() {
  const { error } = await requirePrimaryAdmin();
  if (error) return error;
  return NextResponse.json(emailDeliveryDiagnostic(process.env));
}

export async function POST(request: NextRequest) {
  const { supabase, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const config = resolveEmailDeliveryConfig(process.env);
  if (!config) {
    return NextResponse.json(
      {
        error:
          "Falta la credencial de correo en el servidor. En Vercel, en Settings > Environment Variables, carga GMAIL_USER y GMAIL_APP_PASSWORD, o bien SMTP_HOST + SMTP_USER + SMTP_PASS + EMAIL_FROM_ADDRESS si usas un proveedor, y volve a desplegar.",
        missing: emailDeliveryDiagnostic(process.env).missing
      },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    campaignId?: unknown;
    limit?: unknown;
    testEmail?: unknown;
  };

  // Modo prueba: un solo mail al correo del propio admin, sin tocar la base.
  // Sirve para confirmar que sale como "Fulbito Arena" antes de mandar a todos.
  if (typeof body.testEmail === "string" && body.testEmail.trim()) {
    const target = body.testEmail.trim();
    if (!isSendableEmail(target)) {
      return NextResponse.json({ error: "Ese correo de prueba no es valido." }, { status: 400 });
    }
    let transport = buildTransport(config);
    let activa = config;
    let usoRespaldo = false;
    try {
      await transport.sendMail({
        from: buildEmailFromHeader(config.user),
        replyTo: buildEmailReplyTo(config.user),
        to: target,
        subject: `Prueba de envio - ${fulbitoEmailFromName}`,
        text: `Este es un correo de prueba de ${fulbitoEmailFromName}.\n\nSi lo estas viendo, el envio desde ${config.user} funciona y los mails de las campañas van a salir con este mismo remitente.\n\nEquipo de ${fulbitoEmailFromName}`,
        html: buildEmailHtml(
          `Este es un correo de prueba de ${fulbitoEmailFromName}.\n\nSi lo estas viendo, el envio desde ${config.user} funciona y los mails de las campañas van a salir con este mismo remitente.\n\nEquipo de ${fulbitoEmailFromName}`,
          {
            preheader: `Prueba de envio de ${fulbitoEmailFromName}`,
            title: `Prueba de envio de ${fulbitoEmailFromName}`,
            iconPath: notificationIconFor("campaign", null),
            familyLabel: notificationLabelFor("campaign", null).etiqueta,
            actionLabel: notificationLabelFor("campaign", null).accion,
            actionUrl: "/app"
          }
        )
      });
    } catch (sendError) {
      // Respaldo automatico: si el proveedor falla por algo que no es del
      // destinatario, la prueba sale por el Gmail de siempre y se avisa cual se uso.
      const respaldoConfig = resolveEmailFallbackConfig(process.env);
      if (!respaldoConfig || config.host === fulbitoEmailDefaultHost || !emailFallbackReason(sendError)) {
        return NextResponse.json({ error: readableSmtpError(sendError, smtpProviderFromConfig(config)) }, { status: 400 });
      }
      transport.close();
      transport = buildTransport(respaldoConfig);
      activa = respaldoConfig;
      try {
        await transport.sendMail({
          from: buildEmailFromHeader(respaldoConfig.user),
          replyTo: buildEmailReplyTo(respaldoConfig.user),
          to: target,
          subject: `Prueba de envio - ${fulbitoEmailFromName}`,
          text: `Este es un correo de prueba de ${fulbitoEmailFromName}.\\n\\nSi lo estas viendo, el envio desde ${respaldoConfig.user} funciona y los mails de las campañas van a salir con este mismo remitente.\\n\\nEquipo de ${fulbitoEmailFromName}`,
          html: buildEmailHtml(
            `Este es un correo de prueba de ${fulbitoEmailFromName}.\\n\\nSi lo estas viendo, el envio desde ${respaldoConfig.user} funciona y los mails de las campañas van a salir con este mismo remitente.\\n\\nEquipo de ${fulbitoEmailFromName}`,
            {
              preheader: `Prueba de envio de ${fulbitoEmailFromName}`,
              title: `Prueba de envio de ${fulbitoEmailFromName}`,
              iconPath: notificationIconFor("campaign", null),
              familyLabel: notificationLabelFor("campaign", null).etiqueta,
              actionLabel: notificationLabelFor("campaign", null).accion,
              actionUrl: "/app"
            }
          )
        });
        usoRespaldo = true;
      } catch (respaldoError) {
        return NextResponse.json(
          { error: readableSmtpError(respaldoError, smtpProviderFromConfig(respaldoConfig)) },
          { status: 400 }
        );
      }
    } finally {
      transport.close();
    }
    return NextResponse.json({ test: true, sent: 1, from: buildEmailFromHeader(activa.user), to: target, respaldo: usoRespaldo });
  }

  const campaignId = typeof body.campaignId === "string" ? body.campaignId.trim() : "";
  const requestedLimit = Number(body.limit);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.trunc(requestedLimit), 1), emailBatchSize * emailMaxBatchesPerRequest)
    : emailBatchSize;

  let query = supabase
    .from("email_campaign_messages")
    .select("id,campaign_id,email,display_name,subject,body,status")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(limit);
  if (campaignId) query = query.eq("campaign_id", campaignId);

  const { data: messages, error: messagesError } = await query;
  if (messagesError) return NextResponse.json({ error: messagesError.message }, { status: 400 });

  const pending = (messages ?? []).filter((message) => isSendableEmail(String(message.email ?? "")));
  const invalid = (messages ?? []).filter((message) => !isSendableEmail(String(message.email ?? "")));

  if (!pending.length && !invalid.length) {
    return NextResponse.json({ attempted: 0, sent: 0, failed: 0, remaining: 0, results: [], message: "No quedan emails pendientes." });
  }

  const transport = buildTransport(config);
  try {
    // Falla temprano si las credenciales estan mal, en vez de marcar los 20
    // mensajes como fallidos uno por uno por el mismo motivo.
    await transport.verify();
  } catch (verifyError) {
    transport.close();
    return NextResponse.json({ error: readableSmtpError(verifyError, smtpProviderFromConfig(config)), missing: [] }, { status: 400 });
  }

  const outcomes: SendOutcome[] = [];
  for (const message of pending) {
    const email = String(message.email).trim();
    try {
      await transport.sendMail({
        from: buildEmailFromHeader(config.user),
        replyTo: buildEmailReplyTo(config.user),
        to: email,
        subject: String(message.subject ?? ""),
        text: String(message.body ?? ""),
        html: buildEmailHtml(String(message.body ?? ""), { preheader: String(message.subject ?? "") })
      });
      outcomes.push({ id: message.id, email, status: "sent" });
    } catch (sendError) {
      outcomes.push({ id: message.id, email, status: "failed", error: readableSmtpError(sendError, smtpProviderFromConfig(config)) });
    }
  }
  transport.close();

  const sentAt = new Date().toISOString();
  const sentIds = outcomes.filter((outcome) => outcome.status === "sent").map((outcome) => outcome.id);
  const failedByReason = new Map<string, string[]>();
  for (const outcome of outcomes) {
    if (outcome.status !== "failed") continue;
    const reason = outcome.error ?? "Error desconocido al enviar.";
    failedByReason.set(reason, [...(failedByReason.get(reason) ?? []), outcome.id]);
  }

  if (invalid.length) {
    const reason = "El email guardado no tiene formato valido. Corregilo en la cuenta y reintenta.";
    failedByReason.set(reason, [...(failedByReason.get(reason) ?? []), ...invalid.map((message) => message.id)]);
    for (const message of invalid) {
      outcomes.push({ id: message.id, email: String(message.email ?? ""), status: "failed", error: reason });
    }
  }

  // Se agrupa por motivo para tocar la base lo minimo: un update por cada texto
  // de error distinto, en vez de uno por mensaje.
  // Los builders de Postgrest son thenables pero no promesas completas, asi que
  // el tipo correcto es PromiseLike.
  const writes: Array<PromiseLike<unknown>> = [];
  if (sentIds.length) {
    writes.push(
      supabase
        .from("email_campaign_messages")
        .update({ status: "sent", sent_at: sentAt, error: null })
        .in("id", sentIds)
    );
  }
  for (const [reason, ids] of failedByReason) {
    if (!ids.length) continue;
    writes.push(supabase.from("email_campaign_messages").update({ status: "failed", error: reason }).in("id", ids));
  }
  await Promise.all(writes);

  // Si la campaña ya no tiene pendientes, queda marcada como enviada. Se calcula
  // por campaña y no de una, porque este lote puede mezclar campañas distintas.
  const touchedCampaigns = Array.from(new Set((messages ?? []).map((message) => String(message.campaign_id ?? "")).filter(Boolean)));
  const campaignStatus: Record<string, string> = {};
  for (const id of touchedCampaigns) {
    const { count } = await supabase
      .from("email_campaign_messages")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", id)
      .eq("status", "pending");
    if ((count ?? 0) > 0) {
      campaignStatus[id] = "generated";
      continue;
    }
    await supabase.from("email_campaigns").update({ status: "sent", sent_at: sentAt }).eq("id", id);
    campaignStatus[id] = "sent";
  }

  const { count: remaining } = campaignId
    ? await supabase
        .from("email_campaign_messages")
        .select("id", { count: "exact", head: true })
        .eq("campaign_id", campaignId)
        .eq("status", "pending")
    : await supabase.from("email_campaign_messages").select("id", { count: "exact", head: true }).eq("status", "pending");

  const sent = outcomes.filter((outcome) => outcome.status === "sent").length;
  const failed = outcomes.length - sent;

  return NextResponse.json({
    attempted: outcomes.length,
    sent,
    failed,
    remaining: remaining ?? 0,
    from: buildEmailFromHeader(config.user),
    results: outcomes,
    campaignStatus
  });
}
