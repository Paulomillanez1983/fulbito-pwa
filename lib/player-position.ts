/**
 * EL PUESTO DEL JUGADOR, EN TRES LETRAS.
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * El puesto ya se guardaba (`team_members.position`, con nombres sueltos: "Arquero", "Defensor",
 * "Mediocampista"...), pero cada lugar que lo queria mostrar lo tenia que traducir por su cuenta. La ficha
 * del jugador de la app ya lo traducia, en una funcion privada; la grafica de la transmision, en cambio, no
 * lo leia siquiera: el plantel que viaja al vivo se armaba con numero, nombre y foto, y nada mas.
 *
 * Asi que la traduccion vive aca, una sola vez, y la usan los dos: la ficha de la app y la placa del gol.
 * Un solo lugar donde arreglar el dia que aparezca un puesto nuevo.
 *
 * ("PIV" existe porque el pivot es un puesto propio del futbol 5 y caia en el generico "JUG", que no dice
 * nada: en la ficha quedaba como un jugador sin puesto.)
 */

/** Lo unico que hace falta para saber el puesto: el texto que se cargo. */
export type ConPuesto = { position?: string | null };

/** El puesto en tres letras: se prueba con lo que diga el texto, sin importar como este escrito. */
export function playerPositionCode(player: ConPuesto): string {
  const position = (player.position ?? "").toLowerCase();
  if (position.includes("arquero") || position.includes("arq")) return "ARQ";
  if (position.includes("def")) return "DEF";
  if (position.includes("vol") || position.includes("med")) return "MED";
  if (position.includes("del") || position.includes("ata")) return "DEL";
  if (position.includes("piv")) return "PIV";
  return "JUG";
}

/**
 * El puesto con todas las letras, para donde hay lugar de escribirlo.
 * Es el mismo criterio que `playerPositionCode`: se mira el texto, no una lista cerrada.
 */
export function playerPositionLabel(player: ConPuesto): string {
  switch (playerPositionCode(player)) {
    case "ARQ":
      return "Arquero";
    case "DEF":
      return "Defensor";
    case "MED":
      return "Mediocampista";
    case "DEL":
      return "Delantero";
    case "PIV":
      return "Pivot";
    default:
      return "Jugador";
  }
}
