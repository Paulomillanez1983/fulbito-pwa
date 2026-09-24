"use client";

// Relativo, igual que en `lib/push-notifications.ts`: asi el modulo se puede leer desde la
// suite sin depender del alias `@/`.
import { notificationBadge, notificationIconFor, notificationIcons } from "./icons.ts";
import type { UserNotification } from "@/lib/types";

export { notificationBadge, notificationIcons };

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

/**
 * La pelota del aviso: lo que se ve grande cuando el tema no se reconoce.
 *
 * El globito de la barra de estado va aparte y en silueta a proposito: Android no muestra
 * ese archivo, usa su transparencia y lo pinta de un color plano. Con la pelota a color se
 * veria un circulo lleno.
 */
export const notificationIcon = notificationIcons.pelota;

export async function showSystemNotification(notification: UserNotification) {
  const opciones: NotificationOptions = {
    body: notification.body,
    // Mismo criterio que el push: el icono dice el tema del aviso.
    icon: notificationIconFor(notification.notification_type, (notification as { category?: string | null }).category ?? null),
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
