"use client";

import { useRef, useState } from "react";

/**
 * COMPARTIR LA CANCHA CON EL FORMATO DE CADA RED.
 *
 * Antes habia dos botones tecnicos ("Vertical", "Cuadrada"): obligaban al dueno a saber
 * que 1080x1920 es una historia y 1080x1080 es el feed. Ahora el boton dice la red y el
 * formato va resuelto: Instagram 9:16, Facebook 1:1, X 16:9.
 *
 * POR QUE DESCARGA Y NO ABRE LA HOJA DE COMPARTIR:
 * probado en Android, Instagram, Facebook y X NO figuran como destino cuando se comparte
 * una imagen por `navigator.share`: esas apps no reciben fotos por esa via, se suben desde
 * adentro de cada app. Ofrecer un boton "Instagram" que abre una hoja donde Instagram no
 * esta seria mentirle al dueno. Entonces el boton de cada red baja la placa en su formato y
 * deja el enlace copiado, que es exactamente lo que necesita para publicarla.
 *
 * WhatsApp si acepta imagen + texto por la hoja del sistema, asi que ahi si se comparte:
 * la placa vertical (la que entra en el estado) viaja con el enlace de la ficha.
 */

type Formato = {
  id: "story" | "feed" | "post";
  red: string;
  detalle: string;
  ruta: string;
  archivo: string;
};

const FORMATOS: Formato[] = [
  { id: "story", red: "Instagram", detalle: "Historia 9:16", ruta: "placa", archivo: "historia" },
  { id: "feed", red: "Facebook", detalle: "Feed 1:1", ruta: "placa-cuadrada", archivo: "feed" },
  { id: "post", red: "X", detalle: "Post 16:9", ruta: "placa-x", archivo: "post" }
];

const WHATSAPP: Formato = {
  id: "story",
  red: "WhatsApp",
  detalle: "Estado 9:16",
  ruta: "placa",
  archivo: "estado"
};

function IconoRed({ red }: { red: string }) {
  if (red === "Instagram") {
    return (
      <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
        <rect height="17" rx="5" stroke="currentColor" strokeWidth="1.9" width="17" x="3.5" y="3.5" />
        <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.9" />
        <circle cx="17.2" cy="6.8" fill="currentColor" r="1.2" />
      </svg>
    );
  }
  if (red === "Facebook") {
    return (
      <svg aria-hidden="true" fill="currentColor" height="18" viewBox="0 0 24 24" width="18">
        <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.44 2.91h-2.34V22c4.78-.76 8.44-4.92 8.44-9.94Z" />
      </svg>
    );
  }
  if (red === "WhatsApp") {
    return (
      <svg aria-hidden="true" fill="currentColor" height="18" viewBox="0 0 24 24" width="18">
        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.46 1.32 4.96L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.11.82.83-3.04-.2-.31a8.19 8.19 0 0 1-1.26-4.36c0-4.54 3.7-8.23 8.24-8.23 2.2 0 4.26.86 5.82 2.41a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.21-8.23 8.21Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.79.97-.14.16-.29.18-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.16.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.83-.2-.48-.4-.42-.56-.42h-.48c-.16 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.16 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.47-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.14-1.18-.06-.11-.22-.17-.47-.29Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" fill="currentColor" height="17" viewBox="0 0 24 24" width="17">
      <path d="M18.9 2H22l-7.2 8.24L23 22h-6.8l-5.32-6.96L4.8 22H1.7l7.7-8.8L1 2h6.96l4.8 6.36L18.9 2Zm-1.2 18h1.9L7.4 3.9H5.4L17.7 20Z" />
    </svg>
  );
}

export function VenuePlacaShare({ nombre, slug }: { nombre: string; slug: string }) {
  const [aviso, setAviso] = useState<string | null>(null);
  const cache = useRef<Record<string, Promise<Blob>>>({});

  const enlace = () => `${window.location.origin}/v/${slug}`;
  const mensaje = () => `${nombre} · Fulbito Arena\n${enlace()}`;

  function avisar(texto: string) {
    setAviso(texto);
    setTimeout(() => setAviso(null), 3200);
  }

  /* El blob se pide al apoyar el dedo, no al soltar: cuando la accion es compartir, Android
     necesita abrir la hoja dentro del gesto y la descarga de la foto se come ese tiempo. */
  function pedir(formato: Formato) {
    if (!cache.current[formato.id]) {
      cache.current[formato.id] = fetch(`/v/${slug}/${formato.ruta}`, { cache: "force-cache" })
        .then((respuesta) => {
          if (!respuesta.ok) throw new Error(String(respuesta.status));
          return respuesta.blob();
        })
        .catch((error) => {
          delete cache.current[formato.id];
          throw error;
        });
    }
    return cache.current[formato.id];
  }

  function extension(blob: Blob) {
    return blob.type === "image/png" ? "png" : "jpg";
  }

  function bajar(blob: Blob, formato: Formato) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.download = `fulbito-${slug}-${formato.archivo}.${extension(blob)}`;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /* Descargar + dejar el enlace en el portapapeles: es el combo que sirve para publicar
     desde Instagram, Facebook y X, que no aceptan fotos por la hoja de Android. */
  async function descargar(formato: Formato) {
    try {
      const blob = await pedir(formato);
      bajar(blob, formato);
      let copiado = false;
      try {
        await navigator.clipboard.writeText(mensaje());
        copiado = true;
      } catch {
        /* Sin permiso de portapapeles igual queda la placa descargada. */
      }
      avisar(copiado ? `Placa ${formato.detalle} descargada · enlace copiado` : `Placa ${formato.detalle} descargada`);
    } catch {
      avisar("No se pudo preparar la placa. Probá de nuevo.");
    }
  }

  async function compartirWhatsapp() {
    try {
      const blob = await pedir(WHATSAPP);
      const tipo = blob.type || "image/jpeg";
      const archivo = new File([blob], `fulbito-${slug}-estado.${extension(blob)}`, { type: tipo });
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], text: mensaje(), title: nombre });
        return;
      }
      /* Sin hoja de compartir queda el mismo combo que las redes: placa + enlace. */
      await descargar(WHATSAPP);
    } catch (error) {
      /* Cancelar la hoja del sistema no es un fallo: no hay nada que avisar. */
      if (error instanceof DOMException && error.name === "AbortError") return;
      avisar("No se pudo abrir WhatsApp. Probá de nuevo.");
    }
  }

  /* wa.me sin numero abre WhatsApp directo con el mensaje ya escrito: no pasa por la hoja
     de Android, que en este telefono tarda en aparecer y ofrece destinos que no sirven. */
  function abrirWhatsapp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(mensaje())}`, "_blank", "noopener,noreferrer");
  }

  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(mensaje());
      avisar("Enlace de la ficha copiado");
    } catch {
      avisar("No se pudo copiar. Mantené presionado el enlace.");
    }
  }

  return (
    <div className="venue-placa-share">
      <span className="venue-placa-share__titulo">Compartir</span>
      <div className="venue-placa-share__redes">
        {FORMATOS.map((formato) => (
          <button
            className="venue-placa-share__red"
            data-red={formato.id}
            key={formato.id}
            onClick={() => void descargar(formato)}
            onPointerDown={() => void pedir(formato).catch(() => null)}
            type="button"
          >
            <span className="venue-placa-share__logo">
              <IconoRed red={formato.red} />
            </span>
            <span className="venue-placa-share__texto">
              <b>{formato.red}</b>
              <small>{formato.detalle}</small>
            </span>
          </button>
        ))}
      </div>
      <button
        className="venue-placa-share__whatsapp"
        onClick={() => void compartirWhatsapp()}
        onPointerDown={() => void pedir(WHATSAPP).catch(() => null)}
        type="button"
      >
        <IconoRed red="WhatsApp" />
        Compartir con la foto
      </button>
      <div className="venue-placa-share__acciones">
        <button onClick={() => void copiarEnlace()} type="button">
          Copiar enlace de la ficha
        </button>
        <button onClick={abrirWhatsapp} type="button">
          Abrir WhatsApp
        </button>
      </div>
      {aviso ? <span className="venue-placa-share__aviso">{aviso}</span> : null}
    </div>
  );
}
