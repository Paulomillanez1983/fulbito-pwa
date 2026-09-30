import { fulbitoKickChannelUrl, fulbitoYouTubeLiveUrl } from "@/lib/live-channels";
import type { LiveStreamEvent, LiveStreamProvider } from "@/lib/types";
import { parseYouTubeUrl } from "@/lib/youtube";

export type StreamUrlInfo = {
  provider: LiveStreamProvider;
  watchUrl: string;
  embedUrl: string | null;
};

const providerLabels: Record<LiveStreamProvider, string> = {
  youtube: "YouTube",
  kick: "Kick",
  tiktok: "TikTok",
  facebook: "Facebook",
  instagram: "Instagram",
  // "Red externa" no decia nada: es cualquier otro link publico que no es YouTube ni Kick.
  external: "Otra red"
};

const providerCtas: Record<LiveStreamProvider, string> = {
  youtube: "Ver en YouTube",
  kick: "Ver en Kick",
  tiktok: "Ver en TikTok",
  facebook: "Ver en Facebook",
  instagram: "Ver en Instagram",
  external: "Abrir vivo"
};

function safeUrl(input: string | null | undefined) {
  const value = String(input ?? "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function hostFromUrl(input: string) {
  try {
    return new URL(input).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function isLiveStreamProvider(value: unknown): value is LiveStreamProvider {
  return ["youtube", "kick", "tiktok", "facebook", "instagram", "external"].includes(String(value));
}

export function detectStreamProvider(input: string | null | undefined): LiveStreamProvider {
  const url = safeUrl(input);
  const host = hostFromUrl(url);
  if (!host) return "external";
  if (host === "youtu.be" || host.endsWith("youtube.com") || host === "youtube-nocookie.com") return "youtube";
  if (host === "kick.com" || host.endsWith(".kick.com")) return "kick";
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.watch") return "facebook";
  if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
  return "external";
}

export function streamProviderLabel(provider: LiveStreamProvider | string | null | undefined) {
  return isLiveStreamProvider(provider) ? providerLabels[provider] : providerLabels.external;
}

export function streamProviderCta(provider: LiveStreamProvider | string | null | undefined) {
  return isLiveStreamProvider(provider) ? providerCtas[provider] : providerCtas.external;
}

export function streamInfoFromWatchUrl(input: string | null | undefined, requestedProvider?: LiveStreamProvider | string | null): StreamUrlInfo | null {
  const watchUrl = safeUrl(input);
  if (!watchUrl) return null;

  const detectedProvider = detectStreamProvider(watchUrl);
  const provider = isLiveStreamProvider(requestedProvider) && requestedProvider !== "external"
    ? requestedProvider
    : detectedProvider;

  if (provider === "youtube") {
    const youtube = parseYouTubeUrl(watchUrl);
    if (!youtube) return null;
    return {
      provider: "youtube",
      watchUrl: youtube.watchUrl,
      embedUrl: youtube.embedUrl
    };
  }

  if (provider !== "external" && detectedProvider !== provider) return null;

  return {
    provider,
    watchUrl,
    embedUrl: null
  };
}

export function getLiveEventProvider(event?: LiveStreamEvent | null): LiveStreamProvider {
  if (!event) return "external";
  if (isLiveStreamProvider(event.stream_provider)) return event.stream_provider;
  return detectStreamProvider(event.watch_url || event.youtube_watch_url || event.youtube_embed_url || "");
}

export function getLiveEventWatchUrl(event?: LiveStreamEvent | null) {
  if (!event) return "";
  return event.watch_url || event.youtube_watch_url || event.youtube_embed_url || "";
}

export function getLiveEventEmbedUrl(event?: LiveStreamEvent | null) {
  if (!event) return "";
  return event.embed_url || event.youtube_embed_url || "";
}

export function buildOfficialChannelWatchUrl(provider: LiveStreamProvider | string | null | undefined, channelUrl?: string | null) {
  const base = safeUrl(channelUrl);
  // Sin canal cargado se cae a los canales oficiales: una sola fuente para las direcciones.
  if (!base) return provider === "kick" ? fulbitoKickChannelUrl : fulbitoYouTubeLiveUrl;
  if (provider === "youtube") return `${base.replace(/\/$/, "")}/live`;
  return base;
}
