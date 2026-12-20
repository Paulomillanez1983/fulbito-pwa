"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ExternalBrowserGate } from "@/components/external-browser-gate";
import { detectCurrentInAppBrowser, type InAppBrowserInfo } from "@/lib/in-app-browser";

/**
 * EL DESVIO DE WHATSAPP, DEL LADO DEL NAVEGADOR (20/10/2026).
 *
 * El gate existia, pero lo decidia el servidor: `app/page.tsx` llamaba a `headers()` para leer el
 * User-Agent. `headers()` vuelve la pagina dinamica, y una pagina dinamica no se puede cachear: la
 * portada contestaba `no-store` en cada visita y cada visita costaba un render del servidor.
 *
 * La deteccion no necesita al servidor. El navegador ya conoce su propio User-Agent, asi que se
 * hace aca y la portada queda estatica.
 *
 * POR QUE RECIBE `children` Y NO DIBUJA LA PORTADA
 *
 * Si este componente dibujara la portada, todo el HTML de la home viajaria dentro del JavaScript
 * del cliente. Con `children`, la portada se sigue dibujando en el servidor y aca solo se decide
 * si se muestra o se cambia por el aviso.
 *
 * Antes de montar se muestra la portada: es el HTML que ya vino del servidor, asi que no hay
 * pantalla en blanco. Si el navegador resulta ser WhatsApp o Instagram, el aviso aparece en el
 * primer frame posterior al montaje.
 *
 * Y EL ERROR DE GOOGLE TAMPOCO ES MUDO (fase 4). Si el callback o el inicio devuelven
 * `?auth=google-error`, aca se muestra un cartel que explica que paso y que hacer. Se lee en el
 * navegador (window.location) para no volver dinamica la portada.
 */
export function InAppGate({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<InAppBrowserInfo | null>(null);
  const [authError, setAuthError] = useState(false);

  useEffect(() => {
    setInfo(detectCurrentInAppBrowser());
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth") === "google-error") setAuthError(true);
  }, []);

  function cerrarAviso() {
    setAuthError(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  if (info?.isInAppBrowser) {
    return <ExternalBrowserGate initialInfo={info} nextTarget="/app" />;
  }

  return (
    <>
      {authError ? (
        <div
          role="alert"
          style={{
            position: "sticky",
            top: 0,
            zIndex: 60,
            padding: "10px 14px",
            background: "#7f1d1d",
            color: "#fff",
            fontSize: 14,
            display: "flex",
            gap: 12,
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          <span>
            No pudimos completar el ingreso con Google. Probá de nuevo; si sigue pasando, abrí el enlace en Chrome o Safari.
          </span>
          <button
            onClick={cerrarAviso}
            style={{
              background: "transparent",
              color: "#fff",
              border: "1px solid rgba(255,255,255,.5)",
              borderRadius: 8,
              padding: "4px 10px"
            }}
            type="button"
          >
            Entendido
          </button>
        </div>
      ) : null}
      {children}
    </>
  );
}
