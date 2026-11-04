"use client";

/*
 * FriendlyFormationPreview, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import type { CSSProperties, FormEvent, ReactNode } from "react";
import { TeamCrest, formatDate, matchRoundLabel, matchRoundNumber, teamBadgeImage } from "@/components/torneo/piezas-partido";
import type { AccountEntitlement, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest } from "@/lib/types";
import { buildFormationSlotPlayers, computeTeamRating, formationPresets, getFormationPreset, type FormationSlot } from "@/components/arena/formaciones";
import { PlayerAvatar } from "@/components/player-avatar";

export function FriendlyFormationPreview({
  active = false,
  formation,
  mode,
  players,
  team
}: {
  active?: boolean;
  formation?: ArenaData["teamFormations"][number] | null;
  mode: FieldMode;
  players: ArenaPlayer[];
  team?: ArenaTeam | null;
}) {
  if (!team) return null;
  const savedMode = formation?.field_mode ?? mode;
  const savedPresetId = formation?.formation && formationPresets[savedMode].some((preset) => preset.id === formation.formation)
    ? formation.formation
    : formationPresets[savedMode][0].id;
  const preset = getFormationPreset(savedMode, savedPresetId);
  const slotPlayers = buildFormationSlotPlayers(players, formation?.slot_order ?? [], preset.slots.length);

  return (
    <article className={`friendly-formation-preview ${active ? "is-active" : ""}`}>
      <header>
        <TeamCrest team={team} />
        <div>
          <span>{savedMode} / {preset.shape}</span>
          <strong>{team.name}</strong>
          <small>{players.length} jugadores cargados</small>
        </div>
      </header>
      <div className="friendly-mini-pitch" aria-label={`Formacion de ${team.name}`}>
        <span className="pitch-goal pitch-goal--top" />
        <span className="pitch-goal pitch-goal--bottom" />
        <span className="pitch-box pitch-box--top" />
        <span className="pitch-box pitch-box--bottom" />
        <span className="pitch-circle" />
        {preset.slots.map((slot, index) => {
          const player = slotPlayers[index];
          return (
            <span
              className={`friendly-mini-slot ${player ? "is-filled" : "is-empty"}`}
              key={`${team.id}-${savedMode}-${slot.label}-${index}`}
              style={{ "--x": `${slot.x}%`, "--y": `${slot.y}%`, "--depth": slot.y } as CSSProperties}
              title={player?.display_name ?? slot.label}
            >
              <PlayerAvatar player={player} />
              <b>{player?.jersey_number ?? index + 1}</b>
              <small>{player?.alias || player?.display_name || slot.label}</small>
            </span>
          );
        })}
      </div>
    </article>
  );
}
