const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,32}$/;

export type YouTubeUrlInfo = {
  videoId: string;
  watchUrl: string;
  embedUrl: string;
  startSeconds: number;
};

function normalizeStartSeconds(value: number) {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), 86400);
}

function parseTimeToken(value: string | null) {
  if (!value) return 0;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return 0;
  if (/^\d+$/.test(trimmed)) return normalizeStartSeconds(Number(trimmed));
  if (/^\d+s$/.test(trimmed)) return normalizeStartSeconds(Number(trimmed.slice(0, -1)));

  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return normalizeStartSeconds(hours * 3600 + minutes * 60 + seconds);
}

function safeVideoId(value: string | null | undefined) {
  const id = String(value ?? "").trim();
  return YOUTUBE_ID_PATTERN.test(id) ? id : "";
}

export function buildYouTubeWatchUrl(videoId: string, startSeconds = 0) {
  const id = safeVideoId(videoId);
  if (!id) return "";
  const url = new URL(`https://www.youtube.com/watch`);
  url.searchParams.set("v", id);
  const start = normalizeStartSeconds(startSeconds);
  if (start) url.searchParams.set("t", `${start}s`);
  return url.toString();
}

export function buildYouTubeEmbedUrl(videoId: string, startSeconds = 0, autoplay = false) {
  const id = safeVideoId(videoId);
  if (!id) return "";
  const url = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
  url.searchParams.set("rel", "0");
  url.searchParams.set("modestbranding", "1");
  url.searchParams.set("playsinline", "1");
  const start = normalizeStartSeconds(startSeconds);
  if (start) url.searchParams.set("start", String(start));
  if (autoplay) url.searchParams.set("autoplay", "1");
  return url.toString();
}

export function getYouTubeThumbnailUrl(videoId: string) {
  const id = safeVideoId(videoId);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
}

export function parseYouTubeUrl(input: string | null | undefined): YouTubeUrlInfo | null {
  const raw = String(input ?? "").trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const pathParts = parsed.pathname.split("/").filter(Boolean);
    let videoId = "";

    if (host === "youtu.be") {
      videoId = safeVideoId(pathParts[0]);
    } else if (host === "youtube-nocookie.com" || host.endsWith("youtube.com")) {
      if (parsed.pathname === "/watch") videoId = safeVideoId(parsed.searchParams.get("v"));
      if (!videoId && ["embed", "live", "shorts"].includes(pathParts[0] ?? "")) videoId = safeVideoId(pathParts[1]);
    }

    if (!videoId) return null;
    const startSeconds = normalizeStartSeconds(
      parseTimeToken(parsed.searchParams.get("t")) ||
      parseTimeToken(parsed.searchParams.get("start")) ||
      parseTimeToken(parsed.searchParams.get("time_continue"))
    );

    return {
      videoId,
      startSeconds,
      watchUrl: buildYouTubeWatchUrl(videoId, startSeconds),
      embedUrl: buildYouTubeEmbedUrl(videoId, startSeconds)
    };
  } catch {
    return null;
  }
}

export function formatReplayTime(seconds: number) {
  const safe = normalizeStartSeconds(seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
