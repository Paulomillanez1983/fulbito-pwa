"use client";

import { Share2 } from "lucide-react";

/**
 * AVISAR EL SORTEO ANTES DE QUE PASE, POR EL CANAL QUE SE VA A USAR.
 *
 * El sorteo se transmite en el canal de Fulbito, pero el que participa tiene que enterarse ANTES: si se
 * entera cuando ya salio, no lo mira. Y el aviso tiene que mandar a DONDE VA A SALIR: si el sorteo se
 * hace por Kick, el enlace que se comparte es el de Kick y la placa lleva el logo de Kick; si se hace
 * por YouTube, lo mismo con YouTube. Mandar el enlace del canal que no es hace perder la visita justo
 * en el momento en que se la quiere ganar.
 *
 * El canal no se elige aca: es el MISMO que esta elegido en el control del aire, que es donde se
 * decide por donde sale la transmision. Si fueran dos estados distintos, podrian decir cosas distintas.
 *
 * Se manda con la hoja del telefono (WhatsApp, Instagram, lo que tenga instalado), con la placa
 * adjunta si el telefono acepta imagenes; y si el navegador no tiene esa hoja -o no acepta archivos-,
 * cae al texto por WhatsApp web, que es por donde se avisa en los torneos de barrio.
 */

export type DrawShareCanal = "kick" | "youtube";

/** La placa del aviso: el logo del canal que se va a usar, el torneo y el enlace. */
export function dibujarPlacaDelSorteo(
  lienzo: HTMLCanvasElement,
  canal: DrawShareCanal,
  torneo: string,
  enlace: string
) {
  const ctx = lienzo.getContext("2d");
  if (!ctx) return false;
  const ancho = lienzo.width;
  const alto = lienzo.height;

  const fondo = ctx.createLinearGradient(0, 0, 0, alto);
  fondo.addColorStop(0, "#0a2135");
  fondo.addColorStop(0.6, "#05121f");
  fondo.addColorStop(1, "#02060c");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, ancho, alto);
  ctx.fillStyle = "#ffd24a";
  ctx.fillRect(0, 0, ancho, 8);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#f6f8fb";
  ctx.font = "800 46px system-ui, sans-serif";
  ctx.fillText("FULBITO ARENA", 70, 96);
  ctx.fillStyle = "rgba(226,236,245,.78)";
  ctx.font = "700 28px system-ui, sans-serif";
  ctx.fillText("SORTEO EN VIVO", 70, 158);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 64px system-ui, sans-serif";
  ctx.fillText(torneo.slice(0, 24), 70, 258);

  /* El logo del canal, dibujado con formas y texto: la placa no depende de bajar ninguna imagen
     (una imagen de otro dominio marcaria el lienzo y, ademas, podria no llegar nunca). */
  const verde = "#53fc18";
  const cajaY = 340;
  if (canal === "kick") {
    ctx.fillStyle = verde;
    ctx.beginPath();
    ctx.roundRect(70, cajaY, 236, 84, 18);
    ctx.fill();
    ctx.fillStyle = "#08130a";
    ctx.font = "900 46px system-ui, sans-serif";
    ctx.fillText("KICK", 106, cajaY + 44);
  } else {
    ctx.fillStyle = "#ff2d2d";
    ctx.beginPath();
    ctx.roundRect(70, cajaY, 320, 84, 20);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(108, cajaY + 20);
    ctx.lineTo(108, cajaY + 64);
    ctx.lineTo(146, cajaY + 42);
    ctx.closePath();
    ctx.fill();
    ctx.font = "900 44px system-ui, sans-serif";
    ctx.fillText("YouTube", 166, cajaY + 44);
  }

  /* El bolillero, para que la placa se lea como SORTEO de un vistazo y no como un aviso cualquiera.
     Son circulos: no depende de ninguna imagen que pueda no llegar. */
  const centroX = ancho - 214;
  const centroY = alto / 2 + 6;
  ctx.strokeStyle = "rgba(255,210,74,.75)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(centroX, centroY, 148, 0, Math.PI * 2);
  ctx.stroke();
  ["#e2504a", "#4ab6e2", "#e2b34a", "#8a5ce2", "#4ae281", "#e24a9e"].forEach((color, indice) => {
    const angulo = (indice / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(centroX + Math.cos(angulo) * 82, centroY + Math.sin(angulo) * 54, 30, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(6,14,20,.35)";
    ctx.lineWidth = 3;
    ctx.stroke();
  });

  ctx.fillStyle = "rgba(232,242,247,.9)";
  ctx.font = "700 30px system-ui, sans-serif";
  ctx.fillText(canal === "kick" ? "Se sortea en vivo por Kick" : "Se sortea en vivo por YouTube", 70, 490);
  ctx.fillStyle = "#ffd24a";
  ctx.font = "800 32px system-ui, sans-serif";
  ctx.fillText(enlace.replace(/^https?:\/\//, "").slice(0, 40), 70, 548);
  return true;
}

export function DrawShare({ canal, torneo, url }: { canal: DrawShareCanal; torneo: string; url?: string | null }) {
  const enlace = (url ?? "").trim();
  const nombreCanal = canal === "kick" ? "Kick" : "YouTube";
  const aviso = `Sorteo de ${torneo} EN VIVO por ${nombreCanal}: se sortean los equipos y lo podes ver en el momento.`;
  const avisoConEnlace = enlace ? `${aviso} Entrá acá: ${enlace}` : aviso;

  function placa(): File | null {
    const lienzo = document.createElement("canvas");
    lienzo.width = 1200;
    lienzo.height = 630;
    if (!dibujarPlacaDelSorteo(lienzo, canal, torneo, enlace)) return null;
    const datos = lienzo.toDataURL("image/png").split(",")[1];
    if (!datos) return null;
    const bytes = Uint8Array.from(atob(datos), (letra) => letra.charCodeAt(0));
    return new File([bytes], `sorteo-${canal}.png`, { type: "image/png" });
  }

  async function compartir() {
    const archivo = placa();
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        const puedeConImagen = Boolean(archivo) && Boolean(navigator.canShare?.({ files: [archivo as File] }));
        await navigator.share({
          title: `Sorteo de ${torneo}`,
          // Con la placa adjunta el enlace va en el texto: hay aplicaciones que, cuando reciben una
          // imagen, se olvidan del campo `url` y el aviso llegaria sin a donde entrar.
          text: puedeConImagen ? avisoConEnlace : aviso,
          ...(puedeConImagen ? { files: [archivo as File] } : {}),
          ...(!puedeConImagen && enlace ? { url: enlace } : {})
        });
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
      Avisar el sorteo por {nombreCanal}
    </button>
  );
}
