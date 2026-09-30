import { NextResponse, type NextRequest } from "next/server";
import { canCreateLiveStream, liveStreamInfoFromWatchUrl, normalizeLiveWatchUrl } from "@/lib/live";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { buildOfficialChannelWatchUrl, isLiveStreamProvider, streamProviderLabel } from "@/lib/streaming";
import { decideStreamSafety, type StreamSafetyInput } from "@/lib/stream-safety";
import { crearTransmision } from "@/lib/youtube-live";
import type { LiveStreamEvent, LiveStreamMode, LiveStreamProvider, LiveStreamType, LiveStreamVisibility } from "@/lib/types";

type LiveCreateBody = {
  tournamentId?: string;
  // Un amistoso no cuelga de un torneo: se identifica solo con su propio id.
  friendlyMatchId?: string;
  matchId?: string;
  mode?: LiveStreamMode;
  streamType?: LiveStreamType;
  streamProvider?: LiveStreamProvider;
  title?: string;
  description?: string;
  youtubeWatchUrl?: string;
  watchUrl?: string;
  visibility?: LiveStreamVisibility;
  scheduledStartAt?: string;
  sponsorName?: string;
  sponsorUrl?: string;
  minorSafety?: StreamSafetyInput;
};

const validModes: LiveStreamMode[] = ["external_link", "official_auto", "official_manual"];
const validStreamTypes: LiveStreamType[] = ["match", "final", "draw", "training", "press", "other"];
const validVisibilities: LiveStreamVisibility[] = ["public", "unlisted", "private"];

function futureOrNow(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para crear una transmision." }, { status: 401 });

  let body: LiveCreateBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const tournamentId = String(body.tournamentId || "").trim();
  const friendlyMatchId = String(body.friendlyMatchId || "").trim();
  const matchId = String(body.matchId || "").trim();
  // Sin torneo pero con amistoso: ese es el unico caso que no trae partido de fixture.
  const isFriendlyMatch = !tournamentId && Boolean(friendlyMatchId);
  const mode = validModes.includes(body.mode as LiveStreamMode) ? body.mode as LiveStreamMode : "external_link";
  const streamType = validStreamTypes.includes(body.streamType as LiveStreamType) ? body.streamType as LiveStreamType : "match";
  const requestedProvider: LiveStreamProvider = isLiveStreamProvider(body.streamProvider) ? body.streamProvider : "youtube";
  const visibility = validVisibilities.includes(body.visibility as LiveStreamVisibility) ? body.visibility as LiveStreamVisibility : "public";
  const scheduledStartAt = futureOrNow(body.scheduledStartAt);
  const safety = decideStreamSafety(body.minorSafety, visibility);

  // El camino de torneos sigue pidiendo torneo y partido. Un amistoso reemplaza al torneo.
  if (!tournamentId && !friendlyMatchId) return NextResponse.json({ error: "Falta el torneo." }, { status: 400 });
  if (!isFriendlyMatch && !matchId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });
  if (mode === "official_manual") return NextResponse.json({ error: "El modo oficial manual lo controla Fulbito desde admin." }, { status: 403 });
  if (!safety.allowed) return NextResponse.json({ error: safety.error, safety: safety.values }, { status: 400 });

  // El amistoso tiene que existir. Si el usuario puede transmitirlo lo decide la politica de la tabla.
  if (isFriendlyMatch) {
    const { data: friendlyMatch } = await supabase.from("friendly_matches").select("id").eq("id", friendlyMatchId).maybeSingle();
    if (!friendlyMatch) return NextResponse.json({ error: "No se encontro el amistoso." }, { status: 404 });
  }

  /**
   * EL PERFIL LO ASEGURA EL SERVIDOR, Y SI NO PUEDE, SE ENTERA.
   *
   * Con la sesion del usuario esto chocaba con RLS: volvia 403 y nadie miraba la respuesta, asi que el
   * vivo se creaba igual pero la fila de perfil no quedaba escrita y el unico rastro era un 403 suelto
   * en los logs de Supabase. Asegurar el perfil es tarea del servidor -varias politicas lo consultan-,
   * asi que se hace con la clave de servicio. Si aun asi falla, queda escrito en los logs del deploy
   * en vez de desaparecer.
   */
  const clienteDePerfil = createSupabaseServiceClient() ?? supabase;
  const { error: perfilError } = await clienteDePerfil.from("profiles").upsert({
    id: auth.user.id,
    display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Usuario Fulbito",
    avatar_url: auth.user.user_metadata?.avatar_url ?? null
  });
  if (perfilError) {
    console.error("Fulbito Live: no se pudo asegurar el perfil antes de transmitir", auth.user.id, perfilError.message);
  }

  /**
   * El vivo ya creado se busca por partido de torneo o por amistoso.
   *
   * En un amistoso alcanza con que exista uno: lo manejan los dos equipos, y dos vivos para el
   * mismo partido se pisarian en el canal oficial.
   */
  const existingBase = supabase
    .from("live_stream_events")
    .select("*")
    .not("lifecycle_status", "in", "(complete,cancelled,failed)")
    .order("created_at", { ascending: false })
    .limit(1);
  const { data: existing } = await (isFriendlyMatch
    ? existingBase.eq("friendly_match_id", friendlyMatchId)
    : existingBase.eq("match_id", matchId).eq("created_by_user_id", auth.user.id)
  ).maybeSingle();

  if (existing) {
    return NextResponse.json({
      allowed: true,
      event: existing as LiveStreamEvent,
      reason: "Este partido ya tiene una transmision activa."
    });
  }

  const eligibility = await canCreateLiveStream({
    supabase,
    userId: auth.user.id,
    tournamentId,
    matchId,
    mode,
    streamType,
    scheduledStartAt
  });

  if (!eligibility.allowed) {
    return NextResponse.json({
      allowed: false,
      reason: eligibility.reason,
      limits: eligibility.limits,
      availableChannels: eligibility.availableChannels
    }, { status: 403 });
  }

  const externalUrl = normalizeLiveWatchUrl(String(body.watchUrl || body.youtubeWatchUrl || ""));
  const streamInfo = mode === "external_link"
    ? liveStreamInfoFromWatchUrl(externalUrl, requestedProvider)
    : null;
  if (mode === "external_link" && !streamInfo) {
    return NextResponse.json({
      error: requestedProvider === "kick"
        ? "Pega un link valido de Kick, por ejemplo https://kick.com/fulbitolatam."
        : `Pega un link valido de ${streamProviderLabel(requestedProvider)}.`
    }, { status: 400 });
  }

  /**
   * EL CANAL OFICIAL TIENE QUE SER DEL PROVEEDOR QUE SE ELIGIO.
   *
   * Antes se tomaba el primero de la lista -que es el de YouTube- y el proveedor elegido no cambiaba
   * nada en el modo Canal oficial: se pedia Kick y salia YouTube igual, sin decir nada. Ahora, si no hay
   * canal del proveedor pedido, se dice antes de reservar nada y se ofrece la lista real, en vez de
   * reservar otro canal y que el que transmite se entere recien al aire.
   */
  const canalesDelProveedor = mode === "official_auto"
    ? eligibility.availableChannels.filter((canal) => canal.provider === requestedProvider)
    : [];
  if (mode === "official_auto" && !canalesDelProveedor.length) {
    return NextResponse.json({
      allowed: false,
      reason: `No hay un canal oficial de ${streamProviderLabel(requestedProvider)} disponible para este vivo.`,
      availableChannels: eligibility.availableChannels
    }, { status: 403 });
  }

  const channel = mode === "official_auto" ? canalesDelProveedor[0] : null;
  const officialProvider = isLiveStreamProvider(channel?.provider) ? channel.provider : requestedProvider;
  let watchUrl = mode === "official_auto" ? buildOfficialChannelWatchUrl(officialProvider, channel?.channel_url) : streamInfo?.watchUrl ?? "";
  const streamProvider = mode === "official_auto" ? officialProvider : streamInfo?.provider ?? requestedProvider;
  let embedUrl = mode === "official_auto" ? liveStreamInfoFromWatchUrl(watchUrl, streamProvider)?.embedUrl ?? null : streamInfo?.embedUrl ?? null;
  const title = String(body.title || "").trim() || "Fulbito Live";
  const description = String(body.description || "").trim() || null;

  /**
   * La transmision oficial se crea de verdad en el canal de Fulbito.
   *
   * Antes aca se guardaba un identificador inventado (`mock-broadcast-...`) y nadie quedaba al
   * aire: la app decia "en vivo" apuntando al canal, pero no creaba nada. Ahora se crea la
   * transmision y la publicacion queda con su direccion real.
   *
   * La clave de ingesta NO se guarda en la fila: se le entrega solo a quien tiene permiso para
   * transmitir, cuando la pide. Guardarla aca la dejaria al alcance de cualquiera que lea la
   * tabla.
   */
  let transmision: { broadcastId: string; streamId: string; urlDelVivo: string } | null = null;
  if (mode === "official_auto" && streamProvider === "youtube") {
    try {
      // La hora del partido va a la publicacion: YouTube la exige. Si ya paso, el modulo
      // programa unos minutos despues de ahora.
      transmision = await crearTransmision({
        descripcion: description ?? undefined,
        programadoPara: scheduledStartAt ?? undefined,
        titulo: title
      });
      watchUrl = transmision.urlDelVivo;
      embedUrl = liveStreamInfoFromWatchUrl(watchUrl, streamProvider)?.embedUrl ?? null;
    } catch (error) {
      // Si YouTube no acepta, no se inventa un vivo: se dice por que y listo.
      return NextResponse.json({
        error: error instanceof Error ? error.message : "No se pudo crear la transmision en el canal."
      }, { status: 502 });
    }
  }

  const now = new Date();
  const scheduled = scheduledStartAt ?? now.toISOString();
  const lifecycleStatus = mode === "external_link"
    ? "live"
    : new Date(scheduled).getTime() > now.getTime() + 5 * 60 * 1000
      ? "scheduled"
      : "ready";

  const { data: event, error: insertError } = await supabase
    .from("live_stream_events")
    .insert({
      // O torneo o amistoso: la fila guarda de donde sale el vivo.
      tournament_id: tournamentId || null,
      friendly_match_id: friendlyMatchId || null,
      match_id: matchId || null,
      created_by_user_id: auth.user.id,
      channel_id: channel?.id ?? null,
      mode,
      stream_type: streamType,
      title,
      description,
      stream_provider: streamProvider,
      watch_url: watchUrl,
      embed_url: embedUrl,
      youtube_watch_url: streamProvider === "youtube" ? watchUrl : null,
      youtube_embed_url: streamProvider === "youtube" ? embedUrl : null,
      // Los dos son los reales que devolvio YouTube, o null cuando el vivo es un link externo.
      youtube_broadcast_id: transmision?.broadcastId ?? null,
      youtube_stream_id: transmision?.streamId ?? null,
      lifecycle_status: lifecycleStatus,
      visibility: safety.visibility,
      sponsor_name: String(body.sponsorName || "").trim() || null,
      sponsor_url: normalizeLiveWatchUrl(String(body.sponsorUrl || "")) || null,
      scheduled_start_at: scheduled,
      ...safety.values,
      safety_declared_by_user_id: auth.user.id,
      safety_declared_at: now.toISOString()
    })
    .select()
    .single();

  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 400 });

  await supabase.from("live_stream_audit_logs").insert({
    actor_user_id: auth.user.id,
    live_stream_event_id: event.id,
    action: "live_event_created",
    metadata: {
      mode,
      streamType,
      provider: streamProvider,
      channelId: channel?.id ?? null,
      containsMinors: safety.values.contains_minors,
      safetyStatus: safety.values.safety_status,
      visibility: safety.visibility,
      chatPolicy: safety.values.chat_policy,
      replayPolicy: safety.values.replay_policy
    }
  });

  return NextResponse.json({
    allowed: true,
    event: event as LiveStreamEvent,
    reason: safety.notice || (mode === "official_auto" ? "Canal oficial reservado para este vivo." : "Link externo guardado como vivo.")
  });
}
