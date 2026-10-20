"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { venueImageSet } from "@/lib/venues/public-venue";

/**
 * EL CARRUSEL DE FOTOS DE LA CANCHA.
 *
 * El problema que resuelve: la tarjeta y la ficha mostraban una foto grande y unas miniaturas
 * que no hacian nada. En el telefono eso se lee como una imagen rota: uno desliza, no pasa
 * nada, y concluye que la cancha tiene una sola foto. Con cuatro fotos cargadas, la mitad del
 * trabajo del dueno se perdia.
 *
 * Se resuelve con scroll-snap nativo en vez de una libreria: el arrastre lo hace el navegador,
 * va a 60 fps tambien en un telefono viejo, funciona con el teclado y no suma 40 KB de JS.
 * El estado solo sirve para pintar el contador, los puntos y la miniatura activa.
 *
 * Accesibilidad: se puede arrastrar, tocar los puntos, tocar las miniaturas, usar las flechas
 * del teclado y los botones laterales. Con `prefers-reduced-motion` el salto es instantaneo en
 * vez de animado: quien pidio menos movimiento no deberia recibir un deslizamiento suave.
 */

type Props = {
  photos: string[];
  alt: string;
  className?: string;
  /** La primera foto es el LCP en la ficha: se baja con prioridad alta. */
  priority?: boolean;
  /** Para `srcset`: cuanto mide la foto en cada ancho de pantalla. */
  sizes?: string;
  /** Sello fijo sobre la foto (verificada, destacada). No se mueve con el carrusel. */
  overlay?: ReactNode;
  /** Accion flotante sobre la foto, como el boton de WhatsApp. */
  action?: ReactNode;
  showThumbs?: boolean;
  showDots?: boolean;
  showArrows?: boolean;
  /** Para la ficha: deja ver un pedazo de la foto siguiente, que invita a arrastrar. */
  peek?: boolean;
};

export function VenueCarousel({
  photos,
  sizes = "100vw",
  alt,
  className = "",
  priority = false,
  overlay,
  action,
  showThumbs = false,
  showDots = true,
  showArrows = false,
  peek = false
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const total = photos.length;

  const irA = useCallback((destino: number) => {
    const track = trackRef.current;
    if (!track) return;
    const ancho = track.clientWidth;
    track.scrollTo({ left: destino * ancho, behavior: "smooth" });
  }, []);

  /* El indice se calcula desde el scroll real, no desde la intencion: asi el contador sigue
     siendo correcto si el usuario arrastra a medias o el navegador rebota al llegar al final. */
  useEffect(() => {
    const track = trackRef.current;
    if (!track || total < 2) return;

    let pendiente = 0;
    const alScrollear = () => {
      if (pendiente) return;
      pendiente = requestAnimationFrame(() => {
        pendiente = 0;
        const ancho = track.clientWidth;
        if (!ancho) return;
        const siguiente = Math.round(track.scrollLeft / ancho);
        setIndex((actual) => (siguiente === actual ? actual : Math.min(Math.max(siguiente, 0), total - 1)));
      });
    };

    track.addEventListener("scroll", alScrollear, { passive: true });
    return () => {
      track.removeEventListener("scroll", alScrollear);
      if (pendiente) cancelAnimationFrame(pendiente);
    };
  }, [total]);

  if (!total) return null;

  const alTeclado = (evento: React.KeyboardEvent) => {
    if (evento.key === "ArrowRight") {
      evento.preventDefault();
      irA(Math.min(index + 1, total - 1));
    }
    if (evento.key === "ArrowLeft") {
      evento.preventDefault();
      irA(Math.max(index - 1, 0));
    }
  };

  return (
    <div
      className={`venue-carousel ${peek ? "venue-carousel--peek" : ""} ${className}`.trim()}
      onKeyDown={alTeclado}
      role="group"
      aria-label={alt}
      tabIndex={0}
    >
      <div className="venue-carousel__track" ref={trackRef}>
        {photos.map((foto, i) => (
          <figure className="venue-carousel__slide" key={`${foto}-${i}`}>
            {/* `srcSet`: Supabase entrega la misma foto redimensionada en el origen. Sin esto, un
                telefono de 412 px se baja la imagen de 1280 px completa. */}
            <img
              alt={i === 0 ? alt : `${alt} — foto ${i + 1}`}
              decoding={i === 0 ? "sync" : "async"}
              fetchPriority={i === 0 && priority ? "high" : "auto"}
              loading={i === 0 ? "eager" : "lazy"}
              sizes={sizes}
              src={venueImageSet(foto)?.src ?? foto}
              srcSet={venueImageSet(foto)?.srcSet}
            />
          </figure>
        ))}
      </div>

      {overlay ? <div className="venue-carousel__overlay">{overlay}</div> : null}
      {action ? <div className="venue-carousel__action">{action}</div> : null}

      {total > 1 ? (
        <>
          <span className="venue-carousel__contador" aria-hidden="true">
            {index + 1}/{total}
          </span>

          {showArrows ? (
            <>
              <button
                aria-label="Foto anterior"
                className="venue-carousel__flecha is-prev"
                disabled={index === 0}
                onClick={() => irA(index - 1)}
                type="button"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                aria-label="Foto siguiente"
                className="venue-carousel__flecha is-next"
                disabled={index === total - 1}
                onClick={() => irA(index + 1)}
                type="button"
              >
                <ChevronRight size={18} />
              </button>
            </>
          ) : null}

          {showDots ? (
            <div className="venue-carousel__puntos">
              {photos.map((foto, i) => (
                <button
                  aria-label={`Ver foto ${i + 1}`}
                  aria-current={i === index}
                  className={i === index ? "is-active" : ""}
                  key={`punto-${foto}-${i}`}
                  onClick={() => irA(i)}
                  type="button"
                />
              ))}
            </div>
          ) : null}

          {showThumbs ? (
            <div className="venue-carousel__thumbs">
              {photos.map((foto, i) => (
                <button
                  aria-label={`Ver foto ${i + 1}`}
                  className={i === index ? "is-active" : ""}
                  key={`thumb-${foto}-${i}`}
                  onClick={() => irA(i)}
                  type="button"
                >
                  <img alt="" src={foto} />
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
