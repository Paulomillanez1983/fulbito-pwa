"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChangeEvent, CSSProperties, FormEvent } from "react";
import { Ban, CheckCircle2, Clock3, ExternalLink, Flag, GraduationCap, HandCoins, LifeBuoy, LoaderCircle, Mail, MapPin, Megaphone, MessageCircle, RadioTower, Search, ShieldCheck, Trophy, Users, Send, Upload, Video, XCircle } from "lucide-react";
import { AdminDailyBoard } from "@/components/admin-daily-board";
import { Campo } from "@/components/admin-field";
import { AdminManualGrant } from "@/components/admin-manual-grant";
import { AdminReviews } from "@/components/admin-reviews";
import { AdminRealtimeNotifications } from "@/components/admin-realtime-notifications";
import { AdminListControls, matchesAdminQuery, useAdminPager } from "@/components/admin-list-controls";
import { FrameHiddenInputs, ImageFrameTuner, defaultImageFrame, framePreviewStyle } from "@/components/image-frame-controls";
import type { ImageFrameDraft } from "@/components/image-frame-controls";
import { sponsorSoundOptions } from "@/lib/ad-sounds";
import { esAcreditacionAMano } from "@/lib/admin-grant";
import { esActivacionPendiente, esPagoDeMercadoPago, saludDePagos } from "@/lib/health/conditions";
import { prepararFotoParaSubir } from "@/lib/heic";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import { optimizeImageForUpload, readImageFrameOptions, type ImageFrameOptions } from "@/lib/image-optimizer";
import { formatPaymentMoney, mergePaymentPlans, paymentStatusMeta } from "@/lib/payments";
import { getLiveEventProvider, getLiveEventWatchUrl, streamProviderCta, streamProviderLabel } from "@/lib/streaming";
import type { ResenaDePanel } from "@/lib/reviews";
import { subscribeToSupportChanges } from "@/lib/support/live";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { AccountEntitlement, AdCampaign, AdCampaignEvent, AdCampaignScope, AdCampaignStatus, AppRole, ArenaMatch, BillingPlanSetting, FriendlyMatch, FriendlyMatchStreamSafety, LegalAcceptance, LiveStreamChannel, LiveStreamEvent, LiveStreamPermission, LiveStreamLifecycleStatus, MatchResultSubmission, PaymentMessage, PaymentRequest, PaymentRequestStatus, StreamConsentRequest, StreamSafetyReviewStatus, SupportMessage, SupportTicket, SupportTicketStatus, UserBlock, UserNotification } from "@/lib/types";

const statusIcons: Record<PaymentRequest["status"], typeof Clock3> = {
  checkout_pending: Clock3,
  pending_review: Clock3,
  approved: CheckCircle2,
  rejected: XCircle,
  cancelled: XCircle
};

const mercadoPagoAdminPublicCheckoutEnabled = process.env.NEXT_PUBLIC_ENABLE_MERCADOPAGO === "ready";
const mercadoPagoAdminInternalCheckoutEnabled = process.env.NEXT_PUBLIC_MERCADOPAGO_INTERNAL_TEST === "ready";
const mercadoPagoApprovedStatuses = new Set(["approved", "authorized", "active"]);
const mercadoPagoRejectedStatuses = new Set(["rejected", "cancelled", "refunded", "charged_back", "paused"]);

type AdminRequestFilter = PaymentRequestStatus | "blocked" | "all";
type AdminSupportFilter = SupportTicketStatus | "all";

type ReconcileResult = {
  checked?: number;
  approved?: number;
  rejected?: number;
  cancelled?: number;
  stillPending?: number;
  errors?: Array<{ id: string; error: string }>;
  error?: string;
};

type AdminProfile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
};

type AdminTeamAuditItem = {
  team: {
    id: string;
    owner_id: string | null;
    name: string;
    slug: string;
    short_name: string;
    badge_url: string | null;
    badge_icon_url: string | null;
    badge_card_url: string | null;
    badge_frame?: Record<string, unknown> | null;
    primary_color: string;
    neighborhood: string | null;
    created_at: string;
  };
  owner: AdminProfile | null;
  playerCount: number;
  tournaments: Array<{
    id: string;
    name: string;
    slug: string;
    status: string;
    teamStatus: string;
    fieldMode: string;
  }>;
  entitlements: AccountEntitlement[];
  paymentRequests: PaymentRequest[];
};

type AdminLiveTournament = {
  id: string;
  organizer_id: string | null;
  name: string;
  slug: string;
  status: string;
  field_mode: string;
};

function formatDate(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Fecha sin cargar";
  const argentinaOffsetMs = 3 * 60 * 60 * 1000;
  const date = new Date(timestamp - argentinaOffsetMs);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = months[date.getUTCMonth()] ?? "mes";
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${day}-${month}, ${hour}:${minute}`;
}

function isActiveEntitlement(entitlement: AccountEntitlement) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() >= Date.now();
}

function AdminOpsDashboard({
  blocks,
  liveEvents,
  matchResults,
  requests,
  teams
}: {
  blocks: UserBlock[];
  liveEvents: LiveStreamEvent[];
  matchResults: MatchResultSubmission[];
  requests: PaymentRequest[];
  teams: AdminTeamAuditItem[];
}) {
  const pendingPayments = requests.filter((item) => item.status === "pending_review").length;
  const pendingResults = matchResults.filter((item) => item.status === "pending").length;
  const liveNow = liveEvents.filter((event) => event.lifecycle_status === "live" || event.lifecycle_status === "testing").length;
  const approvedAmount = requests.reduce((total, item) => item.status === "approved" ? total + item.amount : total, 0);
  const proTeams = teams.filter((item) => item.entitlements.some((entitlement) => entitlement.plan_code === "team_pro" && isActiveEntitlement(entitlement))).length;

  return (
    <section className="admin-ops-dashboard" aria-label="Resumen operativo">
      <article className={pendingPayments ? "is-hot" : ""}>
        <Clock3 size={19} />
        <div>
          <strong>{pendingPayments}</strong>
          <span>Comprobantes pendientes</span>
        </div>
      </article>
      <article className={pendingResults ? "is-hot" : ""}>
        <Flag size={19} />
        <div>
          <strong>{pendingResults}</strong>
          <span>Resultados por validar</span>
        </div>
      </article>
      <article className={liveNow ? "is-live" : ""}>
        <RadioTower size={19} />
        <div>
          <strong>{liveNow}</strong>
          <span>Vivos o pruebas activas</span>
        </div>
      </article>
      <article>
        <ShieldCheck size={19} />
        <div>
          <strong>{proTeams}</strong>
          <span>Clubes con Equipo Pro</span>
        </div>
      </article>
      <article>
        <Ban size={19} />
        <div>
          <strong>{blocks.length}</strong>
          <span>Usuarios bloqueados</span>
        </div>
      </article>
      <article>
        <Trophy size={19} />
        <div>
          <strong>{formatPaymentMoney(approvedAmount)}</strong>
          <span>Ingresos activados</span>
        </div>
      </article>
    </section>
  );
}

function requestTime(request: PaymentRequest) {
  return new Date(request.updated_at || request.created_at).getTime();
}

/**
 * Las condiciones del monitor viven en `lib/health/conditions.ts`, que es puro y esta testeado.
 *
 * Antes estaban escritas aca, y el barrido diario que avisa tenia que escribirlas otra vez. Con
 * dos copias, el dia que una cambie la pantalla dice un numero y el aviso otro. Ahora las dos
 * salen de la misma funcion, y ademas el monitor deja de contar como pendiente lo que ya cerro:
 * las cuatro alertas que mostraba eran operaciones de junio canceladas.
 */
function condicionesDeSaludDePagos(request: PaymentRequest[], ahora: string) {
  const salud = saludDePagos(request, new Date(ahora));
  return {
    webhookErrors: salud.find((condicion) => condicion.clave === "proveedor-error")?.cantidad ?? 0,
    vencidosODemorados: salud.find((condicion) => condicion.clave === "vencidos")?.cantidad ?? 0
  };
}

/**
 * De donde salio el cobro, y si el beneficio ya se entrego.
 *
 * El estado de entrega se mira primero y sin preguntar por el proveedor: una acreditacion a mano
 * tambien puede quedar esperando entrega, y esa fila no es una transferencia ni pasa por Mercado
 * Pago. Antes esta funcion preguntaba primero por el proveedor, asi que una acreditacion a mano se
 * mostraba como "Transferencia": una etiqueta que describia algo que no habia pasado.
 */
function paymentProviderLabel(request: PaymentRequest) {
  if (esActivacionPendiente(request)) {
    return esAcreditacionAMano(request) ? "Acreditado a mano, entrega pendiente" : "MP activacion pendiente";
  }
  if (esAcreditacionAMano(request)) return "Acreditado a mano";
  if (!esPagoDeMercadoPago(request)) return "Transferencia";
  if (request.provider_status) return `MP ${request.provider_status.replaceAll("_", " ")}`;
  return "Mercado Pago";
}

function AdminPaymentMonitor({
  ahora,
  busy,
  onReconcile,
  reconcileResult,
  requests
}: {
  ahora: string;
  busy: boolean;
  onReconcile: () => void;
  reconcileResult: ReconcileResult | null;
  requests: PaymentRequest[];
}) {
  const mercadoPagoRequests = requests.filter(esPagoDeMercadoPago);
  const manualPending = requests.filter((request) => !esPagoDeMercadoPago(request) && request.status === "pending_review").length;
  const automaticApproved = mercadoPagoRequests.filter((request) =>
    request.status === "approved" && mercadoPagoApprovedStatuses.has(request.provider_status ?? "")
  ).length;
  const mercadoPagoPending = mercadoPagoRequests.filter((request) =>
    request.status === "checkout_pending" || request.status === "pending_review"
  ).length;
  const mercadoPagoRejected = mercadoPagoRequests.filter((request) =>
    request.status === "rejected" || mercadoPagoRejectedStatuses.has(request.provider_status ?? "")
  ).length;
  // "Cobrado y sin entregar" no es una condicion de Mercado Pago: es una condicion del beneficio.
  // Una acreditacion a mano que fallo al entregar tiene exactamente el mismo problema -hay plata o
  // trabajo sin entregar- y antes quedaba fuera de este contador solo porque no era de Mercado
  // Pago. El contador mira el estado de entrega, y la etiqueta de al lado dice de donde salio.
  const activationPending = requests.filter(esActivacionPendiente).length;
  const { webhookErrors, vencidosODemorados } = condicionesDeSaludDePagos(requests, ahora);
  const latestOperations = [...requests].sort((left, right) => requestTime(right) - requestTime(left)).slice(0, 20);
  const monitorTone = activationPending || webhookErrors ? "red" : mercadoPagoPending || manualPending || vencidosODemorados ? "yellow" : "green";
  const monitorLabel = monitorTone === "red" ? "Atencion inmediata" : monitorTone === "yellow" ? "Con pendientes" : "Operativo";
  const monitorDescription = monitorTone === "red"
    ? "Hay pagos aprobados sin activar o errores del proveedor para revisar."
    : monitorTone === "yellow"
      ? "Hay comprobantes o checkouts pendientes de confirmacion."
      : "No hay pagos pendientes ni errores registrados en la cola cargada.";

  return (
    <section className={`admin-payment-monitor admin-payment-monitor--${monitorTone}`} id="monitor-pagos">
      <header>
        <div>
          <span>Monitor de pagos</span>
          <h2>Estado comercial en tiempo real</h2>
          <p>{monitorDescription}</p>
        </div>
        <article className="admin-payment-monitor__traffic">
          <b>{monitorLabel}</b>
          <small>{mercadoPagoAdminPublicCheckoutEnabled ? "Mercado Pago visible para usuarios" : mercadoPagoAdminInternalCheckoutEnabled ? "Mercado Pago en laboratorio interno" : "Mercado Pago en modo Proximamente"}</small>
        </article>
      </header>

      <div className="admin-payment-monitor__grid">
        <article>
          <CheckCircle2 size={18} />
          <strong>{automaticApproved}</strong>
          <span>MP aprobados auto</span>
        </article>
        <article className={mercadoPagoPending ? "is-warning" : ""}>
          <Clock3 size={18} />
          <strong>{mercadoPagoPending}</strong>
          <span>MP pendientes</span>
        </article>
        <article className={mercadoPagoRejected ? "is-danger" : ""}>
          <XCircle size={18} />
          <strong>{mercadoPagoRejected}</strong>
          <span>MP rechazados</span>
        </article>
        <article className={activationPending ? "is-danger" : ""}>
          <ShieldCheck size={18} />
          <strong>{activationPending}</strong>
          <span>Activacion pendiente</span>
        </article>
        <article className={webhookErrors ? "is-danger" : ""}>
          <ExternalLink size={18} />
          <strong>{webhookErrors}</strong>
          <span>Errores proveedor</span>
        </article>
        <article className={vencidosODemorados ? "is-warning" : ""}>
          <Clock3 size={18} />
          <strong>{vencidosODemorados}</strong>
          <span>Vencidos o demorados</span>
        </article>
        <article className={manualPending ? "is-warning" : ""}>
          <Upload size={18} />
          <strong>{manualPending}</strong>
          <span>Manual pendiente</span>
        </article>
      </div>

      <div className="admin-payment-monitor__actions">
        <button disabled={busy} onClick={onReconcile} type="button">
          {busy ? <LoaderCircle className="button-spinner" size={17} /> : <ShieldCheck size={17} />}
          Reconciliar Mercado Pago ahora
        </button>
        {reconcileResult ? (
          <small>
            {reconcileResult.error
              ? reconcileResult.error
              : `Chequeados ${reconcileResult.checked ?? 0} / aprobados ${reconcileResult.approved ?? 0} / cancelados ${reconcileResult.cancelled ?? 0} / errores ${reconcileResult.errors?.length ?? 0}`}
          </small>
        ) : (
          <small>Usa esta accion si un usuario volvio de Mercado Pago y no ve su beneficio.</small>
        )}
      </div>

      <section className="admin-payment-monitor__timeline" aria-label="Ultimas operaciones de pago">
        <header>
          <strong>Ultimas 20 operaciones</strong>
          <span>Pagos manuales, Mercado Pago, aprobaciones y rechazos.</span>
        </header>
        <div>
          {latestOperations.length ? latestOperations.map((request) => {
            const meta = paymentStatusMeta[request.status];
            return (
              <article key={request.id}>
                <b className={`payment-status payment-status--${meta.tone}`}>{meta.label}</b>
                <div>
                  <strong>{request.title}</strong>
                  <span>{paymentProviderLabel(request)} / {formatPaymentMoney(request.amount)}</span>
                </div>
                <small>{formatDate(request.updated_at || request.created_at)}</small>
              </article>
            );
          }) : (
            <p>No hay operaciones registradas.</p>
          )}
        </div>
      </section>
    </section>
  );
}

function AdminSectionNav({
  items
}: {
  items: Array<{
    href: string;
    label: string;
    meta: string;
    Icon: typeof Clock3;
  }>;
}) {
  return (
    <nav className="admin-section-nav" aria-label="Areas del panel administrador">
      {items.map(({ href, label, meta, Icon }) => (
        <a href={href} key={href}>
          <Icon size={18} />
          <span>{label}</span>
          <small>{meta}</small>
        </a>
      ))}
    </nav>
  );
}

function AdminTeamAudit({ teams }: { teams: AdminTeamAuditItem[] }) {
  const [query, setQuery] = useState("");
  const activeTeams = teams.filter((item) => item.tournaments.length > 0).length;
  const proTeams = teams.filter((item) =>
    item.entitlements.some((entitlement) => entitlement.plan_code === "team_pro" && isActiveEntitlement(entitlement))
  ).length;
  const rejectedTeamPro = teams.filter((item) =>
    item.paymentRequests.some((request) => request.status === "rejected")
    && !item.entitlements.some((entitlement) => entitlement.plan_code === "team_pro" && isActiveEntitlement(entitlement))
  ).length;
  const pendingTeamPro = teams.filter((item) => item.paymentRequests.some((request) => request.status === "pending_review")).length;
  const filteredTeams = useMemo(() => teams.filter((item) => matchesAdminQuery(query, [
    item.team.name,
    item.team.short_name,
    item.team.slug,
    item.team.neighborhood,
    item.owner?.display_name,
    ...item.paymentRequests.map((request) => request.status),
    ...item.tournaments.map((tournament) => tournament.name)
  ])), [query, teams]);
  const pager = useAdminPager(filteredTeams, 12);

  return (
    <section className="admin-team-audit" id="clubes">
      <header>
        <span>Auditoria de clubes</span>
        <h2>Equipos, usuarios e inscripciones</h2>
        <p>Esta vista muestra si un usuario ya tiene club cargado, en que copa esta y si tiene Equipo Pro activo.</p>
      </header>

      <div className="admin-team-summary">
        <article>
          <Users size={18} />
          <strong>{teams.length}</strong>
          <span>Clubes cargados</span>
        </article>
        <article>
          <Trophy size={18} />
          <strong>{activeTeams}</strong>
          <span>Con copa asociada</span>
        </article>
        <article>
          <ShieldCheck size={18} />
          <strong>{proTeams}</strong>
          <span>Equipo Pro activo</span>
        </article>
        <article>
          <Clock3 size={18} />
          <strong>{pendingTeamPro}</strong>
          <span>Equipo Pro en revision</span>
        </article>
        <article>
          <XCircle size={18} />
          <strong>{rejectedTeamPro}</strong>
          <span>Pro rechazado sin activar</span>
        </article>
      </div>

      <AdminListControls
        count={filteredTeams.length}
        label="clubes"
        onQueryChange={setQuery}
        page={pager.page}
        placeholder="Buscar club, usuario o torneo"
        query={query}
        setPage={pager.setPage}
        totalPages={pager.totalPages}
      />

      <div className="admin-team-grid">
        {pager.pageItems.length ? pager.pageItems.map((item) => {
          const hasTeamPro = item.entitlements.some((entitlement) => {
            return entitlement.plan_code === "team_pro" && isActiveEntitlement(entitlement);
          });
          const hasPendingTeamPro = item.paymentRequests.some((request) => request.status === "pending_review");
          const hasRejectedTeamPro = item.paymentRequests.some((request) => request.status === "rejected") && !hasTeamPro && !hasPendingTeamPro;
          const statusClass = hasTeamPro ? "is-pro" : hasPendingTeamPro ? "is-pending" : hasRejectedTeamPro ? "is-rejected" : "";
          const statusLabel = hasTeamPro ? "Pro" : hasPendingTeamPro ? "En revision" : hasRejectedTeamPro ? "Pro rechazado" : "Free";
          return (
            <article className="admin-team-card" key={item.team.id}>
              <header>
                <span
                  className="admin-team-badge"
                  data-frame-shape={storedImageFrameShape(item.team.badge_frame, "shield")}
                  style={{ "--team-color": item.team.primary_color, ...storedImageFrameCssVars(item.team.badge_frame, "shield") } as CSSProperties}
                >
                  {item.team.badge_icon_url || item.team.badge_url ? <img alt="" src={item.team.badge_icon_url || item.team.badge_url || ""} /> : item.team.short_name.slice(0, 3)}
                </span>
                <div>
                  <strong>{item.team.name}</strong>
                  <small>{item.team.short_name} / {item.team.neighborhood || "Barrio sin cargar"}</small>
                </div>
                <b className={statusClass}>{statusLabel}</b>
              </header>

              <div className="admin-team-meta">
                <span>Dueno: <strong>{item.owner?.display_name ?? "Sin perfil visible"}</strong></span>
                <span>Jugadores: <strong>{item.playerCount}</strong></span>
                <span>Creado: <strong>{formatDate(item.team.created_at)}</strong></span>
                {hasRejectedTeamPro ? <span>Pago Pro: <strong>rechazado, sin beneficio activo</strong></span> : null}
              </div>

              <div className="admin-team-pill-list">
                {item.tournaments.length ? item.tournaments.map((tournament) => (
                  <span key={tournament.id}>
                    {tournament.name} / {tournament.fieldMode} / {tournament.teamStatus}
                  </span>
                )) : <span>Sin copa asociada todavia</span>}
              </div>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <Users size={24} />
            <strong>No hay equipos para ese filtro.</strong>
            <span>Modifica la busqueda para ver otros clubes.</span>
          </article>
        )}
      </div>
    </section>
  );
}

function Requester({ profile }: { profile?: AdminProfile }) {
  return (
    <div className="admin-requester">
      {profile?.avatar_url ? <img alt="" src={profile.avatar_url} /> : <span>{profile?.display_name?.[0] ?? "F"}</span>}
      <div>
        <strong>{profile?.display_name ?? "Usuario Fulbito"}</strong>
        <small>Solicitante</small>
      </div>
    </div>
  );
}

function AdminResultsPanel({
  initialSubmissions,
  initialMatches,
  profiles,
  teams
}: {
  initialSubmissions: MatchResultSubmission[];
  initialMatches: ArenaMatch[];
  profiles: AdminProfile[];
  teams: AdminTeamAuditItem[];
}) {
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [matches, setMatches] = useState(initialMatches);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const matchMap = useMemo(() => new Map(matches.map((match) => [match.id, match])), [matches]);
  const teamNameMap = useMemo(() => new Map(teams.map((item) => [item.team.id, item.team.name])), [teams]);
  const pending = submissions.filter((submission) => submission.status === "pending");
  const visibleSubmissions = useMemo(() => [...submissions].filter((submission) => {
    const match = matchMap.get(submission.match_id);
    const requester = submission.submitted_by ? profileMap.get(submission.submitted_by) : undefined;
    const home = match?.home_team_id ? teamNameMap.get(match.home_team_id) : "";
    const away = match?.away_team_id ? teamNameMap.get(match.away_team_id) : "";
    return matchesAdminQuery(query, [
      submission.status,
      submission.note,
      match?.round_name,
      match?.phase,
      match?.group_code,
      requester?.display_name,
      home,
      away
    ]);
  }).sort((left, right) => {
    if (left.status === "pending" && right.status !== "pending") return -1;
    if (left.status !== "pending" && right.status === "pending") return 1;
    return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
  }), [matchMap, profileMap, query, submissions, teamNameMap]);
  const submissionPager = useAdminPager(visibleSubmissions, 10);

  async function reviewSubmission(submission: MatchResultSubmission, status: "accepted" | "rejected") {
    setNotice("");
    setBusyId(submission.id);
    try {
      const response = await fetch("/api/admin/match-results/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ submissionId: submission.id, status })
      });
      const result = (await response.json()) as { submission?: MatchResultSubmission; match?: ArenaMatch; reason?: string; error?: string };
      if (!response.ok || !result.submission) throw new Error(result.error || "No se pudo revisar el resultado.");
      setSubmissions((current) => current.map((item) => item.id === result.submission?.id ? result.submission as MatchResultSubmission : item));
      if (result.match) {
        setMatches((current) => current.map((match) => match.id === result.match?.id ? result.match as ArenaMatch : match));
      }
      setNotice(result.reason ?? (status === "accepted" ? "Resultado aprobado." : "Resultado rechazado."));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo revisar el resultado.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="admin-team-audit admin-results-panel" id="resultados">
      <header>
        <span>Actas de partido</span>
        <h2>Resultados oficiales</h2>
        <p>Aproba el marcador para cerrar el partido, recalcular la tabla y avanzar la llave cuando corresponda.</p>
      </header>

      <div className="admin-team-summary">
        <article><Clock3 size={18} /><strong>{pending.length}</strong><span>Pendientes</span></article>
        <article><CheckCircle2 size={18} /><strong>{submissions.filter((item) => item.status === "accepted").length}</strong><span>Aprobados</span></article>
        <article><XCircle size={18} /><strong>{submissions.filter((item) => item.status === "rejected").length}</strong><span>Rechazados</span></article>
      </div>

      {notice ? <p className="admin-notice">{notice}</p> : null}

      <AdminListControls
        count={visibleSubmissions.length}
        label="actas"
        onQueryChange={setQuery}
        page={submissionPager.page}
        placeholder="Buscar partido, equipo o estado"
        query={query}
        setPage={submissionPager.setPage}
        totalPages={submissionPager.totalPages}
      />

      <div className="admin-payment-list admin-results-list">
        {submissionPager.pageItems.length ? submissionPager.pageItems.map((submission) => {
          const match = matchMap.get(submission.match_id);
          const requester = submission.submitted_by ? profileMap.get(submission.submitted_by) : undefined;
          const busy = busyId === submission.id;
          const home = match?.home_team_id ? teamNameMap.get(match.home_team_id) ?? "Local" : "Local";
          const away = match?.away_team_id ? teamNameMap.get(match.away_team_id) ?? "Visitante" : "Visitante";
          return (
            <article className="admin-payment-card" key={submission.id}>
              <header>
                <Requester profile={requester} />
                <b className={`payment-status payment-status--${submission.status === "accepted" ? "approved" : submission.status === "rejected" ? "rejected" : "pending"}`}>
                  {submission.status === "pending" ? <Clock3 size={15} /> : submission.status === "accepted" ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                  {submission.status === "pending" ? "Pendiente" : submission.status === "accepted" ? "Aprobado" : "Rechazado"}
                </b>
              </header>
              <div className="admin-payment-card__body">
                <div>
                  <span>{match?.round_name ?? "Partido"}</span>
                  <h2>{home} {submission.home_score} - {submission.away_score} {away}</h2>
                  <small>{formatDate(submission.created_at)} / {match?.group_code ? `Zona ${match.group_code}` : match?.phase ?? "sin fase"}</small>
                  {submission.note ? <p>{submission.note}</p> : null}
                </div>
              </div>
              <div className="admin-review-actions">
                <button disabled={busy || submission.status === "accepted"} onClick={() => reviewSubmission(submission, "accepted")} type="button">
                  {busy ? <LoaderCircle className="button-spinner" size={17} /> : <CheckCircle2 size={17} />}
                  Aprobar resultado
                </button>
                <button disabled={busy || submission.status === "rejected"} onClick={() => reviewSubmission(submission, "rejected")} type="button">
                  <XCircle size={17} />
                  Rechazar
                </button>
              </div>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <Flag size={24} />
            <strong>No hay resultados cargados.</strong>
            <span>Cuando un veedor, cancha o capitan envie marcador, aparece aca.</span>
          </article>
        )}
      </div>
    </section>
  );
}

function AdminPlanPrices({
  adminId,
  initialPlans
}: {
  adminId: string;
  initialPlans: BillingPlanSetting[];
}) {
  const [settings, setSettings] = useState(initialPlans);
  const [busyCode, setBusyCode] = useState("");
  const [notice, setNotice] = useState("");
  const plans = mergePaymentPlans(settings);

  async function submit(event: FormEvent<HTMLFormElement>, planCode: BillingPlanSetting["plan_code"]) {
    event.preventDefault();
    setNotice("");
    setBusyCode(planCode);
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount") || 0);
    const plan = plans.find((item) => item.code === planCode);
    if (!plan) {
      setNotice("No se encontro el plan.");
      setBusyCode("");
      return;
    }
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("billing_plan_settings")
        .upsert({
          plan_code: plan.code,
          title: plan.title,
          kicker: plan.kicker,
          description: plan.description,
          amount: Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : plan.amount,
          features: plan.features,
          is_active: true,
          updated_by: adminId
        }, { onConflict: "plan_code" })
        .select()
        .single();
      if (error) throw error;
      setSettings((current) => {
        const next = data as BillingPlanSetting;
        const exists = current.some((item) => item.plan_code === next.plan_code);
        return exists ? current.map((item) => item.plan_code === next.plan_code ? next : item) : [...current, next];
      });
      setNotice("Precio actualizado.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar el precio.");
    } finally {
      setBusyCode("");
    }
  }

  return (
    <section className="admin-plan-prices" id="precios">
      <header>
        <span>Precios Pro</span>
        <h2>Modificar valores</h2>
        <p>Estos importes se reflejan en la pantalla de creacion sin tocar codigo.</p>
      </header>
      <div>
        {plans.map((plan) => (
          <form key={plan.code} onSubmit={(event) => submit(event, plan.code)}>
            <div>
              <strong>{plan.title}</strong>
              <small>{plan.kicker}</small>
            </div>
            <input defaultValue={plan.amount} inputMode="numeric" name="amount" />
            <button disabled={busyCode === plan.code} type="submit">
              {busyCode === plan.code ? <LoaderCircle className="button-spinner" size={16} /> : null}
              Guardar precio
            </button>
          </form>
        ))}
      </div>
      {notice ? <p>{notice}</p> : null}
    </section>
  );
}

function localDateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function AdminAdLogoFrameField({ currentUrl }: { currentUrl?: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => defaultImageFrame("ad"));

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFilename(file?.name ?? "");
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : null;
    });
  }

  return (
    <div className="admin-ad-frame-field">
      <label className="admin-ad-logo-field">
        <Upload size={16} />
        <span>{filename || (currentUrl ? "Reemplazar logo WebP" : "Logo del sponsor")}</span>
        {/* `image/*`: la lista de formatos es un filtro del selector del telefono y esconde las HEIC antes de que lleguen a la app. */}
        <input accept="image/*" name="logoFile" onChange={onFileChange} type="file" />
        <FrameHiddenInputs frame={frame} name="logoFile" />
      </label>
      {preview || currentUrl ? (
        <div className="admin-ad-frame-preview">
          <span data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
            <img alt="" src={preview || currentUrl || ""} />
          </span>
          <ImageFrameTuner allowNoShape frame={frame} label="Ajustar logo" onFrameChange={setFrame} variant="ad" />
        </div>
      ) : null}
    </div>
  );
}

function AdminAdFields({ campaign, defaultScope = "national" }: { campaign?: AdCampaign; defaultScope?: AdCampaignScope }) {
  return (
    <div className="admin-ad-form__grid">
      {/* Cada campo con su nombre visible. Antes el unico indicio era el texto de ejemplo, que
          desaparece al escribir y que un lector de pantalla no puede usar como nombre: la
          auditoria del panel en el telefono conto 18 controles asi en este formulario. */}
      <Campo etiqueta="Nombre del comercio">
        <input defaultValue={campaign?.advertiser_name ?? ""} name="advertiserName" placeholder="Como figura en el sponsor" />
      </Campo>
      <Campo etiqueta="Texto principal">
        <input defaultValue={campaign?.headline ?? ""} name="headline" placeholder="Ej: 2x1 en la previa" />
      </Campo>
      <Campo etiqueta="Subtexto">
        <input defaultValue={campaign?.body ?? ""} name="body" placeholder="Promo, barrio o rubro" />
      </Campo>
      <Campo etiqueta="Link">
        <input defaultValue={campaign?.target_url ?? ""} name="targetUrl" placeholder="Web, Instagram o WhatsApp" />
      </Campo>
      <Campo etiqueta="Donde aparece">
        <select name="placement" defaultValue={campaign?.placement ?? "both"}>
          <option value="both">LED + pantalla completa</option>
          <option value="arena_led">Solo LED</option>
          <option value="sponsor_splash">Solo Sponsor Splash</option>
          <option value="store_spotlight">Tiendas (destacado en la vitrina)</option>
        </select>
      </Campo>
      <Campo etiqueta="Alcance">
        <select name="scope" defaultValue={campaign?.scope ?? defaultScope}>
          <option value="local">Local 50 km</option>
          <option value="national">Nacional / tienda online</option>
        </select>
      </Campo>
      <Campo etiqueta="Estado">
        <select name="status" defaultValue={campaign?.status ?? "active"}>
          <option value="active">Activa</option>
          <option value="pending">Pendiente</option>
          <option value="paused">Pausada</option>
          <option value="rejected">Rechazada</option>
          <option value="expired">Vencida</option>
        </select>
      </Campo>
      <Campo etiqueta="Latitud del local">
        <input defaultValue={campaign?.latitude ?? ""} name="latitude" placeholder="Ej: -34.6037" />
      </Campo>
      <Campo etiqueta="Longitud del local">
        <input defaultValue={campaign?.longitude ?? ""} name="longitude" placeholder="Ej: -58.3816" />
      </Campo>
      <Campo etiqueta="Radio en km">
        <input defaultValue={campaign?.radius_km ?? 50} inputMode="numeric" name="radiusKm" placeholder="50" />
      </Campo>
      <Campo etiqueta="Frecuencia en horas (0 = en cada apertura)">
        <input defaultValue={campaign?.splash_frequency_hours ?? 12} inputMode="numeric" name="splashFrequencyHours" placeholder="12" />
      </Campo>
      <Campo etiqueta="Cerrar solo, en segundos">
        <input defaultValue={campaign?.splash_close_after_seconds ?? 5} inputMode="numeric" name="splashCloseAfterSeconds" placeholder="5" />
      </Campo>
      <Campo etiqueta="Texto del boton">
        <input defaultValue={campaign?.splash_cta_label ?? "Ver sponsor"} name="splashCtaLabel" placeholder="Ver sponsor" />
      </Campo>
      <label className="admin-ad-range-field">
        <span>Tamano logo/arte tarjeta</span>
        <input defaultValue={campaign?.splash_creative_scale ?? 1} max="1.55" min="0.55" name="splashCreativeScale" step="0.05" type="range" />
      </label>
      <Campo etiqueta="Animacion">
        <select name="splashCreativeAnimation" defaultValue={campaign?.splash_creative_animation ?? "stadium_bounce"}>
          <option value="stadium_bounce">Animacion estadio</option>
          <option value="soft_zoom">Zoom suave</option>
          <option value="pulse_glow">Pulso brillante</option>
          <option value="slide_pan">Paneo lateral</option>
          <option value="none">Sin animacion</option>
        </select>
      </Campo>
      <Campo etiqueta="Sonido">
        <select name="splashSoundVariant" defaultValue={campaign?.splash_sound_variant ?? "stadium_whistle"}>
          {sponsorSoundOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} - {option.description}
            </option>
          ))}
        </select>
      </Campo>
      <Campo etiqueta="Orden en la rotacion">
        <input defaultValue={campaign?.sort_order ?? 100} inputMode="numeric" name="sortOrder" placeholder="100" />
      </Campo>
      <label className="admin-ad-check-field">
        <input defaultChecked={campaign?.splash_enabled ?? true} name="splashEnabled" type="checkbox" />
        <span>Mostrar en pantalla completa</span>
      </label>
      <AdminAdLogoFrameField currentUrl={campaign?.logo_url} />
      <Campo etiqueta="Empieza">
        <input defaultValue={localDateTime(campaign?.starts_at)} name="startsAt" type="datetime-local" />
      </Campo>
      <Campo etiqueta="Termina">
        <input defaultValue={localDateTime(campaign?.ends_at)} name="endsAt" type="datetime-local" />
      </Campo>
    </div>
  );
}

export function AdminAdCampaignPanel({
  adminId,
  initialCampaigns,
  initialEvents
}: {
  adminId: string;
  initialCampaigns: AdCampaign[];
  initialEvents: AdCampaignEvent[];
}) {
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [events] = useState(initialEvents);
  const [busyId, setBusyId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const filteredCampaigns = useMemo(() => campaigns.filter((campaign) => matchesAdminQuery(query, [
    campaign.advertiser_name,
    campaign.headline,
    campaign.body,
    campaign.status,
    campaign.scope,
    campaign.placement,
    campaign.target_url
  ])), [campaigns, query]);
  const campaignPager = useAdminPager(filteredCampaigns, 8);
  const metricsByCampaign = useMemo(() => {
    return events.reduce<Record<string, { impressions: number; ledImpressions: number; splashImpressions: number; clicks: number; dismisses: number }>>((groups, event) => {
      groups[event.campaign_id] = groups[event.campaign_id] ?? { impressions: 0, ledImpressions: 0, splashImpressions: 0, clicks: 0, dismisses: 0 };
      if (event.event_type === "impression") groups[event.campaign_id].impressions += 1;
      if (event.event_type === "impression" && event.placement === "arena_led") groups[event.campaign_id].ledImpressions += 1;
      if (event.event_type === "impression" && event.placement === "sponsor_splash") groups[event.campaign_id].splashImpressions += 1;
      if (event.event_type === "click") groups[event.campaign_id].clicks += 1;
      if (event.event_type === "dismiss") groups[event.campaign_id].dismisses += 1;
      return groups;
    }, {});
  }, [events]);

  async function uploadLogo(fileValue: FormDataEntryValue | null, frameOptions?: ImageFrameOptions | null) {
    if (!(fileValue instanceof File) || fileValue.size === 0) return null;
    const supabase = createSupabaseBrowserClient();
    // El logo del sponsor suele ser una foto de la galeria del telefono: pasa por el puente HEIC antes del
  // optimizador. Sin esto, el `accept="image/*"` de arriba abriria la puerta a un archivo que no se decodifica.
  const optimized = await optimizeImageForUpload(await prepararFotoParaSubir(fileValue), "ad_logo", frameOptions);
    const extension = "webp";
    const path = `${adminId}/${Date.now().toString(36)}-${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("ad-assets").upload(path, optimized, {
      cacheControl: "604800",
      contentType: optimized.type || undefined,
      upsert: false
    });
    if (error) throw error;
    return supabase.storage.from("ad-assets").getPublicUrl(path).data.publicUrl;
  }

  function readCreativeScale(form: FormData, fallback = 1) {
    const value = Number(form.get("splashCreativeScale") || fallback);
    if (!Number.isFinite(value)) return fallback;
    return Math.max(0.55, Math.min(1.55, Math.round(value * 100) / 100));
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setBusyId("new-ad");
    const form = new FormData(event.currentTarget);
    const scope = String(form.get("scope") || "local") as AdCampaignScope;
    const latitude = Number(form.get("latitude") || "");
    const longitude = Number(form.get("longitude") || "");
    const radiusKm = Number(form.get("radiusKm") || 50);
    const advertiserName = String(form.get("advertiserName") || "").trim();
    const headline = String(form.get("headline") || "").trim();
    const startsAt = String(form.get("startsAt") || "");
    const endsAt = String(form.get("endsAt") || "");
    const placement = String(form.get("placement") || "both");
    const splashCloseAfterSeconds = Number(form.get("splashCloseAfterSeconds") || 5);
    const splashFrequencyHours = Number(form.get("splashFrequencyHours") || 12);
    const splashCreativeScale = readCreativeScale(form);

    try {
      if (!advertiserName || !headline) throw new Error("Carga nombre del comercio y texto del sponsor.");
      if (scope === "local" && (!Number.isFinite(latitude) || !Number.isFinite(longitude))) {
        throw new Error("Para publicidad local carga latitud y longitud del comercio.");
      }
      const splashEnabled = placement === "sponsor_splash" || placement === "both" || form.get("splashEnabled") === "on";
      const logoUrl = await uploadLogo(form.get("logoFile"), readImageFrameOptions(form, "logoFile", { shape: "rounded" }));
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("ad_campaigns")
        .insert({
          created_by: adminId,
          approved_by: adminId,
          advertiser_name: advertiserName,
          headline,
          body: String(form.get("body") || "").trim() || null,
          logo_url: logoUrl,
          target_url: String(form.get("targetUrl") || "").trim() || null,
          placement,
          scope,
          latitude: scope === "local" ? latitude : null,
          longitude: scope === "local" ? longitude : null,
          radius_km: Number.isFinite(radiusKm) ? Math.max(1, Math.round(radiusKm)) : 50,
          status: String(form.get("status") || "active") as AdCampaignStatus,
          starts_at: startsAt ? new Date(startsAt).toISOString() : new Date().toISOString(),
          ends_at: endsAt ? new Date(endsAt).toISOString() : null,
          sort_order: Number(form.get("sortOrder") || 100),
          splash_enabled: splashEnabled,
          splash_cta_label: String(form.get("splashCtaLabel") || "").trim() || "Ver sponsor",
          splash_close_after_seconds: Number.isFinite(splashCloseAfterSeconds) ? Math.max(3, Math.min(30, Math.round(splashCloseAfterSeconds))) : 5,
          splash_frequency_hours: Number.isFinite(splashFrequencyHours) ? Math.max(0, Math.min(168, Math.round(splashFrequencyHours))) : 12,
          splash_creative_scale: splashCreativeScale,
          splash_creative_animation: String(form.get("splashCreativeAnimation") || "stadium_bounce"),
          splash_sound_variant: String(form.get("splashSoundVariant") || "stadium_whistle"),
          splash_creative_url: null
        })
        .select()
        .single();
      if (error) throw error;
      setCampaigns((current) => [data as AdCampaign, ...current].sort((a, b) => a.sort_order - b.sort_order));
      event.currentTarget.reset();
      setNotice("Publicidad cargada. Si esta activa, ya puede aparecer en LED y/o Sponsor Splash.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo guardar la publicidad.");
    } finally {
      setBusyId("");
    }
  }

  async function deleteCampaign(campaign: AdCampaign) {
    const confirmed = window.confirm(`Eliminar la publicidad "${campaign.headline}"? Esta accion la saca de la app y de la rotacion.`);
    if (!confirmed) return;
    setBusyId(`delete-${campaign.id}`);
    setNotice("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("ad_campaigns")
        .delete()
        .eq("id", campaign.id);
      if (error) throw error;
      setCampaigns((current) => current.filter((item) => item.id !== campaign.id));
      setNotice("Publicidad eliminada de la app.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo eliminar la publicidad.");
    } finally {
      setBusyId("");
    }
  }

  async function updateCampaignStatus(campaign: AdCampaign, status: AdCampaignStatus) {
    setBusyId(campaign.id);
    setNotice("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("ad_campaigns")
        .update({ status, approved_by: adminId })
        .eq("id", campaign.id)
        .select()
        .single();
      if (error) throw error;
      setCampaigns((current) => current.map((item) => item.id === campaign.id ? data as AdCampaign : item));
      setNotice(status === "active" ? "Publicidad activada." : "Publicidad pausada.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar la publicidad.");
    } finally {
      setBusyId("");
    }
  }

  async function updateCampaign(event: FormEvent<HTMLFormElement>, campaign: AdCampaign) {
    event.preventDefault();
    setNotice("");
    setBusyId(`edit-${campaign.id}`);
    const form = new FormData(event.currentTarget);
    const scope = String(form.get("scope") || campaign.scope) as AdCampaignScope;
    const latitude = Number(form.get("latitude") || "");
    const longitude = Number(form.get("longitude") || "");
    const radiusKm = Number(form.get("radiusKm") || campaign.radius_km);
    const advertiserName = String(form.get("advertiserName") || "").trim();
    const headline = String(form.get("headline") || "").trim();
    const startsAt = String(form.get("startsAt") || "");
    const endsAt = String(form.get("endsAt") || "");
    const placement = String(form.get("placement") || campaign.placement);
    const splashCloseAfterSeconds = Number(form.get("splashCloseAfterSeconds") || campaign.splash_close_after_seconds);
    const splashFrequencyHours = Number(form.get("splashFrequencyHours") || campaign.splash_frequency_hours);
    const splashCreativeScale = readCreativeScale(form, campaign.splash_creative_scale ?? 1);

    try {
      if (!advertiserName || !headline) throw new Error("Carga nombre del comercio y texto del sponsor.");
      if (scope === "local" && (!Number.isFinite(latitude) || !Number.isFinite(longitude))) {
        throw new Error("Para publicidad local carga latitud y longitud del comercio.");
      }
      const logoUrl = await uploadLogo(form.get("logoFile"), readImageFrameOptions(form, "logoFile", { shape: "rounded" }));
      const splashEnabled = placement === "sponsor_splash" || placement === "both" || form.get("splashEnabled") === "on";
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("ad_campaigns")
        .update({
          approved_by: adminId,
          advertiser_name: advertiserName,
          headline,
          body: String(form.get("body") || "").trim() || null,
          logo_url: logoUrl ?? campaign.logo_url,
          target_url: String(form.get("targetUrl") || "").trim() || null,
          placement,
          scope,
          latitude: scope === "local" ? latitude : null,
          longitude: scope === "local" ? longitude : null,
          radius_km: Number.isFinite(radiusKm) ? Math.max(1, Math.round(radiusKm)) : campaign.radius_km,
          status: String(form.get("status") || campaign.status) as AdCampaignStatus,
          starts_at: startsAt ? new Date(startsAt).toISOString() : campaign.starts_at,
          ends_at: endsAt ? new Date(endsAt).toISOString() : null,
          sort_order: Number(form.get("sortOrder") || campaign.sort_order),
          splash_enabled: splashEnabled,
          splash_cta_label: String(form.get("splashCtaLabel") || "").trim() || "Ver sponsor",
          splash_close_after_seconds: Number.isFinite(splashCloseAfterSeconds) ? Math.max(3, Math.min(30, Math.round(splashCloseAfterSeconds))) : campaign.splash_close_after_seconds,
          splash_frequency_hours: Number.isFinite(splashFrequencyHours) ? Math.max(0, Math.min(168, Math.round(splashFrequencyHours))) : campaign.splash_frequency_hours,
          splash_creative_scale: splashCreativeScale,
          splash_creative_animation: String(form.get("splashCreativeAnimation") || campaign.splash_creative_animation || "stadium_bounce"),
          splash_sound_variant: String(form.get("splashSoundVariant") || campaign.splash_sound_variant || "stadium_whistle"),
          splash_creative_url: logoUrl ?? campaign.splash_creative_url
        })
        .eq("id", campaign.id)
        .select()
        .single();
      if (error) throw error;
      setCampaigns((current) => current.map((item) => item.id === campaign.id ? data as AdCampaign : item).sort((a, b) => a.sort_order - b.sort_order));
      setEditingId("");
      setNotice("Publicidad actualizada. Los cambios se ven en LED y Sponsor Splash.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar la publicidad.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="admin-ad-panel" id="publicidad">
      <header>
        <span>Publicidad</span>
        <h2>Carteleria LED y Sponsor Splash</h2>
        <p>Administra sponsors de la tira LED y pantalla completa. Local se filtra por radio; nacional se ve en todo el pais.</p>
      </header>

      {notice ? <p className="admin-notice admin-ad-notice" role="status">{notice}</p> : null}

      <form className="admin-ad-form" onSubmit={createCampaign}>
        <AdminAdFields defaultScope="national" />
        <small className="admin-ad-form__hint">Alta rapida: nacional no requiere coordenadas. Si elegis local, carga latitud y longitud del comercio.</small>
        <button disabled={busyId === "new-ad"} type="submit">
          {busyId === "new-ad" ? <LoaderCircle className="button-spinner" size={16} /> : <Megaphone size={16} />}
          Publicar sponsor
        </button>
      </form>

      <AdminListControls
        count={filteredCampaigns.length}
        label="campanas"
        onQueryChange={setQuery}
        page={campaignPager.page}
        placeholder="Buscar sponsor, estado o ubicacion"
        query={query}
        setPage={campaignPager.setPage}
        totalPages={campaignPager.totalPages}
      />

      <div className="admin-ad-list">
        {campaignPager.pageItems.length ? campaignPager.pageItems.map((campaign) => {
          const metrics = metricsByCampaign[campaign.id] ?? { impressions: 0, ledImpressions: 0, splashImpressions: 0, clicks: 0, dismisses: 0 };
          const ctr = metrics.impressions ? Math.round((metrics.clicks / metrics.impressions) * 1000) / 10 : 0;
          const isSplash = campaign.splash_enabled || campaign.placement === "sponsor_splash" || campaign.placement === "both";
                const placementLabel = campaign.placement === "both"
                  ? "LED + Splash"
                  : campaign.placement === "sponsor_splash"
                    ? "Splash"
                    : campaign.placement === "store_spotlight"
                      ? "Destacado en Tiendas"
                      : "LED";
          const isEditing = editingId === campaign.id;
          const editBusy = busyId === `edit-${campaign.id}`;
          const deleteBusy = busyId === `delete-${campaign.id}`;
          return (
            <article className={`admin-ad-card is-${campaign.status}`} key={campaign.id}>
              <header>
                <span>{campaign.logo_url ? <img alt="" src={campaign.logo_url} /> : <Megaphone size={18} />}</span>
                <div>
                  <strong>{campaign.headline}</strong>
                  <small>{campaign.advertiser_name} / {campaign.scope === "national" ? "Nacional" : `${campaign.radius_km} km`} / {placementLabel}</small>
                </div>
                <b>{campaign.status}</b>
              </header>
              {campaign.body ? <p>{campaign.body}</p> : null}
              <small>
                {localDateTime(campaign.starts_at) || "sin inicio"} / {localDateTime(campaign.ends_at) || "sin vencimiento"}
              </small>
              <small>Tarjeta: x{campaign.splash_creative_scale ?? 1} / {campaign.splash_creative_animation ?? "stadium_bounce"} / {campaign.splash_sound_variant ?? "stadium_whistle"}</small>
              <div className="admin-ad-metrics">
                <span><strong>{metrics.ledImpressions}</strong> LED</span>
                <span><strong>{metrics.splashImpressions}</strong> Splash</span>
                <span><strong>{metrics.clicks}</strong> clicks</span>
                <span><strong>{ctr}%</strong> CTR</span>
                {isSplash ? <span><strong>{campaign.splash_frequency_hours ?? 12}h</strong> frecuencia</span> : null}
              </div>
              <div className="admin-ad-actions">
                <button disabled={busyId === campaign.id || campaign.status === "active"} onClick={() => updateCampaignStatus(campaign, "active")} type="button">Activar</button>
                <button disabled={busyId === campaign.id || campaign.status === "paused"} onClick={() => updateCampaignStatus(campaign, "paused")} type="button">Pausar</button>
                <button disabled={editBusy} onClick={() => setEditingId((current) => current === campaign.id ? "" : campaign.id)} type="button">
                  {isEditing ? "Cerrar edicion" : "Editar"}
                </button>
                <button className="admin-ad-danger" disabled={deleteBusy} onClick={() => deleteCampaign(campaign)} type="button">
                  {deleteBusy ? <LoaderCircle className="button-spinner" size={16} /> : <XCircle size={16} />}
                  Eliminar
                </button>
              </div>
              {isEditing ? (
                <form className="admin-ad-form admin-ad-edit-form" onSubmit={(event) => updateCampaign(event, campaign)}>
                  <AdminAdFields campaign={campaign} />
                  <button disabled={editBusy} type="submit">
                    {editBusy ? <LoaderCircle className="button-spinner" size={16} /> : <Megaphone size={16} />}
                    Guardar publicidad
                  </button>
                </form>
              ) : null}
            </article>
          );
        }) : (
          <article className="admin-empty">
            <Megaphone size={24} />
            <strong>No hay publicidades cargadas.</strong>
            <span>Cuando cargues una campaÃ±a activa, aparece en la tira LED de la app.</span>
          </article>
        )}
      </div>
    </section>
  );
}

function liveStatusLabel(status: LiveStreamLifecycleStatus) {
  const labels: Record<LiveStreamLifecycleStatus, string> = {
    scheduled: "Programado",
    ready: "Listo",
    testing: "Prueba",
    live: "En vivo",
    complete: "Finalizado",
    cancelled: "Revocado",
    failed: "Fallido"
  };
  return labels[status];
}

function streamReviewLabel(status?: StreamSafetyReviewStatus | null) {
  const labels: Record<StreamSafetyReviewStatus, string> = {
    draft: "Borrador",
    pending_review: "Pendiente admin",
    approved: "Aprobado",
    rejected: "Rechazado",
    revoked: "Revocado"
  };
  return labels[status ?? "draft"] ?? "Borrador";
}

function consentPublicUrl(token: string) {
  const path = `/consentimiento/${encodeURIComponent(token)}`;
  if (typeof window === "undefined") return path;
  return `${window.location.origin}${path}`;
}

function AdminLivePanel({
  adminId,
  channels: initialChannels,
  consentRequests: initialConsentRequests,
  events: initialEvents,
  friendlyMatches,
  friendlyStreamSafety: initialFriendlyStreamSafety,
  permissions: initialPermissions,
  profiles,
  tournaments
}: {
  adminId: string;
  channels: LiveStreamChannel[];
  consentRequests: StreamConsentRequest[];
  events: LiveStreamEvent[];
  friendlyMatches: FriendlyMatch[];
  friendlyStreamSafety: FriendlyMatchStreamSafety[];
  permissions: LiveStreamPermission[];
  profiles: AdminProfile[];
  tournaments: AdminLiveTournament[];
}) {
  const [events, setEvents] = useState(initialEvents);
  const [consentRequests, setConsentRequests] = useState(initialConsentRequests);
  const [friendlyStreamSafety, setFriendlyStreamSafety] = useState(initialFriendlyStreamSafety);
  const [permissions, setPermissions] = useState(initialPermissions);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const permissionByTournament = useMemo(() => {
    return permissions.reduce<Record<string, LiveStreamPermission>>((groups, permission) => {
      if (permission.tournament_id) groups[permission.tournament_id] = permission;
      return groups;
    }, {});
  }, [permissions]);
  const visibleEvents = events.slice(0, 24);
  const activeEvents = events.filter((event) => ["ready", "testing", "live", "scheduled"].includes(event.lifecycle_status));
  const liveNow = events.filter((event) => event.lifecycle_status === "live" || event.lifecycle_status === "testing");
  const liveSafetyEvents = events.filter((event) => event.contains_minors);
  const friendlyMatchMap = useMemo(() => new Map(friendlyMatches.map((item) => [item.id, item])), [friendlyMatches]);
  const pendingConsentCount = consentRequests.filter((item) => item.status === "pending").length;
  const pendingReviewCount = liveSafetyEvents.filter((item) => item.safety_review_status === "pending_review").length
    + friendlyStreamSafety.filter((item) => item.review_status === "pending_review").length;

  async function setEventStatus(event: LiveStreamEvent, status: LiveStreamLifecycleStatus) {
    setNotice("");
    setBusyId(`${event.id}-${status}`);
    const patch: Partial<LiveStreamEvent> = { lifecycle_status: status };
    if (status === "live") patch.actual_started_at = new Date().toISOString();
    if (status === "complete") patch.actual_ended_at = new Date().toISOString();
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("live_stream_events")
        .update(patch)
        .eq("id", event.id)
        .select()
        .single();
      if (error) throw error;
      await supabase.from("live_stream_audit_logs").insert({
        actor_user_id: adminId,
        live_stream_event_id: event.id,
        action: `admin_set_${status}`,
        metadata: { previousStatus: event.lifecycle_status }
      });
      const next = data as LiveStreamEvent;
      setEvents((current) => current.map((item) => item.id === next.id ? next : item));
      setNotice(`Transmision marcada como ${liveStatusLabel(status)}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar el vivo.");
    } finally {
      setBusyId("");
    }
  }

  async function updateEventMetrics(event: FormEvent<HTMLFormElement>, liveEvent: LiveStreamEvent) {
    event.preventDefault();
    setNotice("");
    setBusyId(`metrics-${liveEvent.id}`);
    const form = new FormData(event.currentTarget);
    const manualViewCount = Math.max(0, Math.round(Number(form.get("manualViewCount") || 0)));
    const manualPeakViewers = Math.max(0, Math.round(Number(form.get("manualPeakViewers") || 0)));
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("live_stream_events")
        .update({
          sponsor_name: String(form.get("sponsorName") || "").trim() || null,
          sponsor_url: String(form.get("sponsorUrl") || "").trim() || null,
          manual_view_count: manualViewCount,
          manual_peak_viewers: manualPeakViewers,
          manual_notes: String(form.get("manualNotes") || "").trim() || null
        })
        .eq("id", liveEvent.id)
        .select()
        .single();
      if (error) throw error;
      await supabase.from("live_stream_audit_logs").insert({
        actor_user_id: adminId,
        live_stream_event_id: liveEvent.id,
        action: "admin_update_metrics",
        metadata: { manualViewCount, manualPeakViewers }
      });
      const next = data as LiveStreamEvent;
      setEvents((current) => current.map((item) => item.id === next.id ? next : item));
      setNotice("Sponsor y metricas guardados.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudieron guardar las metricas.");
    } finally {
      setBusyId("");
    }
  }

  async function enableTournamentLive(tournament: AdminLiveTournament) {
    setNotice("");
    if (!tournament.organizer_id) {
      setNotice("Este torneo no tiene organizador asignado.");
      return;
    }
    setBusyId(`enable-${tournament.id}`);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("live_stream_permissions")
        .upsert({
          user_id: tournament.organizer_id,
          tournament_id: tournament.id,
          can_use_external_link: true,
          can_use_official_auto: true,
          max_streams_per_day: 3,
          max_streams_per_week: 12,
          allowed_stream_types: ["match", "final", "draw"],
          status: "active",
          enabled_by_user_id: adminId
        }, { onConflict: "user_id,tournament_id" })
        .select()
        .single();
      if (error) throw error;
      const next = data as LiveStreamPermission;
      setPermissions((current) => {
        const exists = current.some((item) => item.id === next.id);
        return exists ? current.map((item) => item.id === next.id ? next : item) : [next, ...current];
      });
      setNotice("Fulbito Live habilitado para este torneo.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo habilitar Fulbito Live.");
    } finally {
      setBusyId("");
    }
  }

  async function updatePermission(event: FormEvent<HTMLFormElement>, permission: LiveStreamPermission) {
    event.preventDefault();
    setNotice("");
    setBusyId(`permission-${permission.id}`);
    const form = new FormData(event.currentTarget);
    const maxStreamsPerDay = Math.max(0, Math.round(Number(form.get("maxStreamsPerDay") || permission.max_streams_per_day)));
    const maxStreamsPerWeek = Math.max(0, Math.round(Number(form.get("maxStreamsPerWeek") || permission.max_streams_per_week)));
    const status = String(form.get("status") || permission.status);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("live_stream_permissions")
        .update({
          max_streams_per_day: maxStreamsPerDay,
          max_streams_per_week: maxStreamsPerWeek,
          status
        })
        .eq("id", permission.id)
        .select()
        .single();
      if (error) throw error;
      const next = data as LiveStreamPermission;
      setPermissions((current) => current.map((item) => item.id === next.id ? next : item));
      setNotice("Limites de Fulbito Live actualizados.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo guardar el permiso.");
    } finally {
      setBusyId("");
    }
  }

  async function createStreamConsent(event: FormEvent<HTMLFormElement>, targetType: "live_event" | "friendly_match", targetId: string) {
    event.preventDefault();
    setNotice("");
    setBusyId(`consent-${targetType}-${targetId}`);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/stream-consents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetType,
          liveStreamEventId: targetType === "live_event" ? targetId : undefined,
          friendlyMatchId: targetType === "friendly_match" ? targetId : undefined,
          participantLabel: String(form.get("participantLabel") || ""),
          guardianName: String(form.get("guardianName") || ""),
          guardianContact: String(form.get("guardianContact") || ""),
          consentScope: ["live", "replay", "clips", "photo"]
        })
      });
      const result = await response.json() as { consent?: StreamConsentRequest; consentUrl?: string; whatsappUrl?: string; error?: string };
      if (!response.ok || !result.consent) throw new Error(result.error || "No se pudo crear el consentimiento.");
      setConsentRequests((current) => [result.consent!, ...current]);
      setNotice(`Link creado: ${result.consentUrl ?? "abrilo desde el listado"}`);
      if (result.whatsappUrl) window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo crear el consentimiento.");
    } finally {
      setBusyId("");
    }
  }

  async function reviewStreamSafety(targetType: "live_event" | "friendly_match", targetId: string, decision: "approved" | "rejected" | "revoked") {
    setNotice("");
    setBusyId(`review-${targetType}-${targetId}-${decision}`);
    try {
      const response = await fetch("/api/admin/stream-safety/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetType,
          liveStreamEventId: targetType === "live_event" ? targetId : undefined,
          friendlyMatchId: targetType === "friendly_match" ? targetId : undefined,
          decision,
          note: decision === "approved" ? "Aprobado desde panel Fulbito." : "Revisado desde panel Fulbito."
        })
      });
      const result = await response.json() as { item?: LiveStreamEvent | FriendlyMatchStreamSafety; error?: string };
      if (!response.ok || !result.item) throw new Error(result.error || "No se pudo revisar la seguridad.");
      if (targetType === "live_event") {
        const next = result.item as LiveStreamEvent;
        setEvents((current) => current.map((item) => item.id === next.id ? next : item));
      } else {
        const next = result.item as FriendlyMatchStreamSafety;
        setFriendlyStreamSafety((current) => {
          const exists = current.some((item) => item.id === next.id);
          return exists ? current.map((item) => item.id === next.id ? next : item) : [next, ...current];
        });
      }
      setNotice(`Seguridad marcada como ${streamReviewLabel(decision)}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo revisar la seguridad.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="admin-live-panel" id="live">
      <header>
        <span>Fulbito Live</span>
        <h2>Links, permisos y auditoria</h2>
        <p>Fulbito no aloja video: solo guarda metadatos, links YouTube/Kick/externos, permisos, sponsor y estado.</p>
      </header>

      <div className="admin-live-summary">
        <article><RadioTower size={18} /><strong>{liveNow.length}</strong><span>En vivo/prueba</span></article>
        <article><Video size={18} /><strong>{activeEvents.length}</strong><span>Activos o programados</span></article>
        <article><ShieldCheck size={18} /><strong>{permissions.filter((item) => item.status === "active").length}</strong><span>Permisos activos</span></article>
        <article><Clock3 size={18} /><strong>{pendingConsentCount}</strong><span>Consentimientos pendientes</span></article>
        <article><ShieldCheck size={18} /><strong>{pendingReviewCount}</strong><span>Revisiones menores</span></article>
      </div>

      <div className="admin-live-channels">
        {initialChannels.map((channel) => (
          <article key={channel.id}>
            <strong>{channel.name}</strong>
            <span>{streamProviderLabel(channel.provider)} / {channel.handle} / {channel.status}</span>
            {channel.channel_url ? <a href={channel.channel_url} rel="noreferrer" target="_blank">Abrir canal</a> : null}
          </article>
        ))}
      </div>

      <section className="admin-live-block admin-stream-safety-board">
        <h3>Menores, consentimientos y aprobacion</h3>
        <div className="admin-stream-safety-grid">
          {liveSafetyEvents.slice(0, 10).map((event) => {
            const status = event.safety_review_status ?? "draft";
            return (
              <article key={event.id} className={`admin-stream-safety-card is-${status}`}>
                <div>
                  <span>Vivo torneo</span>
                  <strong>{event.title}</strong>
                  <small>{event.guardian_consent_count ?? 0} consentimientos / {streamReviewLabel(status)}</small>
                </div>
                <form onSubmit={(formEvent) => createStreamConsent(formEvent, "live_event", event.id)}>
                  <input name="participantLabel" placeholder="Participante" />
                  <input name="guardianName" placeholder="Responsable" />
                  <input name="guardianContact" placeholder="WhatsApp" />
                  <button disabled={busyId === `consent-live_event-${event.id}`} type="submit">Link WhatsApp</button>
                </form>
                <div className="admin-stream-safety-actions">
                  <button disabled={Boolean(busyId)} onClick={() => reviewStreamSafety("live_event", event.id, "approved")} type="button">Aprobar</button>
                  <button disabled={Boolean(busyId)} onClick={() => reviewStreamSafety("live_event", event.id, "rejected")} type="button">Rechazar</button>
                  <button disabled={Boolean(busyId)} onClick={() => reviewStreamSafety("live_event", event.id, "revoked")} type="button">Revocar</button>
                </div>
              </article>
            );
          })}
          {friendlyStreamSafety.filter((item) => item.contains_minors).slice(0, 10).map((safety) => {
            const match = friendlyMatchMap.get(safety.friendly_match_id);
            const status = safety.review_status ?? "draft";
            return (
              <article key={safety.id} className={`admin-stream-safety-card is-${status}`}>
                <div>
                  <span>Amistoso</span>
                  <strong>{match?.title ?? safety.friendly_match_id}</strong>
                  <small>{safety.guardian_consent_count ?? 0} consentimientos / {streamReviewLabel(status)}</small>
                </div>
                <form onSubmit={(formEvent) => createStreamConsent(formEvent, "friendly_match", safety.friendly_match_id)}>
                  <input name="participantLabel" placeholder="Participante" />
                  <input name="guardianName" placeholder="Responsable" />
                  <input name="guardianContact" placeholder="WhatsApp" />
                  <button disabled={busyId === `consent-friendly_match-${safety.friendly_match_id}`} type="submit">Link WhatsApp</button>
                </form>
                <div className="admin-stream-safety-actions">
                  <button disabled={Boolean(busyId)} onClick={() => reviewStreamSafety("friendly_match", safety.friendly_match_id, "approved")} type="button">Aprobar</button>
                  <button disabled={Boolean(busyId)} onClick={() => reviewStreamSafety("friendly_match", safety.friendly_match_id, "rejected")} type="button">Rechazar</button>
                  <button disabled={Boolean(busyId)} onClick={() => reviewStreamSafety("friendly_match", safety.friendly_match_id, "revoked")} type="button">Revocar</button>
                </div>
              </article>
            );
          })}
          {!liveSafetyEvents.length && !friendlyStreamSafety.some((item) => item.contains_minors) ? (
            <article className="admin-empty">
              <ShieldCheck size={24} />
              <strong>No hay transmisiones con menores pendientes.</strong>
              <span>Cuando un vivo o amistoso declare menores, aparece aca para consentimiento y aprobacion.</span>
            </article>
          ) : null}
        </div>
        <div className="admin-stream-consent-list">
          {consentRequests.slice(0, 16).map((consent) => (
            <article key={consent.id}>
              <div>
                <strong>{consent.participant_label}</strong>
                <span>{consent.target_type === "friendly_match" ? "Amistoso" : "Vivo"} / {consent.status} / vence {formatDate(consent.expires_at)}</span>
              </div>
              <a href={consentPublicUrl(consent.token)} rel="noreferrer" target="_blank">Abrir</a>
              <button onClick={() => navigator.clipboard?.writeText(consentPublicUrl(consent.token))} type="button">Copiar link</button>
            </article>
          ))}
        </div>
      </section>

      <section className="admin-live-block">
        <h3>Habilitar torneos</h3>
        <div className="admin-live-tournament-list">
          {tournaments.slice(0, 18).map((tournament) => {
            const permission = permissionByTournament[tournament.id];
            const organizer = tournament.organizer_id ? profileMap.get(tournament.organizer_id) : null;
            return (
              <article key={tournament.id}>
                <div>
                  <strong>{tournament.name}</strong>
                  <span>{tournament.field_mode} / {tournament.status} / {organizer?.display_name ?? "Sin organizador visible"}</span>
                </div>
                <b className={permission?.status === "active" ? "is-active" : ""}>{permission?.status ?? "sin live"}</b>
                <button disabled={busyId === `enable-${tournament.id}`} onClick={() => enableTournamentLive(tournament)} type="button">
                  {busyId === `enable-${tournament.id}` ? <LoaderCircle className="button-spinner" size={15} /> : null}
                  {permission ? "Rehabilitar" : "Habilitar Live"}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="admin-live-block">
        <h3>Vivos y links</h3>
        <div className="admin-live-event-list">
          {visibleEvents.length ? visibleEvents.map((event) => {
            const channel = initialChannels.find((item) => item.id === event.channel_id);
            const provider = getLiveEventProvider(event);
            const watchUrl = getLiveEventWatchUrl(event);
            return (
              <article key={event.id}>
                <div>
                  <span>{event.mode.replaceAll("_", " ").toUpperCase()}</span>
                  <strong>{event.title}</strong>
                  <small>{streamProviderLabel(provider)} / {channel?.name ?? "Link externo"} / {liveStatusLabel(event.lifecycle_status)} / {formatDate(event.created_at)}</small>
                  {event.sponsor_name ? <small>Sponsor: {event.sponsor_name}</small> : null}
                </div>
                <div className="admin-live-event-actions">
                  {watchUrl ? <a href={watchUrl} rel="noreferrer" target="_blank"><ExternalLink size={15} />{streamProviderCta(provider)}</a> : null}
                  <button disabled={Boolean(busyId)} onClick={() => setEventStatus(event, "live")} type="button">En vivo</button>
                  <button disabled={Boolean(busyId)} onClick={() => setEventStatus(event, "complete")} type="button">Completar</button>
                  <button disabled={Boolean(busyId)} onClick={() => setEventStatus(event, "cancelled")} type="button">Revocar</button>
                </div>
                <form className="admin-live-metrics-form" onSubmit={(formEvent) => updateEventMetrics(formEvent, event)}>
                  {/* Los dos numeros que se cargaban a mano -vistas y pico- se indicaban solo con
                      las palabras "Views" y "Pico" en gris, que desaparecen al escribir. Ahora
                      cada uno tiene su nombre arriba. */}
                  <Campo etiqueta="Sponsor">
                    <input defaultValue={event.sponsor_name ?? ""} name="sponsorName" placeholder="Nombre que se muestra" />
                  </Campo>
                  <Campo etiqueta="Link del sponsor">
                    <input defaultValue={event.sponsor_url ?? ""} name="sponsorUrl" placeholder="https://..." />
                  </Campo>
                  <Campo etiqueta="Vistas (manual)">
                    <input defaultValue={event.manual_view_count} inputMode="numeric" name="manualViewCount" placeholder="Ej: 1200" />
                  </Campo>
                  <Campo etiqueta="Pico de espectadores">
                    <input defaultValue={event.manual_peak_viewers} inputMode="numeric" name="manualPeakViewers" placeholder="Ej: 85" />
                  </Campo>
                  <Campo etiqueta="Notas">
                    <input defaultValue={event.manual_notes ?? ""} name="manualNotes" placeholder="Algo para recordar" />
                  </Campo>
                  <button disabled={busyId === `metrics-${event.id}`} type="submit">
                    {busyId === `metrics-${event.id}` ? <LoaderCircle className="button-spinner" size={15} /> : null}
                    Guardar metricas
                  </button>
                </form>
              </article>
            );
          }) : (
            <article className="admin-empty">
              <RadioTower size={24} />
              <strong>No hay transmisiones creadas.</strong>
              <span>Cuando un organizador habilitado cree un vivo, aparece aca.</span>
            </article>
          )}
        </div>
      </section>

      <section className="admin-live-block">
        <h3>Cupos y sanciones Live</h3>
        <div className="admin-live-permission-list">
          {permissions.slice(0, 18).map((permission) => {
            const tournament = tournaments.find((item) => item.id === permission.tournament_id);
            const owner = profileMap.get(permission.user_id);
            return (
              <form key={permission.id} onSubmit={(event) => updatePermission(event, permission)}>
                <div>
                  <strong>{tournament?.name ?? "Torneo"}</strong>
                  <span>{owner?.display_name ?? "Usuario"} / external {permission.can_use_external_link ? "si" : "no"} / oficial {permission.can_use_official_auto ? "si" : "no"}</span>
                </div>
                {/* Los dos numeros se nombraban solo con `aria-label`, que un lector de pantalla
                    lee pero la persona no ve: en el renglon quedaban dos cifras sin decir de que
                    son. El estado no tenia nombre de ninguna clase. Ahora los tres lo dicen. */}
                <Campo etiqueta="Por dia">
                  <input defaultValue={permission.max_streams_per_day} inputMode="numeric" name="maxStreamsPerDay" />
                </Campo>
                <Campo etiqueta="Por semana">
                  <input defaultValue={permission.max_streams_per_week} inputMode="numeric" name="maxStreamsPerWeek" />
                </Campo>
                <Campo etiqueta="Estado">
                  <select defaultValue={permission.status} name="status">
                    <option value="active">Activo</option>
                    <option value="suspended">Suspendido</option>
                    <option value="expired">Vencido</option>
                  </select>
                </Campo>
                <button disabled={busyId === `permission-${permission.id}`} type="submit">
                  {busyId === `permission-${permission.id}` ? <LoaderCircle className="button-spinner" size={15} /> : null}
                  Guardar
                </button>
              </form>
            );
          })}
        </div>
      </section>

      {notice ? <p className="admin-notice">{notice}</p> : null}
    </section>
  );
}

function AdminSupportPanel({
  adminId,
  initialMessages,
  initialTickets,
  profiles
}: {
  adminId: string;
  initialMessages: SupportMessage[];
  initialTickets: SupportTicket[];
  profiles: AdminProfile[];
}) {
  const [tickets, setTickets] = useState(initialTickets);
  const [messages, setMessages] = useState(initialMessages);
  const [filter, setFilter] = useState<AdminSupportFilter>("open");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);

  /**
   * Volver a leer la bandeja entera.
   *
   * Corre cuando entra un mensaje nuevo -lo avisa Realtime- y cada 25 segundos como piso. Antes la
   * bandeja solo se armaba al cargar la pagina: una consulta que llegaba con el panel abierto no
   * aparecia hasta recargar, y del otro lado la persona estaba esperando respuesta a algo que aca
   * todavia no se veia.
   *
   * Se leen las dos tablas: los mensajes traen el texto y los tickets traen el estado y la fecha
   * del ultimo mensaje, que es por donde se ordena la bandeja.
   */
  const refrescar = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const [ticketsResult, messagesResult] = await Promise.all([
        supabase.from("support_tickets").select("*").order("last_message_at", { ascending: false }),
        supabase.from("support_messages").select("*").order("created_at", { ascending: true })
      ]);
      if (!ticketsResult.error && ticketsResult.data) setTickets(ticketsResult.data as SupportTicket[]);
      if (!messagesResult.error && messagesResult.data) setMessages(messagesResult.data as SupportMessage[]);
    } catch {
      // Si la lectura falla, lo que ya esta en pantalla se queda: no se vacia la bandeja porque
      // una consulta no respondio.
    }
  }, []);

  useEffect(() => subscribeToSupportChanges(`admin:${adminId}`, () => void refrescar()), [adminId, refrescar]);
  const messagesByTicket = useMemo(() => {
    return messages.reduce<Record<string, SupportMessage[]>>((groups, message) => {
      groups[message.ticket_id] = groups[message.ticket_id] ?? [];
      groups[message.ticket_id].push(message);
      return groups;
    }, {});
  }, [messages]);
  const visibleTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      if (filter !== "all" && ticket.status !== filter) return false;
      const requester = profileMap.get(ticket.requester_id);
      return matchesAdminQuery(query, [
        ticket.subject,
        ticket.category,
        ticket.priority,
        ticket.status,
        requester?.display_name,
        ...(messagesByTicket[ticket.id] ?? []).map((message) => message.body)
      ]);
    });
  }, [filter, messagesByTicket, profileMap, query, tickets]);
  const ticketPager = useAdminPager(visibleTickets, 8);
  const counts = useMemo<Record<AdminSupportFilter, number>>(() => ({
    open: tickets.filter((ticket) => ticket.status === "open").length,
    in_progress: tickets.filter((ticket) => ticket.status === "in_progress").length,
    resolved: tickets.filter((ticket) => ticket.status === "resolved").length,
    closed: tickets.filter((ticket) => ticket.status === "closed").length,
    all: tickets.length
  }), [tickets]);

  async function setTicketStatus(ticket: SupportTicket, status: SupportTicketStatus) {
    setNotice("");
    setBusyId(`status-${ticket.id}`);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("support_tickets")
        .update({
          status,
          assigned_to: status === "in_progress" ? adminId : ticket.assigned_to,
          resolved_at: status === "resolved" || status === "closed" ? new Date().toISOString() : null
        })
        .eq("id", ticket.id)
        .select()
        .single();
      if (error) throw error;
      setTickets((current) => current.map((item) => item.id === ticket.id ? data as SupportTicket : item));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar el soporte.");
    } finally {
      setBusyId("");
    }
  }

  async function sendSupportReply(event: FormEvent<HTMLFormElement>, ticket: SupportTicket) {
    event.preventDefault();
    setNotice("");
    setBusyId(`reply-${ticket.id}`);
    const form = new FormData(event.currentTarget);
    const body = String(form.get("body") || "").trim();
    try {
      if (!body) return;
      const supabase = createSupabaseBrowserClient();
      const { data: message, error: messageError } = await supabase
        .from("support_messages")
        .insert({ ticket_id: ticket.id, sender_id: adminId, body })
        .select()
        .single();
      if (messageError) throw messageError;
      setMessages((current) => [...current, message as SupportMessage]);
      const { data: updatedTicket } = await supabase
        .from("support_tickets")
        .update({ status: "in_progress", assigned_to: adminId })
        .eq("id", ticket.id)
        .select()
        .single();
      if (updatedTicket) setTickets((current) => current.map((item) => item.id === ticket.id ? updatedTicket as SupportTicket : item));
      event.currentTarget.reset();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo responder el soporte.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="admin-review-panel admin-support-panel" id="soporte">
      <header className="admin-review-toolbar">
        <div>
          <span>Soporte Pro</span>
          <h2>Consultas de usuarios Pro y canchas</h2>
          <p>Centraliza problemas de pagos, canchas, equipos, torneos y errores sin mezclarlos con comprobantes.</p>
        </div>
      </header>
      <section className="admin-request-tabs" aria-label="Filtrar soporte">
        {[
          ["open", "Abiertos"],
          ["in_progress", "En proceso"],
          ["resolved", "Resueltos"],
          ["closed", "Cerrados"],
          ["all", "Todos"]
        ].map(([value, label]) => (
            <button aria-pressed={filter === value} className={filter === value ? "is-active" : ""} key={value} onClick={() => setFilter(value as AdminSupportFilter)} type="button">
            <span>{label}</span>
            <strong>{counts[value as AdminSupportFilter]}</strong>
          </button>
        ))}
      </section>
      {notice ? <p className="admin-notice">{notice}</p> : null}
      <AdminListControls
        count={visibleTickets.length}
        label="tickets"
        onQueryChange={setQuery}
        page={ticketPager.page}
        placeholder="Buscar soporte, usuario o prioridad"
        query={query}
        setPage={ticketPager.setPage}
        totalPages={ticketPager.totalPages}
      />
      <section className="admin-payment-list">
        {ticketPager.pageItems.length ? ticketPager.pageItems.map((ticket) => {
          const requester = profileMap.get(ticket.requester_id);
          const ticketMessages = messagesByTicket[ticket.id] ?? [];
          const statusBusy = busyId === `status-${ticket.id}`;
          const replyBusy = busyId === `reply-${ticket.id}`;
          return (
            <article className={`admin-payment-card admin-support-card is-${ticket.status}`} key={ticket.id}>
              <header>
                <Requester profile={requester} />
                <b className={`payment-status payment-status--${ticket.status === "open" ? "pending" : ticket.status === "resolved" || ticket.status === "closed" ? "approved" : "pending"}`}>{ticket.status.replaceAll("_", " ")}</b>
              </header>
              <div className="admin-payment-card__body">
                <div>
                  <span>{ticket.category.toUpperCase()} / {ticket.priority}</span>
                  <h2>{ticket.subject}</h2>
                  <small>{formatDate(ticket.last_message_at)}</small>
                </div>
              </div>
              <section className="admin-chat">
                <header>
                  <MessageCircle size={17} />
                  <strong>Conversacion</strong>
                </header>
                <div>
                  {ticketMessages.map((message) => (
                    <p className={message.sender_id === adminId ? "is-admin" : ""} key={message.id}>
                      <span>{message.body}</span>
                      <small>{formatDate(message.created_at)}</small>
                    </p>
                  ))}
                </div>
                <form onSubmit={(event) => sendSupportReply(event, ticket)}>
                  <input name="body" placeholder="Responder soporte" />
                  <button disabled={replyBusy} type="submit" aria-label="Enviar respuesta">
                    {replyBusy ? <LoaderCircle className="button-spinner" size={16} /> : <Send size={16} />}
                  </button>
                </form>
              </section>
              <div className="admin-review-actions">
                <button disabled={statusBusy || ticket.status === "in_progress"} onClick={() => setTicketStatus(ticket, "in_progress")} type="button">Tomar</button>
                <button disabled={statusBusy || ticket.status === "resolved"} onClick={() => setTicketStatus(ticket, "resolved")} type="button">Resolver</button>
                <button disabled={statusBusy || ticket.status === "closed"} onClick={() => setTicketStatus(ticket, "closed")} type="button">Cerrar</button>
              </div>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <LifeBuoy size={24} />
            <strong>No hay tickets en esta bandeja.</strong>
            <span>Cuando un Pro o una cancha escriba, aparece aca.</span>
          </article>
        )}
      </section>
    </section>
  );
}

function AdminLegalAuditPanel({
  acceptances,
  profiles
}: {
  acceptances: LegalAcceptance[];
  profiles: AdminProfile[];
}) {
  const [query, setQuery] = useState("");
  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const uniqueUsers = new Set(acceptances.map((acceptance) => acceptance.user_id)).size;
  const latestVersion = acceptances[0]
    ? `${acceptances[0].terms_version} / ${acceptances[0].privacy_version} / ${acceptances[0].liability_version}`
    : "Sin registros";
  const filteredAcceptances = useMemo(() => acceptances.filter((acceptance) => {
    const profile = profileMap.get(acceptance.user_id);
    return matchesAdminQuery(query, [
      acceptance.email,
      acceptance.source,
      acceptance.terms_version,
      acceptance.privacy_version,
      acceptance.liability_version,
      acceptance.ip_address,
      acceptance.user_agent,
      profile?.display_name
    ]);
  }), [acceptances, profileMap, query]);
  const acceptancePager = useAdminPager(filteredAcceptances, 12);

  return (
    <section className="admin-review-panel admin-legal-panel" id="legales">
      <header className="admin-review-toolbar">
        <div>
          <span>Auditoria legal</span>
          <h2>Aceptacion de terminos</h2>
          <p>Registro backend de usuario, fecha, versiones legales, origen, IP y navegador usado al aceptar.</p>
        </div>
      </header>
      <section className="admin-summary-grid admin-legal-summary">
        <article><ShieldCheck size={18} /><strong>{acceptances.length}</strong><span>Aceptaciones</span></article>
        <article><Users size={18} /><strong>{uniqueUsers}</strong><span>Usuarios cubiertos</span></article>
        <article><Clock3 size={18} /><strong>{latestVersion}</strong><span>Versiones recientes</span></article>
      </section>
      <AdminListControls
        count={filteredAcceptances.length}
        label="aceptaciones"
        onQueryChange={setQuery}
        page={acceptancePager.page}
        placeholder="Buscar usuario, version, IP u origen"
        query={query}
        setPage={acceptancePager.setPage}
        totalPages={acceptancePager.totalPages}
      />
      <section className="admin-legal-list">
        {acceptancePager.pageItems.length ? acceptancePager.pageItems.map((acceptance) => {
          const profile = profileMap.get(acceptance.user_id);
          return (
            <article className="admin-legal-card" key={acceptance.id}>
              <header>
                <Requester profile={profile ?? { id: acceptance.user_id, display_name: acceptance.email ?? "Usuario", avatar_url: null }} />
                <b>{formatDate(acceptance.accepted_at)}</b>
              </header>
              <dl>
                <div><dt>Terminos</dt><dd>{acceptance.terms_version}</dd></div>
                <div><dt>Privacidad</dt><dd>{acceptance.privacy_version}</dd></div>
                <div><dt>Responsabilidad</dt><dd>{acceptance.liability_version}</dd></div>
                <div><dt>Origen</dt><dd>{acceptance.source}</dd></div>
                <div><dt>IP</dt><dd>{acceptance.ip_address ?? "No registrada"}</dd></div>
                <div><dt>Navegador</dt><dd title={acceptance.user_agent ?? ""}>{acceptance.user_agent ? acceptance.user_agent.slice(0, 96) : "No registrado"}</dd></div>
              </dl>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <ShieldCheck size={24} />
            <strong>Todavia no hay aceptaciones registradas.</strong>
            <span>Se registraran automaticamente cuando los usuarios entren con Google o vuelvan a abrir sesion.</span>
          </article>
        )}
      </section>
    </section>
  );
}

export function AdminPaymentsPanel({
  adminId,
  ahora,
  adCampaigns,
  adCampaignEvents,
  requests: initialRequests,
  messages: initialMessages,
  appReviews,
  supportMessages: initialSupportMessages,
  supportTickets: initialSupportTickets,
  legalAcceptances,
  userNotifications,
  profiles,
  billingPlans,
  liveChannels,
  friendlyMatches,
  friendlyStreamSafety,
  liveEvents,
  livePermissions,
  streamConsentRequests,
  matchResults,
  matches,
  roles,
  teamAudit,
  tournaments,
  userBlocks
}: {
  adminId: string;
  /** El instante con el que se mide la espera. Lo fija el servidor: ver `admin-daily-board.tsx`. */
  ahora: string;
  adCampaigns: AdCampaign[];
  adCampaignEvents: AdCampaignEvent[];
  requests: PaymentRequest[];
  messages: PaymentMessage[];
  supportMessages: SupportMessage[];
  supportTickets: SupportTicket[];
  /** Todas las opiniones de la app, incluidas las ocultas: sin ellas no se puede desocultar. */
  appReviews: ResenaDePanel[];
  legalAcceptances: LegalAcceptance[];
  userNotifications: UserNotification[];
  profiles: AdminProfile[];
  billingPlans: BillingPlanSetting[];
  liveChannels: LiveStreamChannel[];
  friendlyMatches: FriendlyMatch[];
  friendlyStreamSafety: FriendlyMatchStreamSafety[];
  liveEvents: LiveStreamEvent[];
  livePermissions: LiveStreamPermission[];
  streamConsentRequests: StreamConsentRequest[];
  matchResults: MatchResultSubmission[];
  matches: ArenaMatch[];
  roles: AppRole[];
  teamAudit: AdminTeamAuditItem[];
  tournaments: AdminLiveTournament[];
  userBlocks: UserBlock[];
}) {
  const [requests, setRequests] = useState(initialRequests);
  const [messages, setMessages] = useState(initialMessages);
  const [blocks, setBlocks] = useState(userBlocks);
  const [filter, setFilter] = useState<AdminRequestFilter>("pending_review");
  const [searchTerm, setSearchTerm] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<ReconcileResult | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const profileMap = useMemo(() => {
    return new Map(profiles.map((profile) => [profile.id, profile]));
  }, [profiles]);

  const messagesByRequest = useMemo(() => {
    return messages.reduce<Record<string, PaymentMessage[]>>((groups, item) => {
      groups[item.payment_request_id] = groups[item.payment_request_id] ?? [];
      groups[item.payment_request_id].push(item);
      return groups;
    }, {});
  }, [messages]);

  const blockedUserIds = useMemo(() => new Set(blocks.map((block) => block.blocked_user_id)), [blocks]);

  const filteredRequests = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    return requests.filter((request) => {
      const blocked = blockedUserIds.has(request.requester_id);
      if (normalizedSearch) {
        const requester = profileMap.get(request.requester_id);
        const haystack = [
          request.title,
          request.plan_code,
          request.payer_note,
          request.proof_filename,
          request.status,
          requester?.display_name
        ].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      if (filter === "all") return true;
      if (filter === "blocked") return blocked;
      if (filter === "pending_review") return request.status === "pending_review" && !blocked;
      return request.status === filter;
    });
  }, [blockedUserIds, filter, profileMap, requests, searchTerm]);
  const requestPager = useAdminPager(filteredRequests, 10);

  const filterCounts = useMemo<Record<AdminRequestFilter, number>>(() => {
    return {
      checkout_pending: requests.filter((item) => item.status === "checkout_pending").length,
      pending_review: requests.filter((item) => item.status === "pending_review" && !blockedUserIds.has(item.requester_id)).length,
      approved: requests.filter((item) => item.status === "approved").length,
      rejected: requests.filter((item) => item.status === "rejected").length,
      cancelled: requests.filter((item) => item.status === "cancelled").length,
      blocked: requests.filter((item) => blockedUserIds.has(item.requester_id)).length,
      all: requests.length
    };
  }, [blockedUserIds, requests]);

  function replaceRequest(next: PaymentRequest) {
    setRequests((current) => current.map((item) => item.id === next.id ? next : item));
  }

  function replaceRequests(next: PaymentRequest[]) {
    if (!next.length) return;
    const byId = new Map(next.map((item) => [item.id, item]));
    setRequests((current) => current.map((item) => byId.get(item.id) ?? item));
  }

  /**
   * La fila nueva de una acreditacion a mano entra a la cola.
   *
   * Si la entrega fallo, la fila llega marcada como activacion pendiente: tiene que verse en la
   * cola en el mismo momento en que se creo, porque es ahi donde vive la accion de reintentar la
   * entrega. Con un refresco de por medio habria que ir a buscarla.
   */
  function addRequest(next: PaymentRequest) {
    setRequests((current) => current.some((item) => item.id === next.id)
      ? current.map((item) => item.id === next.id ? next : item)
      : [next, ...current]);
  }

  function addMessage(message: PaymentMessage) {
    setMessages((current) => [...current, message]);
  }

  function addMessages(next: PaymentMessage[]) {
    if (!next.length) return;
    setMessages((current) => [...current, ...next]);
  }

  async function openProof(request: PaymentRequest) {
    setNotice("");
    if (!request.proof_path && request.checkout_url) {
      window.open(request.checkout_url, "_blank", "noopener,noreferrer");
      return;
    }
    if (!request.proof_path) {
      setNotice("Esta solicitud no tiene comprobante adjunto.");
      return;
    }
    setBusyId(request.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.storage.from("payment-proofs").createSignedUrl(request.proof_path, 600);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo abrir el comprobante.");
    } finally {
      setBusyId("");
    }
  }

  async function sendAdminMessage(requestId: string, body: string) {
    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("payment_messages")
      .insert({
        payment_request_id: requestId,
        sender_id: adminId,
        body
      })
      .select()
      .single();
    if (error) throw error;
    addMessage(data as PaymentMessage);
  }

  async function reviewRequest(request: PaymentRequest, status: "approved" | "rejected", note: string) {
    setNotice("");
    setBusyId(request.id);
    try {
      const response = await fetch("/api/admin/payment-requests/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requestId: request.id, status, note })
      });
      const result = (await response.json()) as { request?: PaymentRequest; message?: PaymentMessage; error?: string };
      if (!response.ok || !result.request) throw new Error(result.error || "No se pudo revisar la solicitud.");
      replaceRequest(result.request);
      if (result.message) addMessage(result.message);
      setNotice(status === "approved" ? "Comprobante aprobado y beneficio activado." : "Comprobante rechazado y usuario notificado.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo revisar la solicitud.");
    } finally {
      setBusyId("");
    }
  }

  /**
   * Acreditar a mano un pago cobrado y sin entregar.
   *
   * Es la unica salida cuando Mercado Pago aprobo el cobro y la entrega del beneficio fallo: el
   * pago ya figura aprobado, asi que aprobar no hace nada, y reconciliar no sirve porque no hay
   * ningun estado nuevo que preguntar. La verificacion de que el cobro existe la hace la persona
   * en el panel de Mercado Pago; aca solo se reintenta entregar y queda registrado quien lo hizo.
   */
  async function creditPayment(request: PaymentRequest) {
    setNotice("");
    setBusyId(request.id);
    try {
      const response = await fetch("/api/admin/payment-requests/credit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requestId: request.id, note: "" })
      });
      const result = (await response.json()) as { request?: PaymentRequest; message?: PaymentMessage; error?: string };
      if (!response.ok || !result.request) throw new Error(result.error || "No se pudo acreditar el beneficio.");
      replaceRequest(result.request);
      if (result.message) addMessage(result.message);
      setNotice("Beneficio acreditado y usuario notificado.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo acreditar el beneficio.");
    } finally {
      setBusyId("");
    }
  }

  async function toggleBlockUser(request: PaymentRequest) {
    const isBlocked = blockedUserIds.has(request.requester_id);
    setNotice("");
    setBusyId(`block-${request.requester_id}`);
    try {
      const response = await fetch("/api/admin/users/block", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: isBlocked ? "unblock" : "block",
          userId: request.requester_id,
          reason: "Bloqueado por comprobantes invalidos o repetidos."
        })
      });
      const result = (await response.json()) as { block?: UserBlock | null; requests?: PaymentRequest[]; messages?: PaymentMessage[]; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo actualizar el bloqueo.");
      if (isBlocked) {
        setBlocks((current) => current.filter((block) => block.blocked_user_id !== request.requester_id));
        setNotice("Usuario desbloqueado para nuevos comprobantes.");
      } else if (result.block) {
        setBlocks((current) => {
          const exists = current.some((block) => block.blocked_user_id === result.block?.blocked_user_id);
          return exists ? current.map((block) => block.blocked_user_id === result.block?.blocked_user_id ? result.block as UserBlock : block) : [result.block as UserBlock, ...current];
        });
        replaceRequests(result.requests ?? []);
        addMessages(result.messages ?? []);
        setNotice("Usuario bloqueado. Sus pendientes quedaron cancelados.");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo bloquear el usuario.");
    } finally {
      setBusyId("");
    }
  }

  async function submitMessage(event: FormEvent<HTMLFormElement>, requestId: string) {
    event.preventDefault();
    setNotice("");
    const form = new FormData(event.currentTarget);
    const body = String(form.get("body") || "").trim();
    if (!body) return;
    setBusyId(requestId);
    try {
      await sendAdminMessage(requestId, body);
      event.currentTarget.reset();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar el mensaje.");
    } finally {
      setBusyId("");
    }
  }

  async function reconcileMercadoPago() {
    setNotice("");
    setReconcileBusy(true);
    try {
      const response = await fetch("/api/admin/payment-requests/reconcile-mercadopago", { method: "POST" });
      const payload = await response.json().catch(() => ({ error: "No se pudo leer la respuesta." })) as ReconcileResult;
      setReconcileResult(payload);
      if (!response.ok) throw new Error(payload.error || "No se pudo reconciliar Mercado Pago.");
      setNotice("Reconciliacion Mercado Pago ejecutada. Actualiza la pantalla para ver la cola recalculada.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo reconciliar Mercado Pago.";
      setReconcileResult({ error: message });
      setNotice(message);
    } finally {
      setReconcileBusy(false);
    }
  }

  if (!hydrated) {
    return (
      <main className="admin-shell admin-hydration-shell">
        <header className="admin-topbar admin-topbar--ops">
          <a className="admin-brand-link" href="/">
            <span className="admin-brand-mark">FA</span>
            <span>
              Fulbito Arena
              <small>Panel admin</small>
            </span>
          </a>
        </header>
        <section className="admin-hydration-card" aria-live="polite">
          <span>Sincronizando panel</span>
          <h1>Preparando operaciones</h1>
          <p>Fulbito esta cargando pagos, soporte, torneos y publicidad sin romper la sesion.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      {/* La vuelta a la app. Va flotante e igual que en el resto de los paneles: es la
          salida del panel y tiene que estar en el mismo lugar en todas las pantallas. */}
      <a className="admin-floating-app-link" href="/app">Ver app</a>
      <header className="admin-topbar admin-topbar--ops">
        <a className="admin-brand-link" href="/">
          <span className="admin-brand-mark">FA</span>
          <span>
            Fulbito Arena
            <small>Panel admin</small>
          </span>
        </a>
      </header>
      {roles.includes("admin") ? <AdminRealtimeNotifications adminId={adminId} initialNotifications={userNotifications} /> : null}

      {/* La portada "Central de mando" y sus cuatro botones de ancla vivian aca. Los cuatro
          destinos (#monitor-pagos, #pagos, #soporte, #resultados) siguen a un toque en la
          barra de secciones de esta misma pagina: nada quedo inalcanzable. En su lugar va la
          bandeja, que contesta la pregunta del dia en vez de anunciar lo que se puede hacer. */}
      <AdminDailyBoard ahora={ahora} filas={userNotifications} />

      <AdminOpsDashboard
        blocks={blocks}
        liveEvents={liveEvents}
        matchResults={matchResults}
        requests={requests}
        teams={teamAudit}
      />

      <AdminPaymentMonitor
        ahora={ahora}
        busy={reconcileBusy}
        onReconcile={reconcileMercadoPago}
        reconcileResult={reconcileResult}
        requests={requests}
      />

      <AdminSectionNav
        items={[
          // Solo anclas de esta pagina, con sus contadores. Los enlaces a otras secciones
          // viven en la barra del panel: un destino, un lugar.
          { href: "#monitor-pagos", label: "Monitor", meta: "Pagos y MP", Icon: ShieldCheck },
          { href: "#pagos", label: "Pagos", meta: `${filterCounts.pending_review} pendientes`, Icon: Clock3 },
          { href: "#acreditar", label: "Acreditar", meta: "beneficios a mano", Icon: HandCoins },
          { href: "#soporte", label: "Soporte", meta: `${initialSupportTickets.filter((item) => item.status === "open").length} abiertos`, Icon: LifeBuoy },
          { href: "#legales", label: "Legales", meta: `${legalAcceptances.length} aceptaciones`, Icon: ShieldCheck },
          { href: "#resultados", label: "Resultados", meta: `${matchResults.filter((item) => item.status === "pending").length} por validar`, Icon: Flag },
          { href: "#live", label: "Fulbito Live", meta: `${liveEvents.filter((event) => event.lifecycle_status === "live" || event.lifecycle_status === "testing").length} activos`, Icon: RadioTower },
          { href: "#clubes", label: "Clubes", meta: `${teamAudit.length} equipos`, Icon: Users }
        ]}
      />

      {notice ? <p className="admin-notice">{notice}</p> : null}

      <AdminSupportPanel
        adminId={adminId}
        initialMessages={initialSupportMessages}
        initialTickets={initialSupportTickets}
        profiles={profiles}
      />

      {/* Va justo despues del soporte: son las dos bandejas de "alguien dijo algo y hay que
          contestarle o decidir que hacer". */}
      <AdminReviews adminId={adminId} reviews={appReviews} />

      <AdminLegalAuditPanel
        acceptances={legalAcceptances}
        profiles={profiles}
      />

      <section className="admin-review-panel" id="pagos">
        <header className="admin-review-toolbar">
          <div>
            <span>Cola principal</span>
            <h2>Comprobantes y chat interno</h2>
            <p>Ordena por estado, busca por usuario o plan, abre el comprobante y activa o rechaza sin salir del panel.</p>
          </div>
          <label className="admin-search-field">
            <Search size={17} />
            <input
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Buscar usuario, copa, plan o archivo"
              type="search"
              value={searchTerm}
            />
          </label>
        </header>

        <section className="admin-request-tabs" aria-label="Filtrar comprobantes">
          {[
            ["pending_review", "Pendientes"],
            ["approved", "Aprobados"],
            ["rejected", "Rechazados"],
            ["cancelled", "Cancelados"],
            ["blocked", "Bloqueados"],
            ["all", "Todos"]
          ].map(([value, label]) => (
            <button
              aria-pressed={filter === value}
              className={filter === value ? "is-active" : ""}
              key={value}
              onClick={() => setFilter(value as AdminRequestFilter)}
              type="button"
            >
              <span>{label}</span>
              <strong>{filterCounts[value as AdminRequestFilter]}</strong>
            </button>
          ))}
        </section>

        <AdminListControls
          count={filteredRequests.length}
          label="solicitudes"
          onQueryChange={setSearchTerm}
          page={requestPager.page}
          query={searchTerm}
          setPage={requestPager.setPage}
          showSearch={false}
          totalPages={requestPager.totalPages}
        />

        <section className="admin-payment-list">
        {requestPager.pageItems.length ? requestPager.pageItems.map((request) => {
          const meta = paymentStatusMeta[request.status];
          const StatusIcon = statusIcons[request.status];
          const requestMessages = messagesByRequest[request.id] ?? [];
          const requester = profileMap.get(request.requester_id);
          const busy = busyId === request.id;
          const blocked = blockedUserIds.has(request.requester_id);
          const blockBusy = busyId === `block-${request.requester_id}`;
          const hasProof = Boolean(request.proof_path);
          const hasMercadoPagoLink = Boolean(request.checkout_url);
          const canOpenPaymentEvidence = hasProof || hasMercadoPagoLink;
          return (
            <article className={`admin-payment-card ${blocked ? "is-blocked" : ""}`} key={request.id}>
              <header>
                <Requester profile={requester} />
                <div className="admin-payment-badges">
                  {blocked ? <b className="payment-status payment-status--blocked"><Ban size={15} />Bloqueado</b> : null}
                  {/* Una acreditacion a mano no la pidio el usuario: si no dijera de donde salio,
                      seria indistinguible de un comprobante cargado por el, y con el importe en
                      cero pareceria una promocion. */}
                  {esAcreditacionAMano(request) ? <b className="payment-status payment-status--manual"><HandCoins size={15} />Acreditado a mano</b> : null}
                  <b className={`payment-status payment-status--${meta.tone}`}>
                    <StatusIcon size={15} />
                    {meta.label}
                  </b>
                </div>
              </header>
              <div className="admin-payment-card__body">
                <div>
                  <span>{request.plan_code.replaceAll("_", " ").toUpperCase()}</span>
                  <h2>{request.title}</h2>
                  <strong>{formatPaymentMoney(request.amount)}</strong>
                  <small>{formatDate(request.created_at)} / {request.proof_filename ?? (request.payment_provider === "mercadopago" ? "Mercado Pago" : "sin archivo")}</small>
                  {request.payer_note ? <p>{request.payer_note}</p> : null}
                </div>
                <button disabled={busy || !canOpenPaymentEvidence} onClick={() => openProof(request)} type="button">
                  {busy ? <LoaderCircle className="button-spinner" size={17} /> : <ExternalLink size={17} />}
                  {hasProof ? "Ver comprobante" : hasMercadoPagoLink ? "Ver Mercado Pago" : "Sin comprobante"}
                </button>
              </div>

              <div className="admin-review-actions">
                <button disabled={busy || request.status !== "pending_review"} onClick={() => reviewRequest(request, "approved", "Comprobante validado.")} type="button">
                  <CheckCircle2 size={17} />
                  Aprobar Pro
                </button>
                {/* El pago cobrado y sin entregar. El boton de aprobar queda apagado -el pago ya
                    figura aprobado-, asi que hasta ahora no habia forma de reintentar la entrega
                    desde el panel. Esta accion solo aparece en ese estado: si el beneficio esta
                    entregado, no hay nada que reintentar. */}
                {esActivacionPendiente(request) ? (
                  <button
                    className="admin-credit-button"
                    disabled={busy}
                    onClick={() => creditPayment(request)}
                    type="button"
                    title="Volve a entregar el beneficio de este pago. Verifica antes en Mercado Pago que el cobro exista."
                  >
                    {busy ? <LoaderCircle className="button-spinner" size={17} /> : <HandCoins size={17} />}
                    Acreditar el beneficio
                  </button>
                ) : null}
                <button disabled={busy || request.status !== "pending_review"} onClick={() => reviewRequest(request, "rejected", "Comprobante no validado. Envia uno nuevo o aclara el pago.")} type="button">
                  <XCircle size={17} />
                  Rechazar
                </button>
                <button className="admin-block-button" disabled={blockBusy} onClick={() => toggleBlockUser(request)} type="button">
                  {blockBusy ? <LoaderCircle className="button-spinner" size={17} /> : <Ban size={17} />}
                  {blocked ? "Desbloquear" : "Bloquear usuario"}
                </button>
              </div>

              <section className="admin-chat">
                <header>
                  <MessageCircle size={17} />
                  <strong>Chat interno</strong>
                </header>
                <div>
                  {requestMessages.length ? requestMessages.map((message) => (
                    <p className={message.sender_id === adminId ? "is-admin" : ""} key={message.id}>
                      <span>{message.body}</span>
                      <small>{formatDate(message.created_at)}</small>
                    </p>
                  )) : <p><span>Sin mensajes.</span></p>}
                </div>
                <form onSubmit={(event) => submitMessage(event, request.id)}>
                  <input name="body" placeholder="Responder al usuario" />
                  <button disabled={busy} type="submit" aria-label="Enviar respuesta">
                    {busy ? <LoaderCircle className="button-spinner" size={16} /> : <Send size={16} />}
                  </button>
                </form>
              </section>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <Clock3 size={24} />
            <strong>No hay comprobantes en esta bandeja.</strong>
            <span>Cambia el filtro para revisar otro estado.</span>
          </article>
        )}
        </section>
      </section>

      <AdminManualGrant onAcreditado={addRequest} onAviso={setNotice} />

      <AdminResultsPanel
        initialMatches={matches}
        initialSubmissions={matchResults}
        profiles={profiles}
        teams={teamAudit}
      />

        <AdminLivePanel
          adminId={adminId}
          channels={liveChannels}
          consentRequests={streamConsentRequests}
          events={liveEvents}
          friendlyMatches={friendlyMatches}
          friendlyStreamSafety={friendlyStreamSafety}
          permissions={livePermissions}
          profiles={profiles}
          tournaments={tournaments}
      />

      <AdminAdCampaignPanel adminId={adminId} initialCampaigns={adCampaigns} initialEvents={adCampaignEvents} />

      <AdminTeamAudit teams={teamAudit} />
    </main>
  );
}
