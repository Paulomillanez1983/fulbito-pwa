"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, BellRing, Check, LoaderCircle, LifeBuoy, LogOut, MapPinned, ShieldCheck, Trash2, Volume2, VolumeX, X } from "lucide-react";
// Los temas de los avisos: la lista se agrupa con los mismos nombres que usa el resto de la app.
import { categoryLabel, type NotificationCategory } from "@/lib/notifications/types";
// El globo en el icono de la app, que se ve desde afuera del telefono.
import { actualizarGloboDeLaApp } from "@/lib/app-badge";
// A donde lleva un aviso, y cuando no conviene mostrar el boton.
import { destinoDeAviso } from "@/lib/notifications/destination";
import { NotificationPreferences } from "@/components/notification-preferences";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { showSystemNotification } from "@/lib/notifications/foreground-notification";
import { subscribeToOwnNotifications } from "@/lib/notifications/live";
import { audioCueForNotification, isAudioFeedbackMuted, playFulbitoCue, setAudioFeedbackMuted, setupFulbitoAudioFeedback } from "@/lib/audio-feedback";
import type { AccountEntitlement, ArenaData, ArenaTeam, ArenaTournament, ArenaVenue, PaymentRequest, SupportMessage, SupportTicket, UserNotification } from "@/lib/types";
import { PushPermissionButton } from "@/components/push-permission-button";
import { InstallAppButton } from "@/components/install-app-button";
import { TopbarStoreAccess } from "@/components/topbar-store-access";
import { MyClubLink } from "@/components/my-club-link";

const SupportPanel = dynamic(() => import("@/components/account-modals").then((mod) => mod.SupportPanel), {
  ssr: false,
  loading: () => null
});
const SubscriptionPanel = dynamic(() => import("@/components/account-modals").then((mod) => mod.SubscriptionPanel), {
  ssr: false,
  loading: () => null
});

async function getBrowserSupabaseClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  return createSupabaseBrowserClient();
}

function whatsappShareHref(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function statusLabel(status: PaymentRequest["status"]) {
  if (status === "checkout_pending") return "Pago";
  if (status === "approved") return "Aprobado";
  if (status === "rejected") return "Revisar";
  if (status === "cancelled") return "Cancelado";
  return "Pendiente";
}

function paymentRequestNotificationBody(request: PaymentRequest) {
  if (request.status === "approved") return "Listo para usar.";
  if (request.status === "checkout_pending") return "Tenes un pago iniciado. Si no lo terminaste, podes reintentarlo.";
  if (request.status === "pending_review") return "Fulbito revisa el comprobante.";
  if (request.status === "cancelled") return "Operacion cancelada.";
  return "Requiere revision.";
}

function isFreshNotification(request: PaymentRequest, maxDays = 30) {
  const createdAt = new Date(request.created_at).getTime();
  if (!Number.isFinite(createdAt)) return true;
  return Date.now() - createdAt <= maxDays * 24 * 60 * 60 * 1000;
}

function isNotificationVisible(notification: UserNotification) {
  if (notification.status === "dismissed") return false;
  if (!notification.expires_at) return true;
  const expiresAt = new Date(notification.expires_at).getTime();
  return !Number.isFinite(expiresAt) || expiresAt > Date.now();
}

function entitlementDaysRemaining(entitlement: AccountEntitlement) {
  if (!entitlement.expires_at) return null;
  const diff = new Date(entitlement.expires_at).getTime() - Date.now();
  if (!Number.isFinite(diff)) return null;
  return Math.ceil(diff / 86400000);
}

function entitlementNoticeTitle(entitlement: AccountEntitlement) {
  if (entitlement.plan_code === "tournament_pro") return "Torneo Pro";
  if (entitlement.plan_code === "team_pro") return "Equipo Pro";
  if (entitlement.plan_code === "featured_venue") return "Cancha Pro";
  return "Sponsor";
}

function tournamentInviteCode(activeTournament: ArenaTournament | null, request: PaymentRequest) {
  if (request.target_type !== "tournament") return "";
  if (activeTournament?.id === request.target_id) return activeTournament.slug;
  return request.target_id ?? "";
}

function ApprovedTournamentInviteAction({ activeTournament, origin, request }: { activeTournament: ArenaTournament | null; origin: string; request: PaymentRequest }) {
  const [href, setHref] = useState("");
  /* El texto de la invitacion, guardado para poder copiarlo. Ver el boton de copiar, abajo. */
  const [texto, setTexto] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (request.status !== "approved" || request.target_type !== "tournament" || !request.target_id || !origin) {
      setHref("");
      setTexto("");
      return;
    }
    let cancelled = false;
    async function buildHref() {
      const fallbackCode = tournamentInviteCode(activeTournament, request);
      let joinUrl = fallbackCode ? `${origin}/?join=${encodeURIComponent(fallbackCode)}` : "";
      try {
        const response = await fetch("/api/invite-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: "tournament_team", tournamentId: request.target_id })
        });
        const result = (await response.json()) as { invite?: { code?: string }; error?: string };
        if (response.ok && result.invite?.code) {
          joinUrl = `${origin}/i/${encodeURIComponent(result.invite.code)}`;
        }
      } catch {
        // Keep approved-payment invites available if token creation has a transient error.
      }
      if (!joinUrl) return;
      const title = request.title.replace(/^(Mundial|Torneo) barrial - /, "");
      const text = `Te invito a jugar ${title} en Fulbito Arena. Entra a ${joinUrl}, crea o elegi tu equipo y carga el plantel para sumarte a la copa.`;
      if (!cancelled) {
        setTexto(text);
        setHref(whatsappShareHref(text));
      }
    }
    buildHref();
    return () => {
      cancelled = true;
    };
  }, [activeTournament, origin, request]);

  /*
   * COPIAR LA INVITACION (14/10/2026).
   *
   * EL MISMO CAMINO QUE EN `TournamentInviteLink` (`payment-plan-form-utils.tsx`), donde esta el
   * comentario largo: el boton de WhatsApp abre `wa.me`, que en la computadora depende de WhatsApp
   * Web y de escanear un QR. Copiar y pegar funciona siempre. Los dos botones conviven: no se
   * reemplaza el de WhatsApp.
   */
  async function copiarInvitacion() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }

  if (!href) return null;
  return (
    <>
      <a href={href} rel="noreferrer" target="_blank">Invitar equipos</a>
      {texto ? (
        <button onClick={() => void copiarInvitacion()} type="button">
          {copiado ? "¡Copiado!" : "Copiar invitación"}
        </button>
      ) : null}
    </>
  );
}

type UserMenuProps = {
  user: ArenaData["user"];
  configured: boolean;
  team?: ArenaTeam | null;
  activeTournament: ArenaTournament | null;
  paymentRequests: PaymentRequest[];
  entitlements: AccountEntitlement[];
  venues: ArenaVenue[];
  supportTickets: SupportTicket[];
  supportMessages: SupportMessage[];
  userNotifications: UserNotification[];
  onLogin: () => void;
  /**
   * El acceso a Tiendas de la barra superior. El boton lo dibuja `TopbarStoreAccess`, que decide
   * a donde lleva: abre "Mi tienda" si el usuario vende y la vitrina si no.
   */
  onOpenMyStore: () => void;
  /** Abre la vitrina. Es el destino de quien no vende. */
  onOpenStores: () => void;
  /** Si se esta mirando Tiendas: el acceso se marca, porque la barra de abajo no la resalta. */
  storesActive?: boolean;
  loginPending?: boolean;
};

/**
 * Etiquetas legibles para la lista de novedades. Antes se mostraba el tipo crudo
 * (`replaceAll("_", " ")`), asi que un aviso de campaña decia literalmente
 * "campaign" en la pantalla del usuario.
 */
const notificationTypeLabels: Record<string, string> = {
  campaign: "Novedad",
  payment_approved: "Beneficio aprobado",
  payment_rejected: "Comprobante rechazado",
  renewal_expiring: "Renovacion por vencer",
  renewal_expired: "Renovacion vencida",
  tournament_reminder: "Recordatorio de torneo",
  admin_payment_request: "Pago",
  admin_payment_amount_mismatch: "Pago con diferencia",
  admin_payment_activation_pending: "Activacion pendiente",
  admin_professor_pending: "Ficha de profe",
  admin_venue_pending: "Cancha a revisar",
  admin_store_pending: "Tienda a revisar",
  admin_contact_message: "Mensaje de contacto",
  support_request: "Soporte"
};

function notificationTypeLabel(type: string) {
  return notificationTypeLabels[type] ?? type.replaceAll("_", " ");
}

export function UserMenu({
  user,
  configured,
  team,
  activeTournament,
  paymentRequests,
  entitlements,
  venues,
  supportTickets,
  supportMessages,
  userNotifications,
  onLogin,
  onOpenMyStore,
  onOpenStores,
  storesActive = false,
  loginPending = false
}: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  /** Que aviso se esta guardando ahora: para no dejar tocar dos veces el mismo boton. */
  const [busyNotification, setBusyNotification] = useState("");
  /** Si esta mirando los ajustes de avisos en lugar de la lista. */
  const [avisosAjustesAbiertos, setAvisosAjustesAbiertos] = useState(false);
  const [origin, setOrigin] = useState("");
  /** Donde esta la persona ahora: sirve para no ofrecer "Abrir" hacia la misma pantalla. */
  const [rutaActual, setRutaActual] = useState("");
  const ownInitialRequests = useMemo(() => paymentRequests.filter((request) => !user || request.requester_id === user.id), [paymentRequests, user?.id]);
  const [menuRequests, setMenuRequests] = useState(ownInitialRequests);
  const freshRequests = useMemo(() => menuRequests.filter((request) => isFreshNotification(request)), [menuRequests]);
  /**
   * Los avisos viven en estado local ademas del prop, porque llegan por dos caminos: la
   * lista que armo el servidor al cargar la pagina, y los que aparecen despues, en vivo.
   * Antes existia solo el primero: el usuario tenia que recargar para enterarse de que le
   * habian aprobado la cuenta.
   */
  const [liveNotifications, setLiveNotifications] = useState(userNotifications);
  const visibleUserNotifications = useMemo(() => liveNotifications.filter(isNotificationVisible), [liveNotifications]);
  const renewalNotices = useMemo(() => {
    if (!user) return [];
    return entitlements
      .filter((entitlement) => entitlement.owner_id === user.id)
      .map((entitlement) => {
        const days = entitlementDaysRemaining(entitlement);
        if (days === null) return null;
        const title = entitlementNoticeTitle(entitlement);
        if (days > 0 && days <= 3) {
          return {
            id: `renewal-${entitlement.id}`,
            status: "pending_review" as PaymentRequest["status"],
            label: "Vence pronto",
            title: `${title} vence en ${days} dia${days === 1 ? "" : "s"}`,
            body: "Podes renovarlo con una promo activa desde la pantalla correspondiente.",
            href: "",
            actionLabel: ""
          };
        }
        if (days <= 0) {
          return {
            id: `expired-${entitlement.id}`,
            status: "rejected" as PaymentRequest["status"],
            label: "Beneficio pausado",
            title: `${title} sin renovar`,
            body: "No se recibio el pago de renovacion. Tus datos quedan guardados, pero los beneficios Pro quedan bloqueados hasta renovar.",
            href: "",
            actionLabel: ""
          };
        }
        return null;
      })
      .filter(Boolean) as Array<{ id: string; status: PaymentRequest["status"]; label: string; title: string; body: string; href: string; actionLabel: string }>;
  }, [entitlements, user]);
  const approvedCount = freshRequests.filter((request) => request.status === "approved").length;
  const pendingCount = freshRequests.filter((request) => request.status === "pending_review").length;
  const userNotificationCount = visibleUserNotifications.filter((notification) => notification.status === "unread").length;
  const latestRequests = freshRequests;
  const approvedTournamentRequests = freshRequests.filter((request) => request.status === "approved" && request.target_type === "tournament");
  /**
   * EL NUMERO DE LA CAMPANITA SIGNIFICA UNA SOLA COSA: AVISOS SIN LEER.
   *
   * Antes sumaba cuatro cosas distintas (avisos + comprobantes aprobados + comprobantes
   * pendientes + vencimientos) y por eso no significaba nada: nadie podia saber si el "3" era
   * un pago, una novedad o un vencimiento. Un numero que no se entiende no se usa.
   *
   * Ahora el numero cuenta avisos sin leer. Lo demas que pide atencion (un comprobante, un
   * vencimiento) se marca con un PUNTO al costado: se ve que hay algo sin mentir sobre cuanto.
   */
  const totalNotificationCount = userNotificationCount;
  /*
   * EL GLOBO DE AVISOS NUNCA PASA DE TRES CARACTERES.
   *
   * Pedido del dueño, 08/10/2026: "que notificaciones este preparada para cuando tenga mas de 100
   * notificaciones". El globo se dibujaba con el numero crudo, y con tres cifras el problema no es
   * que no entre: el globo tiene `min-width` y crece solo, pero crece hacia la IZQUIERDA -esta anclado
   * con `right: -4px` encima de la campana-, asi que un "128" se estira sobre la campana y el control
   * de al lado. Un globo que tapa el icono que esta senalando deja de servir.
   *
   * Se corta con "99+", que es lo que hace todo el mundo (Gmail, Instagram) y por la misma razon: a
   * partir de cierto numero el numero exacto no cambia lo que la persona va a hacer -va a abrir la
   * lista igual-, asi que lo unico que la cifra larga aporta es ruido y ancho.
   *
   * Y el numero exacto NO se pierde: viaja en el `aria-label`, asi que quien use lector de pantalla
   * escucha la cantidad real. Recortar lo que se ve no puede recortar lo que se dice.
   */
  const notificationsLabel = totalNotificationCount > 99 ? "99+" : String(totalNotificationCount);
  const hayOtraAtencion = approvedCount + pendingCount + renewalNotices.length > 0;
  /*
   * UN SOLO INDICADOR A LA VEZ, Y EL NUMERO TIENE PRIORIDAD.
   *
   * Defecto medido en el telefono real, 08/10/2026. El dueño lo describio asi: "notificaciones no se
   * ve bien porque tiene como un punto que no deja que se vea bien el num". Con `getBoundingClientRect`
   * el punto mide 8x8 y cae en 266..274; el globo del numero mide 19x19 y va de 263 a 282. O sea: EL
   * PUNTO QUEDA ENTERO ADENTRO DEL GLOBO, y como va despues en el marcado, se pinta ENCIMA y le come
   * parte de la cifra.
   *
   * La causa es que los dos indicadores viven en la MISMA esquina -el globo se apoya sobre la esquina
   * de arriba a la derecha de la campana para que se lea como parte del icono, y el punto estaba
   * clavado a 4 px de esa misma esquina-. No es un problema de tamano: es que hay dos señales en un
   * lugar donde entra una.
   *
   * Se resuelve con la regla que usan las guias: una insignia muestra un PUNTO o un NUMERO, nunca los
   * dos. Y la prioridad la tiene el numero, que dice mas: si hay avisos sin leer, el globo ya esta
   * pidiendo que abras; el punto -que significa "hay algo MAS que pide atencion: un comprobante, un
   * vencimiento"- aparece cuando el globo no esta, que es cuando de verdad hace falta que avise.
   */
  const mostrarPunto = hayOtraAtencion && totalNotificationCount === 0;
  const ownsVenue = useMemo(() => Boolean(user && venues.some((venue) => venue.owner_id === user.id)), [user, venues]);

  useEffect(() => {
    setupFulbitoAudioFeedback();
    setAudioMuted(isAudioFeedbackMuted());
  }, []);

  /**
   * El globo en el icono de la app: el numero sin leer, visible desde AFUERA del telefono,
   * sin abrir nada. Es distinto del numerito de la campanita, que solo se ve con la app
   * abierta. Donde el aparato no lo permite, no pasa nada (ver `lib/app-badge.ts`).
   */
  useEffect(() => {
    void actualizarGloboDeLaApp(userNotificationCount);
  }, [userNotificationCount]);

  /**
   * El aviso de soporte lleva a `/app#soporte`, y esta es la mitad que faltaba: sin esto la
   * persona aterriza en la app y tiene que buscar el boton de soporte para encontrar la respuesta
   * que el aviso le anuncio. El aviso llegaba, el destino no abria nada.
   *
   * El ancla se limpia despues de usarla: si quedara en la barra, recargar volveria a abrir el
   * panel y el gesto de cerrarlo no se respetaria.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#soporte") return;
    setSupportOpen(true);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }, []);

  useEffect(() => {
    if (!user) return;
    setOrigin(window.location.origin);
    setRutaActual(window.location.pathname);
    const storageKey = `fulbito-approved-count-${user.id}`;
    const previous = Number(window.localStorage.getItem(storageKey) || approvedCount);
    if (approvedCount > previous) playFulbitoCue("approval");
    window.localStorage.setItem(storageKey, String(approvedCount));
  }, [approvedCount, user]);

  useEffect(() => {
    setMenuRequests(ownInitialRequests);
  }, [ownInitialRequests]);

  /**
   * La lista del servidor se FUSIONA con la que ya hay, no la reemplaza: si llego un aviso
   * en vivo y despues el servidor manda una lista que todavia no lo tiene, el aviso no
   * puede desaparecer de la campanita.
   */
  useEffect(() => {
    setLiveNotifications((current) => {
      const byId = new Map(userNotifications.map((notification) => [notification.id, notification]));
      for (const notification of current) {
        if (!byId.has(notification.id)) byId.set(notification.id, notification);
      }
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
  }, [userNotifications]);

  /**
   * Los avisos en vivo.
   *
   * El canal escucha solo las filas de esta cuenta (`filter: user_id=eq.`), pero la
   * garantia NO es el filtro: es la politica de fila de `user_notifications`. Aunque el
   * filtro estuviera mal, Realtime no entrega filas que la sesion no puede leer.
   *
   * Esto es lo unico que le faltaba a la campanita: la campanita ya estaba, y ya mostraba
   * los avisos al cargar. Lo que no habia era enterarse de que llegaba uno nuevo.
   */
  useEffect(() => {
    if (!user?.id) return;
    const currentUserId = user.id;

    function apply(notification: UserNotification) {
      setLiveNotifications((current) => {
        const sinDuplicados = current.filter((item) => item.id !== notification.id);
        if (!isNotificationVisible(notification)) return sinDuplicados;
        return [notification, ...sinDuplicados];
      });
    }

    // UNA suscripcion por persona, compartida con la campanita del admin. El por que esta
    // en `lib/notifications/live.ts`: dos canales sobre la misma tabla se pisaban y el
    // aviso en vivo llegaba al escudo ADM y nunca a esta campanita.
    return subscribeToOwnNotifications(currentUserId, (payload) => {
      if (payload.eventType === "DELETE") {
        const viejo = payload.old as { id?: string } | null;
        if (viejo?.id) setLiveNotifications((current) => current.filter((item) => item.id !== viejo.id));
        return;
      }

      const notification = payload.new as UserNotification;
      apply(notification);

      if (payload.eventType !== "INSERT") return;
      // Que se note. Sin esto el aviso llega, pero nadie mira el numero del icono.
      if (!isAudioFeedbackMuted()) playFulbitoCue(audioCueForNotification(notification));
      // El aviso del sistema lo muestra el service worker. El constructor directo de la
      // pagina no existe en Android, y con el el aviso no aparecia nunca.
      if ("Notification" in window && Notification.permission === "granted") {
        void showSystemNotification(notification);
      }
    });
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const currentUserId = user.id;
    let mounted = true;

    function handleCreated(event: Event) {
      const request = (event as CustomEvent<PaymentRequest>).detail;
      if (!request) return;
      if (request.requester_id !== currentUserId) return;
      setMenuRequests((current) => [request, ...current.filter((item) => item.id !== request.id)]);
      setNotificationsOpen(true);
      setOpen(false);
      playFulbitoCue(request.status === "approved" ? "approval" : "notice");
    }

    async function refreshRequests() {
      const supabase = await getBrowserSupabaseClient();
      const { data: nextRequests } = await supabase
        .from("payment_requests")
        .select("*")
        .eq("requester_id", currentUserId)
        .order("created_at", { ascending: false })
        .limit(40);
      if (mounted && nextRequests) setMenuRequests(nextRequests as PaymentRequest[]);
    }

    window.addEventListener("fulbito:payment-request-created", handleCreated);
    const interval = window.setInterval(refreshRequests, 30000);
    return () => {
      mounted = false;
      window.removeEventListener("fulbito:payment-request-created", handleCreated);
      window.clearInterval(interval);
    };
  }, [user]);

  async function logout() {
    const supabase = await getBrowserSupabaseClient();
    await supabase.auth.signOut({ scope: "local" });
    window.location.href = "/";
  }

  function toggleAudio() {
    const nextMuted = !audioMuted;
    setAudioFeedbackMuted(nextMuted);
    setAudioMuted(nextMuted);
    if (!nextMuted) playFulbitoCue("tap", { force: true });
  }

  /**
   * MARCAR UN AVISO: lo que faltaba de este lado, y es el arreglo mas grande de la campanita.
   *
   * La campanita del ADMIN ya podia marcar leidas y ocultar. La del usuario no podia hacer
   * NADA: el aviso quedaba ahi para siempre y el numero del icono no bajaba nunca. Un aviso
   * que no se puede cerrar deja de ser una novedad y pasa a ser un estorbo; y un numero que
   * nunca baja deja de mirarse.
   */
  async function marcarAviso(notification: UserNotification, status: "read" | "dismissed") {
    setBusyNotification(notification.id);
    try {
      const supabase = await getBrowserSupabaseClient();
      const { data, error } = await supabase
        .from("user_notifications")
        .update({ status, read_at: status === "read" ? new Date().toISOString() : notification.read_at })
        .eq("id", notification.id)
        .select()
        .single();
      if (error) throw error;
      if (status === "dismissed") {
        setLiveNotifications((current) => current.filter((item) => item.id !== notification.id));
      } else if (data) {
        setLiveNotifications((current) => current.map((item) => item.id === notification.id ? (data as UserNotification) : item));
      }
    } catch {
      // Si no se pudo guardar, la lista no se toca: mostrar como leida algo que no se guardo
      // es peor que no hacer nada.
    } finally {
      setBusyNotification("");
    }
  }

  /** Todas de una: lo que espera cualquiera que vuelve despues de unos dias. */
  async function marcarTodoLeido() {
    const pendientes = visibleUserNotifications.filter((item) => item.status === "unread").map((item) => item.id);
    if (!pendientes.length) return;
    setBusyNotification("todas");
    try {
      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase
        .from("user_notifications")
        .update({ status: "read", read_at: new Date().toISOString() })
        .in("id", pendientes);
      if (error) throw error;
      setLiveNotifications((current) => current.map((item) => pendientes.includes(item.id)
        ? { ...item, status: "read", read_at: new Date().toISOString() }
        : item));
    } catch {
      /* se reintenta cuando quiera */
    } finally {
      setBusyNotification("");
    }
  }

  /**
   * El orden y los grupos de la lista.
   *
   * Primero lo que no leyo: si las leidas van mezcladas, la persona tiene que buscarlas. Y se
   * agrupan por tema (cuenta, soporte, invitaciones, novedades) para que una lista larga se
   * lea de un vistazo en vez de linea por linea.
   */
  const avisosOrdenados = useMemo(() => [...visibleUserNotifications].sort((a, b) => {
    const sinLeer = Number(b.status === "unread") - Number(a.status === "unread");
    if (sinLeer) return sinLeer;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  }), [visibleUserNotifications]);

  const avisosPorTema = useMemo(() => {
    const grupos = new Map<string, UserNotification[]>();
    for (const aviso of avisosOrdenados) {
      const tema = categoryLabel(((aviso as { category?: string | null }).category ?? "account") as NotificationCategory);
      const lista = grupos.get(tema) || [];
      lista.push(aviso);
      grupos.set(tema, lista);
    }
    return Array.from(grupos.entries());
  }, [avisosOrdenados]);

  if (!user) {
    return (
      <GoogleSignInButton
        aria-label="Entrar con Google"
        className="top-auth top-auth--login"
        disabled={!configured}
        loading={loginPending}
        onClick={onLogin}
        size="compact"
      >
        Continuar con Google
      </GoogleSignInButton>
    );
  }

  return (
    <div className="top-user-menu top-user-menu--with-notifications">
      {/* Va primero, al lado de Soporte: es un destino de la app y tiene que estar a la vista en
          cualquier pantalla, no escondido en el menu de cuenta. Va ACA ADENTRO, dentro del grupo
          de accesos: como hijo propio del grid seria una cuarta columna, y el grid -que tiene tres
          y le clava `grid-column: 3` a la campanita del admin- abriria una segunda fila. */}
      <TopbarStoreAccess onOpenMine={onOpenMyStore} onOpenStores={onOpenStores} storesActive={storesActive} userId={user.id} />
      <button
        aria-label="Abrir soporte"
        className="top-support-button"
        onClick={() => {
          setSupportOpen(true);
          setNotificationsOpen(false);
          setOpen(false);
        }}
        type="button"
      >
        <LifeBuoy size={18} />
      </button>
      <button
        aria-expanded={notificationsOpen}
        aria-label="Abrir notificaciones"
        className={`top-notification-button ${approvedCount || userNotificationCount ? "is-approved" : pendingCount || renewalNotices.length ? "is-pending" : ""}`}
        onClick={() => {
          setNotificationsOpen((current) => !current);
          setOpen(false);
        }}
        type="button"
      >
        <BellRing size={17} />
        {totalNotificationCount > 0 ? (
          <span
            aria-label={
              totalNotificationCount > 99
                ? `Más de 99 avisos sin leer: ${totalNotificationCount} en total`
                : `${totalNotificationCount} avisos sin leer`
            }
          >
            {notificationsLabel}
          </span>
        ) : null}
        {mostrarPunto ? <i aria-hidden="true" className="top-notification-dot" /> : null}
      </button>
      <button
        aria-expanded={open}
        aria-label="Abrir menu de cuenta"
        className="top-user-avatar"
        onClick={() => {
          setOpen((current) => !current);
          setNotificationsOpen(false);
        }}
        type="button"
      >
        {user.avatarUrl ? <img alt={`Cuenta de ${user.name ?? "Google"}`} src={user.avatarUrl} /> : <span>{user.name?.[0] ?? "F"}</span>}
      </button>
      {notificationsOpen ? (
        <div className="top-notification-popover">
          <header>
            <div>
              <strong>{avisosAjustesAbiertos ? "Ajustes de avisos" : "Notificaciones"}</strong>
              <small>{avisosAjustesAbiertos
                ? "Elegi por donde te llega cada cosa."
                : userNotificationCount
                  ? `Tenes ${userNotificationCount} sin leer.`
                  : visibleUserNotifications.length ? "Todo leido." : "Sin novedades."}</small>
            </div>
            <button
              className="notification-marcar-todo"
              onClick={() => setAvisosAjustesAbiertos((actual) => !actual)}
              type="button"
            >
              {avisosAjustesAbiertos ? "Volver" : "Ajustes"}
            </button>
            {avisosAjustesAbiertos ? null : (
              <button
                className="notification-marcar-todo"
                disabled={!userNotificationCount || busyNotification === "todas"}
                onClick={() => void marcarTodoLeido()}
                type="button"
              >
                {busyNotification === "todas" ? <LoaderCircle className="button-spinner" size={14} /> : <Check size={14} />}
                Leidas
              </button>
            )}
          </header>
          {avisosAjustesAbiertos ? (
            <NotificationPreferences />
          ) : avisosPorTema.length || renewalNotices.length || latestRequests.length ? (
            <div className="notification-list">
              {avisosPorTema.map(([tema, avisos]) => (
                <section className="notification-grupo" key={tema}>
                  <h4>{tema}</h4>
                  {avisos.map((notification) => {
                    /**
                     * El boton "Abrir" se muestra SOLO si lleva a algun lado distinto.
                     * Medido en produccion: los de bienvenida apuntaban a `/app`, que es la
                     * pantalla donde la persona ya estaba, y el boton no hacia nada.
                     */
                    const destino = destinoDeAviso(notification.action_url, rutaActual);
                    return (
                    <article
                      className={`notification-item notification-item--${notification.priority === "high" ? "approved" : "pending_review"} ${notification.status === "unread" ? "is-sin-leer" : "is-leida"}`}
                      key={notification.id}
                    >
                      <span>{notificationTypeLabel(notification.notification_type)}</span>
                      <strong>{notification.title}</strong>
                      <small>{notification.body}</small>
                      <footer>
                        {destino ? (
                          <a href={destino} onClick={() => void marcarAviso(notification, "read")}>Abrir</a>
                        ) : null}
                        <button
                          disabled={busyNotification === notification.id || notification.status === "read"}
                          onClick={() => void marcarAviso(notification, "read")}
                          type="button"
                        >
                          {busyNotification === notification.id ? <LoaderCircle className="button-spinner" size={13} /> : <Check size={13} />}
                          Leida
                        </button>
                        <button
                          disabled={busyNotification === notification.id}
                          onClick={() => void marcarAviso(notification, "dismissed")}
                          type="button"
                        >
                          <X size={13} />
                          Ocultar
                        </button>
                      </footer>
                     </article>
                    );
                  })}
                </section>
              ))}
              {renewalNotices.map((notice) => (
                <article className={`notification-item notification-item--${notice.status}`} key={notice.id}>
                  <span>{notice.label}</span>
                  <strong>{notice.title}</strong>
                  <small>{notice.body}</small>
                </article>
              ))}
              {latestRequests.map((request) => (
                <article className={`notification-item notification-item--${request.status}`} key={request.id}>
                  <span>{statusLabel(request.status)}</span>
                  <strong>{request.title}</strong>
                  <small>{paymentRequestNotificationBody(request)}</small>
                  <ApprovedTournamentInviteAction activeTournament={activeTournament} origin={origin} request={request} />
                </article>
              ))}
            </div>
          ) : (
            <p className="notification-vacio">
              No tenes novedades por ahora. Cuando te aprueben la cuenta, te respondan un reclamo o se cargue el resultado de tu partido, aparece aca.
            </p>
          )}
          {approvedTournamentRequests.length ? <small className="notification-hint">Cada invitacion lleva a los equipos a esta misma copa.</small> : null}
          <PushPermissionButton />
        </div>
      ) : null}
      {open ? (
        <div className="top-user-popover">
          <div>
            {user.avatarUrl ? <img alt="" src={user.avatarUrl} /> : <span>{user.name?.[0] ?? "F"}</span>}
            <div>
              <strong>{user.name ?? "Usuario"}</strong>
              <small>{team ? `Mi equipo: ${team.name}` : user.email ?? "Google conectado"}</small>
            </div>
          </div>
          <button onClick={logout} type="button">
            <LogOut size={16} />
            Salir
          </button>
          <button onClick={toggleAudio} type="button">
            {audioMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            {audioMuted ? "Audio silenciado" : "Audio activado"}
          </button>
          {hasAllowedAdminAccess(user.roles, user.email) ? (
            <button onClick={() => { window.location.href = "/admin"; }} type="button">
              <ShieldCheck size={16} />
              Panel admin
            </button>
          ) : null}
          {ownsVenue ? (
            <button onClick={() => { window.location.href = "/mis-canchas"; }} type="button">
              <MapPinned size={16} />
              Mis canchas
            </button>
          ) : null}
          {/* La puerta al panel del club o al de la federacion. Se dibuja sola, y solo si la cuenta
              tiene esa ficha: ver el comentario de `components/my-club-link.tsx`. Va aca al lado de
              "Mis canchas" porque es lo mismo: un panel de lo que la cuenta administra. */}
          <MyClubLink />
          <button
            onClick={() => {
              setOpen(false);
              setNotificationsOpen(false);
              try {
                window.sessionStorage.setItem("fulbito:pro-benefits:auto-open", "1");
              } catch {
                // Continue with the event when storage is unavailable.
              }
              window.dispatchEvent(new Event("fulbito:open-pro-benefits"));
            }}
            type="button"
          >
            <BadgeCheck size={16} />
            Mis beneficios Pro
          </button>
          <button onClick={() => { setSupportOpen(true); setOpen(false); }} type="button">
            <LifeBuoy size={16} />
            Soporte
          </button>
          {/* Borrar la cuenta. Google Play no acepta una app que deja crear cuenta si no deja
              borrarla desde adentro, asi que tiene que estar acá, a la vista. La pantalla es
              publica: tambien sirve para quien perdio el acceso y solo necesita los pasos. */}
          <button onClick={() => { setOpen(false); window.location.href = "/eliminar-cuenta"; }} type="button">
            <Trash2 size={16} />
            Eliminar mi cuenta
          </button>
          {/* Descargar la app, tambien adentro. Se dibuja solo si el navegador ofrece
              instalarla y el telefono todavia no la tiene; instalada, desaparece. */}
          <InstallAppButton />
          <nav className="top-user-legal-links" aria-label="Documentos legales">
            <a href="/privacidad">Privacidad</a>
            <a href="/terminos">Terminos</a>
            <a href="/responsabilidad">Responsabilidad</a>
            <a href="/eliminar-cuenta">Eliminar cuenta</a>
          </nav>
        </div>
      ) : null}
      {supportOpen ? (
        <SupportPanel
          entitlements={entitlements}
          onClose={() => setSupportOpen(false)}
          supportMessages={supportMessages}
          supportTickets={supportTickets}
          user={user}
          venues={venues}
        />
      ) : null}
      {subscriptionsOpen ? (
        <SubscriptionPanel
          activeTournament={activeTournament}
          entitlements={entitlements}
          onClose={() => setSubscriptionsOpen(false)}
          paymentRequests={menuRequests}
          team={team}
          user={user}
          venues={venues}
        />
      ) : null}
    </div>
  );
}
