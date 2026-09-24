"use client";

import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { UserNotification } from "@/lib/types";

/**
 * UNA suscripcion por persona para toda la app.
 *
 * POR QUE EXISTE ESTE ARCHIVO (y no un canal por componente)
 *
 * Cada componente que queria avisos en vivo abria su propio canal sobre la misma tabla y
 * el mismo filtro. Eso produjo un fallo que costo encontrar, medido en los frames del
 * websocket del telefono:
 *
 *  1. Realtime deduplicaba las suscripciones identicas: las dos `phx_reply` devolvian el
 *     MISMO id (56836869) y el evento se entregaba una sola vez, a la campanita del admin.
 *     La del usuario nunca lo recibia, asi que el aviso aparecia recien al recargar.
 *  2. Se probo cambiando el evento (`*`) y despues el filtro (`in.` en vez de `eq.`): los
 *     ids se separaron y el evento SEGUIA llegando solo al admin.
 *
 * La solucion no fue otro filtro: fue que haya UN dueño del canal. Los componentes no
 * saben de Realtime, piden escuchar y listo.
 */

type Handler = (payload: RealtimePostgresChangesPayload<UserNotification>) => void;

type Registro = {
  handlers: Set<Handler>;
  canal: { unsubscribe: () => void } | null;
  /** Si el ultimo componente se va antes de que el canal termine de abrir, se cierra. */
  cerrado: boolean;
};

const registros = new Map<string, Registro>();

function abrir(userId: string, registro: Registro) {
  try {
    const supabase = createSupabaseBrowserClient();

    const canal = supabase
      .channel(`user-notifications-${userId}`)
      .on(
        "postgres_changes",
        // `event: "*"` trae altas, cambios y bajas con una sola suscripcion. El dedupe que
        // causaba el bug es por (tabla, evento, filtro): una sola combinacion por persona.
        { event: "*", schema: "public", table: "user_notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          for (const handler of registro.handlers) {
            handler(payload as RealtimePostgresChangesPayload<UserNotification>);
          }
        }
      )
      .subscribe();

    if (registro.cerrado) {
      canal.unsubscribe();
      return;
    }
    registro.canal = canal;
  } catch {
    // Un canal que no abre no puede romper la pantalla: la lista igual se arma en el
    // servidor al cargar, y los avisos se ven.
  }
}

/** Escuchar los avisos propios. Devuelve la funcion para dejar de escuchar. */
export function subscribeToOwnNotifications(userId: string, handler: Handler) {
  if (!userId) return () => {};

  let registro = registros.get(userId);
  if (!registro) {
    registro = { canal: null, cerrado: false, handlers: new Set<Handler>() };
    registros.set(userId, registro);
    abrir(userId, registro);
  }

  const actual = registro;
  actual.handlers.add(handler);

  return () => {
    actual.handlers.delete(handler);

    // Mientras quede alguien escuchando, el canal sigue vivo: es justamente lo que evita
    // que se abran dos.
    if (actual.handlers.size > 0) return;

    actual.cerrado = true;
    registros.delete(userId);
    const canal = actual.canal;
    if (!canal) return;
    try {
      void createSupabaseBrowserClient().removeChannel(canal as never);
    } catch {
      // Cerrar es best-effort.
    }
  };
}

/** Para el diagnostico: cuantos canales hay abiertos. */
export function liveChannelCount() {
  return registros.size;
}
