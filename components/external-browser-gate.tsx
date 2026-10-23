"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, LoaderCircle } from "lucide-react";
import { buildAndroidChromeIntentUrl, buildOpenExternalUrl } from "@/lib/external-browser";
import { detectCurrentInAppBrowser, type InAppBrowserInfo } from "@/lib/in-app-browser";
import { sanitizeInternalNext } from "@/lib/safe-next";

type ExternalBrowserGateProps = {
  initialInfo?: InAppBrowserInfo;
  nextTarget?: string;
};

type GateStatus = "ready" | "opening" | "copied" | "manual";

export function ExternalBrowserGate({ initialInfo, nextTarget = "/app" }: ExternalBrowserGateProps) {
  const [status, setStatus] = useState<GateStatus>("ready");
  const browserInfo = useMemo(() => initialInfo ?? detectCurrentInAppBrowser(), [initialInfo]);
  const safeNext = useMemo(() => sanitizeInternalNext(nextTarget), [nextTarget]);
  const isAndroid = browserInfo.isAndroid;
  const isIOS = browserInfo.isIOS;
  const primaryLabel = isAndroid ? "Abrir en Chrome" : "Abrir en el navegador";

  function externalUrl() {
    const origin = typeof window === "undefined" ? "https://fulbitoarena.com.ar" : window.location.origin;
    return buildOpenExternalUrl(origin, safeNext);
  }

  async function copyLink() {
    const link = externalUrl();
    try {
      await navigator.clipboard.writeText(link);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }

  async function openExternalBrowser() {
    const link = externalUrl();
    setStatus("opening");

    if (isAndroid) {
      window.location.href = buildAndroidChromeIntentUrl(link);
      window.setTimeout(() => setStatus("manual"), 1500);
      return;
    }

    if (isIOS && navigator.share) {
      try {
        await navigator.share({ title: "Fulbito Arena", url: link });
        setStatus("manual");
        return;
      } catch {
        setStatus("manual");
        return;
      }
    }

    if (!isIOS) {
      window.location.href = link;
      return;
    }

    setStatus("manual");
  }

  /*
   * SIN PANTALLA NUESTRA EN EL MEDIO (23/10/2026).
   *
   * Antes habia que tocar "Abrir en Chrome" y recien ahi Facebook mostraba su aviso de salida. Eran dos
   * pantallas para lo mismo. Ahora, en Android dentro de Facebook o Instagram, disparamos el intent al
   * cargar: el usuario ve solo el aviso de Facebook, toca Continuar y la app abre en Chrome.
   *
   * Se intenta una sola vez por sesion. Si cancela el aviso y vuelve, no lo empujamos de nuevo en
   * bucle: ahi queda el boton para que lo haga cuando quiera.
   */
  useEffect(() => {
    if (!browserInfo.isInAppBrowser || !isAndroid) return;
    try {
      if (sessionStorage.getItem("fulbito-intent-externo") === "1") return;
      sessionStorage.setItem("fulbito-intent-externo", "1");
    } catch {
      /* sin sessionStorage igual se intenta */
    }
    window.location.href = buildAndroidChromeIntentUrl(externalUrl());
  }, [browserInfo.isInAppBrowser, isAndroid]);

  return (
    <div className="game-app-shell external-browser-shell">
      <header className="game-topbar external-browser-shell__topbar">
        <div className="game-brand" aria-label="Fulbito Arena">
          <img alt="" className="game-brand__logo" height={56} src="/assets/icon.svg" width={56} />
          <span>
            <strong>Fulbito Arena</strong>
          </span>
        </div>
      </header>

      <main className="external-browser-gate" aria-live="polite">
        <section className="external-browser-gate__card">
          {/*
            MENOS TEXTO, MENOS DESCONFIANZA (22/10/2026).

            La tarjeta explicaba el navegador interno, mostraba un sello de "detectado" y aclaraba que
            Google se completa afuera. Toda esa informacion junta hace lo contrario de lo que busca:
            parece una advertencia de seguridad y asusta antes de entrar. Aca alcanza con una linea y
            un boton; el detalle tecnico no le sirve a quien solo quiere abrir el enlace.
          */}
          <img alt="" className="external-browser-gate__mark" height={96} src="/assets/icon.svg" width={96} />
          <h1>Abri Fulbito</h1>

          <div className="external-browser-gate__actions">
            <button className="external-browser-gate__primary" onClick={openExternalBrowser} type="button">
              {status === "opening" ? <LoaderCircle className="button-spinner" size={18} /> : <ExternalLink size={18} />}
              <span>{status === "opening" ? "Abriendo..." : primaryLabel}</span>
            </button>
            <button className="external-browser-gate__secondary" onClick={copyLink} type="button">
              {status === "copied" ? <Check size={18} /> : <Copy size={18} />}
              <span>{status === "copied" ? "Enlace copiado" : "Copiar enlace"}</span>
            </button>
          </div>

          <p className="external-browser-gate__hint">
            {isIOS ? "Si no se abre, compartí el enlace y abrilo en Safari." : "Si no se abre, tocá los tres puntos y elegí Abrir en navegador."}
          </p>
          {status === "manual" ? (
            <p className="external-browser-gate__status">
              Si no se abrio automaticamente, copia el enlace y pegalo en Chrome o Safari.
            </p>
          ) : null}
        </section>
      </main>
    </div>
  );
}
