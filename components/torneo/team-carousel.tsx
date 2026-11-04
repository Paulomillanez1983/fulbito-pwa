"use client";

/*
 * TeamCarousel, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import { TeamCrest, formatDate, matchRoundLabel, matchRoundNumber, teamBadgeImage } from "@/components/torneo/piezas-partido";
import type { AccountEntitlement, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest } from "@/lib/types";

export function TeamCarousel({
  teams,
  selectedTeamId,
  onSelect
}: {
  teams: ArenaTeam[];
  selectedTeamId?: string;
  onSelect: (teamId: string) => void;
}) {
  if (!teams.length) return null;
  return (
    <section className="team-carousel" aria-label="Selector de mis equipos">
      <header>
        <span>Mis equipos</span>
        <strong>{teams.length} clubes</strong>
      </header>
      <div className="team-carousel__track">
        {teams.map((team) => {
          const selected = team.id === selectedTeamId;
          return (
            <button
              aria-pressed={selected}
              className={`team-switch-card ${selected ? "is-active" : ""}`}
              key={team.id}
              onClick={() => onSelect(team.id)}
              type="button"
            >
              <TeamCrest team={team} size="large" />
              <span>{selected ? "Seleccionado" : "Cambiar club"}</span>
              <strong>{team.name}</strong>
              <small>{team.neighborhood ?? "Barrio"} / {team.played ?? 0} PJ</small>
              <b>{team.points ?? 0} pts</b>
            </button>
          );
        })}
      </div>
    </section>
  );
}
