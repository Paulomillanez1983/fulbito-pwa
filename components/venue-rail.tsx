"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * RIEL DE CANCHAS · la pantalla no crece con la cantidad de sedes.
 *
 * El problema medido: cada tarjeta mide ~211 px de alto mas su texto. Con 1 cancha
 * se ve bien; con 20 son mas de 4.000 px de scroll vertical antes de llegar al pie.
 * Una lista vertical no escala para un directorio.
 *
 * La solucion es la que usan los marketplaces moviles: un riel horizontal con
 * scroll-snap, donde cada tarjeta ocupa el 86% del ancho y deja ver el borde de la
 * siguiente. Ese "asomo" es la senal de que hay mas, sin flechas ni tutorial.
 *
 * Tres decisiones que hacen que esto sea "inteligente" y no un carrusel molesto:
 *
 * 1. Avanza solo cada 5 segundos, pero SOLO hasta que la persona toca. El primer
 *    pointerdown, wheel o touch cancela el autoplay para siempre: nadie quiere
 *    pelear con una pantalla que se mueve mientras esta leyendo.
 * 2. Respeta `prefers-reduced-motion`: si el sistema pide menos movimiento, no
 *    hay autoplay. Es una preferencia de accesibilidad, no una sugerencia.
 * 3. No anima con la pestana en segundo plano (`document.hidden`), asi no gasta
 *    bateria ni CPU cuando nadie esta mirando.
 *
 * Con una sola cancha no hay riel: la tarjeta ocupa el 100% y no aparecen puntos.
 */

export function VenueRail({
  children,
  compact = false,
  label,
}: {
  children: React.ReactNode;
  /** Tarjetas mas angostas y sin datos secundarios: para "otras canchas", cuando
   *  la persona ya esta mirando una ficha y no necesita el directorio entero. */
  compact?: boolean;
  label: string;
}) {
  const riel = useRef<HTMLDivElement>(null);
  const [activo, setActivo] = useState(0);
  const [total, setTotal] = useState(0);
  const [tomado, setTomado] = useState(false);

  const medir = useCallback(() => {
    const el = riel.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    setTotal(items.length);

    const centro = el.scrollLeft + el.clientWidth / 2;
    let mejor = 0;
    let distancia = Number.POSITIVE_INFINITY;
    items.forEach((item, i) => {
      const c = item.offsetLeft + item.offsetWidth / 2;
      const d = Math.abs(c - centro);
      if (d < distancia) {
        distancia = d;
        mejor = i;
      }
    });
    setActivo(mejor);
  }, []);

  useEffect(() => {
    const el = riel.current;
    if (!el) return;
    medir();
    el.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir);
    return () => {
      el.removeEventListener("scroll", medir);
      window.removeEventListener("resize", medir);
    };
  }, [medir, children]);

  useEffect(() => {
    if (tomado || total <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const id = window.setInterval(() => {
      const el = riel.current;
      if (!el || document.hidden) return;
      const items = Array.from(el.children) as HTMLElement[];
      const siguiente = (activo + 1) % items.length;
      el.scrollTo({ left: items[siguiente].offsetLeft - 2, behavior: "smooth" });
    }, 5000);

    return () => window.clearInterval(id);
  }, [activo, tomado, total]);

  function irA(indice: number) {
    setTomado(true);
    const el = riel.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    if (!items[indice]) return;
    el.scrollTo({ left: items[indice].offsetLeft - 2, behavior: "smooth" });
  }

  return (
    <>
      <div
        aria-label={label}
        className={compact ? "venue-rail venue-rail--compact" : "venue-rail"}
        onPointerDown={() => setTomado(true)}
        onTouchStart={() => setTomado(true)}
        onWheel={() => setTomado(true)}
        ref={riel}
        role="group"
      >
        {children}
      </div>

      {total > 1 ? (
        <div aria-label="Canchas del riel" className="venue-rail__dots" role="tablist">
          {Array.from({ length: total }, (_, i) => (
            <button
              aria-label={`Cancha ${i + 1} de ${total}`}
              aria-selected={i === activo}
              key={i}
              onClick={() => irA(i)}
              role="tab"
              type="button"
            />
          ))}
        </div>
      ) : null}
    </>
  );
}
