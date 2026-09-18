export const defaultAuthNext = "/app";

const internalUrlBase = "https://fulbito.local";

export function sanitizeInternalNext(rawNext?: string | string[] | null, fallback = defaultAuthNext) {
  const safeFallback = isSafeInternalPath(fallback) ? normalizeInternalPath(fallback) : defaultAuthNext;
  const candidate = Array.isArray(rawNext) ? rawNext[0] : rawNext;
  if (typeof candidate !== "string") return safeFallback;

  const value = candidate.trim();
  if (!value || !isSafeInternalPath(value)) return safeFallback;
  return normalizeInternalPath(value);
}

export function isSafeInternalPath(value: string) {
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:")) return false;

  try {
    const parsed = new URL(trimmed, internalUrlBase);
    return parsed.origin === internalUrlBase && parsed.pathname.startsWith("/");
  } catch {
    return false;
  }
}

function normalizeInternalPath(value: string) {
  const parsed = new URL(value, internalUrlBase);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
