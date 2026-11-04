"use client";

/*
 * ChampionCard, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Gamepad2,
  LoaderCircle,
  LocateFixed,
  GraduationCap,
  MapPinned,
  Plus,
  RadioTower,
  Repeat2,
  Save,
  Shield,
  ShieldCheck,
  Share2,
  Star,
  Trophy,
  UserCheck,
  UserMinus,
  Users,
  X
} from "lucide-react";
import { TeamCrest, formatDate, matchRoundLabel, matchRoundNumber, teamBadgeImage } from "@/components/torneo/piezas-partido";
import { cupTierCatalog, formatLabels, type CupTier } from "@/lib/cup-tier-catalog";
import type { AccountEntitlement, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest } from "@/lib/types";
import { PlayerAvatar } from "@/components/player-avatar";

export function ChampionCard({
  champion,
  competitionName,
  players,
  isChampion,
  tier,
  onTeamOpen
}: {
  champion?: ArenaTeam | null;
  competitionName: string;
  players: ArenaPlayer[];
  isChampion: boolean;
  tier: (typeof cupTierCatalog)[number];
  onTeamOpen: (teamId: string) => void;
}) {
  const championPlayers = champion ? players.filter((player) => player.team_id === champion.id) : [];
  const title = tier.id === "local" ? `Campeon de ${competitionName}` : tier.title;
  return (
    <button className="champion-card" disabled={!champion} onClick={() => champion && onTeamOpen(champion.id)} type="button">
      {champion ? <TeamCrest team={champion} size="large" /> : <span className="champion-card__empty-crest"><Trophy /></span>}
      <div>
        <span>{isChampion ? title : `${title} por definir`}</span>
        <strong>{champion?.name ?? "Campeon por definir"}</strong>
        <p>{champion ? `${champion.neighborhood ?? "Barrio"} / ${championPlayers.length} jugadores cargados` : "Cuando se juegue y cierre la final, el equipo campeon queda registrado aca."}</p>
        <div className="champion-card__roster">
          {championPlayers.slice(0, 7).map((player) => (
            <span key={player.id} title={player.display_name}>
              <PlayerAvatar player={player} />
            </span>
          ))}
          {!championPlayers.length ? <small>Plantel pendiente</small> : null}
        </div>
      </div>
      <ChevronRight />
    </button>
  );
}
