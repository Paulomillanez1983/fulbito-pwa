"use client";

import { Share2 } from "lucide-react";

/**
 * AVISAR EL SORTEO ANTES DE QUE PASE.
 *
 * El sorteo se transmite en el canal de Fulbito, pero el que participa tiene que enterarse ANTES: si se
 * entera cuando ya salio, no lo mira. Por eso el aviso se comparte desde donde se organiza el torneo,
 * con la hoja del telefono (WhatsApp, Instagram, lo que tenga instalado) y, si el navegador no la
 * ofrece, por WhatsApp web, que es por donde se avisa en los torneos de barrio.
 *
 * El texto no promete nada que no sea cierto: dice que se sortea EN VIVO y a donde entrar.
 */
export function DrawShare({ torneo, url }: { torneo: string; url?: string | null }) {
  const enlace = (url ?? "").trim();
  const aviso = `Sorteo de ${torneo} EN VIVO: se sortean los equipos en el canal de Fulbito y lo podes ver en el momento.`;
  const avisoConEnlace = enlace ? `${aviso} Entrá acá: ${enlace}` : aviso;

  async function compartir() {
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ text: aviso, title: `Sorteo de ${torneo}`, ...(enlace ? { url: enlace } : {}) });
        return;
      }
    } catch {
      // Cancelo el aviso: no hay nada que hacer. Cancelar NO es un error del que haya que recuperarse.
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(avisoConEnlace)}`, "_blank", "noreferrer");
  }

  return (
    <button className="draw-share" onClick={() => void compartir()} type="button">
      <Share2 size={15} />
      Avisar el sorteo por WhatsApp
    </button>
  );
}
