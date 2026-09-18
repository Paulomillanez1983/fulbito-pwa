"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  LoaderCircle,
  Mail,
  MailWarning,
  RefreshCw,
  Send,
  Sparkles,
  Users
} from "lucide-react";
import {
  audienceActionUrl,
  audienceCounts,
  audienceLabel,
  buildMailtoUrl,
  emailAudiences,
  messagesToCsv,
  notificationSummary,
  recipientVariables,
  recipientsForAudience,
  renderEmailText
} from "@/lib/email-campaigns";
import type { EmailCampaign, EmailCampaignMessage, EmailRecipient, EmailTemplate } from "@/lib/email-campaigns";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

function formatCampaignDate(value?: string | null) {
  if (!value) return "Sin fecha";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Sin fecha";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][date.getUTCMonth()] ?? "mes";
  return `${day}-${month}-${date.getUTCFullYear()}`;
}

function messageStatusLabel(status: string) {
  if (status === "sent") return "Enviado";
  if (status === "failed") return "Fallo";
  return "Pendiente";
}

/**
 * Tope de tandas por pulsacion. Cada request manda 20 mails, asi que una
 * campaña de hasta 200 personas sale de una sola vez sin acercarse al tiempo
 * maximo de la funcion del servidor.
 */
const maxSendBatches = 10;

type DeliveryDiagnostic = {
  configured: boolean;
  from: string;
  user: string;
  missing: string[];
};

type SendResponse = {
  attempted?: number;
  sent?: number;
  failed?: number;
  remaining?: number;
  from?: string;
  message?: string;
  error?: string;
  results?: Array<{ id: string; email: string; status: string; error?: string }>;
  campaignStatus?: Record<string, string>;
  test?: boolean;
};

export function AdminEmailsPanel({
  adminEmail,
  adminId,
  campaigns: initialCampaigns,
  recipients,
  templates
}: {
  adminEmail: string;
  adminId: string;
  campaigns: EmailCampaign[];
  recipients: EmailRecipient[];
  templates: EmailTemplate[];
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [templateSlug, setTemplateSlug] = useState(templates[0]?.slug ?? "");
  const selectedTemplate = templates.find((template) => template.slug === templateSlug) ?? null;
  const [subject, setSubject] = useState(templates[0]?.subject ?? "");
  const [body, setBody] = useState(templates[0]?.body ?? "");
  const [audience, setAudience] = useState<string>("todos");
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failedNotice, setFailedNotice] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [activeCampaign, setActiveCampaign] = useState<{ campaign: EmailCampaign; messages: EmailCampaignMessage[] } | null>(null);
  const [showMessages, setShowMessages] = useState(false);
  const [delivery, setDelivery] = useState<DeliveryDiagnostic | null>(null);
  const [pendingRemaining, setPendingRemaining] = useState(0);
  const [lastSend, setLastSend] = useState<SendResponse | null>(null);
  const [testing, setTesting] = useState(false);

  const counts = useMemo(() => audienceCounts(recipients), [recipients]);
  const targetRecipients = useMemo(() => recipientsForAudience(recipients, audience), [recipients, audience]);
  const preview = targetRecipients[0] ?? null;
  const deliveryReady = Boolean(delivery?.configured);

  // El panel pregunta al servidor si el envio esta listo, en vez de suponerlo:
  // asi el admin ve el remitente real y que falta configurar si no esta.
  useEffect(() => {
    let active = true;
    fetch("/api/admin/emails/send", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: DeliveryDiagnostic | null) => {
        if (active && data) setDelivery(data);
      })
      .catch(() => {
        if (active) setDelivery(null);
      });
    return () => {
      active = false;
    };
  }, []);

  function applyTemplate(slug: string) {
    setTemplateSlug(slug);
    const template = templates.find((item) => item.slug === slug);
    if (!template) return;
    setSubject(template.subject);
    setBody(template.body);
    if (!name.trim()) setName(template.name);
  }

  async function loadMessages(campaignId: string) {
    const { data, error } = await supabase
      .from("email_campaign_messages")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("display_name");
    if (error) throw error;
    return (data ?? []) as EmailCampaignMessage[];
  }

  /**
   * Envia por SMTP desde el servidor. La respuesta trae el resultado por
   * persona, asi que el panel puede mostrar quien recibio y quien no.
   */
  async function sendMessages(campaignId?: string) {
    const response = await fetch("/api/admin/emails/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(campaignId ? { campaignId } : {})
    });
    const result = (await response.json().catch(() => ({}))) as SendResponse;
    if (!response.ok) {
      if (response.status === 503) setDelivery((current) => (current ? { ...current, configured: false } : current));
      throw new Error(result.error || "No se pudo enviar.");
    }
    setLastSend(result);
    setPendingRemaining(result.remaining ?? 0);
    return result;
  }

  async function refreshActiveCampaign(campaign: EmailCampaign) {
    const messages = await loadMessages(campaign.id);
    const { data } = await supabase.from("email_campaigns").select("*").eq("id", campaign.id).maybeSingle();
    const fresh = (data as EmailCampaign | null) ?? campaign;
    setCampaigns((current) => current.map((item) => (item.id === fresh.id ? fresh : item)));
    setActiveCampaign({ campaign: fresh, messages });
    return messages;
  }

  function describeTotal(total: { sent: number; failed: number; remaining: number; from: string }) {
    const parts = [`${total.sent} email(s) enviados`];
    if (total.failed) parts.push(`${total.failed} con error`);
    if (total.remaining) parts.push(`${total.remaining} siguen pendientes: volve a apretar Enviar`);
    return `${parts.join(" · ")}. Salen como ${total.from || "Fulbito Arena"}.`;
  }

  function collectFailures(result: SendResponse) {
    const failures = (result.results ?? []).filter((item) => item.status === "failed");
    if (!failures.length) return "";
    const unique = Array.from(new Set(failures.map((item) => item.error || "Error desconocido.")));
    return unique.slice(0, 2).join(" ");
  }

  /**
   * Manda en tandas hasta terminar o hasta el tope. El bucle va del lado del
   * navegador a proposito: una sola request con 200 mails se pasaria del tiempo
   * maximo de la funcion y quedaria a medias sin decir nada.
   */
  async function sendUntilDone(campaignId?: string) {
    let sent = 0;
    let failed = 0;
    let remaining = 0;
    let from = "";
    let failureNotice = "";

    for (let batch = 0; batch < maxSendBatches; batch += 1) {
      const result = await sendMessages(campaignId);
      sent += result.sent ?? 0;
      failed += result.failed ?? 0;
      remaining = result.remaining ?? 0;
      from = result.from ?? from;
      if (!failureNotice) failureNotice = collectFailures(result);
      // Sin pendientes no hay nada mas que hacer; sin intentos no hubo progreso
      // y seguir seria girar en el vacio.
      if (!remaining || !(result.attempted ?? 0)) break;
    }

    return { sent, failed, remaining, from, failureNotice };
  }

  async function generate() {
    setBusy(true);
    setNotice("");
    setFailedNotice("");
    setLastSend(null);
    try {
      if (!subject.trim() || !body.trim()) throw new Error("Completa asunto y mensaje.");
      if (!targetRecipients.length) throw new Error("Ese segmento no tiene destinatarios con email.");

      const campaignName = name.trim() || selectedTemplate?.name || "Campaña sin nombre";
      const { data: campaignRow, error: campaignError } = await supabase
        .from("email_campaigns")
        .insert({
          name: campaignName,
          template_slug: templateSlug || null,
          subject: subject.trim(),
          body: body.trim(),
          audience,
          recipient_count: targetRecipients.length,
          notify_in_app: notifyInApp,
          status: "generated",
          created_by: adminId
        })
        .select()
        .single();
      if (campaignError) throw campaignError;

      const rows = targetRecipients.map((recipient) => {
        const variables = recipientVariables(recipient);
        return {
          campaign_id: campaignRow.id as string,
          user_id: recipient.user_id,
          email: recipient.email,
          display_name: recipient.display_name,
          subject: renderEmailText(subject.trim(), variables),
          body: renderEmailText(body.trim(), variables),
          status: "pending"
        };
      });

      const created: EmailCampaignMessage[] = [];
      for (let index = 0; index < rows.length; index += 200) {
        const chunk = rows.slice(index, index + 200);
        const { data: inserted, error: messageError } = await supabase
          .from("email_campaign_messages")
          .insert(chunk)
          .select();
        if (messageError) throw messageError;
        created.push(...((inserted ?? []) as EmailCampaignMessage[]));
      }

      // Segunda via: el mismo mensaje como aviso dentro de la app. La RLS ya
      // permite que un admin inserte en user_notifications y la app las lee sin
      // filtrar por tipo, asi que este canal funciona sin migracion ni permisos.
      // El tipo no empieza con `admin_` a proposito: esa campanita es del admin.
      let notified = 0;
      if (notifyInApp) {
        const notifications = targetRecipients.map((recipient) => {
          const variables = recipientVariables(recipient);
          return {
            user_id: recipient.user_id,
            title: renderEmailText(subject.trim(), variables),
            body: notificationSummary(renderEmailText(body.trim(), variables)),
            notification_type: "campaign",
            action_url: audienceActionUrl(audience),
            priority: "normal",
            status: "unread",
            created_by: adminId
          };
        });
        for (let index = 0; index < notifications.length; index += 200) {
          const chunk = notifications.slice(index, index + 200);
          const { error: notifyError } = await supabase.from("user_notifications").insert(chunk);
          if (notifyError) throw notifyError;
          notified += chunk.length;
        }
      }

      const campaign = campaignRow as EmailCampaign;
      const enriched = { ...campaign, notified_count: notified };
      if (notified > 0) {
        await supabase.from("email_campaigns").update({ notified_count: notified }).eq("id", campaign.id);
      }
      setCampaigns((current) => [enriched, ...current]);
      setActiveCampaign({ campaign: enriched, messages: created });
      setShowMessages(true);

      if (!deliveryReady) {
        setNotice(
          notified > 0
            ? `Campaña guardada: ${created.length} email(s) y ${notified} aviso(s) dentro de la app. Falta configurar el envio para que salgan los mails.`
            : `Campaña guardada: ${created.length} mensaje(s). Falta configurar el envio para que salgan los mails.`
        );
        return;
      }

      const total = await sendUntilDone(campaign.id);
      setNotice(describeTotal(total));
      setFailedNotice(total.failureNotice);
      await refreshActiveCampaign(enriched);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo generar la campaña.");
    } finally {
      setBusy(false);
    }
  }

  async function sendActiveAndRest() {
    if (!activeCampaign) return;
    setBusy(true);
    setNotice("");
    setFailedNotice("");
    try {
      const total = await sendUntilDone(activeCampaign.campaign.id);
      setNotice(describeTotal(total));
      setFailedNotice(total.failureNotice);
      await refreshActiveCampaign(activeCampaign.campaign);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar.");
    } finally {
      setBusy(false);
    }
  }

  // "Reintentar los pendientes" toma todas las campañas: sirve para destrabar
  // mails que quedaron guardados cuando el envio no estaba configurado.
  async function sendEverythingPending() {
    setBusy(true);
    setNotice("");
    setFailedNotice("");
    try {
      const total = await sendUntilDone();
      setNotice(describeTotal(total));
      setFailedNotice(total.failureNotice);
      if (activeCampaign) await refreshActiveCampaign(activeCampaign.campaign);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    setNotice("");
    setFailedNotice("");
    try {
      const response = await fetch("/api/admin/emails/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ testEmail: adminEmail })
      });
      const result = (await response.json().catch(() => ({}))) as SendResponse;
      if (!response.ok) throw new Error(result.error || "No se pudo enviar la prueba.");
      setNotice(`Prueba enviada a ${adminEmail}. Revisá la bandeja: el remitente tiene que decir Fulbito Arena.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar la prueba.");
    } finally {
      setTesting(false);
    }
  }

  async function openCampaign(campaign: EmailCampaign) {
    setBusy(true);
    setNotice("");
    setFailedNotice("");
    try {
      const messages = await loadMessages(campaign.id);
      setActiveCampaign({ campaign, messages });
      setShowMessages(true);
      setPendingRemaining(messages.filter((message) => message.status === "pending").length);
      setSubject(campaign.subject);
      setBody(campaign.body);
      setAudience(campaign.audience);
      setName(campaign.name);
      setTemplateSlug(campaign.template_slug ?? "");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo abrir la campaña.");
    } finally {
      setBusy(false);
    }
  }

  async function markAsSent() {
    if (!activeCampaign) return;
    setBusy(true);
    try {
      const sentAt = new Date().toISOString();
      const { error } = await supabase
        .from("email_campaigns")
        .update({ status: "sent", sent_at: sentAt })
        .eq("id", activeCampaign.campaign.id);
      if (error) throw error;
      setCampaigns((current) => current.map((item) => item.id === activeCampaign.campaign.id
        ? { ...item, status: "sent", sent_at: sentAt }
        : item));
      setActiveCampaign({ ...activeCampaign, campaign: { ...activeCampaign.campaign, status: "sent", sent_at: sentAt } });
      setNotice("Campaña marcada como enviada a mano.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar la campaña.");
    } finally {
      setBusy(false);
    }
  }

  async function copyMessage(message: EmailCampaignMessage) {
    const text = `Para: ${message.email}\nAsunto: ${message.subject}\n\n${message.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(message.id);
      setNotice("Mensaje copiado.");
    } catch {
      setNotice("No se pudo copiar. Selecciona el texto a mano.");
    }
  }

  function downloadCsv() {
    if (!activeCampaign) return;
    const csv = messagesToCsv(activeCampaign.messages);
    const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fulbito-emails-${activeCampaign.campaign.id.slice(0, 8)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const sentCount = campaigns.filter((campaign) => campaign.status === "sent").length;
  const activePending = activeCampaign ? activeCampaign.messages.filter((message) => message.status === "pending").length : 0;
  const activeFailed = activeCampaign ? activeCampaign.messages.filter((message) => message.status === "failed").length : 0;

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <a href="/admin">Fulbito Arena</a>
        <span>Emails</span>
      </header>

      <section className="admin-hero">
        <span>Emails</span>
        <h1>Generador de mensajes</h1>
        <p>Elegí un mensaje predeterminado, el segmento y apretá enviar. El mail sale desde el buzon de Fulbito y cada persona recibe su nombre en el texto.</p>
      </section>

      <section className="admin-professor-metrics" aria-label="Resumen de emails">
        <article><strong>{recipients.length}</strong><small>Con email</small></article>
        <article><strong>{counts.sin_beneficio ?? 0}</strong><small>Sin plan PRO</small></article>
        <article><strong>{campaigns.length}</strong><small>Campañas</small></article>
        <article><strong>{sentCount}</strong><small>Enviadas</small></article>
      </section>

      <section className={`admin-email-delivery ${deliveryReady ? "is-ready" : "is-missing"}`} aria-label="Estado del envio">
        {deliveryReady ? (
          <>
            <CheckCircle2 size={18} />
            <div>
              <strong>Envio listo</strong>
              <small>Los mails salen como <b>{delivery?.from}</b>. El destinatario ve Fulbito Arena, nunca el nombre de un cliente de correo.</small>
            </div>
            <button disabled={testing} onClick={sendTest} type="button">
              {testing ? <LoaderCircle className="button-spinner" size={14} /> : <Mail size={14} />}
              {testing ? "Enviando" : "Enviar prueba a mi correo"}
            </button>
          </>
        ) : (
          <>
            <AlertTriangle size={18} />
            <div>
              <strong>Falta configurar el envio</strong>
              <small>
                Agregá la contraseña de aplicacion de Gmail en Vercel (Settings → Environment Variables) con el nombre
                {" "}<code>GMAIL_APP_PASSWORD</code> y el buzon <code>{delivery?.user ?? "fulbitoarena@gmail.com"}</code> en <code>GMAIL_USER</code>.
                Despues, en <b>Redeploy</b>. Mientras tanto las campañas se guardan y salen por el boton «Abrir en mi correo» de cada mensaje.
              </small>
            </div>
          </>
        )}
      </section>

      <section className="admin-email-composer" aria-label="Armar campaña">
        <h2><Sparkles size={16} />1. Elegí el mensaje</h2>
        <div className="admin-email-templates">
          {templates.map((template) => (
            <button
              aria-pressed={templateSlug === template.slug}
              className={templateSlug === template.slug ? "is-active" : ""}
              key={template.id}
              onClick={() => applyTemplate(template.slug)}
              type="button"
            >
              <strong>{template.name}</strong>
              <small>{template.description}</small>
            </button>
          ))}
        </div>

        <h2><Users size={16} />2. Elegí a quién</h2>
        <nav className="admin-professor-filters" aria-label="Segmentos">
          {emailAudiences.map((item) => (
            <button
              aria-pressed={audience === item.id}
              className={audience === item.id ? "is-active" : ""}
              key={item.id}
              onClick={() => setAudience(item.id)}
              title={item.description}
              type="button"
            >
              <span>{item.label}</span>
              <strong>{counts[item.id] ?? 0}</strong>
            </button>
          ))}
        </nav>

        <h2><Mail size={16} />3. Ajustá el texto</h2>
        <label className="admin-email-field">
          <span>Nombre de la campaña</span>
          <input onChange={(event) => setName(event.target.value)} placeholder="Promo de torneo - septiembre" value={name} />
        </label>
        <label className="admin-email-field">
          <span>Asunto</span>
          <input onChange={(event) => setSubject(event.target.value)} value={subject} />
        </label>
        <label className="admin-email-field">
          <span>Mensaje (podés usar {"{{nombre}}"})</span>
          <textarea onChange={(event) => setBody(event.target.value)} rows={9} value={body} />
        </label>

        {preview ? (
          <div className="admin-email-preview">
            <small>Así lo recibe {preview.display_name}:</small>
            <strong>{renderEmailText(subject, recipientVariables(preview))}</strong>
            <p>{renderEmailText(body, recipientVariables(preview))}</p>
          </div>
        ) : null}

        <label className="admin-email-toggle">
          <input checked={notifyInApp} onChange={(event) => setNotifyInApp(event.target.checked)} type="checkbox" />
          <span>
            <strong>Avisar también dentro de la app</strong>
            <small>Cada persona recibe el mensaje en su lista de novedades, además del mail. Funciona sin permisos ni configuración extra.</small>
          </span>
        </label>

        <button className="admin-email-generate" disabled={busy || !targetRecipients.length} onClick={generate} type="button">
          {busy ? <LoaderCircle className="button-spinner" size={16} /> : <Send size={16} />}
          {busy
            ? "Enviando..."
            : deliveryReady
              ? notifyInApp
                ? `Enviar a ${targetRecipients.length} persona(s) + aviso en la app`
                : `Enviar a ${targetRecipients.length} persona(s)`
              : `Guardar ${targetRecipients.length} email(s) sin enviar`}
        </button>

        {pendingRemaining > 0 && deliveryReady ? (
          <button className="admin-email-generate is-secondary" disabled={busy} onClick={sendEverythingPending} type="button">
            <RefreshCw size={16} />Reintentar los {pendingRemaining} pendientes
          </button>
        ) : null}

        {notice ? <p className="admin-notice">{notice}</p> : null}
        {failedNotice ? <p className="admin-notice is-error"><MailWarning size={14} />{failedNotice}</p> : null}
        {lastSend?.attempted && lastSend.failed ? (
          <p className="admin-notice is-error">
            Los que fallaron quedan en pendiente con el motivo guardado. Corregí el dato y volvé a apretar Reintentar.
          </p>
        ) : null}
      </section>

      {activeCampaign && showMessages ? (
        <section className="admin-email-batch" aria-label="Mensajes generados">
          <header>
            <div>
              <strong>{activeCampaign.campaign.name}</strong>
              <small>
                {activeCampaign.messages.length} email(s)
                {activePending ? ` · ${activePending} pendiente(s)` : ""}
                {activeFailed ? ` · ${activeFailed} con error` : ""}
                {activeCampaign.campaign.notified_count > 0 ? ` · ${activeCampaign.campaign.notified_count} aviso(s) en la app` : ""}
                {" · "}{audienceLabel(activeCampaign.campaign.audience)} ·{" "}
                {activeCampaign.campaign.status === "sent" ? "enviada" : "generada"}
              </small>
            </div>
            <div className="admin-email-batch__actions">
              {deliveryReady && activePending ? (
                <button disabled={busy} onClick={sendActiveAndRest} type="button">
                  <Send size={14} />Enviar {activePending}
                </button>
              ) : null}
              <button disabled={busy} onClick={downloadCsv} type="button"><Download size={14} />CSV</button>
              {activeCampaign.campaign.status !== "sent" ? (
                <button disabled={busy} onClick={markAsSent} type="button"><CheckCircle2 size={14} />Marcar enviada</button>
              ) : null}
            </div>
          </header>

          <div className="admin-email-messages">
            {activeCampaign.messages.map((message) => (
              <article key={message.id}>
                <div className="admin-email-messages__to">
                  <strong>{message.display_name || "Sin nombre"}</strong>
                  <small>{message.email}</small>
                </div>
                <div className="admin-email-messages__subject">
                  {message.subject}
                  <em className={`is-${message.status}`}>{messageStatusLabel(message.status)}</em>
                  {message.status === "failed" && message.error ? <small className="admin-email-messages__error">{message.error}</small> : null}
                </div>
                <div className="admin-email-messages__actions">
                  <a href={buildMailtoUrl(message)}><Mail size={14} />Abrir en mi correo</a>
                  <button onClick={() => copyMessage(message)} type="button">
                    <Copy size={14} />{copiedId === message.id ? "Copiado" : "Copiar"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <section className="admin-email-history" aria-label="Campañas">
        <h2>Campañas generadas</h2>
        {campaigns.length ? (
          <div className="admin-email-history__list">
            {campaigns.map((campaign) => (
              <button key={campaign.id} onClick={() => openCampaign(campaign)} type="button">
                <span>
                  <strong>{campaign.name}</strong>
                  <small>{formatCampaignDate(campaign.created_at)} · {audienceLabel(campaign.audience)} · {campaign.recipient_count} destinatario(s)</small>
                </span>
                <em className={`is-${campaign.status}`}>{campaign.status === "sent" ? "Enviada" : "Generada"}</em>
              </button>
            ))}
          </div>
        ) : (
          <p className="admin-notice">Todavia no generaste campañas. Elegí un mensaje arriba y apretá el botón.</p>
        )}
      </section>
    </main>
  );
}
