import { sanitizeInternalNext } from "@/lib/safe-next";

export function buildOpenExternalUrl(origin: string, nextTarget?: string | null) {
  const url = new URL("/open-external", origin);
  url.searchParams.set("next", sanitizeInternalNext(nextTarget));
  return url.toString();
}

export function buildAndroidChromeIntentUrl(targetUrl: string) {
  const target = new URL(targetUrl);
  const scheme = target.protocol.replace(":", "");
  const browserFallbackUrl = encodeURIComponent(target.toString());
  const intentTarget = `${target.host}${target.pathname}${target.search}${target.hash}`;
  return `intent://${intentTarget}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${browserFallbackUrl};end`;
}
