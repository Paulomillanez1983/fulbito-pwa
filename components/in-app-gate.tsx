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
 */
export function InAppGate({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<InAppBrowserInfo | null>(null);

  useEffect(() => {
    setInfo(detectCurrentInAppBrowser());
  }, []);

  if (info?.isInAppBrowser) {
    return <ExternalBrowserGate initialInfo={info} nextTarget="/app" />;
  }

  return <>{children}</>;
}
