"use client";

import { useMemo, useState } from "react";
import { Clock3, Copy, ExternalLink, MessageCircle, Play, Share2 } from "lucide-react";
import type { LiveReplayClip, LiveStreamProvider } from "@/lib/types";
import { streamProviderCta, streamProviderLabel } from "@/lib/streaming";
import { buildYouTubeEmbedUrl, buildYouTubeWatchUrl, formatReplayTime, getYouTubeThumbnailUrl, parseYouTubeUrl } from "@/lib/youtube";

type ReplayPlayerProps = {
  title: string;
  subtitle?: string;
  watchUrl: string | null;
  embedUrl?: string | null;
  provider?: LiveStreamProvider | null;
  clips?: LiveReplayClip[];
  sponsorName?: string | null;
  sponsorUrl?: string | null;
};

function shareText(title: string, subtitle?: string) {
  return subtitle ? `${title} - ${subtitle}` : title;
}

export function ReplayPlayer({ title, subtitle, watchUrl, embedUrl, provider = "youtube", clips = [], sponsorName, sponsorUrl }: ReplayPlayerProps) {
  const parsed = useMemo(() => parseYouTubeUrl(watchUrl || embedUrl || ""), [watchUrl, embedUrl]);
  const [loaded, setLoaded] = useState(false);
  const [activeStart, setActiveStart] = useState(parsed?.startSeconds ?? 0);
  const [copyStatus, setCopyStatus] = useState("");
  const currentWatchUrl = parsed ? buildYouTubeWatchUrl(parsed.videoId, activeStart) : (watchUrl || "");
  const currentEmbedUrl = parsed ? buildYouTubeEmbedUrl(parsed.videoId, activeStart, loaded) : "";
  const thumbnailUrl = parsed ? getYouTubeThumbnailUrl(parsed.videoId) : "";
  const whatsappHref = currentWatchUrl
    ? `https://wa.me/?text=${encodeURIComponent(`${shareText(title, subtitle)} ${currentWatchUrl}`.trim())}`
    : "";

  async function copyLink() {
    if (!currentWatchUrl) return;
    try {
      await navigator.clipboard.writeText(currentWatchUrl);
      setCopyStatus("Link copiado");
    } catch {
      setCopyStatus("No se pudo copiar");
    }
  }

  async function nativeShare() {
    if (!currentWatchUrl) return copyLink();
    if (!navigator.share) return copyLink();
    try {
      await navigator.share({ title, text: shareText(title, subtitle), url: currentWatchUrl });
      setCopyStatus("Compartido");
    } catch {
      setCopyStatus("");
    }
  }

  function playFrom(seconds: number) {
    setActiveStart(seconds);
    setLoaded(true);
  }

  if (!parsed) {
    return (
      <div className="replay-player replay-player--external">
        <div>
          <strong>{streamProviderLabel(provider)} externo</strong>
          <span>Fulbito mantiene sponsor, momentos y acciones para compartir; el video abre en {streamProviderLabel(provider)}.</span>
        </div>
        {watchUrl ? (
          <a className="replay-action replay-action--primary" href={watchUrl} rel="noreferrer" target="_blank">
            <ExternalLink size={16} />
            {streamProviderCta(provider)}
          </a>
        ) : null}
        <div className="replay-actions replay-actions--external" aria-label="Acciones del replay externo">
          <button className="replay-action" onClick={nativeShare} type="button">
            <Share2 size={16} />
            Compartir
          </button>
          {whatsappHref ? (
            <a className="replay-action" href={whatsappHref} rel="noreferrer" target="_blank">
              <MessageCircle size={16} />
              WhatsApp
            </a>
          ) : null}
          <button className="replay-action" onClick={copyLink} type="button">
            <Copy size={16} />
            Copiar
          </button>
          {copyStatus ? <span className="replay-copy-status" role="status">{copyStatus}</span> : null}
        </div>
        {clips.length ? (
          <div className="replay-clips replay-clips--external">
            <header>
              <Clock3 size={16} />
              <strong>Momentos del partido</strong>
            </header>
            <div>
              {clips.map((clip) => (
                <a href={watchUrl || "#"} key={clip.id} rel="noreferrer" target="_blank">
                  <span>{formatReplayTime(clip.starts_at_seconds)}</span>
                  <strong>{clip.label}</strong>
                  {clip.description ? <small>{clip.description}</small> : null}
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="replay-player">
      <div className="replay-frame" data-loaded={loaded ? "true" : "false"}>
        {loaded ? (
          <iframe
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            src={currentEmbedUrl}
            title={title}
          />
        ) : (
          <button aria-label={`Ver replay ${title}`} className="replay-frame__poster" onClick={() => setLoaded(true)} type="button">
            {thumbnailUrl ? <img alt="" loading="lazy" src={thumbnailUrl} /> : null}
            <span className="replay-frame__brand">
              <img className="replay-frame__brand-ball" src="/assets/fulbito-2026-official-ball.webp" alt="" loading="lazy" />
              <img className="replay-frame__brand-channel" src="/assets/fulbito-live-channel-logo.jpg" alt="" loading="lazy" />
              <span>
                <b>Fulbito TV</b>
                <small>Replay oficial</small>
              </span>
            </span>
            <span><Play size={24} /> Ver replay</span>
          </button>
        )}
      </div>

      {sponsorName ? (
        <div className="replay-sponsor">
          <span>Auspicia</span>
          {sponsorUrl ? <a href={sponsorUrl} rel="noreferrer" target="_blank">{sponsorName}</a> : <strong>{sponsorName}</strong>}
        </div>
      ) : null}

      <div className="replay-actions" aria-label="Acciones del replay">
        <button className="replay-action replay-action--primary" onClick={() => setLoaded(true)} type="button">
          <Play size={16} />
          Ver replay
        </button>
        <a className="replay-action" href={currentWatchUrl} rel="noreferrer" target="_blank">
          <ExternalLink size={16} />
          {streamProviderLabel(provider)}
        </a>
        <button className="replay-action" onClick={nativeShare} type="button">
          <Share2 size={16} />
          Compartir
        </button>
        <a className="replay-action" href={whatsappHref} rel="noreferrer" target="_blank">
          <MessageCircle size={16} />
          WhatsApp
        </a>
        <button className="replay-action" onClick={copyLink} type="button">
          <Copy size={16} />
          Copiar
        </button>
        {copyStatus ? <span className="replay-copy-status" role="status">{copyStatus}</span> : null}
      </div>

      {clips.length ? (
        <div className="replay-clips">
          <header>
            <Clock3 size={16} />
            <strong>Momentos del partido</strong>
          </header>
          <div>
            {clips.map((clip) => (
              <button key={clip.id} onClick={() => playFrom(clip.starts_at_seconds)} type="button">
                <span>{formatReplayTime(clip.starts_at_seconds)}</span>
                <strong>{clip.label}</strong>
                {clip.description ? <small>{clip.description}</small> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
