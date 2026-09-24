"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, LoaderCircle, X } from "lucide-react";

import { playFulbitoCue, setupFulbitoAudioFeedback } from "@/lib/audio-feedback";
import { categoryLabel, isNotificationCategory, isPersonalNotification, isVisibleNotification } from "@/lib/notifications/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { UserNotification } from "@/lib/types";

/**
 * La campanita de la persona.
 *
 * EL HUECO QUE CIERRA
 * Hasta ahora el unico componente con tiempo real era el del admin, y ademas filtra
 * avisos operativos: para una persona, la campanita no mostraba nada. El usuario se
 * enteraba de que le habian aprobado la cuenta solo si recargaba la pagina.
 *
 * DONDE SE MONTA Y POR QUE IMPORTA
 * Va en la barra superior del shell, no dentro de una pantalla. Es el mismo error que
 * ya tuvo el admin: montado dentro de un panel, el aviso solo suena si la persona esta
 * parada justo ahi. En la barra, suena en cualquier pantalla.
 *
 * POR QUE ESTE COMPONENTE ES APARTE DEL DEL ADMIN
 * Aquel muestra tareas operativas (`admin_*` y soporte); este muestra lo que le paso a
 * la persona. Son dos cosas distintas y no se mezclan: si un aviso apareciera en las
 * dos, el admin veria dos veces lo mismo.
 *
 * EL AISLAMIENTO NO DEPENDE DE ESTE CODIGO
 * El canal escucha con `filter: user_id=eq.${userId}` y la lista se lee con `.eq(...)`.
 * Pero la garantia real es la politica de fila de `user_notifications`: aunque este
 * filtro estuviera mal, Realtime no entrega filas que la sesion no puede leer.
 */

const maxVisible = 30;
/** Si el tiempo real se cae, igual se refresca: un canal roto no puede ser un silencio. */
const fallbackIntervalMs = 45000;

function notificationTone(notification: UserNotification) {
  if (notification.priority === "high") return "high";
  return "normal";
}

function formatTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "--:--";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hour}:${minute}`;
}

/** Como se llama cada aviso en la lista. */
function notificationLabel(notification: UserNotification) {
  if (isNotificationCategory(notification.category)) return categoryLabel(notification.category);
  return "Novedad";
}

export function UserRealtimeNotifications({
  userId,
  initialNotifications = [],
  variant = "topbar"
}: {
  userId: string;
  initialNotifications?: UserNotification[];
  variant?: "floating" | "topbar";
}) {
  const [notifications, setNotifications] = useState(() =>
    initialNotifications
      .filter((item) => isVisibleNotification(item) && isPersonalNotification(item))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, maxVisible)
  );
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<UserNotification | null>(null);
  const [busyId, setBusyId] = useState("");
  const mountedRef = useRef(false);

  const unreadCount = useMemo(() => notifications.filter((item) => item.status === "unread").length, [notifications]);

  useEffect(() => {
    mountedRef.current = true;
    setupFulbitoAudioFeedback();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`user-notifications-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "user_notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          const notification = payload.new as UserNotification;
          if (!isVisibleNotification(notification) || !isPersonalNotification(notification)) return;
          setNotifications((current) =>
            [notification, ...current.filter((item) => item.id !== notification.id)].slice(0, maxVisible)
          );
          setToast(notification);
          playFulbitoCue(notification.priority === "high" ? "admin" : "notice");
          // Aviso del sistema. Es el mismo aviso que llega por push con la app cerrada:
          // aca se muestra porque la persona esta con la app abierta.
          if ("Notification" in window && Notification.permission === "granted") {
            const systemNotification = new Notification(notification.title, {
              body: notification.body,
              icon: "/assets/icon-192.png",
              badge: "/assets/icon-192.png",
              // La etiqueta es unica por aviso: dos avisos distintos no se pisan.
              tag: notification.id,
              requireInteraction: notification.priority === "high"
            });
            systemNotification.onclick = () => {
              window.focus();
              if (notification.action_url) window.location.href = notification.action_url;
            };
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "user_notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          const notification = payload.new as UserNotification;
          setNotifications((current) => {
            if (!isVisibleNotification(notification) || !isPersonalNotification(notification)) {
              return current.filter((item) => item.id !== notification.id);
            }
            return current.map((item) => (item.id === notification.id ? notification : item));
          });
        }
      )
      .subscribe();

    const refresh = window.setInterval(async () => {
      const { data } = await supabase
        .from("user_notifications")
        .select("*")
        .eq("user_id", userId)
        .neq("status", "dismissed")
        .order("created_at", { ascending: false })
        .limit(maxVisible);
      if (!mountedRef.current || !data) return;
      setNotifications((data as UserNotification[]).filter((item) => isVisibleNotification(item) && isPersonalNotification(item)));
    }, fallbackIntervalMs);

    return () => {
      window.clearInterval(refresh);
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 9000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  async function updateNotificationStatus(notification: UserNotification, status: "read" | "dismissed") {
    setBusyId(notification.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("user_notifications")
        .update({ status, read_at: status === "read" ? new Date().toISOString() : notification.read_at })
        // La politica de fila solo deja tocar lo propio: el `eq` es para no depender de eso.
        .eq("id", notification.id)
        .eq("user_id", userId)
        .select()
        .single();
      if (error) throw error;
      if (status === "dismissed") {
        setNotifications((current) => current.filter((item) => item.id !== notification.id));
      } else if (data) {
        setNotifications((current) => current.map((item) => (item.id === notification.id ? (data as UserNotification) : item)));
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
        .in("id", unreadIds)
        .eq("user_id", userId);
      if (error) throw error;
      setNotifications((current) =>
        current.map((item) => (unreadIds.includes(item.id) ? { ...item, status: "read" as const } : item))
      );
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className={`user-realtime user-realtime--${variant} ${unreadCount ? "has-unread" : ""}`}>
      <button
        aria-expanded={open}
        aria-label={unreadCount ? `Novedades, ${unreadCount} sin leer` : "Novedades"}
        className="user-realtime__button"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <Bell size={18} />
        {unreadCount ? <b>{unreadCount}</b> : null}
      </button>

      {open ? (
        <section aria-label="Novedades" className="user-realtime__popover">
          <header>
            <div>
              <span>Novedades</span>
              <strong>{unreadCount ? `${unreadCount} sin leer` : "Al dia"}</strong>
            </div>
            <button aria-label="Cerrar novedades" onClick={() => setOpen(false)} type="button">
              <X size={16} />
            </button>
          </header>
          <div className="user-realtime__tools">
            <button disabled={!unreadCount || busyId === "all"} onClick={markAllRead} type="button">
              {busyId === "all" ? <LoaderCircle className="button-spinner" size={15} /> : <CheckCircle2 size={15} />}
              Marcar leidas
            </button>
          </div>
          <div className="user-realtime__list">
            {notifications.length ? (
              notifications.map((notification) => (
                <article className={`user-realtime-item is-${notificationTone(notification)}`} key={notification.id}>
                  <div>
                    <span>{notificationLabel(notification)}</span>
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
                    <button
                      disabled={busyId === notification.id || notification.status === "read"}
                      onClick={() => updateNotificationStatus(notification, "read")}
                      type="button"
                    >
                      Leida
                    </button>
                    <button disabled={busyId === notification.id} onClick={() => updateNotificationStatus(notification, "dismissed")} type="button">
                      Ocultar
                    </button>
                  </footer>
                </article>
              ))
            ) : (
              <p className="user-realtime__empty">No tenes novedades.</p>
            )}
          </div>
        </section>
      ) : null}

      {toast ? (
        <aside className={`user-realtime-toast is-${notificationTone(toast)}`} role="status">
          <span>{notificationLabel(toast)}</span>
          <strong>{toast.title}</strong>
          <p>{toast.body}</p>
          <div>
            {toast.action_url ? <a href={toast.action_url}>Abrir ahora</a> : null}
            <button onClick={() => setToast(null)} type="button">
              Cerrar
            </button>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
