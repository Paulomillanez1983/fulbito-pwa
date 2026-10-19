"use client";

import { useRef, useState } from "react";

/**
 * COMPARTIR LA CANCHA CON EL FORMATO DE CADA RED.
 *
 * Antes habia dos botones tecnicos ("Vertical", "Cuadrada"): obligaban al dueno a saber
 * que 1080x1920 es una historia y 1080x1080 es el feed. Ahora el boton dice el nombre de
 * la red y el formato va resuelto: Instagram entrega 9:16, Facebook 1:1, X 16:9.
 *
 * En el celular se abre la hoja de compartir del sistema con la FOTO y el ENLACE juntos,
 * que es lo que WhatsApp necesita para que el mensaje no llegue pelado. Si el navegador
 * no sabe compartir archivos (escritorio, o un WebView viejo), la foto se descarga: el
 * dueno igual se la lleva.
 */

type Formato = {
  id: "story" | "feed" | "post";
  red: string;
  detalle: string;
  ruta: string;
};

const FORMATOS: Formato[] = [
  { id: "story", red: "Instagram", detalle: "Historia 9:16", ruta: "placa" },
  { id: "feed", red: "Facebook", detalle: "Feed 1:1", ruta: "placa-cuadrada" },
  { id: "post", red: "X", detalle: "Post 16:9", ruta: "placa-x" }
];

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

  /* El blob se pide al apoyar el dedo, no al soltar: en Android la hoja de compartir
     necesita abrirse dentro del gesto, y si esperamos la descarga de la foto se pierde. */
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

  function descargar(blob: Blob, formato: Formato) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.download = `fulbito-${slug}-${formato.id}.jpg`;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setAviso(`Placa ${formato.detalle} descargada`);
    setTimeout(() => setAviso(null), 2600);
  }

  async function compartir(formato: Formato) {
    try {
      const blob = await pedir(formato);
      /* JPEG y no el blob tal cual: la placa ya viene en JPEG, pero si la conversion del
         servidor fallo llega PNG y el nombre .jpg mentiria. */
      const tipo = blob.type || "image/jpeg";
      const archivo = new File([blob], `fulbito-${slug}-${formato.id}.${tipo === "image/png" ? "png" : "jpg"}`, {
        type: tipo
      });
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], text: mensaje(), title: nombre });
        return;
      }
      descargar(blob, formato);
    } catch (error) {
      /* Cancelar la hoja del sistema no es un fallo: no hay nada que avisar. */
      if (error instanceof DOMException && error.name === "AbortError") return;
      try {
        const blob = await pedir(formato).catch(() => null);
        if (blob) return descargar(blob, formato);
      } catch {
        /* sigue al aviso de abajo */
      }
      setAviso("No se pudo preparar la placa. Probá de nuevo.");
      setTimeout(() => setAviso(null), 3000);
    }
  }

  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(`${mensaje()}`);
      setAviso("Enlace copiado");
    } catch {
      setAviso("No se pudo copiar el enlace");
    }
    setTimeout(() => setAviso(null), 2400);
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
            onClick={() => void compartir(formato)}
            /* El prefetch va en pointerdown para no comerse el gesto del usuario. */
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
      <button className="venue-placa-share__enlace" onClick={() => void copiarEnlace()} type="button">
        Copiar enlace de la ficha
      </button>
      {aviso ? <span className="venue-placa-share__aviso">{aviso}</span> : null}
    </div>
  );
}
