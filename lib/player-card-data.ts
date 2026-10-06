/*
 * Import RELATIVO a proposito, con la extension: este archivo tiene que poder leerse con `node --test`
 * (`npm run test:logic`) sin que nadie resuelva los alias `@/...` del proyecto. Es la misma razon por la
 * que `lib/live-overlay.ts` importa asi su vecino.
 */
import { playerPositionCode } from "./player-position.ts";

/**
 * LO QUE HACE FALTA SABER DE UN JUGADOR Y DE SU EQUIPO.
 *
 * Se piden los campos sueltos -y no el `ArenaPlayer` entero- porque los tres lugares que usan estas
 * cuentas tienen los datos con formas distintas: la ficha de la app tiene la fila completa del plantel,
 * y la transmision tiene el plantel que viaja al overlay, que es mas chico a proposito (lo que no viaja
 * no se puede filtrar). Con el tipo ancho, el del vivo tendria que inventar campos que no usa -un id, un
 * slug- solo para que el tipado cierre.
 *
 * Cualquier objeto con estos campos entra: `ArenaPlayer` y `ArenaTeam` encajan solos, sin adaptador.
 */
export type JugadorParaLaCarta = {
  position: string | null;
  goals: number;
  yellow_cards?: number | null;
  red_cards?: number | null;
};

export type EquipoParaLaCarta = {
  /** Los partidos terminados del equipo: hasta 10 puntos de OVR y entra en VEL y FIS. */
  played?: number | null;
};

/**
 * LOS NUMEROS DE LA CARTA DEL JUGADOR, EN UN SOLO LUGAR.
 *
 * POR QUE EXISTE ESTE ARCHIVO.
 *
 * Estas tres cuentas -el OVR, las seis barras y el rasgo- nacieron adentro de
 * `lib/share-card-renderers.ts`, que es el que dibuja la carta que se comparte desde la pantalla de
 * Equipo. Andaban bien ahi, pero cuando la transmision en vivo necesito exactamente los mismos numeros
 * para la tarjeta del gol, la unica forma de que el OVR del aire y el OVR de la app NO puedan divergir
 * era que los dos lean de la misma funcion. Escribirlas por tercera vez (ya habia una copia en
 * `components/arena-experience.tsx`) es garantizar que un dia digan cosas distintas.
 *
 * Es la misma decision que el proyecto ya tomo con el puesto: "una sola traduccion de puestos"
 * (`lib/player-position`), y que custodia `tests/security/live-overlay-graphics.test.mjs`.
 *
 * QUE NO HACE. No sabe de canvas, ni de base de datos, ni de React: entra un jugador y su equipo, sale
 * un numero. Por eso se prueba con `node --test`, sin navegador y sin filas de verdad.
 *
 * LOS DATOS QUE NECESITA son los que ya viajan o ya estan en la tabla: del jugador, su puesto, sus
 * goles y sus tarjetas; del equipo, los partidos jugados. Nada mas.
 */

/** Los seis numeros de la carta, en el orden en que se dibujan: dos columnas de tres. */
export type PlayerStatLine = { label: string; value: number };

/** Lo que la carta necesita mostrar de un jugador. */
export type PlayerCardNumbers = {
  /** El OVR, de 48 a 99. Es el numero grande del disco dorado. */
  ovr: number;
  /** El rasgo ("Pura Red", "Motor"...), que es lo que la carta dice abajo del puesto. */
  rasgo: string;
  /** Las seis barras, ya calculadas. */
  stats: PlayerStatLine[];
};

/**
 * El OVR del jugador.
 *
 * Es el mismo calculo de siempre: arranca en 67, suma por puesto, suma por goles (conteo tope) y por
 * partidos jugados del equipo, y resta las tarjetas (la roja pesa como cuatro amarillas). Queda entre 48
 * y 99 porque la carta no promete mas de lo que puede mostrar.
 */
export function getPlayerRating(player: JugadorParaLaCarta, team?: EquipoParaLaCarta): number {
  const position = (player.position ?? "").toLowerCase();
  const positionBoost = position.includes("arquero") ? 5 : position.includes("delantero") ? 4 : position.includes("volante") ? 3 : 2;
  const cardPenalty = (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 4;
  const base = 67 + positionBoost + Math.min(player.goals * 4, 20) + Math.min(team?.played ?? 0, 10) - cardPenalty;
  return Math.max(48, Math.min(99, base));
}

/**
 * Las seis barras de la carta.
 *
 * Cada una se deriva del OVR con el sesgo de su puesto: un volante pasa mejor, un delantero regatea
 * mejor, un defensor (o un arquero) defiende mejor. El orden es el de la carta: VEL y GOL arriba, PAS y
 * REG al medio, DEF y FIS abajo.
 */
export function playerGameStats(player: JugadorParaLaCarta, team?: EquipoParaLaCarta): PlayerStatLine[] {
  const rating = getPlayerRating(player, team);
  const played = team?.played ?? 0;
  const goals = player.goals ?? 0;
  const cards = (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 2;
  const position = playerPositionCode(player);
  return [
    { label: "VEL", value: Math.max(42, Math.min(99, rating - 4 + Math.min(played, 8))) },
    { label: "GOL", value: Math.max(38, Math.min(99, 58 + Math.min(goals * 7, 35))) },
    { label: "PAS", value: Math.max(44, Math.min(96, rating - 2 + (position === "MED" ? 6 : 0))) },
    { label: "REG", value: Math.max(45, Math.min(97, rating + (position === "DEL" ? 3 : 0))) },
    { label: "DEF", value: Math.max(35, Math.min(96, rating - 14 + (position === "DEF" || position === "ARQ" ? 14 : 0))) },
    { label: "FIS", value: Math.max(45, Math.min(97, rating - cards * 3 + Math.min(played, 6))) }
  ];
}

/**
 * El rasgo de la carta: el apodo que resume como juega.
 *
 * Los dos valores de cada puesto son un umbral de OVR: 72 para arriba es el nombre grande. En el
 * delantero, el de abajo es "Pura Red" -el que se ve en la carta que pidio el canal-.
 */
export function playerTraitTitle(player: JugadorParaLaCarta, team?: EquipoParaLaCarta): string {
  const position = playerPositionCode(player);
  const rating = getPlayerRating(player, team);
  if (position === "ARQ") return rating >= 72 ? "La Muralla" : "Reflejos";
  if (position === "DEF") return rating >= 72 ? "El Patron" : "Marca Firme";
  if (position === "MED") return rating >= 72 ? "Motor" : "Salida Clara";
  if (position === "DEL") return rating >= 72 ? "El Tanque" : "Pura Red";
  return rating >= 72 ? "Clave Del Equipo" : "Jugador De Club";
}

/** Los tres numeros de la carta, juntos: es lo que consumen la ficha de la app y la del vivo. */
export function playerCardNumbers(player: JugadorParaLaCarta, team?: EquipoParaLaCarta): PlayerCardNumbers {
  return {
    ovr: getPlayerRating(player, team),
    rasgo: playerTraitTitle(player, team),
    stats: playerGameStats(player, team)
  };
}
