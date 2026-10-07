"use client";

/*
 * teamBadgeCardImage, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import type { AccountEntitlement, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest } from "@/lib/types";

export function teamBadgeCardImage(team?: ArenaTeam | null) {
  return team?.badge_card_url || team?.badge_icon_url || team?.badge_url || "";
}


export const tournamentNameMaxLength = 34;


export function compactTournamentName(name?: string | null, maxLength = tournamentNameMaxLength) {
  const cleanName = String(name || "").replace(/\s+/g, " ").trim();
  if (!cleanName) return "Torneo";
  return cleanName.length > maxLength ? `${cleanName.slice(0, Math.max(1, maxLength - 1)).trimEnd()}...` : cleanName;
}
