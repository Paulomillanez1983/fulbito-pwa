"use client";

import { nombreDeZona, type DrawResult } from "@/lib/draw";
import type { ArenaTeam } from "@/lib/types";

/**
 * Las ayudas puras del sorteo, en su propio archivo.
 *
 * Eran parte del panel del sorteo; se separaron porque adentro de `arena-experience.tsx` empujaban
 * el archivo contra su presupuesto de tamano.
 *
 * OJO: el BOLILLERO 3D QUE VIVIA ACA (three.js) SE RETIRO. Habia dos maquinas para el mismo sorteo
 * -esta y la que se dibuja para la transmision- y encima distintas: lo que el organizador veia en su
 * pantalla no era lo que salia al canal. Ahora hay UNA sola, `DrawMachineCanvas`, que es la que se
 * transmite y la que se ve en la app.
 *
 * Este archivo queda con el tipo `DrawReveal` y las cuatro ayudas que solo usa el sorteo.
 */

export type DrawReveal = {
  team: DrawResult["teams"][number];
  destination: string;
  index: number;
  total: number;
} | null;

export function buildSimulatedDrawTeams(teams: ArenaTeam[], maxTeams: number) {
  const plannedCount = Math.max(4, maxTeams, teams.length);
  // El escudo va tal cual: para las bolillas de la simulacion alcanza, y la version "card" la
  // arma la pantalla (no esta disponible desde aca).
  const nextTeams = teams.map((team) => ({ ...team }));
  for (let index = nextTeams.length; index < plannedCount; index += 1) {
    const teamNumber = index + 1;
    nextTeams.push({
      id: `demo-team-${teamNumber}`,
      name: `Equipo demo ${String(teamNumber).padStart(2, "0")}`,
      slug: `equipo-demo-${teamNumber}`,
      short_name: `D${String(teamNumber).padStart(2, "0")}`,
      badge_url: null,
      primary_color: index % 2 === 0 ? "#34c9ff" : "#f1c75b",
      neighborhood: "Demo",
      home_venue_id: null,
      points: 0,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDiff: 0
    });
  }
  return nextTeams;
}

export function resolveDrawRoundLabel(teamTotal: number) {
  const size = Math.pow(2, Math.ceil(Math.log2(Math.max(2, teamTotal))));
  if (size >= 16) return "Octavos";
  if (size === 8) return "Cuartos";
  if (size === 4) return "Semis";
  return "Final";
}

export function resolveDrawDurationSeconds(teamTotal: number) {
  const total = Math.max(2, teamTotal || 0);
  return Math.max(35, Math.min(75, Math.round(24 + total * 2.1)));
}

export function findDrawDestination(draw: DrawResult, team: DrawResult["teams"][number]) {
  const group = draw.groups.find((item) => item.teams.some((groupTeam) => groupTeam.id === team.id));
  if (group) return nombreDeZona(group.code);
  const bracketSlot = draw.bracket.find((slot) => slot.home === team.shortName || slot.away === team.shortName);
  if (bracketSlot) {
    const side = bracketSlot.home === team.shortName ? "local" : "visitante";
    return `${bracketSlot.label} / ${side}`;
  }
  return "Sin asignar";
}
