"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, LoaderCircle, ShieldCheck, Volume2, X } from "lucide-react";
import { audioCueForNotification, playFulbitoCue, setupFulbitoAudioFeedback } from "@/lib/audio-feedback";
import { notificationFamiliasPanel, notificationFamilyFor } from "@/lib/notifications/icons";
import { showSystemNotification } from "@/lib/notifications/foreground-notification";
import { subscribeToOwnNotifications } from "@/lib/notifications/live";
import { isVisibleNotification } from "@/lib/notifications/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { UserNotification } from "@/lib/types";

function isAdminOperationalNotification(notification: UserNotification) {
  return notification.notification_type.startsWith("admin_") || notification.notification_type === "support_request";
}

/**
 * La etiqueta de la campanita sale de la familia del aviso, no de una lista de dos casos.
 *
 * Antes solo habia dos: si el tipo era `support_request` decia "Soporte" y en cualquier otro
 * caso decia "Pago". Una ficha de profesor esperando verificacion llegaba rotulada "Pago", que
 * es exactamente mezclar un mundo dentro de otro. La familia la decide el mismo modulo que
 * decide el icono y el rotulo de la bandeja, asi que las tres cosas no pueden discrepar.
 */
function notificationTone(notification: UserNotification) {
  if (notification.notification_type === "support_request") return "support";
  if (notification.notification_type === "admin_payment_request") return "payment";
  return notification.priority === "high" ? "high" : "normal";
}

/** Como se llama, para el panel, la familia de este aviso. */
function etiquetaDeFamilia(notification: UserNotification) {
  return notificationFamiliasPanel[notificationFamilyFor(notification.notification_type, notification.category)].etiqueta;
}

function formatTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "--:--";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hour}:${minute}`;
}

export function AdminRealtimeNotifications({
  adminId,
  initialNotifications = [],
  variant = "floating"
}: {
  adminId: string;
  initialNotifications?: UserNotification[];
  variant?: "floating" | "topbar";
}) {
  const [notifications, setNotifications] = useState(() => (
    initialNotifications
      .filter((item) => isVisibleNotification(item) && isAdminOperationalNotification(item))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 30)
  ));
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<UserNotification | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [busyId, setBusyId] = useState("");
  const mountedRef = useRef(false);
  const knownIdsRef = useRef(new Set(notifications.map((item) => item.id)));
  const unreadCount = useMemo(() => notifications.filter((item) => item.status === "unread").length, [notifications]);
  const latestHigh = notifications.find((item) => item.status === "unread" && item.priority === "high");

  useEffect(() => {
    mountedRef.current = true;
    setupFulbitoAudioFeedback();
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
    }
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!adminId) return;

    /**
     * La MISMA suscripcion que usa la campanita del usuario: una por persona, no una por
     * componente.
     *
     * Antes cada componente abria su canal sobre la misma tabla con el mismo filtro, y el
     * servidor los trataba como uno solo: el evento se entregaba una vez, a uno de los
     * dos. Con un solo dueño del canal, el problema no puede volver. Ver
     * `lib/notifications/live.ts`.
     */
    const unsubscribe = subscribeToOwnNotifications(adminId, (payload) => {
      if (payload.eventType === "DELETE") {
        const viejo = payload.old as { id?: string } | null;
        if (viejo?.id) setNotifications((current) => current.filter((item) => item.id !== viejo.id));
        return;
      }

      const notification = payload.new as UserNotification;

      if (payload.eventType === "UPDATE") {
        setNotifications((current) => {
          if (!isVisibleNotification(notification) || !isAdminOperationalNotification(notification)) {
            return current.filter((item) => item.id !== notification.id);
          }
          if (!knownIdsRef.current.has(notification.id)) knownIdsRef.current.add(notification.id);
          return current.map((item) => item.id === notification.id ? notification : item);
        });
        return;
      }

      if (!isVisibleNotification(notification) || !isAdminOperationalNotification(notification)) return;
      knownIdsRef.current.add(notification.id);
      setNotifications((current) => [notification, ...current.filter((item) => item.id !== notification.id)].slice(0, 30));
      setToast(notification);
      // El escudo del admin tambien reconoce el gol: el mismo criterio que la campanita.
      playFulbitoCue(audioCueForNotification(notification) === "gol" ? "gol" : notification.priority === "high" ? "admin" : "notice");
      // Igual que en la campanita del usuario: el aviso del sistema lo muestra el service
      // worker, porque el constructor directo de la pagina no existe en Android.
      if ("Notification" in window && Notification.permission === "granted") {
        void showSystemNotification(notification);
      }
    });

    // Red de seguridad: si el canal no trae el evento, igual se refresca. Un canal roto no
    // puede ser un silencio.
    const refresh = window.setInterval(async () => {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase
        .from("user_notifications")
        .select("*")
        .eq("user_id", adminId)
        .in("notification_type", ["admin_payment_request", "admin_payment_amount_mismatch", "admin_payment_activation_pending", "admin_professor_pending", "admin_venue_pending", "admin_store_pending", "admin_contact_message", "support_request"])
        .neq("status", "dismissed")
        .order("created_at", { ascending: false })
        .limit(30);
      if (!mountedRef.current || !data) return;
      const next = (data as UserNotification[]).filter(isVisibleNotification);
      next.forEach((item) => knownIdsRef.current.add(item.id));
      setNotifications(next);
    }, 45000);

    return () => {
      window.clearInterval(refresh);
      unsubscribe();
    };
  }, [adminId]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 9000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  async function enableSystemNotifications() {
    if (!("Notification" in window)) {
      setPermission("unsupported");
      return;
    }
    const next = await Notification.requestPermission();
    setPermission(next);
  }

  async function updateNotificationStatus(notification: UserNotification, status: "read" | "dismissed") {
    setBusyId(notification.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("user_notifications")
        .update({ status, read_at: status === "read" ? new Date().toISOString() : notification.read_at })
        .eq("id", notification.id)
        .select()
        .single();
      if (error) throw error;
      if (status === "dismissed") {
        setNotifications((current) => current.filter((item) => item.id !== notification.id));
      } else if (data) {
        setNotifications((current) => current.map((item) => item.id === notification.id ? data as UserNotification : item));
      }
    } finally {
      setBusyId("");
    }
  }

  async function markAllRead() {
    const unreadIds = notifications.filter((item) => item.status === "unread").map((item) => item.id);
    if (!unreadIds.length) return;
    setBusyId("all");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("user_notifications")
        .update({ status: "read", read_at: new Date().toISOString() })
        .in("id", unreadIds);
      if (error) throw error;
      setNotifications((current) => current.map((item) => unreadIds.includes(item.id) ? { ...item, status: "read", read_at: new Date().toISOString() } : item));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className={`admin-realtime admin-realtime--${variant} ${unreadCount ? "has-unread" : ""} ${latestHigh ? "has-high" : ""}`}>
      <button className="admin-realtime__button" aria-expanded={open} onClick={() => setOpen((current) => !current)} type="button">
        <ShieldCheck size={18} />
        <span>ADM</span>
        {unreadCount ? <b>{unreadCount}</b> : null}
      </button>

      {open ? (
        <section className="admin-realtime__popover" aria-label="Notificaciones admin en tiempo real">
          <header>
            <div>
              <span>Tiempo real</span>
              {/* Antes decia "Pagos y soporte", que era cierto cuando la campanita solo
                  traia esos dos tipos. Hoy trae todo el trabajo del panel: fichas de canchas,
                  de profes y de tiendas incluidas. */}
              <strong>Trabajo del panel</strong>
            </div>
            <button aria-label="Cerrar notificaciones" onClick={() => setOpen(false)} type="button"><X size={16} /></button>
          </header>
          <div className="admin-realtime__tools">
            <button disabled={permission === "granted"} onClick={enableSystemNotifications} type="button">
              <Volume2 size={15} />
              {permission === "granted" ? "Alertas activas" : permission === "denied" ? "Permiso bloqueado" : "Activar alertas"}
            </button>
            <button disabled={!unreadCount || busyId === "all"} onClick={markAllRead} type="button">
              {busyId === "all" ? <LoaderCircle className="button-spinner" size={15} /> : <CheckCircle2 size={15} />}
              Leidas
            </button>
          </div>
          <div className="admin-realtime__list">
            {notifications.length ? notifications.map((notification) => (
              <article className={`admin-realtime-item is-${notificationTone(notification)} is-${notification.status}`} key={notification.id}>
                <div>
                  <span>{etiquetaDeFamilia(notification)}</span>
                  <small>{formatTime(notification.created_at)}</small>
                </div>
                <strong>{notification.title}</strong>
                <p>{notification.body}</p>
                <footer>
                  {notification.action_url ? (
                    <a href={notification.action_url} onClick={() => void updateNotificationStatus(notification, "read")}>
                      Abrir <ExternalLink size={13} />
                    </a>
                  ) : null}
                  <button disabled={busyId === notification.id || notification.status === "read"} onClick={() => updateNotificationStatus(notification, "read")} type="button">
                    Leida
                  </button>
                  <button disabled={busyId === notification.id} onClick={() => updateNotificationStatus(notification, "dismissed")} type="button">
                    Ocultar
                  </button>
                </footer>
              </article>
            )) : (
              <p className="admin-realtime__empty">No hay trabajo pendiente. La bandeja del panel tiene el detalle.</p>
            )}
          </div>
        </section>
      ) : null}

      {toast ? (
        <aside className={`admin-realtime-toast is-${notificationTone(toast)}`} role="status">
          <span>{`${etiquetaDeFamilia(toast)}: nuevo`}</span>
          <strong>{toast.title}</strong>
          <p>{toast.body}</p>
          <div>
            {toast.action_url ? <a href={toast.action_url}>Abrir ahora</a> : null}
            <button onClick={() => setToast(null)} type="button">Cerrar</button>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
