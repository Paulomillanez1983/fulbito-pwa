import { NextResponse, type NextRequest } from "next/server";
import { canCreateLiveStream, liveStreamInfoFromWatchUrl, normalizeLiveWatchUrl } from "@/lib/live";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildOfficialChannelWatchUrl, isLiveStreamProvider, streamProviderLabel } from "@/lib/streaming";
import { decideStreamSafety, type StreamSafetyInput } from "@/lib/stream-safety";
import type { LiveStreamEvent, LiveStreamMode, LiveStreamProvider, LiveStreamType, LiveStreamVisibility } from "@/lib/types";

type LiveCreateBody = {
  tournamentId?: string;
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
  const matchId = String(body.matchId || "").trim();
  const mode = validModes.includes(body.mode as LiveStreamMode) ? body.mode as LiveStreamMode : "external_link";
  const streamType = validStreamTypes.includes(body.streamType as LiveStreamType) ? body.streamType as LiveStreamType : "match";
  const requestedProvider: LiveStreamProvider = isLiveStreamProvider(body.streamProvider) ? body.streamProvider : "youtube";
  const visibility = validVisibilities.includes(body.visibility as LiveStreamVisibility) ? body.visibility as LiveStreamVisibility : "public";
  const scheduledStartAt = futureOrNow(body.scheduledStartAt);
  const safety = decideStreamSafety(body.minorSafety, visibility);

  if (!tournamentId) return NextResponse.json({ error: "Falta el torneo." }, { status: 400 });
  if (!matchId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });
  if (mode === "official_manual") return NextResponse.json({ error: "El modo oficial manual lo controla Fulbito desde admin." }, { status: 403 });
  if (!safety.allowed) return NextResponse.json({ error: safety.error, safety: safety.values }, { status: 400 });

  await supabase.from("profiles").upsert({
    id: auth.user.id,
    display_name: auth.user.user_metadata?.full_name ?? auth.user.user_metadata?.name ?? auth.user.email?.split("@")[0] ?? "Usuario Fulbito",
    avatar_url: auth.user.user_metadata?.avatar_url ?? null
  });

  const { data: existing } = await supabase
    .from("live_stream_events")
    .select("*")
    .eq("match_id", matchId)
    .eq("created_by_user_id", auth.user.id)
    .not("lifecycle_status", "in", "(complete,cancelled,failed)")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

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

  const channel = mode === "official_auto" ? eligibility.availableChannels[0] : null;
  const officialProvider = isLiveStreamProvider(channel?.provider) ? channel.provider : "youtube";
  const watchUrl = mode === "official_auto" ? buildOfficialChannelWatchUrl(officialProvider, channel?.channel_url) : streamInfo?.watchUrl ?? "";
  const streamProvider = mode === "official_auto" ? officialProvider : streamInfo?.provider ?? requestedProvider;
  const embedUrl = mode === "official_auto" ? liveStreamInfoFromWatchUrl(watchUrl, streamProvider)?.embedUrl ?? null : streamInfo?.embedUrl ?? null;
  const title = String(body.title || "").trim() || "Fulbito Live";
  const description = String(body.description || "").trim() || null;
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
      tournament_id: tournamentId,
      match_id: matchId,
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
      youtube_broadcast_id: mode === "official_auto" && streamProvider === "youtube" ? `mock-broadcast-${crypto.randomUUID()}` : null,
      youtube_stream_id: mode === "official_auto" && streamProvider === "youtube" ? `mock-stream-${crypto.randomUUID()}` : null,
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
