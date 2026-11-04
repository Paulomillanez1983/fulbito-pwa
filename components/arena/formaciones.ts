/*
 * FORMACIONES Y PUNTAJE DE EQUIPO (27/10/2026)
 *
 * Extraído de `arena-experience.tsx` para que la pantalla vuelva a entrar en su tope de peso
 * (270.000 bytes; estaba en 275.003). El tope existe para que la pantalla no se vuelva un monolito.
 *
 * Lo que se movió es lo que NO es pantalla: los presets de formación (datos puros) y el cálculo de
 * puntaje de un equipo. Nada cambió de comportamiento: los mismos objetos y las mismas cuentas.
 */
import type { ArenaMatch, ArenaPlayer, ArenaTeam, FieldMode, FriendlyMatch } from "@/lib/types";

export type FormationSlot = { x: number; y: number; label: string };
export type FormationPreset = { id: string; name: string; shape: string; slots: FormationSlot[] };

export function getFormationPreset(mode: FieldMode, presetId: string): FormationPreset {
  return formationPresets[mode].find((preset) => preset.id === presetId) ?? formationPresets[mode][0];
}

export function buildFormationSlotPlayers(players: ArenaPlayer[], slotOrder: string[], slotCount: number): Array<ArenaPlayer | null> {
  const byId = new Map(players.map((player) => [player.id, player]));
  const used = new Set<string>();
  return Array.from({ length: slotCount }, (_, index) => {
    const orderedId = slotOrder[index];
    const orderedPlayer = orderedId ? byId.get(orderedId) : null;
    if (orderedPlayer && !used.has(orderedPlayer.id)) {
      used.add(orderedPlayer.id);
      return orderedPlayer;
    }
    const fallback = players.find((player) => !used.has(player.id));
    if (!fallback) return null;
    used.add(fallback.id);
    return fallback;
  });
}

export const formationPresets: Record<FieldMode, FormationPreset[]> = {
  "5v5": [
    {
      id: "5-2-1-1",
      name: "Compacta",
      shape: "2-1-1",
      slots: [
        { x: 50, y: 86, label: "ARQ" },
        { x: 30, y: 62, label: "DEF" },
        { x: 70, y: 62, label: "DEF" },
        { x: 50, y: 41, label: "VOL" },
        { x: 50, y: 20, label: "DEL" }
      ]
    },
    {
      id: "5-1-2-1",
      name: "Control",
      shape: "1-2-1",
      slots: [
        { x: 50, y: 86, label: "ARQ" },
        { x: 50, y: 63, label: "DEF" },
        { x: 34, y: 42, label: "VOL" },
        { x: 66, y: 42, label: "VOL" },
        { x: 50, y: 20, label: "DEL" }
      ]
    },
    {
      id: "5-1-1-2",
      name: "Presion",
      shape: "1-1-2",
      slots: [
        { x: 50, y: 86, label: "ARQ" },
        { x: 50, y: 64, label: "DEF" },
        { x: 50, y: 44, label: "VOL" },
        { x: 35, y: 20, label: "DEL" },
        { x: 65, y: 20, label: "DEL" }
      ]
    }
  ],
  "7v7": [
    {
      id: "7-3-2-1",
      name: "Equilibrada",
      shape: "3-2-1",
      slots: [
        { x: 50, y: 87, label: "ARQ" },
        { x: 23, y: 68, label: "DEF" },
        { x: 50, y: 64, label: "DEF" },
        { x: 77, y: 68, label: "DEF" },
        { x: 34, y: 43, label: "VOL" },
        { x: 66, y: 43, label: "VOL" },
        { x: 50, y: 20, label: "DEL" }
      ]
    },
    {
      id: "7-2-3-1",
      name: "Posesion",
      shape: "2-3-1",
      slots: [
        { x: 50, y: 87, label: "ARQ" },
        { x: 35, y: 66, label: "DEF" },
        { x: 65, y: 66, label: "DEF" },
        { x: 24, y: 43, label: "VOL" },
        { x: 50, y: 39, label: "VOL" },
        { x: 76, y: 43, label: "VOL" },
        { x: 50, y: 18, label: "DEL" }
      ]
    },
    {
      id: "7-2-2-2",
      name: "Ataque",
      shape: "2-2-2",
      slots: [
        { x: 50, y: 87, label: "ARQ" },
        { x: 35, y: 66, label: "DEF" },
        { x: 65, y: 66, label: "DEF" },
        { x: 34, y: 43, label: "VOL" },
        { x: 66, y: 43, label: "VOL" },
        { x: 35, y: 20, label: "DEL" },
        { x: 65, y: 20, label: "DEL" }
      ]
    }
  ],
  "11v11": [
    {
      id: "11-4-3-3",
      name: "4-3-3",
      shape: "4-3-3",
      slots: [
        { x: 50, y: 88, label: "ARQ" },
        { x: 18, y: 70, label: "DEF" },
        { x: 38, y: 72, label: "DEF" },
        { x: 62, y: 72, label: "DEF" },
        { x: 82, y: 70, label: "DEF" },
        { x: 28, y: 50, label: "VOL" },
        { x: 50, y: 48, label: "VOL" },
        { x: 72, y: 50, label: "VOL" },
        { x: 24, y: 25, label: "DEL" },
        { x: 50, y: 18, label: "DEL" },
        { x: 76, y: 25, label: "DEL" }
      ]
    },
    {
      id: "11-4-4-2",
      name: "4-4-2",
      shape: "4-4-2",
      slots: [
        { x: 50, y: 88, label: "ARQ" },
        { x: 18, y: 70, label: "DEF" },
        { x: 38, y: 72, label: "DEF" },
        { x: 62, y: 72, label: "DEF" },
        { x: 82, y: 70, label: "DEF" },
        { x: 20, y: 47, label: "VOL" },
        { x: 40, y: 49, label: "VOL" },
        { x: 60, y: 49, label: "VOL" },
        { x: 80, y: 47, label: "VOL" },
        { x: 38, y: 20, label: "DEL" },
        { x: 62, y: 20, label: "DEL" }
      ]
    },
    {
      id: "11-3-5-2",
      name: "3-5-2",
      shape: "3-5-2",
      slots: [
        { x: 50, y: 88, label: "ARQ" },
        { x: 28, y: 70, label: "DEF" },
        { x: 50, y: 72, label: "DEF" },
        { x: 72, y: 70, label: "DEF" },
        { x: 15, y: 48, label: "VOL" },
        { x: 34, y: 48, label: "VOL" },
        { x: 50, y: 43, label: "VOL" },
        { x: 66, y: 48, label: "VOL" },
        { x: 85, y: 48, label: "VOL" },
        { x: 38, y: 20, label: "DEL" },
        { x: 62, y: 20, label: "DEL" }
      ]
    }
  ]
};

export function computeTeamRating(team: ArenaTeam, matches: ArenaMatch[], friendlies: FriendlyMatch[]) {
  let played = 0;
  let wins = 0;
  let draws = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;

  function addResult(homeId: string | null, awayId: string | null, homeScore: number | null, awayScore: number | null, weight: number) {
    if (homeScore === null || awayScore === null) return;
    const isHome = homeId === team.id;
    const isAway = awayId === team.id;
    if (!isHome && !isAway) return;
    played += weight;
    const own = isHome ? homeScore : awayScore;
    const rival = isHome ? awayScore : homeScore;
    goalsFor += own * weight;
    goalsAgainst += rival * weight;
    if (own > rival) wins += weight;
    if (own === rival) draws += weight;
  }

  matches.forEach((match) => {
    if (match.status !== "final") return;
    addResult(match.home_team_id, match.away_team_id, match.home_score, match.away_score, 1);
  });
  friendlies.forEach((match) => {
    if (match.status !== "final") return;
    addResult(match.home_team_id, match.away_team_id, match.home_score, match.away_score, 0.65);
  });

  const points = wins * 3 + draws;
  const form = played ? points / (played * 3) : 0;
  const goalBoost = Math.max(-10, Math.min(16, (goalsFor - goalsAgainst) * 1.5));
  const rating = Math.max(42, Math.min(94, Math.round(48 + form * 34 + Math.min(played, 10) * 1.4 + goalBoost)));
  const stars = Math.max(1, Math.min(5, Math.round(rating / 20)));
  const tier = rating >= 82 ? "oro" : rating >= 68 ? "plata" : "bronce";
  return { rating, stars, tier, played: Math.round(played), wins: Math.round(wins), goalsFor: Math.round(goalsFor), goalsAgainst: Math.round(goalsAgainst) };
}
