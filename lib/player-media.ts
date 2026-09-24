import type { ArenaPlayer } from "@/lib/types";

/**
 * De donde sale la cara de un jugador, y como se lo nombra cuando no hay cara.
 *
 * Por que viven aca y no en `arena-experience.tsx`: ese archivo esta contra su tope de tamano
 * (270.000 bytes, con dos tests que lo controlan) y estas tres funciones puras se usan desde varios
 * lados. Sacarlas libera lugar donde de verdad hace falta, sin cambiar nada de lo que hacen.
 *
 * El ORDEN de los campos no es casual y no se puede tocar de a uno:
 *
 *  - El avatar prefiere el recorte de fondo (`avatar_url`): es la cara sola, sin fondo, pensada
 *    para verse chica.
 *  - La carta prefiere la foto completa (`card_photo_url`): la carta muestra el cuerpo y el encuadre,
 *    no solo la cara.
 *
 * Si los dos devuelven lo mismo, es porque el jugador solo cargo una foto: por eso las dos listas
 * terminan cubriendo los tres campos, en distinto orden.
 */
export function playerAvatarImage(player?: ArenaPlayer | null) {
  return player?.avatar_url || player?.photo_url || player?.card_photo_url || "";
}

export function playerCardImage(player?: ArenaPlayer | null) {
  return player?.card_photo_url || player?.photo_url || player?.avatar_url || "";
}

/** Las iniciales para cuando no hay foto: sin esto, un puesto sin cara queda como un hueco. */
export function getPlayerInitials(player?: ArenaPlayer | null) {
  return player?.display_name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "FA";
}
