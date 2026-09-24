"use client";

import type { UserNotification } from "@/lib/types";

/**
 * El aviso que suena con la app ABIERTA.
 *
 * POR QUE NO ALCANZA `new Notification(...)`
 *
 * En Chrome de Android ese constructor NO EXISTE. Medido en el telefono, dentro del propio
 * service worker:
 *
 *   new Notification("prueba")  ->  TypeError: Illegal constructor.
 *                                   Use ServiceWorkerRegistration.showNotification() instead.
 *
 * O sea: el aviso "en vivo" que se mostraba desde la pagina no podia aparecer nunca en
 * Android, y encima la excepcion cortaba el manejador que lo invocaba. La persona veia el
 * numero de la campanita cambiar y nada mas.
 *
 * La forma que funciona en todos lados es pedirle la notificacion al service worker: es el
 * mismo camino que usa el push, asi que el aviso se ve igual con la app abierta o cerrada.
 * En escritorio, si no hay service worker, queda el constructor de siempre.
 */

/** La pelota del aviso: lo que se ve grande en la notificacion. */
export const notificationIcon = "/assets/notification-ball.png";

/**
 * El globito de la barra de estado. Va en silueta a proposito: Android no muestra este
 * archivo, usa su transparencia y lo pinta de un color plano. Con la pelota a color se
 * veria un circulo lleno.
 */
export const notificationBadge = "/assets/notification-badge.png";

export async function showSystemNotification(notification: UserNotification) {
  const opciones: NotificationOptions = {
    body: notification.body,
    icon: notificationIcon,
    badge: notificationBadge,
    // Etiqueta unica por aviso: dos avisos distintos no se pisan entre si.
    tag: notification.id,
    requireInteraction: notification.priority === "high",
    // El service worker lee la direccion de acá cuando la persona toca el aviso.
    data: { url: notification.action_url || "/app" }
  };

  try {
    const registro = await navigator.serviceWorker?.getRegistration();
    if (registro) {
      await registro.showNotification(notification.title, opciones);
      return true;
    }
  } catch {
    // Se intenta por el otro camino.
  }

  try {
    // Escritorio: aca el constructor si existe y no hace falta el service worker.
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const aviso = new Notification(notification.title, opciones);
      aviso.onclick = () => {
        window.focus();
        if (notification.action_url) window.location.href = notification.action_url;
      };
      return true;
    }
  } catch {
    // Un aviso que no se puede mostrar no puede romper la pantalla: el aviso ya quedo en
    // la campanita, que es donde se lee igual.
  }

  return false;
}
