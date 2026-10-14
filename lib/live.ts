import type { SupabaseClient } from "@supabase/supabase-js";
import type { LiveStreamChannel, LiveStreamEvent, LiveStreamMode, LiveStreamPermission, LiveStreamType } from "@/lib/types";
import { streamInfoFromWatchUrl } from "@/lib/streaming";

type CanCreateLiveStreamArgs = {
  supabase: SupabaseClient;
  userId: string;
  // Un amistoso no pertenece a ningun torneo: se reconoce por no traer torneo.
  // El torneo y el partido van vacios o ausentes solo en ese caso.
  tournamentId?: string | null;
  matchId?: string | null;
  mode: LiveStreamMode;
  streamType?: LiveStreamType;
  scheduledStartAt?: string | null;
};

export type LiveStreamEligibility = {
  allowed: boolean;
  reason: string;
  limits: {
    maxStreamsPerDay: number;
    maxStreamsPerWeek: number;
    usedToday: number;
    usedThisWeek: number;
  } | null;
  availableChannels: LiveStreamChannel[];
  permission: LiveStreamPermission | null;
};

function startOfUtcDay(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfUtcWeek(date = new Date()) {
  const day = startOfUtcDay(date);
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() - weekday + 1);
  return day;
}

function isOfficialMode(mode: LiveStreamMode) {
  return mode === "official_auto" || mode === "official_manual";
}

export function normalizeLiveWatchUrl(input: string) {
  const value = input.trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function youtubeEmbedFromWatchUrl(url: string) {
  return streamInfoFromWatchUrl(url, "youtube")?.embedUrl ?? null;
}

export function liveStreamInfoFromWatchUrl(url: string, provider?: string | null) {
  return streamInfoFromWatchUrl(url, provider);
}

export async function canCreateLiveStream({
  supabase,
  userId,
  tournamentId,
  matchId,
  mode,
  streamType = "match",
  scheduledStartAt
}: CanCreateLiveStreamArgs): Promise<LiveStreamEligibility> {
  const emptyLimits = { maxStreamsPerDay: 0, maxStreamsPerWeek: 0, usedToday: 0, usedThisWeek: 0 };

  const { data: flag } = await supabase
    .from("app_feature_flags")
    .select("enabled")
    .eq("key", "FULBITO_LIVE_ENABLED")
    .maybeSingle();
  if (!flag?.enabled) {
    return { allowed: false, reason: "Fulbito Live no esta activo en este momento.", limits: emptyLimits, availableChannels: [], permission: null };
  }

  const friendlyTournamentId = String(tournamentId ?? "").trim();
  const friendlyMatchId = String(matchId ?? "").trim();
  // Sin torneo no hay torneo: eso es un amistoso. El camino de torneo sigue igual que siempre.
  const isFriendlyMatch = friendlyTournamentId.length === 0;

  const [{ data: block }, { data: roles }] = await Promise.all([
    supabase.from("user_blocks").select("id").eq("blocked_user_id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId)
  ]);
  const isAdmin = Boolean((roles ?? []).some((item: { role: string }) => item.role === "admin"));

  if (block) {
    return { allowed: false, reason: "Tu cuenta esta sancionada para crear transmisiones.", limits: emptyLimits, availableChannels: [], permission: null };
  }

  // Permiso que gobierna el resto de la funcion. Con torneo sale de `live_stream_permissions`;
  // en un amistoso no hay fila y se arma aca abajo.
  let activePermission: LiveStreamPermission;
  // Horario del partido del torneo, cuando existe. Un amistoso solo puede traer `scheduledStartAt`.
  let tournamentMatchStartAt: string | null = null;

  if (isFriendlyMatch) {
    /**
     * AMISTOSO: transmite por el canal oficial de Fulbito TV sin pedir permiso previo a nadie.
     *
     * Un amistoso no cuelga de un torneo, asi que nunca tendria una fila en
     * `live_stream_permissions` y quedaba afuera del canal oficial. La decision se arma en el
     * codigo: canal oficial habilitado, link externo habilitado y cupo propio.
     *
     * El cupo real es 1 por dia (un amistoso suelto se transmite una vez y listo). El tope
     * semanal se deja en 3 para que un mismo usuario no monopolice el canal oficial de Fulbito
     * TV todos los dias; quien necesite mas volumen tiene que pasar por el canal de su torneo.
     */
    if (mode === "official_manual") {
      return { allowed: false, reason: "El modo oficial manual lo controla Fulbito desde admin.", limits: emptyLimits, availableChannels: [], permission: null };
    }
    activePermission = {
      // No es una fila de la tabla: el id lo marca porque la decision se armo en el codigo.
      id: `amistoso:${userId}`,
      user_id: userId,
      tournament_id: null,
      can_use_external_link: true,
      can_use_official_auto: true,
      // Un dia de futbol amateur tiene mas de un partido: con 1 por dia, el organizador que
      // transmite dos amistosos seguidos se queda afuera del segundo. El tope existe para frenar
      // el abuso, no para frenar un dia normal de cancha.
      max_streams_per_day: 4,
      max_streams_per_week: 10,
      allowed_stream_types: ["match", "final", "draw", "training", "press", "other"],
      // Sin lista de canales: le sirve cualquier canal oficial activo.
      allowed_channel_ids: [],
      status: "active",
      enabled_by_user_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
  } else {
    /*
     * EL PARTIDO SE PIDE SOLO SI VINO UN ID.
     *
     * Un sorteo no cuelga de un partido: manda el id vacio. Y para Postgres `.eq("id", "")` no es
     * "sin fila": contesta `invalid input syntax for type uuid: ""`, asi que cada salida al aire del
     * sorteo dejaba un 400 en los logs de la API por una consulta que nunca podia traer nada.
     *
     * El resto del camino no cambia: sin partido, `match` queda en null y la pregunta de pertenencia
     * se saltea mas abajo, que es justamente lo que deja al sorteo transmitirse.
     */
    const { data: tournament } = await supabase
      .from("tournaments")
      .select("id,organizer_id,status,name,venue_id")
      .eq("id", friendlyTournamentId)
      .maybeSingle();
    const { data: match } = friendlyMatchId
      ? await supabase
          .from("matches")
          .select("id,tournament_id,scheduled_at,round_name")
          .eq("id", friendlyMatchId)
          .maybeSingle()
      : { data: null };
    if (!tournament) {
      return { allowed: false, reason: "No se encontro el torneo.", limits: emptyLimits, availableChannels: [], permission: null };
    }
    let venueOwner = false;
    if (tournament.venue_id) {
      const { data: venue } = await supabase.from("venues").select("owner_id").eq("id", tournament.venue_id).maybeSingle();
      venueOwner = venue?.owner_id === userId;
    }
    if (tournament.organizer_id !== userId && !venueOwner && !isAdmin) {
      return { allowed: false, reason: "Necesitas ser creador o admin del torneo.", limits: emptyLimits, availableChannels: [], permission: null };
    }
    /*
     * EL MENSAJE DECIA OTRA COSA.
     *
     * Aca no se habla del permiso -eso esta mas abajo-: se habla del ESTADO del torneo. Decirle "no
     * tiene Fulbito Live habilitado" a alguien con el torneo en borrador o ya archivado mandaba a
     * buscar una habilitacion que no era el problema. Ahora dice lo que pasa.
     */
    if (!["registration", "active"].includes(tournament.status)) {
      return { allowed: false, reason: "Tu torneo no esta activo: un torneo en borrador o archivado no sale al aire.", limits: emptyLimits, availableChannels: [], permission: null };
    }
    /**
     * UN SORTEO NO CUELGA DE UN PARTIDO.
     *
     * El sorteo pertenece al torneo, no a un encuentro. Pedirle un partido lo dejaba sin poder
     * transmitirse NUNCA: siempre caia en "Este partido no pertenece a tu torneo" (se vio en el
     * telefono, porque el sorteo pasa el id del partido vacio).
     *
     * La pertenencia del torneo ya se valido arriba -creador, dueno de la cancha o admin-, asi que
     * para el sorteo esa pregunta ya esta contestada. Lo que NO se toca, porque es lo que de verdad
     * cuida el canal: el estado del torneo, la fila de permiso activa, el tipo habilitado, el modo y
     * los cupos. O sea: el sorteo se transmite si el torneo tiene permiso, igual que un partido.
     */
    const esSorteo = streamType === "draw";
    if (!esSorteo && (!match || match.tournament_id !== friendlyTournamentId)) {
      return { allowed: false, reason: "Este partido no pertenece a tu torneo.", limits: emptyLimits, availableChannels: [], permission: null };
    }

    const { data: permission } = await supabase
      .from("live_stream_permissions")
      .select("*")
      .eq("user_id", userId)
      .eq("tournament_id", friendlyTournamentId)
      .eq("status", "active")
      .maybeSingle();

    /**
     * DECISION (27/09/2026): EL SORTEO QUEDA HABILITADO SIN LA FILA DE PERMISO.
     *
     * Se pidio determinar si convenia dejarlo habilitado. Decidido: si, y por cuatro razones.
     *
     * 1. EL CANAL YA ESTA ABIERTO POR EL AMISTOSO, y el permiso que se arma ahi arriba, en el
     *    codigo, ya incluye "draw" entre los tipos permitidos. Mantener cerrada la puerta del torneo
     *    no cuida nada que no este ya abierto: solo frena al organizador legitimo, que es
     *    justamente el que pasa el id de su torneo.
     * 2. EL SORTEO ES LA PUERTA DE ENTRADA, NO EL PRODUCTO. Lo que trae gente -y lo que la
     *    investigacion de marketing marca como el unico eje con evidencia de concentracion de
     *    atencion- es el sorteo en vivo. Pedir el permiso pago antes del primer vivo mata el
     *    arranque: sin transmision no hay clip, sin clip no hay difusion, sin difusion no hay
     *    instalaciones, y sin audiencia nadie paga. El amistoso ya es la muestra gratis del jugador;
     *    el sorteo es la muestra gratis del organizador.
     * 3. LO QUE FRENA EL ABUSO ES EL CUPO, NO LA FILA. Los topes de 4 por dia y 10 por semana se
     *    cuentan sobre `live_stream_events` reales y se aplican mas abajo, igual para todos. Una fila
     *    de permiso no agrega ninguna proteccion que el cupo no de.
     * 4. PAGAR SIGUE DANDO MAS. Si el torneo tiene su fila, manda la suya -mas cupo, tipos y modo
     *    oficial automatico-. El sorteo gratis no le quita nada a quien paga: le da a quien todavia
     *    no paga el motivo para hacerlo.
     *
     * LO QUE NO SE TOCA: el interruptor general de Fulbito Live, la sancion de cuenta, ser creador
     * del torneo o dueno de la cancha o admin, el estado del torneo, el tipo habilitado, el modo y
     * el cupo. Desde el 07/10/2026 esto tambien vale para el PARTIDO de torneo: ver la nota de abajo.
     */
    /*
     * DECISION (07/10/2026): EL ORGANIZADOR LEGITIMO TRANSMITE SIN LA FILA DE PERMISO.
     *
     * Es la MISMA decision que se tomo el 27/09 para el sorteo, extendida al partido de torneo. Los
     * cuatro motivos valen igual, y el dueno lo pidio con estas palabras: "cualquier persona puede
     * crear un torneo y puede transmitirlo mediante nuestros canales".
     *
     * 1. EL CANAL YA ESTA ABIERTO POR EL AMISTOSO. El permiso que se arma mas arriba, en el codigo,
     *    ya incluye todos los tipos de transmision. Mantener cerrada la puerta del torneo no cuida
     *    nada que no este ya abierto: solo frena al organizador legitimo, que es justamente el que
     *    pasa el id de su propio torneo -arriba se valido que es creador, dueno de la cancha o admin-.
     * 2. LA TRANSMISION ES LA PUERTA DE ENTRADA, NO EL PRODUCTO. Pedir una fila creada a mano por un
     *    admin antes del primer vivo mata el arranque: sin transmision no hay clip, sin clip no hay
     *    difusion, sin difusion no hay instalaciones, y sin audiencia nadie paga. Y el torneo es lo
     *    que un organizador viene a hacer: si no puede transmitirlo, no lo usa.
     * 3. LO QUE FRENA EL ABUSO ES EL CUPO, NO LA FILA. Los topes de 4 por dia y 10 por semana se
     *    cuentan sobre `live_stream_events` reales y se aplican mas abajo, igual para todos. Una fila
     *    de permiso no agrega ninguna proteccion que el cupo no de.
     * 4. PAGAR SIGUE DANDO MAS. Si el torneo tiene su fila, la fila puede dar mas cupo, mas tipos y modo
     *    oficial. Lo que se destraba no le quita nada a quien paga. (Actualizado el 14/10/2026: antes la
     *    fila mandaba sola y por eso podia dar MENOS que un amistoso; hoy es un piso. Ver la nota de
     *    abajo, donde se arma `permisoEfectivo`.)
     *
     * LO QUE NO SE TOCA: el interruptor general de Fulbito Live, la sancion de cuenta, ser creador del
     * torneo o dueno de la cancha o admin, el estado del torneo, y el cupo del dia y de la semana. Un
     * desconocido NO puede transmitir el torneo de otro. (El tipo de transmision habilitado y el cupo
     * salieron de esta lista el 14/10/2026: ya no pueden quedar por debajo del piso del amistoso.)
     */
    const permisoDelOrganizador: LiveStreamPermission = {
      // No es una fila de la tabla: el id lo delata, porque la decision se armo en el codigo.
      id: `organizador:${userId}:${friendlyTournamentId}`,
      user_id: userId,
      tournament_id: friendlyTournamentId,
      can_use_external_link: true,
      can_use_official_auto: true,
      // Los MISMOS topes que el amistoso, a proposito: son los que frenan el abuso del canal oficial,
      // y no tiene sentido que un torneo tenga mas margen que un amistoso.
      max_streams_per_day: 4,
      max_streams_per_week: 10,
      allowed_stream_types: ["match", "final", "draw", "training", "press", "other"],
      allowed_channel_ids: [],
      status: "active",
      enabled_by_user_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    /*
     * DECISION (14/10/2026): LA FILA DEL TORNEO ES UN PISO, NO UN TECHO.
     *
     * El dueno lo pidio con estas palabras: "el funcionamiento que tiene en Amistoso tiene que
     * funcionar para todo: torneo, liga, todo. Todos los partidos que se generen en la aplicacion
     * tienen que funcionar de la misma forma que funciona en Amistoso".
     *
     * POR QUE HIZO FALTA: antes esto era `permission ?? permisoDelOrganizador`, asi que cuando existia
     * la fila mandaba sola y podia dejar al torneo PEOR que un amistoso. Medido en produccion el
     * 14/10/2026: hay una fila (creada el 30/09) con `allowed_stream_types = ["match","final","draw"]`
     * y `max_streams_per_day = 3`, contra los del amistoso, que son los seis tipos y 4 por dia. La
     * consecuencia concreta: la CUARTA transmision del dia andaba en un amistoso y fallaba en ese
     * torneo, y `training`, `press` y `other` estaban bloqueados ahi.
     *
     * Lo que sigue valiendo es el punto 4 del comentario de arriba: pagar da mas. La fila puede seguir
     * dando mas cupo, mas tipos y modo oficial. Lo unico que ya no puede es dar MENOS que el amistoso.
     *
     * `allowed_channel_ids` NO se toca a proposito: una lista vacia significa "sin restriccion" y el
     * codigo de mas abajo solo aplica el filtro si hay ids, asi que dejar la que venga no bloquea
     * ninguna transmision: a lo sumo ofrece menos canales para elegir.
     */
    const permisoEfectivo: LiveStreamPermission = permission
      ? {
          ...permission,
          allowed_stream_types: [
            ...new Set([...permisoDelOrganizador.allowed_stream_types, ...permission.allowed_stream_types])
          ],
          can_use_external_link: Boolean(permisoDelOrganizador.can_use_external_link) || Boolean(permission.can_use_external_link),
          can_use_official_auto: Boolean(permisoDelOrganizador.can_use_official_auto) || Boolean(permission.can_use_official_auto),
          max_streams_per_day: Math.max(permisoDelOrganizador.max_streams_per_day, permission.max_streams_per_day),
          max_streams_per_week: Math.max(permisoDelOrganizador.max_streams_per_week, permission.max_streams_per_week)
        }
      : permisoDelOrganizador;

    const typedPermission = permisoEfectivo as LiveStreamPermission;
    if (!typedPermission.allowed_stream_types.includes(streamType)) {
      return { allowed: false, reason: "Este tipo de transmision no esta habilitado para tu torneo.", limits: emptyLimits, availableChannels: [], permission: typedPermission };
    }
    if (mode === "external_link" && !typedPermission.can_use_external_link) {
      return { allowed: false, reason: "Tu torneo no permite links externos.", limits: emptyLimits, availableChannels: [], permission: typedPermission };
    }
    if (mode === "official_auto" && !typedPermission.can_use_official_auto) {
      return { allowed: false, reason: "Tu torneo no tiene Fulbito Live oficial automatico habilitado.", limits: emptyLimits, availableChannels: [], permission: typedPermission };
    }
    if (mode === "official_manual") {
      return { allowed: false, reason: "El modo oficial manual lo controla Fulbito desde admin.", limits: emptyLimits, availableChannels: [], permission: typedPermission };
    }

    // Con el sorteo no hay partido, asi que el horario sale de lo que mande el que transmite.
    tournamentMatchStartAt = match?.scheduled_at ?? null;
    activePermission = typedPermission;
  }

  const now = new Date();
  const [{ count: usedToday }, { count: usedThisWeek }] = await Promise.all([
    supabase
      .from("live_stream_events")
      .select("id", { count: "exact", head: true })
      .eq("created_by_user_id", userId)
      .gte("created_at", startOfUtcDay(now).toISOString())
      .not("lifecycle_status", "in", "(cancelled,failed)"),
    supabase
      .from("live_stream_events")
      .select("id", { count: "exact", head: true })
      .eq("created_by_user_id", userId)
      .gte("created_at", startOfUtcWeek(now).toISOString())
      .not("lifecycle_status", "in", "(cancelled,failed)")
  ]);

  const limits = {
    maxStreamsPerDay: activePermission.max_streams_per_day,
    maxStreamsPerWeek: activePermission.max_streams_per_week,
    usedToday: usedToday ?? 0,
    usedThisWeek: usedThisWeek ?? 0
  };

  if (limits.usedToday >= limits.maxStreamsPerDay || limits.usedThisWeek >= limits.maxStreamsPerWeek) {
    return { allowed: false, reason: "Superaste tu cupo de transmisiones.", limits, availableChannels: [], permission: activePermission };
  }

  let availableChannels: LiveStreamChannel[] = [];
  if (isOfficialMode(mode)) {
    let channelQuery = supabase
      .from("live_stream_channels")
      .select("*")
      .eq("status", "active")
      .eq("is_official", true)
      .eq("supports_auto_mock", true);

    if (activePermission.allowed_channel_ids.length) {
      channelQuery = channelQuery.in("id", activePermission.allowed_channel_ids);
    }

    const { data: channels } = await channelQuery.order("created_at", { ascending: true });
    const requestedStart = scheduledStartAt ? new Date(scheduledStartAt) : tournamentMatchStartAt ? new Date(tournamentMatchStartAt) : null;
    const busyChannelIds = new Set<string>();

    if (requestedStart && channels?.length) {
      const start = new Date(requestedStart.getTime() - 2 * 60 * 60 * 1000).toISOString();
      const end = new Date(requestedStart.getTime() + 3 * 60 * 60 * 1000).toISOString();
      /*
       * QUIEN ESTA OCUPANDO EL CANAL, SIN CONTARSE A SI MISMO.
       *
       * EL PROBLEMA QUE ESTO ARREGLA ("NO HAY CANAL DISPONIBLE").
       *
       * Esta consulta mira los vivos abiertos en la ventana del partido (de 2 horas antes a 3 horas
       * despues) y marca sus canales como ocupados. El problema: contaba TAMBIEN el vivo del propio
       * partido. Entonces un partido que alguna vez tuvo su vivo oficial creado -aunque el video nunca
       * haya llegado, aunque ya nadie lo use- se ocupaba el canal a si mismo y no podia transmitir:
       *
       *     "No hay canal disponible en este horario."
       *
       * Y quedaba encerrado: para transmitir necesitaba el canal libre, y el canal lo ocupaba su propio
       * vivo viejo, que solo se cierra transmitiendo. Con la pantalla del telefono -que es la que ahora
       * reenvia al canal- ese vivo viejo ni se usa.
       *
       * Un vivo del MISMO partido no es otra transmision: es este partido. Se saltea.
       */
      const { data: busyEvents } = await supabase
        .from("live_stream_events")
        .select("channel_id,friendly_match_id,match_id")
        .not("channel_id", "is", null)
        .not("lifecycle_status", "in", "(complete,cancelled,failed)")
        .gte("scheduled_start_at", start)
        .lte("scheduled_start_at", end);
      (busyEvents ?? []).forEach((event: Pick<LiveStreamEvent, "channel_id" | "friendly_match_id" | "match_id">) => {
        const esEsteMismoPartido = event.friendly_match_id === friendlyMatchId || event.match_id === friendlyMatchId;
        if (esEsteMismoPartido) return;
        if (event.channel_id) busyChannelIds.add(event.channel_id);
      });
    }

    availableChannels = ((channels ?? []) as LiveStreamChannel[]).filter((channel) => !busyChannelIds.has(channel.id));
    if (!availableChannels.length) {
      return { allowed: false, reason: "No hay canal disponible en este horario.", limits, availableChannels: [], permission: activePermission };
    }
  }

  return { allowed: true, reason: "Fulbito Live disponible.", limits, availableChannels, permission: activePermission };
}
