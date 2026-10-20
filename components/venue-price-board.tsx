import type { ArenaVenue } from "@/lib/types";
import { venueMinutesLabel, venueMoney, venuePriceRows } from "@/lib/venues/public-venue";

/**
 * LA PIZARRA DE PRECIOS (20/10/2026).
 *
 * Antes, la tarjeta del directorio resumia todo en una linea corrida:
 * "5 vs 5 $ 11.000 / 7 vs 7 $ 11.000 / 11 vs 11". Tres problemas en una sola linea:
 *   1. las cifras no quedaban alineadas, asi que habia que leerlas de a una;
 *   2. el 11 vs 11 terminaba sin precio y parecia un error de la cancha;
 *   3. decia "por hora" mientras el turnero ya vende bloques de 60 o 90 minutos.
 *
 * La forma que se usa es la del cartel de precios de un kiosco: una fila por formato, el
 * nombre a la izquierda, el precio a la derecha con las cifras en columna, y puntos guia en
 * el medio. Se lee bajando, sin releer, y el numero que importa cae siempre en el mismo
 * lugar de la pantalla.
 *
 * No es un componente interactivo: es texto. Por eso no lleva "use client" y sirve igual en
 * la tarjeta del directorio (cliente) y en la ficha publica (servidor).
 */
export function VenuePriceBoard({ venue, compacto = false }: { venue: ArenaVenue; compacto?: boolean }) {
  const filas = venuePriceRows(venue);
  if (!filas.length) return null;

  /* La duracion no se repite en cada fila si todos los turnos duran lo mismo: en ese caso va
     una sola vez, arriba a la derecha. Cuando hay 5 y 7 en la misma cancha, va por fila, que
     es donde el dato cambia y donde decide. */
  const duraciones = new Set(filas.map((fila) => fila.minutos));
  const duracionUnica = duraciones.size === 1 ? filas[0].minutos : null;

  return (
    <div className={`venue-price-board${compacto ? " is-compacto" : ""}`}>
      <div className="venue-price-board__head">
        <span>Precio por turno</span>
        <em>{duracionUnica ? venueMinutesLabel(duracionUnica) : "según formato"}</em>
      </div>
      <ul>
        {filas.map((fila) => (
          <li className={fila.hasPrice ? "" : "is-sin-precio"} data-mode={fila.mode} key={fila.mode}>
            <span className="venue-price-board__formato">{fila.label}</span>
            {duracionUnica ? null : <span className="venue-price-board__min">{venueMinutesLabel(fila.minutos)}</span>}
            <i aria-hidden="true" className="venue-price-board__puntos" />
            <b>{fila.hasPrice ? venueMoney(fila.precio) : "Consultar"}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
