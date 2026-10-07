"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { FriendlyMatchTile, MatchTile } from "@/components/torneo/tarjetas-de-partido";
import type { ArenaMatch, FriendlyMatch, LiveStreamEvent } from "@/lib/types";

/**
 * LA TIRA DE "TU AGENDA": SE DESLIZA, Y LOS PUNTITOS DICEN QUE HAY MAS.
 *
 * LO QUE PIDIO EL DUEÑO, 07/10/2026, mirando su telefono:
 *
 *     "Los partidos siguientes se van a deslizar hacia el costado para ver los partidos siguientes en ese
 *      lugar de agenda. Y podemos dejar un partido anterior, que tenga para deslizar para la derecha y
 *      para la izquierda. Y que tenga como un indicador con puntitos abajo para que se de cuenta que
 *      tiene que deslizar para ver los proximos."
 *
 * LAS TRES DECISIONES QUE NO SE VEN
 *
 * 1. EL ORDEN Y EL CORTE NO VIVEN ACA. Cuales son los partidos y en que orden los dice
 *    `lib/agenda-del-inicio.ts`, que es una funcion pura y se prueba con `node --test`. Aca solo se
 *    dibuja lo que llega.
 *
 * 2. EL PUNTITO ACTIVO SALE DEL DESPLAZAMIENTO REAL, no de un contador propio. Si alguien arrastra la
 *    tira a mano, o el telefono cambia el ancho entre horizontal y vertical, el puntito sigue diciendo la
 *    verdad. Un contador se desincroniza en cuanto el gesto no pasa por el codigo que lo incrementa.
 *
 * 3. ARRANCA EN EL PARTIDO QUE VIENE, no en el anterior. El anterior esta para poder volver, no para
 *    recibir a quien abre la app -que es exactamente lo que el dueño reporto con el partido del lunes 5
 *    encabezando la agenda un miercoles 7-.
 *
 * VIVE EN SU PROPIO ARCHIVO por el tope de peso que vigilan las pruebas. Es la misma razon por la que las
 * tarjetas de partido viven en `tarjetas-de-partido.tsx`: la pantalla grande tiene que seguir bajando.
 */

/**
 * Un lugar de la tira. Los dos casos traen los campos del partido aplanados -no anidados- porque la regla
 * de la agenda (`esPendiente`) los lee de ahi: envolverlos obligaria a copiar la regla.
 *
 * El amistoso trae hechas las dos cosas que sabe la pantalla -el texto para compartir y el estado ya
 * resuelto- por la misma razon que en `tarjetas-de-partido.tsx`: la dependencia va en una sola direccion,
 * y este archivo no puede importar nada de `arena-experience`.
 */
export type ItemDeAgenda =
  | (ArenaMatch & { clase: "torneo" })
  | (FriendlyMatch & { clase: "amistoso"; shareHref: string; status: FriendlyMatch["status"] });

type AgendaDelInicioProps = {
  items: ItemDeAgenda[];
  liveEventDe: (matchId: string) => LiveStreamEvent | null | undefined;
  onOpen: (item: ItemDeAgenda) => void;
  /** En que lugar arranca la tira. Sale de `posicionInicialDeLaAgenda` (lib/agenda-del-inicio.ts). */
  posicionInicial: number;
};

export function AgendaDelInicio({ items, liveEventDe, onOpen, posicionInicial }: AgendaDelInicioProps) {
  const tira = useRef<HTMLDivElement | null>(null);
  const [posicion, setPosicion] = useState(posicionInicial);

  const irA = useCallback((indice: number) => {
    const nodo = tira.current;
    if (!nodo) return;
    nodo.scrollTo({ behavior: "smooth", left: indice * nodo.clientWidth });
  }, []);

  /*
    El arranque va sin animacion: si se deslizara solo, la primera impresion seria la de una pantalla que
    se mueve sola. Y se hace en el efecto, no en el dibujado, porque antes de montar no hay ancho de tira
    que multiplicar.
  */
  useEffect(() => {
    const nodo = tira.current;
    if (!nodo) return;
    nodo.scrollTo({ left: posicionInicial * nodo.clientWidth });
  }, [posicionInicial, items.length]);

  useEffect(() => {
    const nodo = tira.current;
    if (!nodo) return;
    function alDesplazar() {
      const actual = tira.current;
      if (!actual) return;
      const ancho = actual.clientWidth || 1;
      setPosicion(Math.min(items.length - 1, Math.max(0, Math.round(actual.scrollLeft / ancho))));
    }
    nodo.addEventListener("scroll", alDesplazar, { passive: true });
    return () => nodo.removeEventListener("scroll", alDesplazar);
  }, [items.length]);

  return (
    <div className="agenda-strip">
      <div aria-label="Partidos de tu agenda" className="agenda-strip__tira" ref={tira} role="group">
        {items.map((item) => (
          <div className="agenda-strip__lugar" key={`${item.clase}-${item.id}`}>
            {item.clase === "torneo" ? (
              <MatchTile
                featured
                liveEvent={liveEventDe(item.id)}
                match={item}
                onOpen={() => onOpen(item)}
              />
            ) : (
              <FriendlyMatchTile
                liveEvent={liveEventDe(item.id)}
                match={item}
                onOpen={() => onOpen(item)}
                shareHref={item.shareHref}
                status={item.status}
              />
            )}
          </div>
        ))}
      </div>

      {/*
        Los puntitos solo aparecen cuando hay algo que deslizar. Con un solo partido serian un adorno que
        sugiere una tira vacia.
      */}
      {items.length > 1 ? (
        <div className="agenda-strip__puntos">
          {items.map((item, indice) => (
            <button
              aria-label={`Ir al partido ${indice + 1} de ${items.length}`}
              className={`agenda-strip__punto${indice === posicion ? " is-activo" : ""}`}
              key={`punto-${item.clase}-${item.id}`}
              onClick={() => irA(indice)}
              type="button"
            />
          ))}
          <span className="agenda-strip__cuenta" role="status">
            {posicion + 1} de {items.length}
          </span>
        </div>
      ) : null}
    </div>
  );
}
