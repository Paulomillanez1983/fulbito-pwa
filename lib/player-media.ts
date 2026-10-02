/*
 * Quien entra aca no necesita ser un `ArenaPlayer` entero: solo los campos de la foto. Es a proposito,
 * porque la misma regla la usan lugares que tienen el jugador a medias (la grafica de la transmision lee
 * el plantel con lo justo: numero, nombre y foto). Antes pedia el tipo completo y esos lugares repetian
 * el orden de los campos, que es justo lo que este archivo existe para no repetir.
 */
type ConFoto = {
  avatar_url?: string | null;
  photo_url?: string | null;
  card_photo_url?: string | null;
};

type ConNombre = {
  display_name?: string | null;
};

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
export function playerAvatarImage(player?: ConFoto | null) {
  return player?.avatar_url || player?.photo_url || player?.card_photo_url || "";
}

export function playerCardImage(player?: ConFoto | null) {
  return player?.card_photo_url || player?.photo_url || player?.avatar_url || "";
}

/** Las iniciales para cuando no hay foto: sin esto, un puesto sin cara queda como un hueco. */
export function getPlayerInitials(player?: ConNombre | null) {
  return (
    (player?.display_name ?? "")
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "FA"
  );
}
