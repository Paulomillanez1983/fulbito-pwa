"use client";

import { getPlayerInitials, playerAvatarImage } from "@/lib/player-media";
import type { ArenaPlayer } from "@/lib/types";

/**
 * La mini carta de la cancha.
 *
 * Por que existe: en la cancha cada puesto era un circulo con la cara adentro, y el numero y el
 * nombre afuera. Leia como una lista de nombres puesta sobre un dibujo, no como una formacion. El
 * puesto ahora ES una carta en miniatura, con la misma jerarquia que la carta grande: foto, dorsal
 * y OVR, en ese orden.
 *
 * Recibe el JUGADOR, no los pedazos ya resueltos: la foto y las iniciales se deciden aca, con las
 * mismas funciones que usa el resto de la app (`lib/player-media`). Si el puesto no tiene jugador,
 * dibuja el cartel de libre.
 *
 * Por que los numeros van en elementos `small` y `b` y no en elementos `span`: los estilos de la
 * etiqueta del puesto (`.formation-slot span`) le pegan a CUALQUIER etiqueta span que este adentro
 * del boton y le pondrian el fondo, el borde y el padding de la etiqueta encima de la carta. Con
 * elementos de fraseo que nadie mas estiliza, la carta no depende de ganarle una pelea de
 * especificidad a nadie.
 */
export function PitchMiniCard({
  dorsal,
  ovr,
  player
}: {
  dorsal: number | string;
  ovr: number;
  player?: ArenaPlayer | null;
}) {
  if (!player) {
    // Un puesto libre tiene que verse como un lugar a completar: antes era un circulo transparente
    // que sobre el pasto desaparecia, y no habia forma de saber donde faltaba gente.
    return (
      <b aria-hidden="true" className="mini-carta mini-carta--vacio">
        <small className="mini-carta__mas">+</small>
      </b>
    );
  }

  const foto = playerAvatarImage(player);

  return (
    <b aria-hidden="true" className="mini-carta">
      {foto ? (
        <img alt="" className="mini-carta__foto" src={foto} />
      ) : (
        <small className="mini-carta__iniciales">{getPlayerInitials(player)}</small>
      )}
      {ovr ? <small className="mini-carta__ovr">{ovr}</small> : null}
      <b className="mini-carta__numero">{dorsal}</b>
    </b>
  );
}
