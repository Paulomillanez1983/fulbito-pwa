"use client";

import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react";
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
  const sourceName = browserInfo.isInstagram ? "Instagram" : browserInfo.isFacebook ? "Facebook" : "esta app";
  const primaryLabel = isAndroid ? "Abrir Fulbito en Chrome" : "Abrir Fulbito en el navegador";

  function externalUrl() {
    const origin = typeof window === "undefined" ? "https://fulbito-pwa.vercel.app" : window.location.origin;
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

  return (
    <div className="game-app-shell external-browser-shell">
      <header className="game-topbar external-browser-shell__topbar">
        <div className="game-brand" aria-label="Fulbito Arena">
          <img alt="" className="game-brand__logo" height={56} src="/assets/icon.svg" width={56} />
          <span>
            <strong>Fulbito Arena</strong>
            <small>Login seguro con Google</small>
          </span>
        </div>
      </header>

      <main className="external-browser-gate" aria-live="polite">
        <section className="external-browser-gate__card">
          <div className="external-browser-gate__badge">
            <ShieldCheck size={20} />
            <span>{sourceName} detectado</span>
          </div>
          <img alt="" className="external-browser-gate__mark" height={132} src="/assets/icon.svg" width={132} />
          <p className="eyebrow">Navegador interno detectado</p>
          <h1>Abri Fulbito en tu navegador para continuar de forma segura con Google</h1>
          <p>
            Facebook e Instagram abren enlaces dentro de su propia ventana. Para proteger tu sesion,
            el acceso con Google se completa desde Chrome o el navegador del telefono.
          </p>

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
            Tambien podes tocar los tres puntos de Facebook y elegir Abrir en navegador externo.
          </p>
          {isIOS ? (
            <p className="external-browser-gate__hint">
              En iPhone, elegi Abrir en Safari o comparti el enlace con tu navegador.
            </p>
          ) : null}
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
