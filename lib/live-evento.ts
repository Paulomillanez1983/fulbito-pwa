import type { LiveStreamMode, LiveStreamProvider, LiveStreamType } from "@/lib/types";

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
 * LOS AMISTOSOS (Paso 1b). Faltaban: la tabla se creo con `tournament_id not null`, y un amistoso no
 * tiene torneo, asi que el insert lo rechazaba la base. Se arregla en dos partes: la migracion
 * `20261005154500_live_sin_torneo_obligatorio.sql` (el torneo deja de ser obligatorio) y, aca, la fila
 * que se ata al AMISTOSO en su propia columna (`friendly_match_id`) en vez de inventar un torneo.
 * `filaDelEvento` devuelve null solo si no hay NI torneo NI amistoso: ahi no hay nada que asentar.
 */

export type DatosDeLaTransmision = {
  broadcastId: string;
  urlDelVivo: string;
};

export type EntradaDelEvento = {
  /** El id del partido (de torneo) o del amistoso: en los dos casos es "lo que se transmite". */
  partidoId: string;
  torneoId: string;
  /** Cuando lo que se transmite es un amistoso (no tiene torneo). */
  amistosoId?: string;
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
 * Devuelve `null` cuando no hay ni torneo ni amistoso: ahi no hay nada que asentar, y devolver la fila
 * igual seria pedir un rechazo seguro (y peor: un rechazo que nadie mira).
 *
 * Cuando es un amistoso, `tournament_id` va vacio a proposito y la fila se ata por `friendly_match_id`.
 * NO se inventa un torneo para que entre: un dato inventado en la tabla del vivo es peor que un hueco.
 */
export function filaDelEvento(entrada: EntradaDelEvento) {
  if (!entrada.torneoId && !entrada.amistosoId) return null;
  const ahora = entrada.ahora ?? new Date().toISOString();
  /*
    `|| null` Y NO `?? null`, Y NO ES UN DETALLE.

    Un partido de TORNEO igual trae `amistosoId` en cadena vacia, porque asi lo arma la ruta del vivo
    (`let amistosoId = ""` y se completa solo si el id resulta ser un amistoso). Y `"" ?? null` sigue
    siendo `""`, que no es "vacio" para la base: es un uuid invalido. El insert entero se cae con

        22P02 invalid input syntax for type uuid: ""

    Medido en los logs del deploy el 06/10/2026, cargando un replay. Y es la misma linea que explica lo
    que se habia medido el 05/10: la tabla en CERO filas aunque la app transmite todos los dias. El
    asiento se hacia, la base lo rechazaba, y el catch de mas abajo se lo tragaba en silencio -que es
    justo lo que ese catch tiene que hacer, pero por eso nadie lo vio-.
  */
  return {
    tournament_id: entrada.torneoId || null,
    match_id: entrada.amistosoId ? null : entrada.partidoId,
    friendly_match_id: entrada.amistosoId || null,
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

  /* La clave con la que se busca el evento abierto: un partido de torneo se ata por `match_id`, un
     amistoso por `friendly_match_id`. Buscar siempre en `match_id` dejaria a los amistosos creando una
     fila nueva en cada reconexion. */
  const columna = entrada.amistosoId ? "friendly_match_id" : "match_id";

  try {
    const { data: abiertos } = await cliente
      .from("live_stream_events")
      .select("id")
      .eq(columna, entrada.partidoId)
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
  { partidoId, amistosoId, ahora = new Date().toISOString() }: { partidoId: string; amistosoId?: string; ahora?: string }
): Promise<boolean> {
  const columna = amistosoId ? "friendly_match_id" : "match_id";
  try {
    const { data, error } = await cliente
      .from("live_stream_events")
      .update(cambiosDeCierre(ahora))
      .eq(columna, partidoId)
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

/** El replay se guarda como link externo: el video vive en YouTube o en Kick, no en Fulbito. */
export const MODO_DEL_REPLAY: LiveStreamMode = "external_link";

/** Y queda TERMINADO de una: es un vivo que ya se jugo, no uno por empezar. */
export const ESTADO_DEL_REPLAY = "complete" as const;

export type DatosDelReplay = {
  provider: LiveStreamProvider;
  /** El enlace tal como quedo normalizado: es el que se abre para ver el partido. */
  watchUrl: string;
  /** El reproductor embebible, cuando el proveedor lo da (hoy solo YouTube). */
  embedUrl: string | null;
};

export type EntradaDelReplay = {
  partidoId: string;
  torneoId: string;
  /** Cuando el partido es un amistoso (no tiene torneo). */
  amistosoId?: string;
  usuarioId: string;
  titulo: string;
  info: DatosDelReplay;
  ahora?: string;
};

/**
 * LO QUE SE ESCRIBE AL CARGAR UN REPLAY, sin las columnas que dicen DE QUE PARTIDO es.
 *
 * POR QUE ESTA SEPARADO DE LA FILA. Las columnas de identidad -`tournament_id`, `match_id`,
 * `friendly_match_id`, `created_by_user_id`- se escriben SOLO al crear la fila. Al completar una fila
 * que ya existia no se tocan: si se tocaran, subir el replay de un partido podria mudarlo de torneo o
 * de amistoso, y el partido que se ve en el menu dejaria de ser el que se transmitio.
 */
export function camposDelReplay(info: DatosDelReplay, ahora: string) {
  return {
    mode: MODO_DEL_REPLAY,
    stream_type: TIPO_DEL_VIVO,
    stream_provider: info.provider,
    watch_url: info.watchUrl,
    embed_url: info.embedUrl,
    youtube_watch_url: info.provider === "youtube" ? info.watchUrl : null,
    youtube_embed_url: info.provider === "youtube" ? info.embedUrl : null,
    lifecycle_status: ESTADO_DEL_REPLAY,
    actual_ended_at: ahora,
    updated_at: ahora
  };
}

/**
 * La fila COMPLETA del replay, para cuando hay que crearla.
 *
 * Devuelve `null` cuando no hay ni torneo ni amistoso: ahi no hay a que atar el replay, y devolver la
 * fila igual seria pedir un rechazo seguro (el mismo criterio que `filaDelEvento`).
 */
export function filaDelReplay(entrada: EntradaDelReplay) {
  if (!entrada.torneoId && !entrada.amistosoId) return null;
  const ahora = entrada.ahora ?? new Date().toISOString();
  return {
    tournament_id: entrada.torneoId || null,
    match_id: entrada.amistosoId ? null : entrada.partidoId,
    // `|| null` y no `?? null`: un partido de torneo llega con `amistosoId` en cadena vacia, y la base
    // rechaza `""` en una columna uuid con 22P02. Ver el comentario largo en `filaDelEvento`.
    friendly_match_id: entrada.amistosoId || null,
    created_by_user_id: entrada.usuarioId,
    title: entrada.titulo,
    ...camposDelReplay(entrada.info, ahora)
  };
}

/**
 * GUARDAR EL REPLAY: completa la transmision de ese partido, o la crea si nunca quedo asentada.
 *
 * EL PROBLEMA QUE CIERRA. Medido el 06/10/2026: `live_stream_events` estaba en CERO filas, y el
 * organizador no tenia ninguna forma de cargar el video de un partido que YA se jugo. El panel del
 * replay decia "El organizador carga el video cuando queda listo" y el formulario se cortaba en
 * `if (!event) return`: sin fila previa, no habia donde pegar el enlace. Es decir: el texto prometia
 * algo que la pantalla no dejaba hacer.
 *
 * POR QUE NO SE CREA SIEMPRE UNA FILA NUEVA. La aplicacion tiene una regla escrita -"un vivo por
 * partido"-, y el menu elige QUE fila mostrar por estado: una fila `live` le gana a una `complete`
 * (`getLiveEventForMatch`). Si el replay se creara aparte, quedarian dos filas para el mismo partido,
 * la vieja se seguiria mostrando, y el replay no apareceria nunca. Por eso, si el partido ya tiene
 * fila, se la completa; y si no tiene ninguna, se la crea.
 *
 * VA CON LA CLAVE DE SERVICIO, por la misma razon que el resto de este archivo: el permiso ya se midio
 * en la ruta (`canCreateLiveStream`) y esto es el asiento, no la puerta. Si falla, queda en los logs.
 */
export async function guardarReplay(
  cliente: ClienteDeEventos,
  entrada: EntradaDelReplay
): Promise<{ id: string; creada: boolean } | null> {
  const ahora = entrada.ahora ?? new Date().toISOString();
  const fila = filaDelReplay(entrada);
  if (!fila) return null;

  const columna = entrada.amistosoId ? "friendly_match_id" : "match_id";
  try {
    const { data: filas } = await cliente
      .from("live_stream_events")
      .select("id")
      .eq(columna, entrada.partidoId)
      .order("created_at", { ascending: false })
      .limit(1);
    const existente = Array.isArray(filas) ? filas[0] : null;

    if (existente?.id) {
      const { error } = await cliente
        .from("live_stream_events")
        .update(camposDelReplay(entrada.info, ahora))
        .eq("id", existente.id);
      if (error) throw error;
      return { id: String(existente.id), creada: false };
    }

    const { data, error } = await cliente.from("live_stream_events").insert(fila).select("id").single();
    if (error) throw error;
    const id = (data as { id?: string } | null)?.id;
    return id ? { id: String(id), creada: true } : null;
  } catch (error) {
    console.error(
      "Fulbito Live: no se pudo guardar el replay",
      entrada.partidoId,
      error instanceof Error ? error.message : error
    );
    return null;
  }
}
