"use client";

/*
 * CompetitionBracket, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Agrupa el renderizado de eliminatorias, lados de la llave y calculo del campeon.
 */

import { useMemo, useState } from "react";
import type { ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament } from "@/lib/types";
import { compactTournamentName } from "@/lib/tournament-display";
import { cupTierCatalog, type CupTier } from "@/lib/cup-tier-catalog";
import { TeamCrest } from "@/components/torneo/piezas-partido";
import { CupTierSelector } from "@/components/torneo/cup-tier-selector";
import { FulbitoFanCup } from "@/components/torneo/fulbito-fan-cup";
import { ChampionCard } from "@/components/torneo/champion-card";

function normalizeKnockoutRound(value: string) {
  const text = value.toLowerCase();
  if (text.includes("16") || text.includes("dieciseis")) return "16avos";
  if (text.includes("octav")) return "Octavos";
  if (text.includes("cuart")) return "Cuartos";
  if (text.includes("semi")) return "Semis";
  if (text.includes("final")) return "Final";
  return "";
}

function matchKnockoutRound(match: ArenaMatch) {
  if (match.phase === "groups" || match.group_code) return "";
  return normalizeKnockoutRound(`${match.phase} ${match.round_name}`);
}

function getMatchWinnerId(match: ArenaMatch) {
  if (match.status !== "final" || match.home_score === null || match.away_score === null) return null;
  if (match.home_score === match.away_score) return null;
  return match.home_score > match.away_score ? match.home_team_id : match.away_team_id;
}

function getRoundParticipants(roundLabel: string, matches: ArenaMatch[], teamsById: Map<string, ArenaTeam>) {
  const roundMatches = matches.filter((match) => matchKnockoutRound(match) === roundLabel);
  if (roundMatches.length) {
    return roundMatches.flatMap((match) => [match.home_team_id, match.away_team_id])
      .filter((teamId): teamId is string => Boolean(teamId))
      .map((teamId) => teamsById.get(teamId))
      .filter((team): team is ArenaTeam => Boolean(team));
  }

  const previousRoundByRound: Record<string, string> = {
    Final: "Semis",
    Semis: "Cuartos",
    Cuartos: "Octavos",
    Octavos: "16avos"
  };
  const previousRound = previousRoundByRound[roundLabel];
  if (!previousRound) return [];
  const previousMatches = matches.filter((match) => matchKnockoutRound(match) === previousRound);
  if (!previousMatches.length) return [];
  const winners = previousMatches.map(getMatchWinnerId);
  if (winners.some((teamId) => !teamId)) return [];
  return winners
    .filter((teamId): teamId is string => Boolean(teamId))
    .map((teamId) => teamsById.get(teamId))
    .filter((team): team is ArenaTeam => Boolean(team));
}

function getTournamentChampion(matches: ArenaMatch[], teamsById: Map<string, ArenaTeam>) {
  const finalMatch = matches.find((match) => matchKnockoutRound(match) === "Final" && getMatchWinnerId(match));
  const winnerId = finalMatch ? getMatchWinnerId(finalMatch) : null;
  return winnerId ? teamsById.get(winnerId) ?? null : null;
}

function getCupRoundLabel(label: string) {
  const labels: Record<string, string> = {
    Final: "Finalistas",
    Semis: "Semis",
    Cuartos: "Cuartos",
    Octavos: "Octavos",
    "16avos": "16avos"
  };
  return labels[label] ?? label;
}

function CupBracketSide({
  side,
  rounds,
  matches,
  teamsById,
  onTeamOpen
}: {
  side: "left" | "right";
  rounds: Array<{ label: string; slots: number }>;
  matches: ArenaMatch[];
  teamsById: Map<string, ArenaTeam>;
  onTeamOpen: (teamId: string) => void;
}) {
  const centerOutRounds = [...rounds].reverse();
  return (
    <div className={`cup-bracket-side cup-bracket-side--${side}`}>
      {centerOutRounds.map((round) => {
        const sideSlots = round.label === "Final" ? 1 : Math.max(1, Math.ceil(round.slots / 2));
        const visibleSlots = Math.min(sideSlots, 8);
        const participants = getRoundParticipants(round.label, matches, teamsById);
        const sideOffset = side === "left" ? 0 : sideSlots;
        return (
          <article className="cup-stage" key={`${side}-${round.label}`}>
            <header>
              <strong>{getCupRoundLabel(round.label)}</strong>
              <span>{sideSlots} cupos</span>
            </header>
            <div>
              {Array.from({ length: visibleSlots }).map((_, slotIndex) => {
                const team = participants[sideOffset + slotIndex] ?? null;
                return (
                  <button className="cup-slot" disabled={!team} key={`${side}-${round.label}-${slotIndex}`} onClick={() => team && onTeamOpen(team.id)} type="button">
                    {team ? <TeamCrest team={team} /> : <i />}
                    <span>{team?.short_name ?? "Pendiente"}</span>
                  </button>
                );
              })}
              {sideSlots > visibleSlots ? <small>+{sideSlots - visibleSlots} cruces</small> : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function CompetitionBracket({
  matches,
  rounds,
  teams,
  players,
  tournament,
  onTeamOpen
}: {
  matches: ArenaMatch[];
  rounds: Array<{ label: string; slots: number }>;
  teams: ArenaTeam[];
  players: ArenaPlayer[];
  tournament?: ArenaTournament | null;
  onTeamOpen: (teamId: string) => void;
}) {
  const [cupTier, setCupTier] = useState<CupTier>("local");
  const teamsById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const champion = getTournamentChampion(matches, teamsById);
  const hasLocalChampion = Boolean(champion);
  const isChampion = Boolean(champion);
  const activeTier = cupTierCatalog.find((tier) => tier.id === cupTier) ?? cupTierCatalog[0];
  const competitionName = tournament?.name ?? "Copa del Hincha";
  const compactCompetitionName = compactTournamentName(competitionName, 32);
  const trophyLabel = cupTier === "local" ? compactCompetitionName : activeTier.trophyLabel;
  const summaryTitle = cupTier === "local" ? compactCompetitionName : activeTier.title;
  const summaryDescription = cupTier === "local"
    ? "Esta es la copa que creo el organizador. Los clasificados aparecen en eliminatorias solo cuando el torneo los genere o cuando los cruces tengan resultados."
    : activeTier.description;
  return (
    <section className="competition-bracket">
      <header>
        <span>Eliminatorias</span>
        <strong>Camino a la final</strong>
      </header>
      <CupTierSelector active={cupTier} hasLocalChampion={hasLocalChampion} onChange={setCupTier} />
      <article className="cup-tier-summary">
        <span>{activeTier.eyebrow}</span>
        <strong>{summaryTitle}</strong>
        <p>{summaryDescription}</p>
      </article>
      <div className="competition-cup-bracket">
        <div className="competition-cup-bracket__field">
          <CupBracketSide matches={matches} onTeamOpen={onTeamOpen} rounds={rounds} side="left" teamsById={teamsById} />
          <div className="cup-trophy" aria-label="Copa Fulbito">
            <div className="cup-trophy__halo" />
            <div className="cup-trophy__model">
              <FulbitoFanCup tier={cupTier} />
            </div>
            <span title={cupTier === "local" ? competitionName : trophyLabel}>{trophyLabel}</span>
          </div>
          <CupBracketSide matches={matches} onTeamOpen={onTeamOpen} rounds={rounds} side="right" teamsById={teamsById} />
        </div>
        <ChampionCard champion={champion} competitionName={competitionName} isChampion={isChampion} onTeamOpen={onTeamOpen} players={players} tier={activeTier} />
      </div>
    </section>
  );
}
