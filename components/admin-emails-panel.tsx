"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Copy, Download, Mail, Send, Sparkles, Users } from "lucide-react";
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

export function AdminEmailsPanel({
  adminId,
  campaigns: initialCampaigns,
  recipients,
  templates
}: {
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
  const [copiedId, setCopiedId] = useState("");
  const [activeCampaign, setActiveCampaign] = useState<{ campaign: EmailCampaign; messages: EmailCampaignMessage[] } | null>(null);
  const [showMessages, setShowMessages] = useState(false);

  const counts = useMemo(() => audienceCounts(recipients), [recipients]);
  const targetRecipients = useMemo(() => recipientsForAudience(recipients, audience), [recipients, audience]);
  const preview = targetRecipients[0] ?? null;

  function applyTemplate(slug: string) {
    setTemplateSlug(slug);
    const template = templates.find((item) => item.slug === slug);
    if (!template) return;
    setSubject(template.subject);
    setBody(template.body);
    if (!name.trim()) setName(template.name);
  }

  async function generate() {
    setBusy(true);
    setNotice("");
    try {
      if (!subject.trim() || !body.trim()) throw new Error("Completa asunto y mensaje.");
      if (!targetRecipients.length) throw new Error("Ese segmento no tiene destinatarios con email.");

      const campaignName = name.trim() || selectedTemplate?.name || "Campana sin nombre";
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
      setNotice(notified > 0
        ? `Listo: ${created.length} email(s) y ${notified} aviso(s) dentro de la app.`
        : `Campaña generada: ${created.length} mensaje(s) listos para enviar.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo generar la campaña.");
    } finally {
      setBusy(false);
    }
  }

  async function openCampaign(campaign: EmailCampaign) {
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await supabase
        .from("email_campaign_messages")
        .select("*")
        .eq("campaign_id", campaign.id)
        .order("display_name");
      if (error) throw error;
      setActiveCampaign({ campaign, messages: (data ?? []) as EmailCampaignMessage[] });
      setShowMessages(true);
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
      setNotice("Campaña marcada como enviada.");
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

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <a href="/admin">Fulbito Arena</a>
        <span>Emails</span>
      </header>

      <section className="admin-hero">
        <span>Emails</span>
        <h1>Generador de mensajes</h1>
        <p>Elegí un mensaje predeterminado, el segmento y generá los emails listos para enviar. Cada persona recibe su nombre en el texto.</p>
      </section>

      <section className="admin-professor-metrics" aria-label="Resumen de emails">
        <article><strong>{recipients.length}</strong><small>Con email</small></article>
        <article><strong>{counts.sin_beneficio ?? 0}</strong><small>Sin plan PRO</small></article>
        <article><strong>{campaigns.length}</strong><small>Campañas</small></article>
        <article><strong>{sentCount}</strong><small>Enviadas</small></article>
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
          <Send size={16} />
          {busy
            ? "Generando..."
            : notifyInApp
              ? `Generar ${targetRecipients.length} email(s) + aviso en la app`
              : `Generar ${targetRecipients.length} email(s)`}
        </button>
        {notice ? <p className="admin-notice">{notice}</p> : null}
      </section>

      {activeCampaign && showMessages ? (
        <section className="admin-email-batch" aria-label="Mensajes generados">
          <header>
            <div>
              <strong>{activeCampaign.campaign.name}</strong>
              <small>
                {activeCampaign.messages.length} email(s)
                {activeCampaign.campaign.notified_count > 0 ? ` · ${activeCampaign.campaign.notified_count} aviso(s) en la app` : ""}
                {" · "}{audienceLabel(activeCampaign.campaign.audience)} ·{" "}
                {activeCampaign.campaign.status === "sent" ? "enviada" : "generada"}
              </small>
            </div>
            <div className="admin-email-batch__actions">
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
                <div className="admin-email-messages__subject">{message.subject}</div>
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
