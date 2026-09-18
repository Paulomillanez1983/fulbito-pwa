import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLiveEventProvider, getLiveEventWatchUrl, streamProviderLabel } from "@/lib/streaming";
import type { ArenaMatch, ArenaTeam, ArenaTournament, LiveReplayClip, LiveStreamEvent } from "@/lib/types";
import { formatReplayTime } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fulbito Overlay OBS",
  robots: {
    index: false,
    follow: false
  }
};

type ObsPageProps = {
  params: Promise<{ matchId: string }>;
};

const eventRank: Record<LiveStreamEvent["lifecycle_status"], number> = {
  live: 0,
  testing: 1,
  ready: 2,
  scheduled: 3,
  complete: 4,
  cancelled: 8,
  failed: 9
};

function teamShortName(team?: ArenaTeam | null, fallback = "FUL") {
  return team?.short_name || team?.name || fallback;
}

function scoreLabel(match: ArenaMatch) {
  const home = match.home_score ?? 0;
  const away = match.away_score ?? 0;
  return match.status === "final" || match.home_score !== null || match.away_score !== null ? `${home} - ${away}` : "VS";
}

function statusLabel(event?: LiveStreamEvent | null, match?: ArenaMatch | null) {
  if (event?.lifecycle_status === "live" || event?.lifecycle_status === "testing") return "EN VIVO";
  if (event?.lifecycle_status === "complete") return "REPLAY";
  if (event?.lifecycle_status === "scheduled" || event?.lifecycle_status === "ready") return "PROGRAMADO";
  if (match?.status === "final") return "FINAL";
  return "PARTIDO";
}

function formatObsDate(value?: string | null) {
  if (!value) return "Fecha a confirmar";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Fecha a confirmar";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export default async function ObsOverlayPage({ params }: ObsPageProps) {
  const { matchId } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return (
      <main className="obs-overlay-page">
        <section className="obs-scorebug obs-scorebug--empty">Supabase no configurado</section>
      </main>
    );
  }

  const { data: matchRow } = await supabase.from("matches").select("*").eq("id", matchId).maybeSingle();
  const match = matchRow as ArenaMatch | null;
  if (!match) {
    return (
      <main className="obs-overlay-page">
        <section className="obs-scorebug obs-scorebug--empty">Partido no encontrado</section>
      </main>
    );
  }

  const teamIds = [match.home_team_id, match.away_team_id].filter(Boolean) as string[];
  const [{ data: teamRows }, { data: tournamentRow }, { data: eventRows }] = await Promise.all([
    teamIds.length ? supabase.from("teams").select("*").in("id", teamIds) : Promise.resolve({ data: [] }),
    supabase.from("tournaments").select("*").eq("id", match.tournament_id).maybeSingle(),
    supabase.from("live_stream_events").select("*").eq("match_id", matchId).order("created_at", { ascending: false }).limit(12)
  ]);

  const teams = (teamRows ?? []) as ArenaTeam[];
  const tournament = tournamentRow as ArenaTournament | null;
  const events = (eventRows ?? []) as LiveStreamEvent[];
  const event = events.sort((a, b) => (eventRank[a.lifecycle_status] ?? 9) - (eventRank[b.lifecycle_status] ?? 9) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;
  const { data: clipRows } = event
    ? await supabase.from("live_replay_clips").select("*").eq("live_stream_event_id", event.id).order("sort_order", { ascending: true }).order("starts_at_seconds", { ascending: true }).limit(3)
    : { data: [] };
  const clips = (clipRows ?? []) as LiveReplayClip[];
  const homeTeam = teams.find((team) => team.id === match.home_team_id) ?? null;
  const awayTeam = teams.find((team) => team.id === match.away_team_id) ?? null;
  const provider = getLiveEventProvider(event);
  const providerLabel = event ? streamProviderLabel(provider) : "Fulbito Live";
  const watchUrl = getLiveEventWatchUrl(event);
  const status = statusLabel(event, match);
  const isLive = status === "EN VIVO";
  const showReplayCue = Boolean(event?.lifecycle_status === "complete" && watchUrl);

  return (
    <main className="obs-overlay-page" aria-label="Overlay OBS Fulbito">
      <div className="obs-broadcast-watermark">
        <img src="/assets/fulbito-live-channel-logo.jpg" alt="" />
        <span>FULBITO LIVE</span>
      </div>

      <section className={`obs-scorebug ${isLive ? "is-live" : ""}`}>
        <div className="obs-scorebug__brand">
          <img className="obs-brand-ball" src="/assets/fulbito-2026-official-ball.webp" alt="" />
          <img className="obs-brand-mark" src="/assets/fulbito-live-channel-logo.jpg" alt="" />
          <span>FULBITO</span>
          <small>{providerLabel.toUpperCase()}</small>
        </div>
        <div className="obs-scorebug__teams">
          <strong>{teamShortName(homeTeam, "LOC")}</strong>
          <b>{scoreLabel(match)}</b>
          <strong>{teamShortName(awayTeam, "VIS")}</strong>
        </div>
        <div className="obs-scorebug__meta">
          <span>
            {isLive ? <i aria-hidden="true" /> : null}
            {status}
          </span>
          <small>{match.round_name || tournament?.name || formatObsDate(match.scheduled_at)}</small>
        </div>
      </section>

      <section className="obs-lower-third">
        <img className="obs-lower-third__ball" src="/assets/fulbito-2026-official-ball.webp" alt="" />
        <div>
          <span>{providerLabel} / {formatObsDate(match.scheduled_at)}</span>
          <strong>{match.round_name || "Partido barrial"}</strong>
        </div>
        {event?.sponsor_name ? <b>Auspicia {event.sponsor_name}</b> : <b>Fulbito Replays</b>}
      </section>

      <section className="obs-provider-badge">
        <span>{isLive ? "DIRECTO" : status}</span>
        <strong>{providerLabel}</strong>
      </section>

      {showReplayCue ? (
        <section className="obs-replay-cue">
          <span>Replay disponible</span>
          <strong>{clips[0] ? `${formatReplayTime(clips[0].starts_at_seconds)} ${clips[0].label}` : "Ver en Fulbito"}</strong>
        </section>
      ) : null}
    </main>
  );
}
