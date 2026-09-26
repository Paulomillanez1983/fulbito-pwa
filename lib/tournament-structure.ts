import type { ArenaMatch, ArenaTeam, ArenaTournament } from "@/lib/types";
import { qualifiedFromGroup } from "@/lib/standings";

export function nextPowerOfTwo(value: number) {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(2, value))));
}

export function getWorldCupGroupCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament || tournament.format !== "world_cup") return 0;
  return Math.max(1, Math.ceil(Math.max(tournament.max_teams ?? teamCount, teamCount, 4) / 4));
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
