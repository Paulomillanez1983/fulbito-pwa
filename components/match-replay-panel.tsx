"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ExternalLink, LoaderCircle, Plus, RadioTower, ShieldCheck, Video } from "lucide-react";
import { ReplayPlayer } from "@/components/replay-player";
import type { ArenaMatch, LiveReplayClip, LiveStreamEvent } from "@/lib/types";
import { getLiveEventEmbedUrl, getLiveEventProvider, getLiveEventWatchUrl, streamProviderLabel } from "@/lib/streaming";
import { parseYouTubeUrl } from "@/lib/youtube";
import { fulbitoYouTubeChannelUrl as fulbitoLiveChannelUrl } from "@/lib/live-channels";

// La direccion del canal vive en lib/live-channels.ts

type MatchReplayPanelProps = {
  canManageLive: boolean;
  clips: LiveReplayClip[];
  event?: LiveStreamEvent | null;
  match: ArenaMatch;
};

function replayStatus(event?: LiveStreamEvent | null) {
  if (!event) return { label: "Sin replay", tone: "empty" };
  if (event.lifecycle_status === "live" || event.lifecycle_status === "testing") return { label: "En vivo ahora", tone: "live" };
  if (event.lifecycle_status === "scheduled" || event.lifecycle_status === "ready") return { label: "Programado", tone: "scheduled" };
  if (event.lifecycle_status === "complete") return { label: "Replay disponible", tone: "replay" };
  if (event.lifecycle_status === "cancelled" || event.lifecycle_status === "failed") return { label: "No disponible", tone: "invalid" };
  return { label: "Replay", tone: "replay" };
}

function matchReplayTitle(match: ArenaMatch) {
  return `${match.homeTeam?.short_name ?? "Local"} vs ${match.awayTeam?.short_name ?? "Visitante"}`;
}

function parseTimestampInput(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  const parts = raw.split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part) || part < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function MatchReplayPanel({ canManageLive, clips, event, match }: MatchReplayPanelProps) {
  const [localClips, setLocalClips] = useState(clips);
  const [savingClip, setSavingClip] = useState(false);
  const [clipMessage, setClipMessage] = useState("");
  /*
    CARGAR EL REPLAY A MANO (lo que pidio el dueño el 06/10/2026).
    Antes, cuando el partido no tenia ninguna transmision asentada, este panel no dejaba hacer nada: el
    texto prometia "el organizador carga el video cuando queda listo" y no habia donde pegarlo. Estos
    tres estados son ese lugar, y solo existen para quien administra el partido.
  */
  const [replayUrl, setReplayUrl] = useState("");
  const [savingReplay, setSavingReplay] = useState(false);
  const [replayMessage, setReplayMessage] = useState("");
  const router = useRouter();
  const status = replayStatus(event);
  const provider = getLiveEventProvider(event);
  const videoUrl = getLiveEventWatchUrl(event) || getLiveEventEmbedUrl(event);
  const playable = parseYouTubeUrl(videoUrl);
  const showPlayer = Boolean(event && videoUrl && !["cancelled", "failed"].includes(event.lifecycle_status));
  const obsHref = `/obs/${match.id}`;

  useEffect(() => {
    setLocalClips(clips);
  }, [clips]);

  async function submitClip(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!event) return;
    setSavingClip(true);
    setClipMessage("");
    const form = new FormData(formEvent.currentTarget);
    try {
      const response = await fetch("/api/live/replay-clips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          liveStreamEventId: event.id,
          label: String(form.get("label") || ""),
          description: String(form.get("description") || ""),
          startsAtSeconds: parseTimestampInput(form.get("startsAt"))
        })
      });
      const result = await response.json() as { clip?: LiveReplayClip; error?: string };
      if (!response.ok || !result.clip) throw new Error(result.error || "No se pudo guardar el momento.");
      setLocalClips((current) => [...current, result.clip as LiveReplayClip].sort((a, b) => a.sort_order - b.sort_order || a.starts_at_seconds - b.starts_at_seconds));
      formEvent.currentTarget.reset();
      setClipMessage("Momento agregado al replay.");
    } catch (error) {
      setClipMessage(error instanceof Error ? error.message : "No se pudo guardar el momento.");
    } finally {
      setSavingClip(false);
    }
  }

  /**
   * GUARDAR EL ENLACE DEL VIVO QUE YA SE JUGO.
   *
   * La escritura la decide el servidor (`/api/live/replay`): aca solo se manda el partido y el enlace.
   * Cuando vuelve bien, se piden los datos otra vez con `router.refresh()` -que no recarga la pagina- y
   * el reproductor aparece solo, porque el evento ya viene con la fila terminada y su enlace.
   */
  async function submitReplay(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setSavingReplay(true);
    setReplayMessage("");
    try {
      const response = await fetch("/api/live/replay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ matchId: match.id, watchUrl: replayUrl })
      });
      const result = await response.json() as { error?: string; label?: string; creada?: boolean };
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el replay.");
      setReplayUrl("");
      setReplayMessage(
        result.creada
          ? `Replay guardado (${result.label ?? "enlace"}). Ya queda en este partido.`
          : `Replay actualizado (${result.label ?? "enlace"}).`
      );
      router.refresh();
    } catch (error) {
      setReplayMessage(error instanceof Error ? error.message : "No se pudo guardar el replay.");
    } finally {
      setSavingReplay(false);
    }
  }

  return (
    <section className={`match-replay-panel match-replay-panel--${status.tone}`} aria-label="Replay del partido">
      <header>
        <div className="match-replay-title">
          <span>Replay del partido</span>
          <strong>{matchReplayTitle(match)}</strong>
        </div>
        <a className="replay-channel-brand" href={fulbitoLiveChannelUrl} rel="noreferrer" target="_blank" aria-label="Abrir canal oficial Fulbito Live en YouTube">
          <img className="replay-channel-brand__ball" src="/assets/fulbito-2026-official-ball.webp" alt="" loading="lazy" />
          <span>
            <small>Canal oficial</small>
            <strong>Fulbito TV</strong>
          </span>
          <img className="replay-channel-brand__mark" src="/assets/fulbito-live-channel-logo.jpg" alt="" loading="lazy" />
        </a>
        <b>{status.label}</b>
      </header>

      {showPlayer ? (
        <ReplayPlayer
          clips={localClips}
          embedUrl={getLiveEventEmbedUrl(event)}
          provider={provider}
          sponsorName={event?.sponsor_name}
          sponsorUrl={event?.sponsor_url}
          subtitle={event?.title ?? undefined}
          title={matchReplayTitle(match)}
          watchUrl={videoUrl}
        />
      ) : (
        <>
          <div className="match-replay-empty">
            <Video size={20} />
            <div>
              <strong>{status.tone === "invalid" ? "El enlace no esta disponible" : "Todavia no hay replay cargado"}</strong>
              <span>
                {canManageLive
                  ? "Pega abajo el enlace del vivo que ya se jugo y queda guardado en este partido."
                  : "El organizador carga el video cuando queda listo. Mientras tanto podes ver fixture y resultado."}
              </span>
            </div>
          </div>
          {/* Solo para quien administra el partido: es el unico que puede cargar el replay. */}
          {canManageLive ? (
            <form className="replay-clip-form" onSubmit={submitReplay}>
              <div>
                <input
                  aria-label="Enlace del vivo que ya se jugo"
                  name="watchUrl"
                  onChange={(input) => setReplayUrl(input.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... o https://kick.com/..."
                  required
                  type="url"
                  value={replayUrl}
                />
              </div>
              <button disabled={savingReplay} type="submit">
                {savingReplay ? <LoaderCircle className="button-spinner" size={15} /> : <Video size={15} />}
                Guardar replay
              </button>
              {replayMessage ? <span role="status">{replayMessage}</span> : null}
            </form>
          ) : null}
        </>
      )}

      {event && canManageLive ? (
        <form className="replay-clip-form" onSubmit={submitClip}>
          <div>
            <input aria-label="Nombre del momento" maxLength={80} name="label" placeholder="Gol 1, penal, atajada..." required />
            <input aria-label="Minuto del momento" name="startsAt" placeholder="1:23 o segundos" />
          </div>
          <input aria-label="Descripcion del momento" maxLength={140} name="description" placeholder="Descripcion corta opcional" />
          <button disabled={savingClip} type="submit">
            {savingClip ? <LoaderCircle className="button-spinner" size={15} /> : <Plus size={15} />}
            Agregar momento
          </button>
          {clipMessage ? <span role="status">{clipMessage}</span> : null}
        </form>
      ) : null}

      {event?.contains_minors && event.replay_policy !== "available" ? (
        <p className="match-replay-warning">
          <ShieldCheck size={15} />
          Replay en modo menores: los clips quedan a revision antes de publicarse.
        </p>
      ) : null}

      {event && videoUrl && !playable ? (
        <p className="match-replay-warning">
          <ExternalLink size={15} />
          El link abre afuera porque {streamProviderLabel(provider)} no entrego un reproductor embebible confiable.
        </p>
      ) : null}

      <footer>
        {canManageLive ? (
          <a className="match-replay-admin-link" href={obsHref} rel="noreferrer" target="_blank">
            <RadioTower size={15} />
            Overlay OBS
          </a>
        ) : (
          <span className="match-replay-permission">
            <ShieldCheck size={15} />
            Solo el organizador puede administrar el replay.
          </span>
        )}
      </footer>
    </section>
  );
}
