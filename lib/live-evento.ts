import type { LiveStreamMode, LiveStreamType } from "@/lib/types";

/**
 * ASENTAR EL PARTIDO QUE SE TRANSMITE, Y MARCARLO TERMINADO CUANDO SE CORTA.
 *
 * EL PROBLEMA QUE VIENE A CERRAR, medido en la base el 2026-10-05: la tabla `live_stream_events`
 * estaba **vacia, en cero**. Y sin embargo la app transmite todos los dias.
 *
 * Por que pasaba: la pantalla que transmite desde el telefono manda el video al puente, dibuja la placa,
 * cuenta los goles y cierra la publicacion del canal… pero **nunca deja asentado que ese partido se
 * transmitio**. La unica parte que crea el evento es otra pantalla de la app, que no es la que se usa
 * para transmitir.
 *
 * Y por que eso deja al dueño sin lo que pide: en el menu de partidos, el "Ver repeticion" y los enlaces
 * al canal YA ESTAN CONSTRUIDOS, pero solo aparecen cuando el evento quedo con `lifecycle_status =
 * 'complete'` y con su enlace guardado. Como no habia ninguna fila, **nunca aparecia nada** — no porque
 * la funcion faltara, sino porque el dato nunca se creo.
 *
 * OJO CON EL ORDEN: primero AL AIRE (queda asentado con su enlace), despues TERMINADO. Al reves no se
 * puede: no se puede cerrar algo que no se abrio, y la app necesita el enlace guardado para ofrecerlo.
 *
 * LA ESCRITURA VA CON LA CLAVE DE SERVICIO, no con la sesion del usuario. No es un atajo: es la leccion
 * ya escrita en `app/api/live/events/auto-create/route.ts` —"con la sesion del usuario esto chocaba con
 * RLS: volvia 403 y nadie miraba la respuesta"—. El permiso ya se midio antes de llegar aca (la ruta usa
 * `canCreateLiveStream`); esto es el asiento, no la puerta. Y si aun asi falla, se registra en los logs
 * del deploy en vez de desaparecer en silencio.
 *
 * LIMITE CONOCIDO, PENDIENTE (Paso 1b): la tabla exige torneo (`tournament_id not null`), asi que un
 * AMISTOSO todavia no se puede asentar. `filaDelEvento` devuelve null en ese caso, en vez de intentar un
 * insert que la base va a rechazar. Hace falta una migracion para que el torneo pueda estar vacio.
 */

export type DatosDeLaTransmision = {
  broadcastId: string;
  urlDelVivo: string;
};

export type EntradaDelEvento = {
  partidoId: string;
  torneoId: string;
  usuarioId: string;
  titulo: string;
  datos: DatosDeLaTransmision;
  ahora?: string;
};

/** Lo mínimo del cliente de Supabase que se usa acá. Se tipa así para poder probar sin base. */
export type ClienteDeEventos = {
  from(tabla: string): any;
};

export const MODO_DEL_VIVO: LiveStreamMode = "official_auto";
export const TIPO_DEL_VIVO: LiveStreamType = "match";

/**
 * La fila del evento, tal como se escribe al salir al aire. Es PURA a proposito: se le dan los datos y
 * se mira que devuelve, sin base ni navegador de por medio.
 *
 * Devuelve `null` cuando no hay torneo: hoy la base lo exige, y devolver la fila igual seria pedir un
 * rechazo seguro (y peor: un rechazo que nadie mira).
 */
export function filaDelEvento(entrada: EntradaDelEvento) {
  if (!entrada.torneoId) return null;
  const ahora = entrada.ahora ?? new Date().toISOString();
  return {
    tournament_id: entrada.torneoId,
    match_id: entrada.partidoId,
    created_by_user_id: entrada.usuarioId,
    mode: MODO_DEL_VIVO,
    stream_type: TIPO_DEL_VIVO,
    title: entrada.titulo,
    stream_provider: "youtube",
    youtube_broadcast_id: entrada.datos.broadcastId,
    youtube_watch_url: entrada.datos.urlDelVivo,
    youtube_embed_url: entrada.datos.urlDelVivo,
    watch_url: entrada.datos.urlDelVivo,
    lifecycle_status: "live",
    actual_started_at: ahora
  };
}

/**
 * Lo que se cambia al cortar: terminado, con su hora de fin.
 *
 * `actual_ended_at` importa mas de lo que parece: es lo que permite saber CUANTO duro la transmision, y
 * es el dato que el panel del dueño usa para completar a mano lo que no se cerro solo.
 */
export function cambiosDeCierre(ahora: string) {
  return { lifecycle_status: "complete", actual_ended_at: ahora };
}

/**
 * Al salir al aire: si el partido ya tiene un evento abierto, se retoma (el telefono puede reconectar);
 * si no, se crea. Es la misma regla que usa la otra pantalla —"un vivo por partido"—, para que dos
 * transmisiones del mismo partido no se pisen en el canal.
 */
export async function registrarEventoDelVivo(
  cliente: ClienteDeEventos,
  entrada: EntradaDelEvento
): Promise<{ id: string } | null> {
  const fila = filaDelEvento(entrada);
  if (!fila) return null;

  try {
    const { data: abiertos } = await cliente
      .from("live_stream_events")
      .select("id")
      .eq("match_id", entrada.partidoId)
      .not("lifecycle_status", "in", "(complete,cancelled,failed)")
      .order("created_at", { ascending: false })
      .limit(1);
    const abierto = Array.isArray(abiertos) ? abiertos[0] : null;
    const ahora = entrada.ahora ?? new Date().toISOString();

    if (abierto?.id) {
      /* Se retoma: se actualiza el enlace y la hora de arranque, sin tocar el estado de seguridad ni el
         resto de lo que ya estaba. */
      const { error } = await cliente
        .from("live_stream_events")
        .update({
          youtube_broadcast_id: fila.youtube_broadcast_id,
          youtube_watch_url: fila.youtube_watch_url,
          youtube_embed_url: fila.youtube_embed_url,
          watch_url: fila.watch_url,
          lifecycle_status: "live",
          actual_started_at: ahora,
          updated_at: ahora
        })
        .eq("id", abierto.id);
      if (error) throw error;
      return { id: abierto.id };
    }

    const { data, error } = await cliente.from("live_stream_events").insert(fila).select("id").single();
    if (error) throw error;
    const id = (data as { id?: string } | null)?.id;
    return id ? { id: String(id) } : null;
  } catch (error) {
    /* No se rompe la transmision por no poder asentar la fila: el video sale igual por el puente. Pero
       no se calla: queda en los logs del deploy. */
    console.error(
      "Fulbito Live: no se pudo asentar el evento del vivo",
      entrada.partidoId,
      error instanceof Error ? error.message : error
    );
    return null;
  }
}

/** Al cortar: el partido queda terminado. Devuelve si se cerro algo. */
export async function marcarEventoTerminado(
  cliente: ClienteDeEventos,
  { partidoId, ahora = new Date().toISOString() }: { partidoId: string; ahora?: string }
): Promise<boolean> {
  try {
    const { data, error } = await cliente
      .from("live_stream_events")
      .update(cambiosDeCierre(ahora))
      .eq("match_id", partidoId)
      .not("lifecycle_status", "in", "(complete,cancelled,failed)")
      .select("id");
    if (error) throw error;
    return Array.isArray(data) && data.length > 0;
  } catch (error) {
    console.error(
      "Fulbito Live: no se pudo marcar terminado el evento del vivo",
      partidoId,
      error instanceof Error ? error.message : error
    );
    return false;
  }
}
