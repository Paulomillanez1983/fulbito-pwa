"use client";

import type { RealtimePostgresChangesPayload, SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { UserNotification } from "@/lib/types";

/**
 * UNA suscripcion por persona para toda la app, AUTENTICADA.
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
 *
 * Y EL SEGUNDO FALLO, EL QUE DEJABA LA CAMPANITA MUDA
 *
 * El canal hay que abrirlo CON la sesion puesta. Medido en los frames del telefono, el
 * join de la app salia asi:
 *
 *   ["6","6","realtime:user-notifications-<uid>","phx_join",{"config":{...},"private":false}]
 *
 * Sin `access_token`. En `realtime-js`, el canal agrega el token al join SOLO si
 * `socket.accessTokenValue` ya estaba puesto cuando se llama a `subscribe()`
 * (`RealtimeChannel.subscribe`: `if (this.socket.accessTokenValue) ...`). Como el canal se
 * creaba apenas se construia el cliente, el token todavia no existia: el join viajaba sin
 * el.
 *
 * Sin token, Realtime evalua las politicas de fila como el rol `anon`, y en
 * `user_notifications` la politica de lectura es `user_id = auth.uid()`: para `anon` da
 * nulo. Entonces descarta cada aviso EN SILENCIO. El canal respondia `ok`, el servidor
 * contestaba "Subscribed to PostgreSQL", y no llegaba nada: ni un error para mirar.
 *
 * Probado con dos suscripciones identicas y simultaneas sobre la misma tabla y el mismo
 * filtro: la que llevaba el token recibio el aviso; la que no lo llevaba, no. Esa es la
 * prueba de que el problema estaba aca y no en la base.
 */

type Handler = (payload: RealtimePostgresChangesPayload<UserNotification>) => void;

type Registro = {
  handlers: Set<Handler>;
  /** El cliente dueño del canal. Cerrar el canal tiene que hacerse con ESTE cliente. */
  cliente: SupabaseClient | null;
  canal: { unsubscribe: () => void } | null;
  /** Si el ultimo componente se va antes de que el canal termine de abrir, se cierra. */
  cerrado: boolean;
};

const registros = new Map<string, Registro>();

/**
 * Pone la sesion en el canal de Realtime ANTES de suscribirse.
 *
 * Tiene que ser antes: despues no sirve de nada. Un canal ya abierto sin token se queda
 * escuchando en el vacio para siempre, porque Realtime ya evaluo las politicas como `anon`
 * y no vuelve a mirar lo que descarto.
 */
async function autenticar(cliente: SupabaseClient) {
  try {
    const { data } = await cliente.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return false;
    await cliente.realtime.setAuth(token);
    return true;
  } catch {
    // Si no se puede leer la sesion, igual se abre el canal: la lista que armo el servidor
    // al cargar la pagina se ve, y los avisos no dependen de esto para existir.
    return false;
  }
}

async function abrir(userId: string, registro: Registro) {
  try {
    const supabase = createSupabaseBrowserClient();
    registro.cliente = supabase;

    await autenticar(supabase);
    // Mientras se buscaba la sesion, el ultimo componente se pudo ir.
    if (registro.cerrado) return;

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
    registro = { canal: null, cliente: null, cerrado: false, handlers: new Set<Handler>() };
    registros.set(userId, registro);
    void abrir(userId, registro);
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
    const cliente = actual.cliente;
    if (!canal || !cliente) return;
    // Con el cliente que lo abrio. Otro cliente no es dueño de ese canal y el canal
    // quedaria vivo con un topic repetido.
    try {
      void cliente.removeChannel(canal as never);
    } catch {
      // Cerrar es best-effort.
    }
  };
}

/** Para el diagnostico: cuantos canales hay abiertos. */
export function liveChannelCount() {
  return registros.size;
}
