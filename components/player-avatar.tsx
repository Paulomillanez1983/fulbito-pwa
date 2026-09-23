"use client";

import { getPlayerInitials, playerAvatarImage } from "@/lib/player-media";
import type { ArenaPlayer } from "@/lib/types";

/**
 * El disco con la cara del jugador: la pieza chica que aparece en listas, suplentes y paneles.
 *
 * Vive en su propio archivo por la misma razon que la carta que gira y la mini carta de la cancha:
 * `arena-experience.tsx` esta contra su tope de tamano (270.000 bytes, con dos tests que lo
 * controlan) y este pedazo se usa en nueve lugares del panel del club. Sacarlo no cambia nada de lo
 * que hace y libera lugar para lo que si crece.
 *
 * La foto y las iniciales salen de `lib/player-media`, igual que en el resto de la app: si cambia
 * de donde sale la cara de un jugador, cambia en un solo lugar.
 */
export function PlayerAvatar({ player }: { player?: ArenaPlayer | null }) {
  const avatarUrl = playerAvatarImage(player);

  return (
    <span className="player-disc">
      {avatarUrl ? <img alt="" src={avatarUrl} /> : getPlayerInitials(player)}
    </span>
  );
}
