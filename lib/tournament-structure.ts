import type { ArenaMatch, ArenaTeam, ArenaTournament } from "@/lib/types";
import { qualifiedFromGroup } from "@/lib/standings";
import { zonasDeUnTorneo } from "@/lib/draw";

export function nextPowerOfTwo(value: number) {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(2, value))));
}

/**
 * CUANTAS ZONAS TIENE LA COPA.
 *
 * OJO, ACA HABIA UN PROBLEMA GRAVE: esta era una SEGUNDA cuenta de zonas, con la formula vieja escrita
 * a mano (`Math.ceil(equipos / 4)`), mientras el sorteo ya usaba `zonasDeUnTorneo`. Con 8, 16 y 32
 * equipos coincidian por casualidad; con 18 el sorteo armaba 3 zonas y esta cuenta esperaba 5, asi que
 * la llave se armaba sobre un torneo que no existia. Ahora la cuenta es UNA sola, la del sorteo.
 */
export function getWorldCupGroupCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament || tournament.format !== "world_cup") return 0;
  return zonasDeUnTorneo("world_cup", Math.max(tournament.max_teams ?? teamCount, teamCount, 4));
}

/**
 * CUANTOS MEJORES TERCEROS CLASIFICAN.
 *
 * Con 6 zonas de 4 equipos pasan 12 (los dos primeros de cada zona) y el cuadro es de 16: faltan 4, y
 * esos cuatro son los MEJORES TERCEROS. Es el formato oficial del Mundial de 1986 a 1994.
 * Con 3 zonas de 4 pasan 6 y el cuadro es de 8: clasifican los 2 mejores terceros, que es exactamente
 * el formato de la Copa America de 12 equipos.
 *
 * Nunca pueden ser mas que la cantidad de zonas (de cada zona sale un tercero solo), y si la cuenta no
 * cierra justo, lo que sobra queda como lugar libre, igual que antes.
 */
export function getBestThirdCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament || tournament.format !== "world_cup") return 0;
  const zonas = getWorldCupGroupCount(tournament, teamCount);
  if (zonas < 3) return 0;
  const directos = zonas * 2;
  return Math.min(nextPowerOfTwo(directos) - directos, zonas);
}

export function getQualifiedTeamCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament) return nextPowerOfTwo(teamCount);
  if (tournament.format === "world_cup") return nextPowerOfTwo(getWorldCupGroupCount(tournament, teamCount) * 2);
  if (tournament.format === "knockout") return nextPowerOfTwo(tournament.max_teams ?? teamCount);
  return 0;
}

export function getKnockoutBracketSize(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament) return nextPowerOfTwo(teamCount);
  if (tournament.format === "league") return 0;
  return getQualifiedTeamCount(tournament, teamCount);
}

export function getRoundLabelBySize(size: number) {
  const labels: Record<number, string> = {
    32: "16avos",
    16: "Octavos",
    8: "Cuartos",
    4: "Semis",
    2: "Final"
  };
  return labels[size] ?? `${size} equipos`;
}

export function getKnockoutRoundLabels(bracketSize: number) {
  const labels: string[] = [];
  for (let size = nextPowerOfTwo(bracketSize); size >= 2; size = size / 2) {
    labels.push(getRoundLabelBySize(size));
  }
  return labels;
}

/**
 * Los clasificados de un grupo.
 *
 * El calculo se mudo a `lib/standings.ts`. Aca vivia una de las cuatro copias del mismo codigo, y
 * estas cuatro copias alimentan cosas distintas: esta decide quien avanza en el portal, otra
 * decide quien avanza de verdad en `advanceTournamentBracket`, otra dibuja la tabla publica y
 * otra la del panel de administracion. Teniendo una sola implementacion no pueden divergir.
 *
 * Se mantiene el nombre y la firma para no tocar a quien ya la llama.
 */
export function getQualifiersFromGroup(groupTeams: ArenaTeam[], groupMatches: ArenaMatch[], slots = 2) {
  return qualifiedFromGroup(groupTeams, groupMatches, slots);
}
