import { sanitizeInternalNext } from "@/lib/safe-next";

export function buildOpenExternalUrl(origin: string, nextTarget?: string | null) {
  const url = new URL("/open-external", origin);
  url.searchParams.set("next", sanitizeInternalNext(nextTarget));
  return url.toString();
}

/**
 * La misma direccion, pidiendole a Android que la abra con una app concreta.
 *
 * `browser_fallback_url` es la parte importante: si esa app no esta instalada, o no reconoce la
 * direccion, el sistema abre la web en lugar de dejar al usuario mirando una pantalla en blanco.
 */
export function buildAndroidAppIntentUrl(targetUrl: string, appPackage: string) {
  const target = new URL(targetUrl);
  const scheme = target.protocol.replace(":", "");
  const browserFallbackUrl = encodeURIComponent(target.toString());
  const intentTarget = `${target.host}${target.pathname}${target.search}${target.hash}`;
  return `intent://${intentTarget}#Intent;scheme=${scheme};package=${appPackage};S.browser_fallback_url=${browserFallbackUrl};end`;
}

export function buildAndroidChromeIntentUrl(targetUrl: string) {
  return buildAndroidAppIntentUrl(targetUrl, "com.android.chrome");
}
