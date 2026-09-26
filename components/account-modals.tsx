"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, CheckCircle2, LifeBuoy, LoaderCircle, Send, Shield, ShieldCheck, X } from "lucide-react";
import { subscribeToSupportChanges } from "@/lib/support/live";
import type { AccountEntitlement, ArenaData, ArenaTeam, ArenaTournament, ArenaVenue, BillingPlanCode, PaymentRequest, SupportMessage, SupportTicket, SupportTicketCategory } from "@/lib/types";

async function getBrowserSupabaseClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  return createSupabaseBrowserClient();
}

function formatDate(value: string | null) {
  if (!value) return "A confirmar";
  const source = new Date(value);
  const argentinaTime = new Date(source.getTime() - 3 * 60 * 60 * 1000);
  const days = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = days[argentinaTime.getUTCDay()];
  const date = String(argentinaTime.getUTCDate()).padStart(2, "0");
  const month = months[argentinaTime.getUTCMonth()];
  const hour = String(argentinaTime.getUTCHours()).padStart(2, "0");
  const minute = String(argentinaTime.getUTCMinutes()).padStart(2, "0");
  return `${day}, ${date} ${month}, ${hour}:${minute}`;
}

function isEntitlementActive(entitlement: AccountEntitlement) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() >= Date.now();
}

function entitlementDaysRemaining(entitlement: AccountEntitlement) {
  if (!entitlement.expires_at) return null;
  const diff = new Date(entitlement.expires_at).getTime() - Date.now();
  if (!Number.isFinite(diff)) return null;
  return Math.ceil(diff / 86400000);
}

function subscriptionStatus(entitlement: AccountEntitlement) {
  const days = entitlementDaysRemaining(entitlement);
  if (days === null) return { key: "active", label: "Activa", tone: "active", detail: "Sin vencimiento" };
  if (days <= 0) return { key: "expired", label: "Vencida", tone: "expired", detail: "Beneficio pausado" };
  if (days <= 3) return { key: "expiring", label: "Por vencer", tone: "warning", detail: `Quedan ${days} dia${days === 1 ? "" : "s"}` };
  return { key: "active", label: "Activa", tone: "active", detail: `Quedan ${days} dias` };
}

function subscriptionTargetLabel(entitlement: AccountEntitlement, team?: ArenaTeam | null, activeTournament?: ArenaTournament | null, venues: ArenaVenue[] = []) {
  if (entitlement.plan_code === "team_pro") {
    if (team?.id === entitlement.target_id) return team.name;
    return entitlement.target_id ? "Equipo asociado" : "Equipo";
  }
  if (entitlement.plan_code === "tournament_pro") {
    if (activeTournament?.id === entitlement.target_id) return activeTournament.name;
    return entitlement.target_id ? "Torneo asociado" : "Torneo";
  }
  if (entitlement.plan_code === "featured_venue") {
    const venue = venues.find((item) => item.id === entitlement.target_id);
    return venue?.name ?? "Cancha asociada";
  }
  return "Sponsor";
}

function subscriptionPlanLabel(planCode: AccountEntitlement["plan_code"] | PaymentRequest["plan_code"]) {
  if (planCode === "team_pro") return "Equipo Pro";
  if (planCode === "tournament_pro") return "Torneo Pro";
  if (planCode === "featured_venue") return "Cancha Pro";
  return "Sponsor";
}

function openSubscriptionPlans(planCode?: PaymentRequest["plan_code"]) {
  window.dispatchEvent(new CustomEvent("fulbito:open-subscription-plan", { detail: planCode ?? null }));
  if (planCode) {
    window.dispatchEvent(new CustomEvent("fulbito:open-payment-plan", { detail: planCode }));
  }
  window.location.hash = "pro";
  window.setTimeout(() => document.getElementById("pro")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
}

function ClockIcon() {
  return <CalendarDays size={17} />;
}

export function SubscriptionPanel({
  user,
  team,
  activeTournament,
  venues,
  entitlements,
  paymentRequests,
  onClose
}: {
  user: ArenaData["user"];
  team?: ArenaTeam | null;
  activeTournament: ArenaTournament | null;
  venues: ArenaVenue[];
  entitlements: AccountEntitlement[];
  paymentRequests: PaymentRequest[];
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!mounted) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mounted]);

  const ownEntitlements = useMemo(() => {
    if (!user) return [];
    return entitlements
      .filter((entitlement) => entitlement.owner_id === user.id)
      .sort((a, b) => {
        const aStatus = subscriptionStatus(a).key;
        const bStatus = subscriptionStatus(b).key;
        const rank = { expiring: 0, expired: 1, active: 2 } as Record<string, number>;
        const statusDiff = (rank[aStatus] ?? 3) - (rank[bStatus] ?? 3);
        if (statusDiff) return statusDiff;
        return new Date(a.expires_at ?? "9999-12-31").getTime() - new Date(b.expires_at ?? "9999-12-31").getTime();
      });
  }, [entitlements, user]);
  const pendingRequests = useMemo(() => {
    if (!user) return [];
    return paymentRequests
      .filter((request) => request.requester_id === user.id && (request.status === "pending_review" || request.status === "checkout_pending"))
      .slice(0, 8);
  }, [paymentRequests, user]);
  const activeCount = ownEntitlements.filter((entitlement) => subscriptionStatus(entitlement).key === "active").length;
  const expiringCount = ownEntitlements.filter((entitlement) => subscriptionStatus(entitlement).key === "expiring").length;
  const expiredCount = ownEntitlements.filter((entitlement) => subscriptionStatus(entitlement).key === "expired").length;
  const planAction = useCallback((planCode: BillingPlanCode) => {
    const planEntitlements = ownEntitlements.filter((entitlement) => entitlement.plan_code === planCode);
    if (!planEntitlements.length) return { disabled: false, label: `Contratar ${subscriptionPlanLabel(planCode)}` };
    const renewable = planEntitlements.some((entitlement) => {
      const days = entitlementDaysRemaining(entitlement);
      return days !== null && days <= 3;
    });
    if (renewable) return { disabled: false, label: `Renovar ${subscriptionPlanLabel(planCode)}` };
    const nextExpiry = planEntitlements
      .map((entitlement) => entitlement.expires_at)
      .filter(Boolean)
      .sort((a, b) => new Date(a as string).getTime() - new Date(b as string).getTime())[0] ?? null;
    return {
      disabled: true,
      label: nextExpiry ? `Activa hasta ${formatDate(nextExpiry)}` : "Activa"
    };
  }, [ownEntitlements]);

  const modal = (
    <div className="support-modal subscription-modal" role="dialog" aria-modal="true" aria-label="Mis beneficios Pro" onClick={onClose}>
      <div className="support-modal__card subscription-modal__card" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <span>Cuenta Fulbito</span>
            <h2>Mis beneficios Pro</h2>
            <small>Estado de beneficios Pro, renovaciones y pagos pendientes.</small>
          </div>
          <button aria-label="Cerrar beneficios Pro" onClick={onClose} type="button"><X size={18} /></button>
        </header>

        <section className="subscription-summary">
          <article><CheckCircle2 size={17} /><strong>{activeCount}</strong><span>Activas</span></article>
          <article><ClockIcon /><strong>{expiringCount}</strong><span>Por vencer</span></article>
          <article><Shield size={17} /><strong>{expiredCount}</strong><span>Pausadas</span></article>
        </section>

        <section className="subscription-list">
          {ownEntitlements.length ? ownEntitlements.map((entitlement) => {
            const status = subscriptionStatus(entitlement);
            const title = subscriptionPlanLabel(entitlement.plan_code);
            const target = subscriptionTargetLabel(entitlement, team, activeTournament, venues);
            return (
              <article className={`subscription-card subscription-card--${status.tone}`} key={entitlement.id}>
                <header>
                  <div>
                    <span>{status.label}</span>
                    <strong>{title}</strong>
                    <small>{target}</small>
                  </div>
                  <b>{status.detail}</b>
                </header>
                <p>
                  {status.key === "expired"
                    ? "Tus datos quedan guardados, pero fotos, cartas, publicidad y funciones Pro quedan bloqueadas hasta renovar."
                    : entitlement.expires_at
                      ? `Vence el ${formatDate(entitlement.expires_at)}. Renovar antes evita que se pausen las funciones premium.`
                      : "Beneficio activo sin vencimiento configurado."}
                </p>
                {status.key !== "active" ? (
                  <button onClick={() => { onClose(); openSubscriptionPlans(entitlement.plan_code); }} type="button">
                    Renovar {title}
                  </button>
                ) : null}
              </article>
            );
          }) : (
            <article className="subscription-empty">
              <ShieldCheck size={22} />
              <strong>Todavia no tenes beneficios Pro activos.</strong>
              <span>Podes activar Equipo Pro, Torneo Pro o Cancha Pro segun lo que quieras hacer.</span>
            </article>
          )}
        </section>

        {pendingRequests.length ? (
          <section className="subscription-pending">
            <h3>Operaciones en curso</h3>
            {pendingRequests.map((request) => (
              <article key={request.id}>
                <span>{subscriptionPlanLabel(request.plan_code)}</span>
                <strong>{request.title}</strong>
                <small>{request.status === "checkout_pending" ? "Hay un pago iniciado con Mercado Pago. Cuando se apruebe, Fulbito activa el beneficio automaticamente." : "Fulbito revisa el comprobante. Cuando se apruebe, se activa por 30 dias o por la promo correspondiente."}</small>
              </article>
            ))}
          </section>
        ) : null}

        <section className="subscription-actions">
          {(["team_pro", "tournament_pro", "featured_venue"] as BillingPlanCode[]).map((planCode) => {
            const action = planAction(planCode);
            return (
              <button
                className={action.disabled ? "is-disabled" : ""}
                disabled={action.disabled}
                key={planCode}
                onClick={() => { onClose(); openSubscriptionPlans(planCode); }}
                type="button"
              >
                <span>{subscriptionPlanLabel(planCode)}</span>
                <small>{action.label}</small>
              </button>
            );
          })}
        </section>
      </div>
    </div>
  );

  if (!mounted) return null;
  return createPortal(modal, document.body);
}

export function SupportPanel({
  user,
  entitlements,
  venues,
  supportTickets,
  supportMessages,
  onClose
}: {
  user: ArenaData["user"];
  entitlements: AccountEntitlement[];
  venues: ArenaVenue[];
  supportTickets: SupportTicket[];
  supportMessages: SupportMessage[];
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [tickets, setTickets] = useState(supportTickets);
  const [messages, setMessages] = useState(supportMessages);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const userTicketIds = useMemo(() => new Set(tickets.map((ticket) => ticket.id)), [tickets]);
  const messagesByTicket = useMemo(() => {
    return messages
      .filter((message) => userTicketIds.has(message.ticket_id))
      .reduce<Record<string, SupportMessage[]>>((groups, message) => {
        groups[message.ticket_id] = groups[message.ticket_id] ?? [];
        groups[message.ticket_id].push(message);
        return groups;
      }, {});
  }, [messages, userTicketIds]);

  useEffect(() => setTickets(supportTickets), [supportTickets]);
  useEffect(() => setMessages(supportMessages), [supportMessages]);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!mounted) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mounted]);

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setNotice("");
    setBusy("new");
    const form = new FormData(event.currentTarget);
    const subject = String(form.get("subject") || "").trim();
    const body = String(form.get("body") || "").trim();
    const category = String(form.get("category") || "other") as SupportTicketCategory;
    try {
      if (subject.length < 4) throw new Error("Escribi un asunto un poco mas claro.");
      if (body.length < 8) throw new Error("Contanos el problema con un poco mas de detalle.");
      const supabase = await getBrowserSupabaseClient();
      const { data: ticket, error: ticketError } = await supabase
        .from("support_tickets")
        .insert({
          requester_id: user.id,
          subject,
          category,
          priority: category === "payment" || category === "venue" ? "high" : "normal"
        })
        .select()
        .single();
      if (ticketError) throw ticketError;
      const { data: message, error: messageError } = await supabase
        .from("support_messages")
        .insert({
          ticket_id: ticket.id,
          sender_id: user.id,
          body
        })
        .select()
        .single();
      if (messageError) throw messageError;
      setTickets((current) => [ticket as SupportTicket, ...current.filter((item) => item.id !== ticket.id)]);
      setMessages((current) => [...current, message as SupportMessage]);
      event.currentTarget.reset();
      setNotice("Soporte recibido. Te respondemos desde esta misma bandeja.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar el soporte.");
    } finally {
      setBusy("");
    }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>, ticket: SupportTicket) {
    event.preventDefault();
    if (!user) return;
    setNotice("");
    setBusy(ticket.id);
    const form = new FormData(event.currentTarget);
    const body = String(form.get("body") || "").trim();
    try {
      if (body.length < 2) return;
      const supabase = await getBrowserSupabaseClient();
      const { data: message, error } = await supabase
        .from("support_messages")
        .insert({ ticket_id: ticket.id, sender_id: user.id, body })
        .select()
        .single();
      if (error) throw error;
      setMessages((current) => [...current, message as SupportMessage]);
      setTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status: item.status === "closed" ? "open" : item.status, last_message_at: message.created_at } : item));
      event.currentTarget.reset();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo responder.");
    } finally {
      setBusy("");
    }
  }

  async function closeTicket(ticket: SupportTicket) {
    if (!user) return;
    setNotice("");
    setBusy(`close-${ticket.id}`);
    try {
      const supabase = await getBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("support_tickets")
        .update({ status: "closed", resolved_at: new Date().toISOString() })
        .eq("id", ticket.id)
        .select()
        .single();
      if (error) throw error;
      setTickets((current) => current.map((item) => item.id === ticket.id ? data as SupportTicket : item));
      setNotice("Soporte cerrado. Si vuelve a pasar, podes abrir una nueva consulta.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo cerrar el soporte.");
    } finally {
      setBusy("");
    }
  }

  const proActive = Boolean(user && entitlements.some((entitlement) => entitlement.owner_id === user.id && isEntitlementActive(entitlement)));
  const ownsVenue = Boolean(user && venues.some((venue) => venue.owner_id === user.id));
  const eligible = proActive || ownsVenue || user?.roles.includes("admin");

  /**
   * Volver a leer el hilo entero.
   *
   * Corre cuando llega un mensaje nuevo -lo avisa Realtime- y cada 25 segundos por si Realtime no
   * esta disponible. Se leen las dos tablas a proposito: los mensajes traen el texto y los tickets
   * traen el estado, que es lo otro que el equipo cambia sin que la persona toque nada. Si solo se
   * leyera el texto, el hilo se actualizaria y el estado seguiria diciendo "abierto".
   *
   * Depende del id y no del objeto: si dependiera del objeto, cada render del padre crearia una
   * funcion nueva y la suscripcion se cerraria y volveria a abrir sin motivo.
   */
  const userId = user?.id ?? "";
  const refrescar = useCallback(async () => {
    if (!userId) return;
    try {
      const supabase = await getBrowserSupabaseClient();
      const [ticketsResult, messagesResult] = await Promise.all([
        supabase.from("support_tickets").select("*").order("last_message_at", { ascending: false }),
        supabase.from("support_messages").select("*").order("created_at", { ascending: true })
      ]);
      if (!ticketsResult.error && ticketsResult.data) setTickets(ticketsResult.data as SupportTicket[]);
      if (!messagesResult.error && messagesResult.data) setMessages(messagesResult.data as SupportMessage[]);
    } catch {
      // Si la lectura falla, lo que ya esta en pantalla se queda: no se borra una conversacion
      // porque una consulta no respondio.
    }
  }, [userId]);

  useEffect(() => {
    if (!userId || !eligible) return;
    return subscribeToSupportChanges(`persona:${userId}`, () => void refrescar());
  }, [eligible, refrescar, userId]);

  const modal = (
    <div className="support-modal" role="dialog" aria-modal="true" aria-label="Soporte Fulbito" onClick={onClose}>
      <div className="support-modal__card" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <span>Soporte Fulbito</span>
            <h2>Ayuda para Pro y canchas</h2>
            <small>Consultas privadas con el equipo de Fulbito.</small>
          </div>
          <button aria-label="Cerrar soporte" onClick={onClose} type="button"><X size={18} /></button>
        </header>
        {eligible ? (
          <>
            <form className="support-form" onSubmit={createTicket}>
              <div className="support-form__intro">
                <LifeBuoy size={18} />
                <strong>Nuevo soporte</strong>
                <small>Respondemos en esta bandeja y te llega notificacion.</small>
              </div>
              <select name="category" defaultValue="other" aria-label="Categoria">
                <option value="payment">Pago o renovacion</option>
                <option value="venue">Cancha</option>
                <option value="team">Equipo Pro</option>
                <option value="tournament">Torneo</option>
                <option value="bug">Error de la app</option>
                <option value="account">Cuenta</option>
                <option value="other">Otro</option>
              </select>
              <input name="subject" maxLength={120} placeholder="Asunto" />
              <textarea name="body" maxLength={2000} placeholder="Contanos que problema tenes" />
              <button disabled={busy === "new"} type="submit">
                {busy === "new" ? <LoaderCircle className="button-spinner" size={16} /> : <Send size={16} />}
                Enviar soporte
              </button>
            </form>
            {notice ? <p className="support-notice">{notice}</p> : null}
            <section className="support-ticket-list">
              {tickets.length ? tickets.map((ticket) => {
                const ticketMessages = messagesByTicket[ticket.id] ?? [];
                return (
                  <article className={`support-ticket support-ticket--${ticket.status}`} key={ticket.id}>
                    <header>
                      <div>
                        <span>{ticket.category}</span>
                        <strong>{ticket.subject}</strong>
                      </div>
                      <b>{ticket.status.replaceAll("_", " ")}</b>
                    </header>
                    <div className="support-ticket__messages">
                      {ticketMessages.map((message) => (
                        <p className={message.sender_id === user?.id ? "is-mine" : "is-admin"} key={message.id}>
                          <span>{message.body}</span>
                          <small>{formatDate(message.created_at)}</small>
                        </p>
                      ))}
                    </div>
                    {/* El formulario esta SIEMPRE, tambien con la consulta cerrada.
                        Un cierre no es un punto final: la persona puede volver a escribir -porque
                        el problema siguio, porque le quedo una duda-, y el trigger de la base ya
                        reabre el ticket cuando el mensaje no es de un administrador. Ocultar el
                        formulario obligaba a abrir una consulta nueva por cada respuesta, y el
                        equipo perdia el hilo de lo que ya se habia hablado. */}
                    <form onSubmit={(event) => sendReply(event, ticket)}>
                      <input
                        name="body"
                        placeholder={ticket.status === "closed" ? "Responder y reabrir la consulta" : "Agregar respuesta"}
                      />
                      <button
                        aria-label={ticket.status === "closed" ? "Responder y reabrir la consulta" : "Responder soporte"}
                        disabled={busy === ticket.id}
                        type="submit"
                      >
                        {busy === ticket.id ? <LoaderCircle className="button-spinner" size={15} /> : <Send size={15} />}
                      </button>
                    </form>
                    {ticket.status !== "closed" ? (
                      <button className="support-ticket__close" disabled={busy === `close-${ticket.id}`} onClick={() => closeTicket(ticket)} type="button">
                        {busy === `close-${ticket.id}` ? <LoaderCircle className="button-spinner" size={15} /> : <CheckCircle2 size={15} />}
                        Cerrar soporte
                      </button>
                    ) : null}
                  </article>
                );
              }) : <p className="support-empty">Todavia no abriste consultas.</p>}
            </section>
          </>
        ) : (
          <p className="support-empty">El soporte prioritario se habilita para equipos Pro, torneos Pro, sponsors activos y canchas registradas.</p>
        )}
      </div>
    </div>
  );

  if (!mounted) return null;
  return createPortal(modal, document.body);
}
