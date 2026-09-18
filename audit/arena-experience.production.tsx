"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Flag,
  Gamepad2,
  LoaderCircle,
  LocateFixed,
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
import { InstallAppButton } from "@/components/install-app-button";
import { LoginPanel } from "@/components/login-panel";
import { PaymentReturnModal, paymentReturnDetails } from "@/components/payment-return-modal";
import { FirstRunTutorial } from "@/components/first-run-tutorial";
import { FriendlyMatchDetail } from "@/components/friendly-match-detail";
import { PublicInteractiveDemo } from "@/components/public-interactive-demo";
import { StartGuidePanel } from "@/components/start-guide-panel";
import { UserMenu } from "@/components/user-menu";
import { GameTabbar, GameTopbar } from "@/components/game-navigation";
import { LiveStreamSafetyFields } from "@/components/live-stream-safety-fields";
import { VenuesScreen } from "@/components/venues-screen";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { buildTournamentDraw, type DrawResult } from "@/lib/draw";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import { hasAcceptedCurrentLegalVersions } from "@/lib/legal";
import { loadThreeModule } from "@/lib/load-three-module";
import { pickSponsorNavigationInterval, sponsorNavigationCooldownMs } from "@/lib/sponsor-navigation";
import { sanitizeInternalNext } from "@/lib/safe-next";
import { getLiveEventProvider, getLiveEventWatchUrl, streamProviderCta, streamProviderLabel } from "@/lib/streaming";
import { minorSafetyFromFormData } from "@/lib/stream-safety";
import { roleCatalog } from "@/lib/demo";
import { getRosterRule } from "@/lib/roster";
import { getKnockoutBracketSize } from "@/lib/tournament-structure";
import type { AccountEntitlement, AdCampaign, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest, SupportMessage, SupportTicket, UserNotification } from "@/lib/types";
import { venueSurfaceSummary } from "@/lib/venue-options";
import { venueFounderPromoCopy } from "@/lib/venue-promotions";
import { distanceKm, hasVenueCoordinates, venuePriceSummary, venueReservationWhatsappUrl, type VenueGeoPoint } from "@/lib/venues/public-venue";

const ArenaActions = dynamic(() => import("@/components/arena-actions").then((mod) => mod.ArenaActions), {
  ssr: false,
  loading: () => null
});
const PaymentConsole = dynamic(() => import("@/components/payment-console").then((mod) => mod.PaymentConsole), {
  ssr: false,
  loading: () => null
});
const AdminRealtimeNotifications = dynamic(() => import("@/components/admin-realtime-notifications").then((mod) => mod.AdminRealtimeNotifications), {
  ssr: false,
  loading: () => null
});
const MatchReplayPanel = dynamic(() => import("@/components/match-replay-panel").then((mod) => mod.MatchReplayPanel), {
  ssr: false,
  loading: () => null
});
const ArenaAdBoards = dynamic(() => import("@/components/sponsor-experience").then((mod) => mod.ArenaAdBoards), {
  ssr: false,
  loading: () => null
});
const SponsorSplashOverlay = dynamic(() => import("@/components/sponsor-experience").then((mod) => mod.SponsorSplashOverlay), {
  ssr: false,
  loading: () => null
});
const SponsorShowpiece3D = dynamic(() => import("@/components/sponsor-experience").then((mod) => mod.SponsorShowpiece3D), {
  ssr: false,
  loading: () => null
});
type TabId = "home" | "matches" | "league" | "squad" | "venues";
type LeagueView = "classification" | "bracket";
type CupTier = "local" | "regional" | "provincial" | "world";
type SquadPanel = "field" | "formation" | "bench" | "invite" | "edit";
type DrawReveal = {
  team: DrawResult["teams"][number];
  destination: string;
  index: number;
  total: number;
} | null;

const tabs: Array<{ id: TabId; label: string; icon: typeof Gamepad2 }> = [
  { id: "home", label: "Inicio", icon: Gamepad2 },
  { id: "matches", label: "Partidos", icon: CalendarDays },
  { id: "league", label: "Torneo", icon: Trophy },
  { id: "squad", label: "Equipo", icon: Shield },
  { id: "venues", label: "Canchas", icon: MapPinned }
];

const benefitOverviewPlanCodes: BillingPlanCode[] = ["team_pro", "tournament_pro", "featured_venue", "sponsor"];

async function getBrowserSupabaseClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  return createSupabaseBrowserClient();
}

type ShareCardRenderers = typeof import("@/lib/share-card-renderers");
let shareCardRenderersPromise: Promise<ShareCardRenderers> | null = null;

function loadShareCardRenderers() {
  shareCardRenderersPromise ??= import("@/lib/share-card-renderers");
  return shareCardRenderersPromise;
}

function isTabId(value: unknown): value is TabId {
  return typeof value === "string" && tabs.some((tab) => tab.id === value);
}

const playableRoles: AppRole[] = ["player", "captain", "venue_owner", "organizer"];

const tournamentNameMaxLength = 34;

function compactTournamentName(name?: string | null, maxLength = tournamentNameMaxLength) {
  const cleanName = String(name || "").replace(/\s+/g, " ").trim();
  if (!cleanName) return "Torneo";
  return cleanName.length > maxLength ? `${cleanName.slice(0, Math.max(1, maxLength - 1)).trimEnd()}...` : cleanName;
}

function uniqueRoles(roles: AppRole[]) {
  return Array.from(new Set(roles));
}

function sameRoles(left: AppRole[], right: AppRole[]) {
  if (left.length !== right.length) return false;
  return left.every((role, index) => role === right[index]);
}

const formatLabels = {
  league: "Liga por fechas",
  world_cup: "Mundial barrial",
  knockout: "Copa eliminatoria"
};

const cupTierCatalog: Array<{
  id: CupTier;
  label: string;
  eyebrow: string;
  trophyLabel: string;
  title: string;
  description: string;
}> = [
  {
    id: "local",
    label: "Copa del Hincha",
    eyebrow: "Cancha",
    trophyLabel: "Copa del Hincha",
    title: "Campeon de cancha",
    description: "El campeon local queda listo para recibir invitacion regional si acepta seguir compitiendo."
  },
  {
    id: "regional",
    label: "Regional 50 km",
    eyebrow: "Workgroup",
    trophyLabel: "Regional",
    title: "Campeones cercanos",
    description: "Reune campeones de canchas dentro de 50 km, con ida y vuelta para mover ambas sedes."
  },
  {
    id: "provincial",
    label: "Provincial",
    eyebrow: "Ascenso",
    trophyLabel: "Provincial",
    title: "Campeones regionales",
    description: "Los ganadores regionales pueden entrar a una copa provincial con historial permanente."
  },
  {
    id: "world",
    label: "Fulbito Cup",
    eyebrow: "Maximo logro",
    trophyLabel: "Fulbito Cup",
    title: "Copa Fulbito nacional",
    description: "La competencia mayor: campeones provinciales compiten por el titulo anual de Fulbito."
  }
];

const fulbitoLiveChannelUrl = "https://www.youtube.com/@FulbitoLIVE?sub_confirmation=1";
const fulbitoKickChannelUrl = "https://kick.com/fulbitolatam";
const youtubeFollowStorageKey = "fulbito-youtube-followed";

function useYouTubeFollowState() {
  const [followed, setFollowed] = useState(false);

  useEffect(() => {
    setFollowed(window.localStorage.getItem(youtubeFollowStorageKey) === "1");

    function syncFollowState() {
      setFollowed(window.localStorage.getItem(youtubeFollowStorageKey) === "1");
    }

    window.addEventListener("fulbito:youtube-followed", syncFollowState);
    return () => window.removeEventListener("fulbito:youtube-followed", syncFollowState);
  }, []);

  function markFollowed() {
    window.localStorage.setItem(youtubeFollowStorageKey, "1");
    setFollowed(true);
    window.dispatchEvent(new Event("fulbito:youtube-followed"));
  }

  return { followed, markFollowed };
}

function YouTubeLogo({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" className="youtube-logo" height={size} viewBox="0 0 28 20" width={Math.round(size * 1.4)}>
      <path d="M27.4 3.1A3.5 3.5 0 0 0 25 .6C22.8 0 14 0 14 0S5.2 0 3 .6A3.5 3.5 0 0 0 .6 3.1 36.5 36.5 0 0 0 0 10a36.5 36.5 0 0 0 .6 6.9A3.5 3.5 0 0 0 3 19.4c2.2.6 11 .6 11 .6s8.8 0 11-.6a3.5 3.5 0 0 0 2.4-2.5A36.5 36.5 0 0 0 28 10a36.5 36.5 0 0 0-.6-6.9Z" fill="#ff0033" />
      <path d="M11.2 14.3V5.7L18.5 10l-7.3 4.3Z" fill="#fff" />
    </svg>
  );
}

function KickLogo({ size = 22 }: { size?: number }) {
  return (
    <span aria-hidden="true" className="kick-logo" style={{ "--kick-logo-size": `${size}px` } as CSSProperties}>
      K
    </span>
  );
}

const positionLabels: Record<string, string> = {
  ARQ: "Arquero",
  DEF: "Defensa",
  VOL: "Volante",
  DEL: "Delantero"
};

type FormationSlot = { x: number; y: number; label: string };
type FormationPreset = { id: string; name: string; shape: string; slots: FormationSlot[] };
type GeoPoint = VenueGeoPoint;

const formationPresets: Record<FieldMode, FormationPreset[]> = {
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

function getFormationPreset(mode: FieldMode, presetId: string) {
  return formationPresets[mode].find((preset) => preset.id === presetId) ?? formationPresets[mode][0];
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function isMobileShareRuntime() {
  if (typeof navigator === "undefined") return false;
  const userAgent = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
}

function whatsappShareHref(text: string) {
  const encoded = encodeURIComponent(text);
  return isMobileShareRuntime() ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function friendlyInviteCode(team: ArenaTeam) {
  return `${slugify(team.short_name || team.name)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function friendlyInviteHref(match: FriendlyMatch) {
  if (typeof window === "undefined") return "";
  const url = `${window.location.origin}/f/${encodeURIComponent(match.invite_code)}?share=club-v2`;
  const host = match.homeTeam?.name ?? "Mi club";
  const field = fieldModeCompactLabel(match.field_mode);
  const venue = match.venue?.name ? ` en ${match.venue.name}` : "";
  const text = `${host} te invita a jugar un amistoso ${field}${venue}. Abrilo en Fulbito Arena, elegi tu equipo y acepta el desafio: ${url}`;
  return whatsappShareHref(text);
}

function friendlyShareHref(match: FriendlyMatch) {
  if (typeof window === "undefined") return "";
  if (match.status === "open") return friendlyInviteHref(match);
  const url = `${window.location.origin}/f/${encodeURIComponent(match.invite_code)}?share=match`;
  const home = match.homeTeam?.name ?? "Local";
  const away = match.awayTeam?.name ?? "Visitante";
  const venue = match.venue?.name ? ` en ${match.venue.name}` : " con cancha a confirmar";
  const result = friendlyResultLabel(match);
  const status = result ? `resultado ${result}` : "amistoso confirmado";
  const text = `${home} vs ${away}: ${status} ${fieldModeCompactLabel(match.field_mode)} para ${formatDate(match.scheduled_at)}${venue}. Seguilo en Fulbito Arena: ${url}`;
  return whatsappShareHref(text);
}

function friendlyResolvedStatus(match: FriendlyMatch): FriendlyMatch["status"] {
  if (["accepted", "scheduled", "result_pending"].includes(match.status) && !match.away_team_id) return "open";
  return match.status;
}
function friendlyStatusLabel(status: FriendlyMatch["status"]) {
  if (status === "open") return "busca rival";
  if (status === "accepted") return "confirmado";
  if (status === "scheduled") return "programado";
  if (status === "result_pending") return "cargar resultado";
  if (status === "final") return "finalizado";
  if (status === "cancelled") return "cancelado";
  return status;
}

function fieldModeCompactLabel(mode: FieldMode | string) {
  return mode.replace("v", "vs");
}

function friendlyResultLabel(match: FriendlyMatch) {
  return match.status === "final" && match.home_score !== null && match.away_score !== null
    ? `${match.home_score} - ${match.away_score}`
    : "";
}

function friendlyIsExpired(match: FriendlyMatch, now = Date.now()) {
  if (match.status === "open") {
    return now - new Date(match.created_at).getTime() > 48 * 60 * 60 * 1000;
  }
  const resolvedStatus = friendlyResolvedStatus(match);
  if (["accepted", "scheduled", "result_pending"].includes(resolvedStatus) && match.scheduled_at) {
    return now - new Date(match.scheduled_at).getTime() > 2 * 24 * 60 * 60 * 1000;
  }
  return false;
}

function friendlyResultEnabled(match: FriendlyMatch, now = Date.now()) {
  return Boolean(match.scheduled_at && new Date(match.scheduled_at).getTime() <= now);
}

function teamBadgeImage(team?: ArenaTeam | null) {
  return team?.badge_icon_url || team?.badge_url || team?.badge_card_url || "";
}

function teamBadgeCardImage(team?: ArenaTeam | null) {
  return team?.badge_card_url || team?.badge_icon_url || team?.badge_url || "";
}

function playerAvatarImage(player?: ArenaPlayer | null) {
  return player?.avatar_url || player?.photo_url || player?.card_photo_url || "";
}

function playerCardImage(player?: ArenaPlayer | null) {
  return player?.card_photo_url || player?.photo_url || player?.avatar_url || "";
}

function formatDate(value: string | null) {
  if (!value) return "A confirmar";
  const source = new Date(value);
  const argentinaTime = new Date(source.getTime() - 3 * 60 * 60 * 1000);
  const days = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = days[argentinaTime.getUTCDay()];
  const date = String(argentinaTime.getUTCDate()).padStart(2, "0");
  const month = months[argentinaTime.getUTCMonth()];
  const hour = String(argentinaTime.getUTCHours()).padStart(2, "0");
  const minute = String(argentinaTime.getUTCMinutes()).padStart(2, "0");
  return `${day}, ${date} ${month}, ${hour}:${minute}`;
}

function combineDateTime(date: FormDataEntryValue | null, time: FormDataEntryValue | null) {
  const day = String(date || "");
  if (!day) return null;
  const clock = String(time || "20:00") || "20:00";
  return new Date(`${day}T${clock}:00`).toISOString();
}

function computeTeamRating(team: ArenaTeam, matches: ArenaMatch[], friendlies: FriendlyMatch[]) {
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

function playerLevel(player: ArenaPlayer) {
  const rating = Math.max(42, Math.min(91, 48 + player.goals * 4 - (player.red_cards ?? 0) * 6 - (player.yellow_cards ?? 0)));
  const tier = rating >= 82 ? "oro" : rating >= 68 ? "plata" : "bronce";
  return { rating, tier };
}

function groupTeams(teams: ArenaTeam[], size = 4) {
  return teams.reduce<ArenaTeam[][]>((groups, team, index) => {
    const groupIndex = Math.floor(index / size);
    groups[groupIndex] = groups[groupIndex] ?? [];
    groups[groupIndex].push(team);
    return groups;
  }, []);
}

function buildClassificationGroups({
  tournament,
  tournamentTeams,
  standings,
  teams
}: {
  tournament: ArenaTournament | null;
  tournamentTeams: ArenaTournamentTeam[];
  standings: ArenaTeam[];
  teams: ArenaTeam[];
}) {
  const rankedTeams = standings.length ? standings : teams;
  if (!tournament) return groupTeams(rankedTeams);
  const rows = tournamentTeams.filter((row) => row.tournament_id === tournament.id);
  if (tournament.format === "league") return [rankedTeams];

  const groupCodes = Array.from(new Set(rows.map((row) => row.group_code).filter(Boolean) as string[])).sort();
  if (!groupCodes.length) return groupTeams(rankedTeams);

  const rankedById = new Map(rankedTeams.map((team) => [team.id, team]));
  const fallbackById = new Map(teams.map((team) => [team.id, team]));
  return groupCodes.map((code) => {
    const groupRows = rows
      .filter((row) => row.group_code === code)
      .sort((left, right) => (left.seed ?? 999) - (right.seed ?? 999));
    return groupRows
      .map((row) => rankedById.get(row.team_id) ?? fallbackById.get(row.team_id))
      .filter((team): team is ArenaTeam => Boolean(team))
      .sort((left, right) =>
        (right.points ?? 0) - (left.points ?? 0) ||
        (right.goalDiff ?? 0) - (left.goalDiff ?? 0) ||
        (right.goalsFor ?? 0) - (left.goalsFor ?? 0) ||
        left.name.localeCompare(right.name)
      );
  });
}

function buildKnockoutRounds(teams: ArenaTeam[]) {
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(2, teams.length))));
  return buildKnockoutRoundsBySize(bracketSize);
}

function buildKnockoutRoundsBySize(size: number) {
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(2, size))));
  const labels: Record<number, string> = {
    32: "16avos",
    16: "Octavos",
    8: "Cuartos",
    4: "Semis",
    2: "Final"
  };
  const rounds: Array<{ label: string; slots: number }> = [];
  for (let size = bracketSize; size >= 2; size = size / 2) {
    rounds.push({ label: labels[size] ?? `${size} equipos`, slots: size });
  }
  return rounds;
}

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

function matchRoundNumber(match: Pick<ArenaMatch, "round_name" | "match_order">) {
  const roundMatch = String(match.round_name || "").match(/fecha\s+(\d+)/i);
  if (roundMatch) return Number(roundMatch[1]);
  return null;
}

function matchRoundLabel(match: Pick<ArenaMatch, "round_name" | "match_order">) {
  const round = matchRoundNumber(match);
  return round ? `Fecha ${round}` : match.round_name || "Fecha";
}

type RoundSummary = {
  key: string;
  label: string;
  roundNumber: number | null;
  matches: ArenaMatch[];
  finalCount: number;
  scheduledCount: number;
  firstScheduledAt: string | null;
};

function getRoundByeTeams(round: RoundSummary | null | undefined, teams: ArenaTeam[]) {
  if (!round || teams.length % 2 === 0) return [];
  const playingIds = new Set(
    round.matches
      .flatMap((match) => [match.home_team_id, match.away_team_id])
      .filter((teamId): teamId is string => Boolean(teamId))
  );
  return teams.filter((team) => !playingIds.has(team.id));
}

function roundByeLabel(round: RoundSummary | null | undefined, teams: ArenaTeam[]) {
  return getRoundByeTeams(round, teams).map((team) => team.short_name || team.name).join(", ");
}

function buildRoundSummaries(matches: ArenaMatch[]) {
  const groups = new Map<string, RoundSummary>();
  matches.forEach((match) => {
    if (!["league", "groups"].includes(match.phase)) return;
    const roundNumber = matchRoundNumber(match);
    const label = roundNumber ? `Fecha ${roundNumber}` : match.round_name || "Fecha";
    const key = roundNumber ? `round-${roundNumber}` : label.toLowerCase();
    const current = groups.get(key) ?? {
      key,
      label,
      roundNumber,
      matches: [],
      finalCount: 0,
      scheduledCount: 0,
      firstScheduledAt: null
    };
    current.matches.push(match);
    if (match.status === "final") current.finalCount += 1;
    if (match.status !== "cancelled" && match.status !== "postponed") current.scheduledCount += 1;
    if (match.scheduled_at && (!current.firstScheduledAt || new Date(match.scheduled_at).getTime() < new Date(current.firstScheduledAt).getTime())) {
      current.firstScheduledAt = match.scheduled_at;
    }
    groups.set(key, current);
  });

  return [...groups.values()]
    .map((summary) => ({
      ...summary,
      matches: [...summary.matches].sort((left, right) => left.match_order - right.match_order)
    }))
    .sort((left, right) =>
      (left.roundNumber ?? Number.MAX_SAFE_INTEGER) - (right.roundNumber ?? Number.MAX_SAFE_INTEGER) ||
      (left.matches[0]?.match_order ?? 0) - (right.matches[0]?.match_order ?? 0)
    );
}

function featuredRoundSummary(rounds: RoundSummary[]) {
  return rounds.find((round) => round.finalCount < round.matches.length) ?? rounds[rounds.length - 1] ?? null;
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

function buildSimulatedDrawTeams(teams: ArenaTeam[], maxTeams: number) {
  const plannedCount = Math.max(4, maxTeams, teams.length);
  const nextTeams = teams.map((team) => ({ ...team, badge_url: teamBadgeCardImage(team) || team.badge_url }));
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

function resolveDrawRoundLabel(teamTotal: number) {
  const size = Math.pow(2, Math.ceil(Math.log2(Math.max(2, teamTotal))));
  if (size >= 16) return "Octavos";
  if (size === 8) return "Cuartos";
  if (size === 4) return "Semis";
  return "Final";
}
function resolveDrawDurationSeconds(teamTotal: number) {
  const total = Math.max(2, teamTotal || 0);
  return Math.max(35, Math.min(75, Math.round(24 + total * 2.1)));
}
function findDrawDestination(draw: DrawResult, team: DrawResult["teams"][number]) {
  const group = draw.groups.find((item) => item.teams.some((groupTeam) => groupTeam.id === team.id));
  if (group) return `Grupo ${group.code}`;
  const bracketSlot = draw.bracket.find((slot) => slot.home === team.shortName || slot.away === team.shortName);
  if (bracketSlot) {
    const side = bracketSlot.home === team.shortName ? "local" : "visitante";
    return `${bracketSlot.label} / ${side}`;
  }
  return "Bombo principal";
}

function DrawBolillero3D({ active, balls, currentBall, revealKey }: { active: boolean; balls: Array<{ id: string; shortName: string }>; currentBall: string; revealKey: string }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ballSignature = balls.map((ball) => `${ball.id}:${ball.shortName}`).join("|");

  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    let cleanup = () => {};

    async function mountScene() {
      const mount = mountRef.current;
      if (!mount) return;
      const THREE = await loadThreeModule();
      if (cancelled || !mountRef.current) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
      camera.position.set(0, 0.12, 4.2);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.45));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      mount.appendChild(renderer.domElement);

      const geometries: import("three").BufferGeometry[] = [];
      const materials: import("three").Material[] = [];
      const textures: import("three").Texture[] = [];
      const addGeometry = <T extends import("three").BufferGeometry>(geometry: T) => {
        geometries.push(geometry);
        return geometry;
      };
      const addMaterial = <T extends import("three").Material>(material: T) => {
        materials.push(material);
        return material;
      };

      const makeBallTexture = (label: string, index: number) => {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const accent = ["#f0b73a", "#38d8ff", "#39df8a", "#f46a4d"][index % 4];
          const gradient = ctx.createRadialGradient(72, 54, 18, 128, 128, 132);
          gradient.addColorStop(0, "#ffffff");
          gradient.addColorStop(.28, "#fff5c9");
          gradient.addColorStop(.7, accent);
          gradient.addColorStop(1, "#5c3307");
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(128, 128, 120, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(6, 15, 22, .42)";
          ctx.lineWidth = 10;
          ctx.stroke();
          ctx.fillStyle = "rgba(5, 14, 20, .82)";
          ctx.beginPath();
          ctx.roundRect(50, 94, 156, 68, 28);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,.54)";
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = "#fff7c7";
          ctx.font = "900 42px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label.slice(0, 3).toUpperCase(), 128, 128, 136);
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 2;
        textures.push(texture);
        return texture;
      };

      const root = new THREE.Group();
      scene.add(root);

      const glassMaterial = addMaterial(new THREE.MeshPhysicalMaterial({
        color: 0xd9fbff,
        roughness: 0.04,
        metalness: 0,
        transmission: 0.42,
        transparent: true,
        opacity: 0.24,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        depthWrite: false
      }));
      const glass = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(1.18, 64, 48)), glassMaterial);
      root.add(glass);

      const rimMaterial = addMaterial(new THREE.MeshPhysicalMaterial({ color: 0xd7a536, roughness: 0.18, metalness: 0.74, clearcoat: 0.8 }));
      const innerRing = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(1.19, 0.024, 10, 96)), rimMaterial);
      innerRing.rotation.x = Math.PI / 2;
      root.add(innerRing);
      const outerRing = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(1.02, 0.018, 10, 96)), rimMaterial);
      outerRing.rotation.y = Math.PI / 2;
      root.add(outerRing);

      const visibleBalls = (balls.length ? balls : [{ id: "FA", shortName: "FA" }]).slice(0, 14);
      const ballMeshes = visibleBalls.map((ball, index) => {
        const material = addMaterial(new THREE.MeshPhysicalMaterial({
          map: makeBallTexture(ball.shortName, index),
          roughness: 0.28,
          metalness: 0.05,
          clearcoat: 0.72,
          clearcoatRoughness: 0.08
        }));
        const mesh = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(0.165, 32, 24)), material);
        const angle = (index / visibleBalls.length) * Math.PI * 2;
        mesh.position.set(Math.cos(angle) * 0.64, Math.sin(angle * 1.7) * 0.42, Math.sin(angle) * 0.5);
        mesh.userData.angle = angle;
        mesh.userData.speed = 0.55 + (index % 5) * 0.045;
        root.add(mesh);
        return mesh;
      });

      const exitMaterial = addMaterial(new THREE.MeshPhysicalMaterial({
        map: makeBallTexture(currentBall || "FA", 99),
        roughness: 0.25,
        metalness: 0.04,
        clearcoat: 0.82,
        clearcoatRoughness: 0.06
      }));
      const exitBall = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(0.2, 36, 28)), exitMaterial);
      exitBall.visible = false;
      scene.add(exitBall);

      const baseMaterial = addMaterial(new THREE.MeshPhysicalMaterial({ color: 0x07111a, roughness: 0.32, metalness: 0.48, clearcoat: 0.7 }));
      const base = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.96, 1.16, 0.18, 64)), baseMaterial);
      base.position.set(0, -1.25, 0);
      base.scale.z = 0.46;
      scene.add(base);
      const tube = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.048, 0.048, 0.78, 24)), glassMaterial);
      tube.position.set(1.2, -0.36, 0.16);
      tube.rotation.z = Math.PI / 2.8;
      tube.rotation.y = Math.PI / 2;
      scene.add(tube);

      const rimLight = new THREE.DirectionalLight(0x66f3ff, 2.15);
      rimLight.position.set(-2.4, 1.8, 3.2);
      scene.add(rimLight);
      const keyLight = new THREE.DirectionalLight(0xffdf84, 2.35);
      keyLight.position.set(2.2, 2.4, 3.6);
      scene.add(keyLight);
      scene.add(new THREE.AmbientLight(0xffffff, 0.72));
      const glow = new THREE.PointLight(0xffd56a, 1.2, 4.8);
      glow.position.set(0.2, 0.2, 2.1);
      scene.add(glow);

      const resize = () => {
        const rect = mount.getBoundingClientRect();
        const width = Math.max(180, Math.round(rect.width || mount.clientWidth || 220));
        const height = Math.max(180, Math.round(rect.height || mount.clientHeight || width));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(mount);
      const revealStartedAt = currentBall ? performance.now() : 0;

      const animate = () => {
        if (cancelled) return;
        if (!active && !currentBall) {
          renderer.render(scene, camera);
          return;
        }
        frame = window.requestAnimationFrame(animate);
        const now = performance.now();
        root.rotation.y += active ? 0.0085 : 0;
        root.rotation.x = -0.04 + Math.sin(now * 0.001) * 0.025;
        ballMeshes.forEach((mesh, index) => {
          const angle = Number(mesh.userData.angle) + now * 0.001 * Number(mesh.userData.speed);
          mesh.position.x = Math.cos(angle) * (0.5 + (index % 3) * 0.06);
          mesh.position.y = Math.sin(angle * 1.42 + index) * 0.44;
          mesh.position.z = Math.sin(angle) * 0.48;
          mesh.rotation.x += 0.028;
          mesh.rotation.y += 0.02;
        });
        if (currentBall && revealStartedAt) {
          const progress = Math.min(1, (now - revealStartedAt) / 1050);
          exitBall.visible = progress < 1;
          if (exitBall.visible) {
            exitBall.position.set(0.78 + progress * 0.82, -0.24 - progress * 0.36, 0.18 + progress * 0.04);
            exitBall.scale.setScalar(0.75 + Math.sin(progress * Math.PI) * 0.34);
            exitBall.rotation.x += 0.04;
            exitBall.rotation.y += 0.055;
          }
        }
        renderer.render(scene, camera);
      };
      animate();

      cleanup = () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
        observer.disconnect();
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        textures.forEach((texture) => texture.dispose());
        renderer.dispose();
        renderer.domElement.remove();
      };
    }

    mountScene();
    return () => cleanup();
  }, [active, ballSignature, currentBall, revealKey]);

  return <div className="draw-bolillero3d" ref={mountRef} />;
}
function TeamCrest({ team, size = "normal" }: { team?: ArenaTeam | null; size?: "normal" | "large" }) {
  const badgeUrl = teamBadgeImage(team);
  return (
    <span
      className={`team-crest ${size === "large" ? "team-crest--large" : ""}`}
      data-frame-shape={storedImageFrameShape(team?.badge_frame, "shield")}
      style={{ "--crest": team?.primary_color ?? "#eec15c", ...storedImageFrameCssVars(team?.badge_frame, "shield") } as CSSProperties}
    >
      {badgeUrl ? <img alt="" src={badgeUrl} /> : <b>{team?.short_name ?? "FC"}</b>}
    </span>
  );
}

function getPlayerInitials(player?: ArenaPlayer | null) {
  return player?.display_name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "FA";
}

function getPlayerRating(player: ArenaPlayer, team?: ArenaTeam) {
  const position = (player.position ?? "").toLowerCase();
  const positionBoost = position.includes("arquero") ? 5 : position.includes("delantero") ? 4 : position.includes("volante") ? 3 : 2;
  const cardPenalty = (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 4;
  const base = 67 + positionBoost + Math.min(player.goals * 4, 20) + Math.min(team?.played ?? 0, 10) - cardPenalty;
  return Math.max(48, Math.min(99, base));
}

function getPlayerStars(rating: number) {
  if (rating >= 90) return 5;
  if (rating >= 82) return 4;
  if (rating >= 74) return 3;
  return 2;
}

function getPlayerStatus(player: ArenaPlayer) {
  if ((player.red_cards ?? 0) > 0) return "Suspendido";
  return "Disponible";
}

function playerPositionCode(player: ArenaPlayer) {
  const position = (player.position ?? "").toLowerCase();
  if (position.includes("arquero") || position.includes("arq")) return "ARQ";
  if (position.includes("def")) return "DEF";
  if (position.includes("vol") || position.includes("med")) return "MED";
  if (position.includes("del") || position.includes("ata")) return "DEL";
  return "JUG";
}

function playerGameStats(player: ArenaPlayer, team?: ArenaTeam) {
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

function playerTraitTitle(player: ArenaPlayer, team?: ArenaTeam) {
  const position = playerPositionCode(player);
  const rating = getPlayerRating(player, team);
  if (position === "ARQ") return rating >= 72 ? "La Muralla" : "Reflejos";
  if (position === "DEF") return rating >= 72 ? "El Patron" : "Marca Firme";
  if (position === "MED") return rating >= 72 ? "Motor" : "Salida Clara";
  if (position === "DEL") return rating >= 72 ? "El Tanque" : "Pura Red";
  return rating >= 72 ? "Clave Del Equipo" : "Jugador De Club";
}

function PlayerAvatar({ player }: { player?: ArenaPlayer | null }) {
  const initials = getPlayerInitials(player);
  const avatarUrl = playerAvatarImage(player);

  return (
    <span className="player-disc">
      {avatarUrl ? <img alt="" src={avatarUrl} /> : initials}
    </span>
  );
}

function PlayerCardModal({
  canManage = false,
  onChangePlayer,
  onClose,
  player,
  team
}: {
  canManage?: boolean;
  onChangePlayer?: (playerId: string) => void;
  onClose: () => void;
  player: ArenaPlayer;
  team?: ArenaTeam;
}) {
  const rating = getPlayerRating(player, team);
  const stars = getPlayerStars(rating);
  const status = getPlayerStatus(player);
  const played = team?.played ?? 0;
  const initials = getPlayerInitials(player);
  const portraitUrl = playerCardImage(player);
  const positionCode = playerPositionCode(player);
  const gameStats = playerGameStats(player, team);
  const traitTitle = playerTraitTitle(player, team);
  const [shareMessage, setShareMessage] = useState("");
  const [shareOptions, setShareOptions] = useState<{ text: string; title: string; url: string } | null>(null);

  useEffect(() => {
    function closeWithEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", closeWithEscape);
    return () => window.removeEventListener("keydown", closeWithEscape);
  }, [onClose]);

  async function createShareFile() {
    setShareMessage("Generando imagen WebP...");
    const { createPlayerCardShareFile } = await loadShareCardRenderers();
    return createPlayerCardShareFile(player, team);
  }

  function downloadFile(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  async function shareCard() {
    const shareTitle = `${player.alias || player.display_name} en Fulbito Arena`;
    const shareText = `${player.alias || player.display_name} | ${rating} OVR ${positionCode} | ${team?.name ?? "Fulbito Arena"}`;
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    try {
      const file = await createShareFile();
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: shareTitle, text: shareText, files: [file] });
        setShareMessage("Imagen de la carta compartida.");
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl || undefined });
        setShareMessage("Carta compartida.");
        return;
      }
      downloadFile(file);
      setShareOptions({ title: shareTitle, text: shareText, url: shareUrl });
      await navigator.clipboard?.writeText(`${shareText} ${shareUrl}`.trim()).catch(() => null);
      setShareMessage("Elegí una red. La imagen WebP ya quedo descargada para adjuntarla.");
    } catch {
      setShareMessage("No se pudo compartir la imagen. Proba descargarla nuevamente.");
    }
    window.setTimeout(() => setShareMessage(""), 3600);
  }

  function openSocialShare(target: "whatsapp" | "facebook" | "x") {
    if (!shareOptions) return;
    const text = `${shareOptions.text} ${shareOptions.url}`.trim();
    const encodedText = encodeURIComponent(text);
    const encodedUrl = encodeURIComponent(shareOptions.url || "https://fulbito-pwa.vercel.app");
    const href = target === "whatsapp"
      ? `https://wa.me/?text=${encodedText}`
      : target === "facebook"
        ? `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`
        : `https://twitter.com/intent/tweet?text=${encodedText}`;
    window.open(href, "_blank", "noopener,noreferrer");
  }

  async function copyShareText() {
    if (!shareOptions) return;
    await navigator.clipboard?.writeText(`${shareOptions.text} ${shareOptions.url}`.trim()).catch(() => null);
    setShareMessage("Texto y enlace copiados.");
  }

  async function downloadCard() {
    try {
      const file = await createShareFile();
      downloadFile(file);
      setShareMessage("Carta descargada en WebP.");
    } catch {
      setShareMessage("No se pudo descargar la carta.");
    }
    window.setTimeout(() => setShareMessage(""), 2200);
  }

  return (
    <div
      aria-labelledby="player-card-title"
      aria-modal="true"
      className="player-card-backdrop"
      onClick={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
      role="dialog"
    >
      <article className={`player-ultimate-card player-ultimate-card--${status.toLowerCase()}`}>
        <button aria-label="Cerrar ficha del jugador" className="player-card-close" onClick={onClose} type="button">
          <X size={18} />
        </button>
        <div className="player-card-edition">Fulbito Ultimate</div>
        <div className="player-card-identity">
          <strong>{player.alias || player.display_name}</strong>
          <span>{player.jersey_number ?? "--"}</span>
        </div>
        <header className="player-card-top">
          <div className="player-card-rating">
            <strong>{rating}</strong>
            <span>{positionCode}</span>
            <small>#{player.jersey_number ?? "--"}</small>
          </div>
          <div className="player-card-club">
            <TeamCrest team={team} />
            <span>{team?.short_name ?? "FA"}</span>
          </div>
        </header>
        <div className="player-card-art">
          <span className="player-card-art__flare" />
          <div className="player-card-portrait">
            {portraitUrl ? <img alt="" src={portraitUrl} /> : <span>{initials}</span>}
          </div>
        </div>
        <section className="player-card-roleline">
          <strong>{player.position ?? "Jugador"}</strong>
          <span>{traitTitle}</span>
        </section>
        <section className="player-card-name">
          <h2 id="player-card-title">{player.alias || player.display_name}</h2>
          <span>{player.display_name} / {player.position ?? "Posicion"}</span>
        </section>
        <div className="player-card-stars" aria-label={`${stars} estrellas`}>
          {Array.from({ length: 5 }).map((_, index) => (
            <Star className={index < stars ? "is-active" : ""} fill="currentColor" key={index} size={17} />
          ))}
        </div>
        <div className="player-card-actions">
          <button className="player-card-share" onClick={shareCard} type="button">
            <Share2 size={15} />
            Compartir imagen
          </button>
          <button className="player-card-share player-card-share--secondary" onClick={downloadCard} type="button">
            <Download size={15} />
            Descargar
          </button>
          {canManage && onChangePlayer ? (
            <button
              className="player-card-share player-card-share--change"
              onClick={() => {
                onChangePlayer(player.id);
                onClose();
              }}
              type="button"
            >
              <Repeat2 size={15} />
              Cambiar
            </button>
          ) : null}
        </div>
        {shareOptions ? (
          <div className="player-card-social-share" aria-label="Compartir carta en redes">
            <button onClick={() => openSocialShare("whatsapp")} type="button">WhatsApp</button>
            <button onClick={() => openSocialShare("facebook")} type="button">Facebook</button>
            <button onClick={() => openSocialShare("x")} type="button">X</button>
            <button onClick={copyShareText} type="button">Copiar</button>
          </div>
        ) : null}
        {shareMessage ? <p className="player-card-share-message">{shareMessage}</p> : null}
        <dl className="player-card-stats-grid">
          {gameStats.map((item) => (
            <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>
          ))}
        </dl>
        <dl className="player-card-metrics">
          <div><dt>Goles</dt><dd>{player.goals}</dd></div>
          <div><dt>PJ</dt><dd>{played}</dd></div>
          <div><dt>Estado</dt><dd>{status}</dd></div>
        </dl>
        <footer>
          <BadgeCheck size={17} />
          <span>DT o veedor actualiza goles, tarjetas y estado desde el acta. Foto optimizada en WebP.</span>
        </footer>
      </article>
    </div>
  );
}

function PlayerTacticalCard({
  canManage,
  onChangePlayer,
  onFullCard,
  onOpenFormationTools,
  player,
  slotLabel,
  team
}: {
  canManage: boolean;
  onChangePlayer: (playerId: string) => void;
  onFullCard: (playerId: string) => void;
  onOpenFormationTools: () => void;
  player?: ArenaPlayer | null;
  slotLabel: string;
  team?: ArenaTeam;
}) {
  const [shareMessage, setShareMessage] = useState("");

  if (!player) {
    return (
      <aside className="player-tactical-card player-tactical-card--empty">
        <span className="player-tactical-card__eyebrow">Puesto libre</span>
        <strong>{slotLabel}</strong>
        <p>Toca un jugador cargado para ver su ficha. Si sos creador del club, podes completar este puesto desde Formacion.</p>
        {canManage ? <button onClick={onOpenFormationTools} type="button">Cargar puesto</button> : null}
      </aside>
    );
  }

  const activePlayer = player;
  const rating = getPlayerRating(activePlayer, team);
  const stars = getPlayerStars(rating);
  const status = getPlayerStatus(activePlayer);
  const portraitUrl = playerCardImage(activePlayer) || playerAvatarImage(activePlayer);
  const initials = getPlayerInitials(activePlayer);
  const stats = playerGameStats(activePlayer, team).slice(0, 4);

  async function shareCard() {
    setShareMessage("Generando WebP...");
    try {
      const { createPlayerCardShareFile } = await loadShareCardRenderers();
      const file = await createPlayerCardShareFile(activePlayer, team);
      const title = `${activePlayer.alias || activePlayer.display_name} en Fulbito Arena`;
      const text = `${activePlayer.alias || activePlayer.display_name} | ${rating} OVR | ${team?.name ?? "Fulbito Arena"}`;
      if (isMobileShareRuntime() && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        setShareMessage("Carta compartida.");
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1200);
        setShareMessage("Carta descargada.");
      }
    } catch {
      setShareMessage("No se pudo compartir.");
    }
    window.setTimeout(() => setShareMessage(""), 2200);
  }

  return (
    <aside className={`player-tactical-card player-tactical-card--${status.toLowerCase()}`}>
      <div className="player-tactical-card__head">
        <div className="player-tactical-card__photo">
          {portraitUrl ? <img alt="" src={portraitUrl} /> : <span>{initials}</span>}
        </div>
        <div>
          <span className="player-tactical-card__eyebrow">{playerPositionCode(activePlayer)} #{activePlayer.jersey_number ?? "--"}</span>
          <strong>{activePlayer.alias || activePlayer.display_name}</strong>
          <small>{activePlayer.display_name} / {activePlayer.position ?? "Posicion"}</small>
        </div>
        <b>{rating}</b>
      </div>
      <div className="player-tactical-card__stars" aria-label={`${stars} estrellas`}>
        {Array.from({ length: 5 }).map((_, index) => (
          <Star className={index < stars ? "is-active" : ""} fill="currentColor" key={index} size={13} />
        ))}
      </div>
      <dl className="player-tactical-card__stats">
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      <div className="player-tactical-card__meta">
        <span>{activePlayer.goals ?? 0} goles</span>
        <span>{status}</span>
        <span>{team?.short_name ?? "FA"}</span>
      </div>
      <div className="player-tactical-card__actions">
        <button onClick={() => onFullCard(activePlayer.id)} type="button">Ver card</button>
        <button onClick={shareCard} type="button">
          <Share2 size={14} />
          Compartir
        </button>
        {canManage ? (
          <button onClick={() => onChangePlayer(activePlayer.id)} type="button">
            <Repeat2 size={14} />
            Cambiar
          </button>
        ) : null}
      </div>
      {shareMessage ? <p>{shareMessage}</p> : null}
    </aside>
  );
}

function SquadBenchRail({
  benchPlayers,
  canManage,
  inviteHref,
  onOpenPlayer,
  onShareTeam,
  onUseBenchPlayer,
  pendingSwap,
  rosterRule,
  shareMessage
}: {
  benchPlayers: ArenaPlayer[];
  canManage: boolean;
  inviteHref?: string;
  onOpenPlayer: (playerId: string) => void;
  onShareTeam?: () => void;
  onUseBenchPlayer?: (playerId: string) => void;
  pendingSwap?: boolean;
  rosterRule: ReturnType<typeof getRosterRule>;
  shareMessage?: string;
}) {
  return (
    <section className={`squad-bench-rail ${pendingSwap ? "squad-bench-rail--swap" : ""}`}>
      <header>
        <div>
          <span>Suplentes</span>
          <strong>{benchPlayers.length}/{rosterRule.substitutes}</strong>
        </div>
        <small>{pendingSwap ? "Elegi quien entra al campo." : `${rosterRule.label}: ${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes`}</small>
      </header>
      <div className="squad-bench-rail__actions">
        {onShareTeam ? (
          <button onClick={onShareTeam} type="button">
            <Share2 size={15} />
            Compartir plantilla
          </button>
        ) : null}
        {canManage && inviteHref ? (
          <a href={inviteHref} rel="noreferrer" target="_blank">
            <UserCheck size={15} />
            Invitar jugadores
          </a>
        ) : null}
      </div>
      {shareMessage ? <p className="squad-bench-rail__message">{shareMessage}</p> : null}
      {benchPlayers.length ? (
        <div className="squad-bench-rail__list">
          {benchPlayers.map((player) => (
            <button
              key={player.id}
              onClick={() => {
                if (pendingSwap && canManage && onUseBenchPlayer) {
                  onUseBenchPlayer(player.id);
                  return;
                }
                onOpenPlayer(player.id);
              }}
              type="button"
            >
              <PlayerAvatar player={player} />
              <span>{player.alias || player.display_name}</span>
              <small>#{player.jersey_number ?? "-"} / {playerPositionCode(player)}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="squad-bench-rail__empty">
          <p>Sin suplentes cargados. El creador puede sumar jugadores para armar el banco.</p>
        </div>
      )}
    </section>
  );
}

function ScreenHeader({ eyebrow, title, children, compact = false }: { eyebrow: string; title: string; children?: ReactNode; compact?: boolean }) {
  return (
    <div className={`screen-header ${compact ? "screen-header--compact" : ""}`}>
      <span>{eyebrow}</span>
      <h1>{title}</h1>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

function MiniStat({
  icon,
  label,
  value,
  onClick
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  onClick: () => void;
}) {
  return (
    <button className="mini-stat mini-stat--button" onClick={onClick} type="button">
      {icon}
      <strong title={String(value)}>{typeof value === "string" ? compactTournamentName(value, 24) : value}</strong>
      <span>{label}</span>
      <ArrowRight size={16} />
    </button>
  );
}

function DrawLiveTeaser({
  data,
  tournament,
  onOpenTournaments,
  onOpenMatches
}: {
  data: ArenaData;
  tournament: ArenaTournament | null;
  onOpenTournaments: () => void;
  onOpenMatches: () => void;
}) {
  const [demoDraw, setDemoDraw] = useState<DrawResult | null>(null);
  const [officialDraw, setOfficialDraw] = useState<ArenaTournamentDraw | null>(null);
  const [stage, setStage] = useState("");
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoProgress, setDemoProgress] = useState(0);
  const [currentBall, setCurrentBall] = useState("");
  const [currentReveal, setCurrentReveal] = useState<DrawReveal>(null);
  const [drawEvents, setDrawEvents] = useState<string[]>([]);
  const [revealedTeamIds, setRevealedTeamIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [youtubeWatchUrl, setYoutubeWatchUrl] = useState("");
  const demoTimersRef = useRef<number[]>([]);
  const { followed: youtubeFollowed, markFollowed: markYouTubeFollowed } = useYouTubeFollowState();

  function clearDemoTimers() {
    demoTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    demoTimersRef.current = [];
  }

  useEffect(() => {
    return () => clearDemoTimers();
  }, []);

  if (!tournament) return null;
  const activeDrawTournament = tournament;
  const tournamentTeamIds = new Set(
    data.tournamentTeams
      .filter((row) => row.tournament_id === activeDrawTournament.id && row.status !== "rejected")
      .map((row) => row.team_id)
  );
  const enrolledTeams = data.teams.filter((team) => tournamentTeamIds.has(team.id));
  const teamCount = enrolledTeams.length;
  const maxTeams = activeDrawTournament.max_teams ?? Math.max(8, teamCount);
  const isReady = teamCount >= maxTeams;
  const isLeagueDraw = activeDrawTournament.format === "league";
  const groupLabels = Array.from({ length: Math.min(26, Math.max(1, Math.ceil(maxTeams / 4))) }, (_, index) => String.fromCharCode(65 + index));
  const drawDestinationLabel = activeDrawTournament.format === "knockout" ? "posicion de llave" : isLeagueDraw ? "orden de tabla" : "grupo";
  const drawStageLabel = activeDrawTournament.format === "knockout" ? "llave" : isLeagueDraw ? "tabla general" : "grupos";
  const drawBoardPlaceholders = activeDrawTournament.format === "knockout"
    ? Array.from({ length: Math.min(8, Math.max(2, maxTeams / 2)) }, (_, index) => `Llave ${index + 1}`)
    : isLeagueDraw
      ? ["Tabla general"]
      : groupLabels.map((group) => `Grupo ${group}`);
  const savedDraw = officialDraw ?? data.tournamentDraws.find((draw) => draw.tournament_id === activeDrawTournament.id && draw.mode === "official") ?? null;
  const canManage = Boolean(data.user && data.user.id === activeDrawTournament.organizer_id);
  const revealedTeamSet = new Set(revealedTeamIds);
  const revealedShortNameSet = new Set((demoDraw?.teams ?? []).filter((team) => revealedTeamSet.has(team.id)).map((team) => team.shortName));
  const activeDrawSnapshot = savedDraw ?? demoDraw;
  const shouldFilterDrawBoard = demoRunning && !savedDraw;
  const drawBoardItems = activeDrawTournament.format === "knockout"
    ? (activeDrawSnapshot?.bracket ?? []).map((slot, index) => {
      const home = !shouldFilterDrawBoard || slot.home === "Libre" || revealedShortNameSet.has(slot.home) ? slot.home : "Pendiente";
      const away = !shouldFilterDrawBoard || slot.away === "Libre" || revealedShortNameSet.has(slot.away) ? slot.away : "Pendiente";
      return {
        key: `${slot.label}-${index}`,
        title: slot.round || resolveDrawRoundLabel(Math.max(2, maxTeams)),
        detail: slot.label || `Llave ${index + 1}`,
        value: `${home} vs ${away}`
      };
    })
    : (activeDrawSnapshot?.groups ?? []).map((group) => {
      const teams = shouldFilterDrawBoard ? group.teams.filter((team) => revealedTeamSet.has(team.id)) : group.teams;
      return {
        key: group.code,
        title: isLeagueDraw ? "Tabla general" : `Grupo ${group.code}`,
        detail: `${teams.length} equipos`,
        value: teams.map((team) => team.shortName).join(" / ") || "Pendiente"
      };
    });
  const drawDurationSeconds = resolveDrawDurationSeconds(Math.max(maxTeams, teamCount));
  const demoSecondsLeft = Math.max(0, drawDurationSeconds - Math.round(demoProgress * drawDurationSeconds / 100));
  const drawCompleted = Boolean(savedDraw && !demoRunning);
  const broadcastBalls = (demoDraw?.teams.length ? demoDraw.teams : enrolledTeams.map((team) => ({
    id: team.id,
    name: team.name,
    shortName: team.short_name,
    badgeUrl: teamBadgeCardImage(team)
  }))).slice(0, 10);

  function finishDemoDrawNow() {
    if (!demoDraw) return;
    clearDemoTimers();
    setDemoProgress(100);
    setDemoRunning(false);
    setCurrentBall("");
    setCurrentReveal(null);
    setRevealedTeamIds(demoDraw.teams.map((team) => team.id));
    setDrawEvents(demoDraw.teams.slice(-6).reverse().map((team) => `${team.shortName} -> ${findDrawDestination(demoDraw, team)}`));
    setStage(`${drawStageLabel[0].toUpperCase()}${drawStageLabel.slice(1)} demo generado`);
    setMessage("Simulacion omitida: el resultado demo quedo completo en pantalla y no se guardo como sorteo oficial.");
  }
  function runDemoDraw() {
    clearDemoTimers();
    const seed = `demo-${activeDrawTournament.id}-${Date.now()}`;
    const simulatedTeams = buildSimulatedDrawTeams(enrolledTeams, maxTeams);
    const result = buildTournamentDraw({
      teams: simulatedTeams,
      format: activeDrawTournament.format,
      maxTeams,
      seed,
      scope: activeDrawTournament.format === "world_cup" ? "groups" : "full"
    });
    setDemoDraw(result);
    setDemoRunning(true);
    setDemoProgress(0);
    setCurrentBall("");
    setCurrentReveal(null);
    setDrawEvents([]);
    setRevealedTeamIds([]);
    setStage(`Camara uno / ${drawStageLabel} preparado`);
    const durationSeconds = resolveDrawDurationSeconds(result.teams.length);
    setMessage(`Show demo de ${durationSeconds} segundos: completa cupos con equipos demo, simula el sorteo de ${drawStageLabel} y no guarda resultado.`);

    const durationMs = durationSeconds * 1000;
    const progressInterval = window.setInterval(() => {
      setDemoProgress((current) => {
        const next = Math.min(100, current + 100 / durationSeconds);
        if (next >= 100) window.clearInterval(progressInterval);
        return next;
      });
    }, 1000);
    demoTimersRef.current.push(progressInterval);

    result.teams.forEach((team, index) => {
      const delay = Math.round(((index + 1) / (result.teams.length + 1)) * durationMs);
      const timer = window.setTimeout(() => {
        const destination = findDrawDestination(result, team);
        setCurrentBall(team.shortName);
        setCurrentReveal({ team, destination, index: index + 1, total: result.teams.length });
        setRevealedTeamIds((current) => current.includes(team.id) ? current : [...current, team.id]);
        setDrawEvents((current) => [`${team.shortName} -> ${destination}`, ...current].slice(0, 6));
        setStage(index === result.teams.length - 1 ? `Ultima extraccion / ${drawStageLabel} completo` : `Extraccion ${index + 1} de ${result.teams.length}`);
      }, delay);
      demoTimersRef.current.push(timer);
    });

    const finishTimer = window.setTimeout(() => {
      setDemoProgress(100);
      setDemoRunning(false);
      setCurrentBall("");
      setCurrentReveal(null);
      setRevealedTeamIds(result.teams.map((team) => team.id));
      setStage(`${drawStageLabel[0].toUpperCase()}${drawStageLabel.slice(1)} demo generado`);
    }, durationMs);
    demoTimersRef.current.push(finishTimer);
  }

  async function createOfficialDraw() {
    if (!canManage || savedDraw) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tournaments/${activeDrawTournament.id}/draw`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ youtubeWatchUrl })
      });
      const result = await response.json() as { draw?: ArenaTournamentDraw; reason?: string; error?: string };
      if (!response.ok || !result.draw) throw new Error(result.error || "No se pudo guardar el sorteo oficial.");
      setOfficialDraw(result.draw);
      setDemoDraw(null);
      setStage("Sorteo oficial guardado");
      setMessage(result.reason || "Sorteo oficial guardado.");
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo iniciar el sorteo oficial.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`draw-live-teaser ${demoRunning ? "is-running" : ""}`}>
      <div className="draw-broadcast">
        <div className="draw-broadcast__mast">
          <span>Fulbito Live Draw</span>
          <strong title={activeDrawTournament.name}>{compactTournamentName(activeDrawTournament.name)}</strong>
          <small>{savedDraw ? "Sorteo oficial auditado" : demoRunning ? "En vivo simulado" : isReady ? "Cupo completo para sorteo oficial" : "Oficial al completar cupo"}</small>
        </div>
        <div className="draw-broadcast__stage">
          <span className="draw-broadcast__beam draw-broadcast__beam--left" />
          <span className="draw-broadcast__beam draw-broadcast__beam--right" />
          {drawCompleted ? (
            <div className="draw-completed-card">
              <span>Sorteo finalizado</span>
              <strong title={activeDrawTournament.name}>{compactTournamentName(activeDrawTournament.name)}</strong>
              <p>El bolillero se apaga para este torneo. El resultado queda guardado y auditado; solo vuelve a aparecer cuando haya otro torneo sin sorteo oficial.</p>
              <b>{savedDraw?.bracket.length ? `${savedDraw.bracket.length} llaves generadas` : `${savedDraw?.groups.length ?? 0} grupos generados`}</b>
            </div>
          ) : (
            <>
              <div className="draw-live-teaser__machine">
                <span className="draw-live-teaser__halo" />
                <DrawBolillero3D
                  active={demoRunning || busy}
                  balls={broadcastBalls.length ? broadcastBalls : groupLabels.map((group) => ({ id: group, shortName: group }))}
                  currentBall={currentBall}
                  revealKey={currentReveal ? `${currentReveal.team.id}-${currentReveal.index}` : "idle"}
                />
                <span className="draw-live-teaser__tube" />
                <span className="draw-live-teaser__tray">{currentBall || "Bombo"}</span>
                <span className="draw-live-teaser__base" />
                {canManage && !busy ? (
                  <button
                    className={`draw-official-start ${isReady ? "is-ready" : ""}`.trim()}
                    disabled={!isReady || demoRunning}
                    onClick={createOfficialDraw}
                    type="button"
                  >
                    <strong>{isReady ? "Iniciar sorteo" : "Esperando cupo"}</strong>
                    <span title={isReady ? activeDrawTournament.name : undefined}>{isReady ? compactTournamentName(activeDrawTournament.name, 26) : `${teamCount}/${maxTeams} equipos`}</span>
                  </button>
                ) : null}
              </div>
              <div className="draw-reveal-card">
                {currentReveal?.team.badgeUrl ? <img alt="" className="draw-reveal-card__watermark" src={currentReveal.team.badgeUrl} /> : null}
                <span>{currentReveal ? `Extraccion ${currentReveal.index}/${currentReveal.total}` : "Proxima bolilla"}</span>
                <div
                  className="draw-reveal-card__crest"
                  data-frame-shape={storedImageFrameShape(currentReveal?.team.badgeFrame, "shield")}
                  style={storedImageFrameCssVars(currentReveal?.team.badgeFrame, "shield") as CSSProperties}
                >
                  {currentReveal?.team.badgeUrl ? <img alt="" src={currentReveal.team.badgeUrl} /> : <b>{currentReveal?.team.shortName ?? "FA"}</b>}
                </div>
                <strong>{currentReveal?.team.name ?? "Equipo por revelar"}</strong>
                <p>{currentReveal ? `Destino: ${currentReveal.destination}` : `Cuando empiece el show, cada bolilla revela la ${drawDestinationLabel} del equipo.`}</p>
              </div>
            </>
          )}
          <div className="draw-broadcast__lower-third">
            <span>{stage || "Escenario listo"}</span>
            <b>{demoRunning ? `Tiempo restante ${String(Math.floor(demoSecondsLeft / 60)).padStart(2, "0")}:${String(demoSecondsLeft % 60).padStart(2, "0")}` : `${teamCount}/${maxTeams} equipos reales`}</b>
          </div>
        </div>
      </div>
      <div className="draw-show">
        <div className="draw-show__progress">
          <span style={{ width: `${demoProgress}%` }} />
        </div>
        <div className="draw-show__meta">
          <b>{demoRunning ? `Demo en curso ${String(Math.floor(demoSecondsLeft / 60)).padStart(2, "0")}:${String(demoSecondsLeft % 60).padStart(2, "0")}` : savedDraw ? "Resultado oficial guardado" : "Listo para probar el show"}</b>
          <small>{drawCompleted ? "Bolillero apagado para este torneo." : currentBall ? `Sale bolilla ${currentBall}` : `Las bolillas van cayendo en ${drawStageLabel}.`}</small>
        </div>
        <div className="draw-show__events">
          {drawEvents.length ? drawEvents.map((event) => <span key={event}>{event}</span>) : <span>Esperando primera extraccion</span>}
        </div>
      </div>
      <div className="draw-live-board">
        {drawBoardItems.length ? drawBoardItems.slice(0, 8).map((item) => (
          <article key={item.key}>
            <strong>{item.title}</strong>
            <small>{item.detail}</small>
            <span>{item.value}</span>
          </article>
        )) : (
          drawBoardPlaceholders.map((label) => (
            <article key={label}>
              <strong>{label}</strong>
              <span>Esperando sorteo</span>
            </article>
          ))
        )}
      </div>
      <div className="draw-live-teaser__actions">
        <button onClick={onOpenTournaments} type="button">Ver equipos</button>
        <button disabled={demoRunning} onClick={runDemoDraw} type="button">{demoRunning ? "Demo corriendo" : `Demo ${drawDurationSeconds}s`}</button>
        {demoRunning ? <button className="draw-skip-demo" onClick={finishDemoDrawNow} type="button">Omitir simulacion</button> : null}
        {!youtubeFollowed ? (
          <a href={fulbitoLiveChannelUrl} onClick={markYouTubeFollowed} rel="noreferrer" target="_blank">
            <YouTubeLogo size={18} />
            Seguir Fulbito TV
          </a>
        ) : null}
        <button onClick={onOpenMatches} type="button">
          <YouTubeLogo size={18} />
          Ver Fulbito Live
        </button>
      </div>
      {canManage && !savedDraw ? (
        <div className="draw-official-console">
          <input
            onChange={(event) => setYoutubeWatchUrl(event.target.value)}
            placeholder="Vivo de YouTube opcional para asociar al sorteo oficial"
            value={youtubeWatchUrl}
          />
        </div>
      ) : null}
      {savedDraw?.youtube_watch_url ? (
        <a className="draw-youtube-link" href={savedDraw.youtube_watch_url} rel="noreferrer" target="_blank">Ver sorteo en YouTube</a>
      ) : null}
      {message ? <p className="draw-live-teaser__message">{message}</p> : null}
    </section>
  );
}

function LiveChannelStrip() {
  const { followed, markFollowed } = useYouTubeFollowState();
  return (
    <section className="live-channel-strip live-channel-strip--broadcast" aria-label="Canales oficiales de Fulbito Live">
      <span className="live-channel-strip__kicker">
        <RadioTower size={14} />
        Canales oficiales
      </span>
      <a className="live-channel-panel live-channel-panel--youtube" href={fulbitoLiveChannelUrl} onClick={markFollowed} rel="noreferrer" target="_blank">
        <span className="live-channel-panel__watermark" aria-hidden="true">
          <YouTubeLogo size={118} />
        </span>
        <span className="live-channel-panel__icon" aria-hidden="true">
          <YouTubeLogo size={34} />
        </span>
        <strong>Fulbito TV</strong>
        <small>YouTube</small>
        <b>
          {followed ? "Canal abierto" : "Suscribirse"}
          <ExternalLink size={15} />
        </b>
      </a>
      <a className="live-channel-panel live-channel-panel--kick" href={fulbitoKickChannelUrl} rel="noreferrer" target="_blank">
        <span className="live-channel-panel__watermark" aria-hidden="true">
          <KickLogo size={104} />
        </span>
        <span className="live-channel-panel__icon" aria-hidden="true">
          <KickLogo size={34} />
        </span>
        <strong>FulbitoLatam</strong>
        <small>Kick</small>
        <b>
          Ver canal
          <ExternalLink size={15} />
        </b>
      </a>
    </section>
  );
}

function subscriptionPlanLabel(planCode: AccountEntitlement["plan_code"] | PaymentRequest["plan_code"]) {
  if (planCode === "team_pro") return "Equipo Pro";
  if (planCode === "tournament_pro") return "Torneo Pro";
  if (planCode === "featured_venue") return "Cancha Pro";
  return "Sponsor";
}


function FriendlyMatchTile({
  match,
  onOpen
}: {
  match: FriendlyMatch;
  onOpen: () => void;
}) {
  const status = friendlyResolvedStatus(match);
  const isFinal = status === "final";
  const isOpen = status === "open";
  return (
    <article className="match-tile match-tile--friendly">
      <button className="match-tile__main" onClick={onOpen} type="button">
        <div className="match-tile__meta">
          <span className="match-tile__kind match-tile__kind--friendly">Amistoso</span>
          <b>{isOpen ? "Esperando rival" : isFinal ? "Final" : "Confirmado"}</b>
        </div>
        <div className="match-tile__teams">
          <div><TeamCrest team={match.homeTeam} /><strong>{match.homeTeam?.short_name ?? "LOC"}</strong></div>
          <em>{isFinal ? `${match.home_score} - ${match.away_score}` : "VS"}</em>
          <div><TeamCrest team={match.awayTeam} /><strong>{match.awayTeam?.short_name ?? (isOpen ? "RIVAL" : "VIS")}</strong></div>
        </div>
        <footer>
          <span>{match.venue?.name ?? "Cancha a confirmar"}</span>
          <span>{formatDate(match.scheduled_at)}</span>
        </footer>
      </button>
      <div className="match-tile__actions">
        <a href={friendlyShareHref(match)} rel="noreferrer" target="_blank">
          <Share2 size={14} />
          {isOpen ? "Compartir invitacion" : isFinal ? "Compartir resultado" : "Compartir partido"}
        </a>
      </div>
    </article>
  );
}
function MatchTile({
  match,
  liveEvent,
  featured = false,
  onOpen
}: {
  match: ArenaMatch;
  liveEvent?: LiveStreamEvent | null;
  featured?: boolean;
  onOpen: () => void;
}) {
  const isFinal = match.status === "final";
  const isLive = liveEvent?.lifecycle_status === "live" || liveEvent?.lifecycle_status === "testing";
  const hasReplay = liveEvent?.lifecycle_status === "complete" && Boolean(getLiveEventWatchUrl(liveEvent));
  const isScheduledLive = liveEvent?.lifecycle_status === "scheduled" || liveEvent?.lifecycle_status === "ready";
  const statusLabel = isLive ? "En vivo" : hasReplay ? "Replay" : isFinal ? "Final" : isScheduledLive ? "Programado" : "Por jugar";
  const statusClass = isLive ? "is-live" : hasReplay ? "has-replay" : isScheduledLive ? "is-scheduled" : "";
  return (
    <button className={featured ? "match-tile match-tile--featured match-tile--tournament match-tile--button" : "match-tile match-tile--tournament match-tile--button"} onClick={onOpen} type="button">
      <div className="match-tile__meta">
        <span className="match-tile__kind-wrap">
          <span className="match-tile__kind match-tile__kind--tournament">Torneo</span>
          <small className="match-tile__round">{matchRoundLabel(match)}</small>
        </span>
        <b className={statusClass}>{statusLabel}</b>
      </div>
      <div className="match-tile__teams">
        <div><TeamCrest team={match.homeTeam} /><strong>{match.homeTeam?.short_name ?? "LOC"}</strong></div>
        <em>{isFinal ? `${match.home_score} - ${match.away_score}` : "VS"}</em>
        <div><TeamCrest team={match.awayTeam} /><strong>{match.awayTeam?.short_name ?? "VIS"}</strong></div>
      </div>
      <footer>
        <span>{match.venue?.name ?? "Cancha a confirmar"}</span>
        <span>{formatDate(match.scheduled_at)}</span>
      </footer>
    </button>
  );
}

function getLiveEventForMatch(events: LiveStreamEvent[], matchId?: string | null) {
  if (!matchId) return null;
  const rank: Record<LiveStreamEvent["lifecycle_status"], number> = {
    live: 0,
    testing: 1,
    ready: 2,
    scheduled: 3,
    complete: 4,
    cancelled: 8,
    failed: 9
  };
  return events
    .filter((event) => event.match_id === matchId)
    .sort((a, b) => (rank[a.lifecycle_status] ?? 9) - (rank[b.lifecycle_status] ?? 9) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;
}

function liveEventStatusLabel(event?: LiveStreamEvent | null) {
  if (!event) return "Sin transmision";
  if (event.lifecycle_status === "live" || event.lifecycle_status === "testing") return "En vivo";
  if (event.lifecycle_status === "ready") return "Listo";
  if (event.lifecycle_status === "scheduled") return "Programado";
  if (event.lifecycle_status === "complete") return "Repeticion";
  if (event.lifecycle_status === "cancelled") return "Revocado";
  return "No disponible";
}

function TeamCarousel({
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

function StandingCompact({ teams, onTeamOpen }: { teams: ArenaTeam[]; onTeamOpen: (teamId: string) => void }) {
  return (
    <div className="standings-compact league-podium">
      {teams.map((team, index) => (
        <button className="standings-row" key={team.id} onClick={() => onTeamOpen(team.id)} type="button">
          <span>{index + 1}</span>
          <TeamCrest team={team} />
          <strong>{team.short_name}</strong>
          <b>{team.points ?? 0}</b>
          <small>{team.played ?? 0} PJ / GF {team.goalsFor ?? 0} / GC {team.goalsAgainst ?? 0} / DG {team.goalDiff ?? 0}</small>
        </button>
      ))}
    </div>
  );
}

function CompetitionTabs({
  active,
  onChange
}: {
  active: LeagueView;
  onChange: (view: LeagueView) => void;
}) {
  return (
    <section className="competition-tabs" aria-label="Vista de competicion">
      <button className={active === "classification" ? "is-active" : ""} onClick={() => onChange("classification")} type="button">Clasificacion</button>
      <button className={active === "bracket" ? "is-active" : ""} onClick={() => onChange("bracket")} type="button">Eliminatorias</button>
    </section>
  );
}

function ClassificationTables({
  groups,
  variant = "groups",
  tournamentName,
  onShareGroup,
  onTeamOpen,
  shareMessage
}: {
  groups: ArenaTeam[][];
  variant?: "groups" | "league";
  tournamentName: string;
  onShareGroup?: (group: ArenaTeam[], groupIndex: number) => void;
  onTeamOpen: (teamId: string) => void;
  shareMessage?: string;
}) {
  const isLeague = variant === "league";
  return (
    <section className="classification-console">
      <header>
        <span>{isLeague ? "Posiciones" : "Clasificacion"}</span>
        <strong>{tournamentName}</strong>
      </header>
      {shareMessage ? <p className="fixture-share-message">{shareMessage}</p> : null}
      {groups.map((group, groupIndex) => (
        <article className="classification-group" key={`classification-${groupIndex}`}>
          <header>
            <strong>{isLeague ? "Tabla general" : `Grupo ${String.fromCharCode(65 + groupIndex)}`}</strong>
            {onShareGroup ? (
              <button className="classification-share-button" onClick={() => onShareGroup(group, groupIndex)} type="button">
                <Share2 size={14} />
                Compartir
              </button>
            ) : null}
            <div>
              <span>PJ</span>
              <span>G</span>
              <span>E</span>
              <span>P</span>
              <span>DG</span>
              <span>Pts</span>
            </div>
          </header>
          {group.map((team, index) => (
            <button className="classification-row" key={team.id} onClick={() => onTeamOpen(team.id)} type="button">
              <span>{index + 1}</span>
              <TeamCrest team={team} />
              <strong>{team.short_name}</strong>
              <div>
                <span>{team.played ?? 0}</span>
                <span>{team.won ?? 0}</span>
                <span>{team.drawn ?? 0}</span>
                <span>{team.lost ?? 0}</span>
                <span>{team.goalDiff ?? 0}</span>
                <b>{team.points ?? 0}</b>
              </div>
            </button>
          ))}
          {!isLeague ? Array.from({ length: Math.max(0, 4 - group.length) }).map((_, index) => (
            <div className="classification-row classification-row--empty" key={`empty-${groupIndex}-${index}`}>
              <span>{group.length + index + 1}</span>
              <i />
              <strong>Por definir</strong>
              <div>
                <span>0</span><span>0</span><span>0</span><span>0</span><span>0</span><b>0</b>
              </div>
            </div>
          )) : null}
        </article>
      ))}
    </section>
  );
}

function LeagueRoundPanel({
  activeRound,
  onShareRound,
  summaries,
  teams
}: {
  activeRound: RoundSummary | null;
  onShareRound: (round?: RoundSummary | null) => void;
  summaries: RoundSummary[];
  teams: ArenaTeam[];
}) {
  if (!summaries.length) return null;
  const active = activeRound ?? summaries[0];
  const completed = active.finalCount >= active.matches.length && active.matches.length > 0;
  const nextMatches = active.matches.filter((match) => match.status !== "final").slice(0, 4);
  const resultMatches = active.matches.filter((match) => match.status === "final").slice(0, 4);
  const displayMatches = nextMatches.length ? nextMatches : resultMatches;
  const byeLabel = roundByeLabel(active, teams);
  const statusLabel = completed ? "Fecha completa" : `${active.finalCount}/${active.matches.length} partidos finalizados`;

  return (
    <section className="league-round-console">
      <header>
        <div>
          <span>Liga por fechas</span>
          <strong>{active.label}</strong>
          <small>{byeLabel ? `${statusLabel} / Libre: ${byeLabel}` : statusLabel}</small>
        </div>
        <button onClick={() => onShareRound(active)} type="button">
          <Share2 size={15} />
          Compartir tabla
        </button>
      </header>
      <div className="league-round-strip" aria-label="Fechas del torneo">
        {summaries.slice(0, 8).map((summary) => (
          <button className={summary.key === active.key ? "is-active" : ""} key={summary.key} onClick={() => onShareRound(summary)} type="button">
            <span>{summary.label}</span>
            <b>{summary.finalCount}/{summary.matches.length}</b>
          </button>
        ))}
      </div>
      {displayMatches.length ? (
        <div className="league-round-matches">
          {displayMatches.map((match) => (
            <article key={match.id}>
              <span>{match.homeTeam?.short_name ?? "LOC"}</span>
              <b>{match.status === "final" && match.home_score !== null && match.away_score !== null ? `${match.home_score} - ${match.away_score}` : "VS"}</b>
              <span>{match.awayTeam?.short_name ?? "VIS"}</span>
              <small>{match.venue?.name ?? formatDate(match.scheduled_at)}</small>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function RoleConsole({
  user,
  roles,
  activeRole,
  message,
  team,
  onChangeRole,
  onAddRole
}: {
  user: ArenaData["user"];
  roles: AppRole[];
  activeRole: AppRole;
  message: string;
  team?: ArenaTeam | null;
  onChangeRole: (role: AppRole) => void;
  onAddRole: (role: AppRole) => void;
}) {
  const info = roleCatalog[activeRole];
  const [open, setOpen] = useState(false);
  return (
    <section className={`role-console ${open ? "is-open" : ""}`}>
      <button className="role-console__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <ShieldCheck size={20} />
        <div>
          <span>Rol activo</span>
          <strong>{info.label}</strong>
          <small>{team ? `Equipo rapido: ${team.name}` : "Una cuenta puede tener varios roles"}</small>
        </div>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <>
          <div className="role-guide">
            <article>
              <span>1</span>
              <strong>Cuenta unica</strong>
              <small>{user?.name ?? "Google"} puede organizar, jugar y gestionar club sin otro login.</small>
            </article>
            <article>
              <span>2</span>
              <strong>Club y jugador</strong>
              <small>{team ? `${team.name} queda como acceso rapido.` : "Desde Equipo podes crear club y despues cargar tu ficha."}</small>
            </article>
            <article>
              <span>3</span>
              <strong>Acciones</strong>
              <small>El rol activo solo ordena botones; no limita lo que puede hacer tu cuenta.</small>
            </article>
          </div>
          <div className="role-console__roles" aria-label="Roles activos">
            {playableRoles.map((role) => {
              const owned = roles.includes(role);
              return (
                <button
                  className={activeRole === role ? "is-active" : owned ? "is-owned" : ""}
                  key={role}
                  onClick={() => (owned ? onChangeRole(role) : onAddRole(role))}
                  type="button"
                >
                  {owned ? <ShieldCheck size={15} /> : <Plus size={15} />}
                  <span>{roleCatalog[role].label}</span>
                </button>
              );
            })}
          </div>
          <article className="selected-role-card selected-role-card--game">
            <ShieldCheck size={20} />
            <div>
              <strong>{info.label}: {info.headline}</strong>
              <span>{info.actions.slice(0, 3).join(" / ")}</span>
            </div>
          </article>
        </>
      ) : null}
      {message ? <p className="console-message">{message}</p> : null}
    </section>
  );
}

function FriendlyFormationPreview({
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
              style={{ "--x": `${slot.x}%`, "--y": `${slot.y}%` } as CSSProperties}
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
function FriendlyPanel({
  data,
  ownedTeam,
  focusCode,
  focusMode = false,
  nearbyVenues = data.venues,
  venueLocation = null,
  venueLocationStatus = "Mostrando canchas registradas.",
  onCreateTeam,
  onOpenTeamPro,
  onCloseFocus,
  onRequestVenueLocation
}: {
  data: ArenaData;
  ownedTeam?: ArenaTeam | null;
  focusCode?: string;
  focusMode?: boolean;
  nearbyVenues?: ArenaVenue[];
  venueLocation?: GeoPoint | null;
  venueLocationStatus?: string;
  onCreateTeam: () => void;
  onOpenTeamPro?: () => void;
  onCloseFocus?: () => void;
  onRequestVenueLocation?: () => void;
}) {
  const ownedTeams = data.user ? data.teams.filter((team) => team.owner_id === data.user?.id) : [];
  const focusedFriendly = focusCode ? data.friendlyMatches.find((match) => match.invite_code === focusCode) : null;
  const [open, setOpen] = useState(Boolean(focusedFriendly));
  const [createOpen, setCreateOpen] = useState(false);
  const [expandedFormationTeamId, setExpandedFormationTeamId] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState(ownedTeam?.id ?? ownedTeams[0]?.id ?? "");
  const [fieldMode, setFieldMode] = useState<FieldMode>(focusedFriendly?.field_mode ?? "5v5");
  const [selectedFriendlyVenueId, setSelectedFriendlyVenueId] = useState(focusedFriendly?.venue_id ?? "");
  const [message, setMessage] = useState("");
  const [inviteHref, setInviteHref] = useState("");
  const [pending, setPending] = useState(false);
  const [teamPending, setTeamPending] = useState(false);
  const ownedTeamIds = new Set(ownedTeams.map((team) => team.id));
  const selectedTeam = ownedTeams.find((team) => team.id === selectedTeamId) ?? ownedTeams[0] ?? null;
  const focusedHomeIsMine = focusedFriendly ? ownedTeamIds.has(focusedFriendly.home_team_id) : false;
  const panelOpen = focusMode || open || Boolean(focusedFriendly);
  const friendlyVenueOptions = nearbyVenues.length ? nearbyVenues : data.venues;
  const selectedFriendlyVenue = friendlyVenueOptions.find((venue) => venue.id === selectedFriendlyVenueId) ?? null;
  const selectedVenueWhatsapp = venueReservationWhatsappUrl(selectedFriendlyVenue);
  const venueById = useMemo(() => new Map(data.venues.map((venue) => [venue.id, venue])), [data.venues]);
  const teamById = useMemo(() => new Map(data.teams.map((team) => [team.id, team])), [data.teams]);
  const now = Date.now();
  const selectedTeamHomeVenue = selectedTeam?.home_venue_id ? venueById.get(selectedTeam.home_venue_id) ?? null : null;
  const selectedGeoAnchor: GeoPoint | null = venueLocation ?? (selectedTeamHomeVenue && hasVenueCoordinates(selectedTeamHomeVenue)
    ? { latitude: selectedTeamHomeVenue.latitude ?? 0, longitude: selectedTeamHomeVenue.longitude ?? 0 }
    : null);
  const selectedAreaKey = slugify(selectedTeam?.neighborhood || selectedTeamHomeVenue?.neighborhood || "");
  const hasFriendlyLocationFilter = Boolean(selectedGeoAnchor || selectedAreaKey);

  function matchAnchorVenue(match: FriendlyMatch) {
    if (match.venue) return match.venue;
    if (match.venue_id) return venueById.get(match.venue_id) ?? null;
    if (match.homeTeam?.home_venue_id) return venueById.get(match.homeTeam.home_venue_id) ?? null;
    return null;
  }

  function matchAreaKey(match: FriendlyMatch) {
    const anchorVenue = matchAnchorVenue(match);
    return slugify(anchorVenue?.neighborhood || match.homeTeam?.neighborhood || "");
  }

  function friendlyMatchIsVisible(match: FriendlyMatch) {
    const ownMatch = ownedTeamIds.has(match.home_team_id) || Boolean(match.away_team_id && ownedTeamIds.has(match.away_team_id));
    if (focusedFriendly?.id === match.id) return true;
    if (ownMatch) return true;
    if (match.status !== "open") return false;
    const anchorVenue = matchAnchorVenue(match);
    if (selectedGeoAnchor && anchorVenue && distanceKm(selectedGeoAnchor, anchorVenue) <= 50) return true;
    if (selectedAreaKey && matchAreaKey(match) === selectedAreaKey) return true;
    return false;
  }

  function resolveFriendlyTeam(teamId?: string | null, related?: ArenaTeam | null) {
    return related ?? (teamId ? teamById.get(teamId) ?? null : null);
  }

  function hydrateFriendlyMatch(match: FriendlyMatch): FriendlyMatch {
    return {
      ...match,
      homeTeam: resolveFriendlyTeam(match.home_team_id, match.homeTeam),
      awayTeam: resolveFriendlyTeam(match.away_team_id, match.awayTeam),
      venue: match.venue ?? (match.venue_id ? venueById.get(match.venue_id) ?? null : null)
    };
  }

  const friendlyFeed = data.friendlyMatches
    .filter(friendlyMatchIsVisible)
    .filter((match) => match.status !== "cancelled" && !friendlyIsExpired(match, now))
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
  const ownMatch = (match: FriendlyMatch) => ownedTeamIds.has(match.home_team_id) || Boolean(match.away_team_id && ownedTeamIds.has(match.away_team_id));
  const latestOwnOpenFriendly = friendlyFeed.find((match) => friendlyResolvedStatus(match) === "open" && ownedTeamIds.has(match.home_team_id));
  const ownOpenFriendlies = friendlyFeed.filter((match) => friendlyResolvedStatus(match) === "open" && ownedTeamIds.has(match.home_team_id));
  const incomingOpenFriendlies = friendlyFeed.filter((match) => friendlyResolvedStatus(match) === "open" && !ownedTeamIds.has(match.home_team_id));
  const activeOwnFriendlies = friendlyFeed.filter((match) => {
    const resolvedStatus = friendlyResolvedStatus(match);
    if (resolvedStatus === "open" || resolvedStatus === "final") return false;
    return ownMatch(match);
  }).sort((left, right) => {
    const leftTime = left.scheduled_at ? new Date(left.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
    const rightTime = right.scheduled_at ? new Date(right.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
    return leftTime - rightTime;
  });
  const finishedOwnFriendlies = friendlyFeed.filter((match) => friendlyResolvedStatus(match) === "final" && ownMatch(match));
  const featuredFriendly = focusedFriendly ?? activeOwnFriendlies[0] ?? latestOwnOpenFriendly ?? incomingOpenFriendlies[0] ?? null;
  const featuredHomeIsMine = featuredFriendly ? ownedTeamIds.has(featuredFriendly.home_team_id) : false;
  const hydratedFeaturedFriendly = featuredFriendly ? hydrateFriendlyMatch(featuredFriendly) : null;
  const stageHomeTeam = hydratedFeaturedFriendly?.homeTeam ?? selectedTeam;
  const stageAwayTeam = hydratedFeaturedFriendly?.awayTeam ?? null;
  const needsAwayTeam = Boolean(hydratedFeaturedFriendly && friendlyResolvedStatus(hydratedFeaturedFriendly) !== "open");
  const emptyAwayLabel = needsAwayTeam ? "Rival no cargado" : hydratedFeaturedFriendly && !featuredHomeIsMine ? "Tu equipo" : "Rival pendiente";
  const expandedFormationTeam = [stageHomeTeam, stageAwayTeam].find((team) => team?.id === expandedFormationTeamId) ?? stageHomeTeam ?? stageAwayTeam ?? null;
  const shareableFriendlyId = !inviteHref
    ? focusedFriendly && focusedHomeIsMine
      ? focusedFriendly.id
      : latestOwnOpenFriendly?.id
    : null;
  const visibleFriendlies = inviteHref
    ? []
    : focusedFriendly
      ? [focusedFriendly]
      : focusMode
        ? [...activeOwnFriendlies.filter((match) => match.id !== featuredFriendly?.id), ...finishedOwnFriendlies].slice(0, 12)
        : friendlyFeed.filter((match) => match.id !== featuredFriendly?.id && friendlyResolvedStatus(match) !== "open").slice(0, 6);

  useEffect(() => {
    if (focusMode || focusedFriendly) setOpen(true);
  }, [focusMode, focusedFriendly?.id]);

  useEffect(() => {
    if (!expandedFormationTeamId && (stageHomeTeam || stageAwayTeam)) {
      setExpandedFormationTeamId(stageHomeTeam?.id ?? stageAwayTeam?.id ?? null);
    }
  }, [expandedFormationTeamId, stageAwayTeam?.id, stageHomeTeam?.id]);

  useEffect(() => {
    function openRequested() {
      setOpen(true);
      window.setTimeout(() => {
        document.getElementById("friendly")?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 40);
    }

    window.addEventListener("fulbito:open-friendly", openRequested);
    return () => window.removeEventListener("fulbito:open-friendly", openRequested);
  }, []);

  async function createInlineTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!data.user) return setMessage("Entra con Google para crear tu equipo.");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const teamName = String(form.get("teamName") || "").trim();
    if (!teamName) return setMessage("El equipo necesita nombre.");
    setTeamPending(true);
    try {
      const response = await fetch("/api/teams", { method: "POST", body: form });
      const result = (await response.json()) as { team?: { id: string; name: string }; error?: string; warning?: string };
      if (!response.ok || !result.team) throw new Error(result.error || "No se pudo crear el equipo.");
      setMessage(result.warning || `${result.team.name} quedo creado. Volvemos al amistoso para usarlo.`);
      window.setTimeout(() => {
        window.location.href = focusedFriendly?.invite_code
          ? `/app?friendly=${encodeURIComponent(focusedFriendly.invite_code)}#friendly`
          : "/app?start=friendly#friendly";
      }, 850);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear el equipo.");
    } finally {
      setTeamPending(false);
    }
  }

  async function createFriendly(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setInviteHref("");
    if (!data.user) return setMessage("Entra con Google para crear un amistoso.");
    if (!selectedTeam) {
      setMessage("Primero crea un equipo propio.");
      onCreateTeam();
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const scheduledAt = combineDateTime(form.get("friendlyDate"), form.get("friendlyTime"));
    if (!scheduledAt) return setMessage("Elegi fecha y hora para crear el amistoso.");
    setPending(true);
    try {
      const supabase = await getBrowserSupabaseClient();
      const { data: created, error } = await supabase
        .from("friendly_matches")
        .insert({
          created_by: data.user.id,
          home_team_id: selectedTeam.id,
          venue_id: selectedFriendlyVenueId || null,
          field_mode: fieldMode,
          invite_code: friendlyInviteCode(selectedTeam),
          title: "Amistoso",
          note: String(form.get("note") || "").trim() || null,
          scheduled_at: scheduledAt,
          status: "open"
        })
        .select("*")
        .single();
      if (error) throw error;
      const related = { ...(created as FriendlyMatch), homeTeam: selectedTeam, awayTeam: null, venue: data.venues.find((venue) => venue.id === created.venue_id) ?? null };
      setInviteHref(friendlyInviteHref(related));
      setCreateOpen(false);
      setMessage("Amistoso creado. Compartilo por WhatsApp para que otro equipo lo acepte.");
      formElement.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear el amistoso.");
    } finally {
      setPending(false);
    }
  }

  async function acceptFriendly(match: FriendlyMatch) {
    setMessage("");
    if (!data.user) return setMessage("Entra con Google para aceptar el amistoso.");
    if (!selectedTeam) return setMessage("Primero crea o elegi un equipo propio.");
    if (selectedTeam.id === match.home_team_id) return setMessage("Ese amistoso ya pertenece a tu equipo. Compartilo con otro club.");
    setPending(true);
    try {
      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase
        .from("friendly_matches")
        .update({
          away_team_id: selectedTeam.id,
          accepted_by: data.user.id,
          accepted_at: new Date().toISOString(),
          status: "accepted"
        })
        .eq("invite_code", match.invite_code);
      if (error) throw error;
      setMessage(`Listo: ${selectedTeam.name} acepto el amistoso contra ${match.homeTeam?.name ?? "el rival"}.`);
      window.setTimeout(() => window.location.reload(), 800);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo aceptar el amistoso.");
    } finally {
      setPending(false);
    }
  }

  async function cancelFriendly(match: FriendlyMatch) {
    setMessage("");
    if (!data.user) return setMessage("Entra con Google para cancelar la invitacion.");
    if (!ownedTeamIds.has(match.home_team_id)) return setMessage("Solo el club que creo el amistoso puede cancelar esta invitacion.");
    setPending(true);
    try {
      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase
        .from("friendly_matches")
        .update({ status: "cancelled" })
        .eq("id", match.id);
      if (error) throw error;
      setMessage("Invitacion cancelada. Ya no ocupa espacio en el panel.");
      window.setTimeout(() => window.location.reload(), 650);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cancelar la invitacion.");
    } finally {
      setPending(false);
    }
  }

  async function shareFriendlyMatch(match: FriendlyMatch) {
    const hydratedMatch = hydrateFriendlyMatch(match);
    setMessage("Generando imagen WebP del amistoso...");
    setPending(true);
    try {
      const { createFriendlyMatchShareFile } = await loadShareCardRenderers();
      const file = await createFriendlyMatchShareFile(hydratedMatch);
      const home = hydratedMatch.homeTeam?.name ?? "Local";
      const away = hydratedMatch.awayTeam?.name ?? (hydratedMatch.status === "open" ? "rival" : "Visitante");
      const result = friendlyResultLabel(hydratedMatch);
      const url = `${window.location.origin}/f/${encodeURIComponent(hydratedMatch.invite_code)}?share=match-v3`;
      const text = result
        ? `${home} ${result} ${away}. Resultado del amistoso en Fulbito Arena.`
        : `${home} vs ${away}: amistoso ${fieldModeCompactLabel(hydratedMatch.field_mode)} en Fulbito Arena.`;
      if (isMobileShareRuntime() && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: `${home} vs ${away}`, text, url, files: [file] });
        setMessage("Imagen compartida desde Fulbito Arena.");
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: `${home} vs ${away}`, text, url });
        setMessage("Enlace compartido. Si el telefono no acepta archivos, WhatsApp usa la placa del link.");
        return;
      }
      const downloadUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(downloadUrl);
      setMessage("Imagen WebP descargada para compartir por WhatsApp.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo compartir el amistoso.");
    } finally {
      setPending(false);
    }
  }
  function teamFormationFor(team?: ArenaTeam | null) {
    if (!team) return null;
    return data.teamFormations.find((formation) => formation.team_id === team.id && formation.field_mode === (featuredFriendly?.field_mode ?? fieldMode))
      ?? data.teamFormations.find((formation) => formation.team_id === team.id)
      ?? null;
  }

  function teamPlayersFor(team?: ArenaTeam | null) {
    if (!team) return [];
    return data.players.filter((player) => player.team_id === team.id);
  }

  async function saveFriendlyResult(event: FormEvent<HTMLFormElement>, match: FriendlyMatch) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const homeScore = Number(form.get("homeScore"));
      const awayScore = Number(form.get("awayScore"));
      if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) throw new Error("Carga un marcador valido.");
      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase
        .from("friendly_matches")
        .update({
          home_score: homeScore,
          away_score: awayScore,
          status: "final",
          result_locked_at: new Date().toISOString()
        })
        .eq("id", match.id);
      if (error) throw error;
      setMessage("Resultado guardado. El rating del equipo se recalcula con este amistoso.");
      window.setTimeout(() => window.location.reload(), 800);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el resultado.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className={`friendly-panel ${panelOpen ? "is-open" : ""} ${focusMode ? "friendly-panel--focus" : ""}`} id="friendly">
      {focusMode ? (
        <header className="friendly-mode-header">
          <div>
            <span>Modo amistoso</span>
            <h2>Amistoso</h2>
            <p>Elegis tu equipo, dia, hora y cancha. Despues mandas la invitacion por WhatsApp para que el rival confirme el partido.</p>
            {!hasFriendlyLocationFilter ? <small className="friendly-location-note">Activa ubicacion o carga barrio/cancha en tu club para ver desafios cercanos y no mezclar ciudades.</small> : null}
            <div className="friendly-mode-summary">
              <span>{ownOpenFriendlies.length} pendientes</span>
              <span>{incomingOpenFriendlies.length} recibidos</span>
              <span>{activeOwnFriendlies.length} confirmados</span>
            </div>
          </div>
          {onCloseFocus ? <button onClick={onCloseFocus} type="button">Inicio</button> : null}
        </header>
      ) : null}
      <button className="friendly-panel__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <Flag size={18} />
        <div>
          <span>Amistosos</span>
          <strong>Buscar rival para entrenar</strong>
          <small>Crea un desafio, compartilo por WhatsApp y suma puntos de forma.</small>
        </div>
        <ChevronDown className={panelOpen ? "is-open" : ""} size={18} />
      </button>
      {panelOpen ? (
        <div className="friendly-panel__body">
          <article className={`friendly-versus-stage ${stageAwayTeam ? "is-confirmed" : ""}`}>
            <header className="friendly-featured-head">
              <div>
                <span>{hydratedFeaturedFriendly ? friendlyStatusLabel(friendlyResolvedStatus(hydratedFeaturedFriendly)) : "Nuevo amistoso"}</span>
                <strong>{hydratedFeaturedFriendly ? `${stageHomeTeam?.name ?? "Local"} vs ${stageAwayTeam?.name ?? (friendlyResolvedStatus(hydratedFeaturedFriendly) === "open" ? "Rival pendiente" : "Rival no cargado")}` : "Elegir equipo y rival"}</strong>
                <small>{hydratedFeaturedFriendly ? `${formatDate(hydratedFeaturedFriendly.scheduled_at)}${hydratedFeaturedFriendly.venue ? ` / ${hydratedFeaturedFriendly.venue.name}` : " / Cancha a confirmar"}` : "Crea una invitacion y compartila por WhatsApp."}</small>
              </div>
              {hydratedFeaturedFriendly ? (
                friendlyResolvedStatus(hydratedFeaturedFriendly) === "open" ? (
                  <a href={friendlyInviteHref(hydratedFeaturedFriendly)} rel="noreferrer" target="_blank">
                    <Share2 size={15} />
                    Compartir invitacion
                  </a>
                ) : (
                  <button disabled={pending} onClick={() => shareFriendlyMatch(hydratedFeaturedFriendly)} type="button">
                    <Share2 size={15} />
                    Compartir partido
                  </button>
                )
              ) : null}
            </header>
            <button className={`friendly-versus-team ${expandedFormationTeam?.id === stageHomeTeam?.id ? "is-active" : ""}`} disabled={!stageHomeTeam} onClick={() => stageHomeTeam && setExpandedFormationTeamId(stageHomeTeam.id)} type="button">
              <TeamCrest team={stageHomeTeam} size="large" />
              <span>{featuredFriendly ? "Local" : "Tu equipo"}</span>
              <strong>{stageHomeTeam?.name ?? "Crea tu club"}</strong>
              <small>{stageHomeTeam ? "Ver formacion" : "Equipo propio"}</small>
            </button>
            <div className="friendly-versus-center">
              <b>{hydratedFeaturedFriendly ? friendlyResultLabel(hydratedFeaturedFriendly) || "VS" : "VS"}</b>
              <span>{fieldModeCompactLabel(hydratedFeaturedFriendly?.field_mode ?? fieldMode)}</span>
            </div>
            <button className={`friendly-versus-team ${stageAwayTeam ? "" : "friendly-versus-team--empty"} ${expandedFormationTeam?.id === stageAwayTeam?.id ? "is-active" : ""}`} disabled={!stageAwayTeam} onClick={() => stageAwayTeam && setExpandedFormationTeamId(stageAwayTeam.id)} type="button">
              {stageAwayTeam ? <TeamCrest team={stageAwayTeam} size="large" /> : <span className="friendly-rival-placeholder">?</span>}
              <span>{stageAwayTeam ? "Visitante" : emptyAwayLabel}</span>
              <strong>{stageAwayTeam?.name ?? "A confirmar"}</strong>
              <small>{stageAwayTeam ? "Ver formacion" : "Se completa al aceptar el link"}</small>
            </button>
          </article>
          {featuredFriendly && expandedFormationTeam ? (
            <section className={`friendly-lineup-duel friendly-lineup-duel--single ${focusMode ? "friendly-lineup-duel--focus" : ""}`} aria-label={`Formacion de ${expandedFormationTeam.name}`}>
              <FriendlyFormationPreview active formation={teamFormationFor(expandedFormationTeam)} mode={featuredFriendly.field_mode} players={teamPlayersFor(expandedFormationTeam)} team={expandedFormationTeam} />
            </section>
          ) : null}
          {focusMode && !ownedTeams.length ? (
            <section className="friendly-club-choice" aria-label="Crear club para amistoso">
              <form className="friendly-team-form friendly-team-form--free" onSubmit={createInlineTeam}>
                <header>
                  <span>Club gratis</span>
                  <strong>Crear equipo basico</strong>
                  <p>Nombre, sigla y barrio para jugar amistosos e invitar rivales por WhatsApp.</p>
                </header>
                <input name="teamName" placeholder="Nombre del club" />
                <div className="creator-inline">
                  <input maxLength={4} name="shortName" placeholder="Sigla" />
                  <input name="neighborhood" placeholder="Barrio" />
                </div>
                <button disabled={teamPending} type="submit">{teamPending ? "Guardando equipo" : "Crear club gratis"}</button>
              </form>
              <article className="friendly-team-pro-card">
                <span>Club Pro</span>
                <strong>Escudo, fotos y cartas</strong>
                <p>Activa identidad premium: logo del club, fotos de jugadores, cards pro y mejores invitaciones visuales.</p>
                <ul>
                  <li>Escudo y portada del club</li>
                  <li>Fotos en fichas de jugadores</li>
                  <li>Invitaciones con marca del equipo</li>
                </ul>
                <button onClick={onOpenTeamPro ?? onCreateTeam} type="button">Activar Club Pro</button>
              </article>
            </section>
          ) : null}
          {!ownedTeams.length && !focusMode ? (
            <article className="friendly-empty">
              <Shield size={18} />
              <div>
                <strong>Primero necesitas un equipo</strong>
                <span>El amistoso se crea desde un club propio. Despues podes invitar rivales.</span>
              </div>
              <button onClick={onCreateTeam} type="button">Crear equipo</button>
            </article>
          ) : ownedTeams.length ? (
            <>
              <div className="friendly-create-strip">
                <button onClick={() => setCreateOpen((current) => !current)} type="button">
                  {createOpen ? <X size={16} /> : <Plus size={16} />}
                  {createOpen ? "Cerrar nuevo amistoso" : "Crear amistoso nuevo"}
                </button>
                {inviteHref ? <a className="inline-whatsapp-button" href={inviteHref} rel="noreferrer" target="_blank">Invitar rival por WhatsApp</a> : null}
              </div>
              {createOpen ? (
                <form className="friendly-form" onSubmit={createFriendly}>
                  <header className="friendly-form__head">
                    <span>Nuevo amistoso</span>
                    <strong>Tu equipo vs rival pendiente</strong>
                  </header>
                  <select value={selectedTeamId} onChange={(event) => setSelectedTeamId(event.target.value)}>
                    {ownedTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                  </select>
                  <div className="field-mode-card-grid" aria-label="Modalidad del amistoso">
                    {(["5v5", "7v7", "11v11"] as FieldMode[]).map((mode) => (
                      <button className={fieldMode === mode ? "is-active" : ""} key={mode} onClick={() => setFieldMode(mode)} type="button">
                        <b>{fieldModeCompactLabel(mode)}</b>
                        <small>{getRosterRule(mode).starters} titulares</small>
                      </button>
                    ))}
                  </div>
                  <div className="creator-inline">
                    <input name="friendlyDate" required type="date" />
                    <input defaultValue="20:00" name="friendlyTime" required type="time" />
                  </div>
                  <section className="friendly-venue-picker">
                    <header>
                      <div>
                        <span>Cancha</span>
                        <strong>{venueLocation ? "Sedes a 50 km" : "Busca sedes cercanas"}</strong>
                        <small>{venueLocationStatus}</small>
                      </div>
                      {onRequestVenueLocation ? (
                        <button onClick={onRequestVenueLocation} type="button">
                          <LocateFixed size={15} />
                          {venueLocation ? "Actualizar" : "Usar ubicacion"}
                        </button>
                      ) : null}
                    </header>
                    <select name="venueId" value={selectedFriendlyVenueId} onChange={(event) => setSelectedFriendlyVenueId(event.target.value)}>
                      <option value="">Cancha a confirmar</option>
                      {friendlyVenueOptions.map((venue) => (
                        <option key={venue.id} value={venue.id}>
                          {venue.name}{venue.neighborhood ? ` / ${venue.neighborhood}` : ""} / {venueSurfaceSummary(venue.field_modes, venue.surface)} / {venuePriceSummary(venue)}
                        </option>
                      ))}
                    </select>
                    {selectedFriendlyVenue ? (
                      <div className="friendly-venue-summary">
                        <div>
                          <strong>{selectedFriendlyVenue.name}</strong>
                          <span>{selectedFriendlyVenue.address ?? selectedFriendlyVenue.neighborhood} / {venueSurfaceSummary(selectedFriendlyVenue.field_modes, selectedFriendlyVenue.surface)} / {venuePriceSummary(selectedFriendlyVenue)}</span>
                        </div>
                        {selectedVenueWhatsapp ? (
                          <a href={selectedVenueWhatsapp} rel="noreferrer" target="_blank">Consultar reserva</a>
                        ) : (
                          <small>Sin WhatsApp cargado</small>
                        )}
                      </div>
                    ) : (
                      <p className="friendly-venue-hint">Podes dejarla a confirmar o elegir una sede para consultar disponibilidad por WhatsApp.</p>
                    )}
                  </section>
                  <input name="note" placeholder="Nota: buscamos rival nivel medio, traer pelota..." />
                  <button disabled={pending} type="submit">{pending ? "Creando invitacion" : "Crear invitacion de amistoso"}</button>
                </form>
              ) : null}
            </>
          ) : null}

          {ownOpenFriendlies.length ? (
            <section className="friendly-list friendly-list--pending">
              <header className="friendly-section-title">
                <span>Invitaciones enviadas</span>
                <strong>Esperando rival</strong>
              </header>
              {ownOpenFriendlies.map((match) => (
                <article className={focusedFriendly?.id === match.id ? "is-focused" : ""} key={match.id}>
                  <header>
                    <span>{fieldModeCompactLabel(match.field_mode)} / {friendlyStatusLabel(match.status)}</span>
                    <strong>{match.homeTeam?.short_name ?? "LOC"} vs Rival</strong>
                    <small>{formatDate(match.scheduled_at)}{match.venue ? ` / ${match.venue.name}` : " / Cancha a confirmar"}</small>
                  </header>
                  {match.note ? <p>{match.note}</p> : null}
                  <div className="friendly-actions friendly-actions--three">
                    <a className="inline-whatsapp-button" href={friendlyInviteHref(match)} rel="noreferrer" target="_blank">Invitar por WhatsApp</a>
                    <button className="friendly-ghost-button" onClick={() => setExpandedFormationTeamId(match.home_team_id)} type="button">Ver equipo</button>
                    <button className="friendly-danger-button" disabled={pending} onClick={() => cancelFriendly(match)} type="button"><X size={14} /> Eliminar</button>
                  </div>
                </article>
              ))}
            </section>
          ) : null}

          {incomingOpenFriendlies.length ? (
            <section className="friendly-list friendly-list--incoming">
              <header className="friendly-section-title">
                <span>Desafios recibidos</span>
                <strong>Rivales cercanos</strong>
              </header>
              {incomingOpenFriendlies.map((match) => {
                const canAccept = data.user && selectedTeam && friendlyResolvedStatus(match) === "open" && match.home_team_id !== selectedTeam.id;
                return (
                  <article className={focusedFriendly?.id === match.id ? "is-focused" : ""} key={match.id}>
                    <header>
                      <span>{fieldModeCompactLabel(match.field_mode)} / {friendlyStatusLabel(friendlyResolvedStatus(match))}</span>
                      <strong>{match.homeTeam?.short_name ?? "LOC"} busca rival</strong>
                      <small>{formatDate(match.scheduled_at)}{match.venue ? ` / ${match.venue.name}` : " / Cancha a confirmar"}</small>
                    </header>
                    {match.note ? <p>{match.note}</p> : null}
                    <div className="friendly-actions">
                      {canAccept ? <button disabled={pending} onClick={() => acceptFriendly(match)} type="button">Aceptar con mi equipo</button> : null}
                      <a className="inline-whatsapp-button inline-whatsapp-button--secondary" href={friendlyShareHref(match)} rel="noreferrer" target="_blank">Compartir</a>
                    </div>
                  </article>
                );
              })}
            </section>
          ) : null}

          {visibleFriendlies.length ? (
            <section className="friendly-list friendly-list--matches">
              <header className="friendly-section-title">
                <span>Partidos</span>
                <strong>Confirmados e historial</strong>
              </header>
              {visibleFriendlies.map((match) => {
                const hydratedMatch = hydrateFriendlyMatch(match);
                const canManage = Boolean(data.user && ownedTeamIds.has(hydratedMatch.home_team_id));
                const canResult = data.user && hydratedMatch.away_team_id && (ownedTeamIds.has(hydratedMatch.home_team_id) || ownedTeamIds.has(hydratedMatch.away_team_id)) && hydratedMatch.status !== "final" && friendlyResultEnabled(hydratedMatch);
                const waitingResultTime = data.user && hydratedMatch.away_team_id && hydratedMatch.status !== "final" && !friendlyResultEnabled(hydratedMatch);
                return (
                  <article className={focusedFriendly?.id === hydratedMatch.id ? "is-focused" : ""} key={hydratedMatch.id}>
                    <header>
                      <span>{fieldModeCompactLabel(hydratedMatch.field_mode)} / {friendlyStatusLabel(friendlyResolvedStatus(hydratedMatch))}</span>
                      <strong>{hydratedMatch.homeTeam?.short_name ?? "LOC"} vs {hydratedMatch.awayTeam?.short_name ?? "Rival no cargado"}</strong>
                      <small>{formatDate(hydratedMatch.scheduled_at)}{hydratedMatch.venue ? ` / ${hydratedMatch.venue.name}` : " / Cancha a confirmar"}</small>
                    </header>
                    {hydratedMatch.note ? <p>{hydratedMatch.note}</p> : null}
                    <div className="friendly-actions">
                      <button className="inline-whatsapp-button" disabled={pending} onClick={() => shareFriendlyMatch(hydratedMatch)} type="button">Compartir</button>
                      {hydratedMatch.homeTeam ? <button className="friendly-ghost-button" onClick={() => setExpandedFormationTeamId(hydratedMatch.homeTeam?.id ?? null)} type="button">Ver local</button> : null}
                      {hydratedMatch.awayTeam ? <button className="friendly-ghost-button" onClick={() => setExpandedFormationTeamId(hydratedMatch.awayTeam?.id ?? null)} type="button">Ver visitante</button> : null}
                      {canManage && hydratedMatch.status !== "final" ? <button className="friendly-danger-button" disabled={pending} onClick={() => cancelFriendly(hydratedMatch)} type="button"><X size={14} /> Cancelar</button> : null}
                    </div>
                    {hydratedMatch.status === "final" ? (
                      <b className="friendly-score">{hydratedMatch.home_score} - {hydratedMatch.away_score}</b>
                    ) : canResult ? (
                      <form className="friendly-result-form" onSubmit={(event) => saveFriendlyResult(event, hydratedMatch)}>
                        <input name="homeScore" inputMode="numeric" placeholder={hydratedMatch.homeTeam?.short_name ?? "LOC"} />
                        <input name="awayScore" inputMode="numeric" placeholder={hydratedMatch.awayTeam?.short_name ?? "VIS"} />
                        <button disabled={pending} type="submit">Guardar resultado</button>
                      </form>
                    ) : waitingResultTime ? (
                      <small className="friendly-result-locked">El resultado se habilita despues del horario del partido.</small>
                    ) : null}
                  </article>
                );
              })}
            </section>
          ) : null}
          {message ? <p className="console-message">{message}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function TeamProfile({
  team,
  players,
  isManager,
  rating
}: {
  team?: ArenaTeam;
  players: ArenaPlayer[];
  isManager: boolean;
  rating?: ReturnType<typeof computeTeamRating>;
}) {
  if (!team) return null;
  const goals = players.reduce((total, player) => total + player.goals, 0);
  const teamRating = rating ?? { rating: 50, stars: 3, tier: "bronce", played: 0, wins: 0, goalsFor: goals, goalsAgainst: 0 };
  return (
    <section className="team-profile-console">
      <div className="team-profile-console__identity">
        <TeamCrest team={team} size="large" />
        <div>
          <span>{isManager ? "Panel del club" : "Vista publica"}</span>
          <h2>{team.name}</h2>
          <p>{team.neighborhood ?? "Barrio"} / {players.length} jugadores / {goals} goles</p>
          <small className={`team-rating-badge team-rating-badge--${teamRating.tier}`}>
            {teamRating.rating} OVR / {"?".repeat(teamRating.stars)}{"?".repeat(5 - teamRating.stars)} / {teamRating.tier.toUpperCase()}
          </small>
        </div>
      </div>
      <div className="team-profile-console__stats">
        <strong>{team.points ?? 0}<span>PTS</span></strong>
        <strong>{team.played ?? 0}<span>PJ</span></strong>
        <strong>{team.goalDiff ?? 0}<span>DG</span></strong>
      </div>
    </section>
  );
}

function FormationPanel({
  team,
  players,
  mode,
  preset,
  presetId,
  selectedSlotIndex,
  isManager,
  onModeChange,
  onPresetChange,
  onEditTeamPhoto,
  onOpenPlayer,
  onSelectSlot,
  onSwapSlots,
  pendingSwapSlotIndex,
  lockedMode = false
}: {
  team?: ArenaTeam;
  players: Array<ArenaPlayer | null>;
  mode: FieldMode;
  preset: FormationPreset;
  presetId: string;
  selectedSlotIndex: number;
  isManager: boolean;
  onModeChange: (mode: FieldMode) => void;
  onPresetChange: (presetId: string) => void;
  onEditTeamPhoto?: () => void;
  onOpenPlayer: (playerId: string, slotIndex: number) => void;
  onSelectSlot: (index: number) => void;
  onSwapSlots?: (fromIndex: number, toIndex: number) => void;
  pendingSwapSlotIndex?: number | null;
  lockedMode?: boolean;
}) {
  const fieldModes = lockedMode ? [mode] : (["5v5", "7v7", "11v11"] as FieldMode[]);

  return (
    <article className="console-panel formation-console">
      <div className="formation-console__head">
        <div>
          {isManager && onEditTeamPhoto ? (
            <button
              aria-label="Editar escudo del club"
              className="team-crest-edit-trigger"
              onClick={onEditTeamPhoto}
              type="button"
            >
              <TeamCrest team={team} size="large" />
              <span>Editar</span>
            </button>
          ) : (
            <TeamCrest team={team} size="large" />
          )}
          <strong>{team?.name ?? "Equipo"}</strong>
          <span>{isManager ? "Toca un puesto y carga jugador" : "Plantel y formacion publica"}</span>
        </div>
        <div className="formation-controls" aria-label="Modo de cancha">
          {fieldModes.map((item) => (
            <button className={mode === item ? "is-active" : ""} key={item} onClick={() => onModeChange(item)} type="button">
              {item}
            </button>
          ))}
        </div>
      </div>
      {lockedMode ? <p className="formation-locked-note">Formato fijado por esta copa: {mode}.</p> : null}
      <div className="formation-presets" aria-label="Esquema tactico">
        {formationPresets[mode].map((item) => (
          <button className={item.id === presetId ? "is-active" : ""} key={item.id} onClick={() => onPresetChange(item.id)} type="button">
            <strong>{item.shape}</strong>
            <span>{item.name}</span>
          </button>
        ))}
      </div>
      <div className="formation-pitch formation-pitch--console">
        <span className="pitch-goal pitch-goal--top" />
        <span className="pitch-goal pitch-goal--bottom" />
        <span className="pitch-box pitch-box--top" />
        <span className="pitch-box pitch-box--bottom" />
        <span className="pitch-circle" />
        <img alt="" className="formation-pitch__fubia-mark" src="/assets/fubia-2026-ball-brand.webp" />
        {preset.slots.map((slot, index) => {
          const player = players[index] ?? null;
          const selected = selectedSlotIndex === index;
          const canSwapInto = Boolean(isManager && player && selectedSlotIndex !== index && players[selectedSlotIndex]);
          const playerName = player?.display_name ?? "jugador";
          return (
            <button
              className={`formation-slot formation-slot--button ${selected ? "is-selected" : ""} ${canSwapInto ? "is-swap-target" : ""} ${pendingSwapSlotIndex === index ? "is-pending-swap" : ""} ${player ? "is-filled" : "is-empty"}`}
              aria-label={canSwapInto ? `Cambiar posicion con ${playerName}` : player ? `Abrir ficha de ${player.display_name}` : `Cargar ${slot.label} ${index + 1}`}
              key={`${mode}-${slot.label}-${index}`}
              onClick={() => {
                if (canSwapInto && onSwapSlots) {
                  onSwapSlots(selectedSlotIndex, index);
                  return;
                }
                onSelectSlot(index);
                if (player) onOpenPlayer(player.id, index);
              }}
              style={{ "--x": `${slot.x}%`, "--y": `${slot.y}%` } as CSSProperties}
              type="button"
            >
              <PlayerAvatar player={player} />
              <strong>{player?.jersey_number ?? index + 1}</strong>
              <span>{player?.alias || player?.display_name || slot.label}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}

function buildFormationSlotPlayers(players: ArenaPlayer[], slotOrder: string[], slotCount: number) {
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

function TeamFormationManager({
  activePanel,
  benchPlayers,
  canEdit,
  inviteHref,
  onAssignSlot,
  onClearSlot,
  onDeletePlayer,
  onOpenPlayer,
  onSaveFormation,
  onSetCaptain,
  onSelectSlot,
  onUseBenchPlayer,
  pendingSwapSlotIndex,
  players,
  rosterRule,
  saveState,
  selectedSlotIndex,
  slots,
  slotPlayers,
  team,
  teamProActive
}: {
  activePanel: Exclude<SquadPanel, "field" | "edit">;
  benchPlayers: ArenaPlayer[];
  canEdit: boolean;
  inviteHref: string;
  onAssignSlot: (slotIndex: number, playerId: string) => void;
  onClearSlot: (slotIndex: number) => void;
  onDeletePlayer: (playerId: string) => Promise<void>;
  onOpenPlayer: (playerId: string) => void;
  onSaveFormation: () => Promise<void>;
  onSetCaptain: (playerId: string) => Promise<void>;
  onSelectSlot: (slotIndex: number) => void;
  onUseBenchPlayer?: (playerId: string) => void;
  pendingSwapSlotIndex?: number | null;
  players: ArenaPlayer[];
  rosterRule: ReturnType<typeof getRosterRule>;
  saveState: string;
  selectedSlotIndex: number;
  slots: FormationSlot[];
  slotPlayers: Array<ArenaPlayer | null>;
  team: ArenaTeam;
  teamProActive: boolean;
}) {
  const [deletingId, setDeletingId] = useState("");
  const [captainSavingId, setCaptainSavingId] = useState("");
  const activeSlotIndex = pendingSwapSlotIndex ?? selectedSlotIndex;
  const selectedSlot = slots[activeSlotIndex] ?? slots[0];
  const selectedPlayer = slotPlayers[activeSlotIndex] ?? null;
  const rosterFull = players.length >= rosterRule.maxPlayers;
  const showFormationTools = activePanel === "formation";
  const showBenchTools = activePanel === "bench";
  const showInviteTools = activePanel === "invite";

  async function deletePlayer(playerId: string) {
    setDeletingId(playerId);
    try {
      await onDeletePlayer(playerId);
    } finally {
      setDeletingId("");
    }
  }

  async function setCaptain(playerId: string) {
    setCaptainSavingId(playerId);
    try {
      await onSetCaptain(playerId);
    } finally {
      setCaptainSavingId("");
    }
  }

  return (
    <section className={`team-formation-manager team-formation-manager--${activePanel} ${canEdit ? "" : "team-formation-manager--readonly"}`}>
      <header>
        <div>
          <span>{showFormationTools ? "Formacion" : showBenchTools ? "Suplentes y cambios" : "Invitar plantel"}</span>
          <strong>{showBenchTools && pendingSwapSlotIndex != null ? `Cambiar ${selectedSlot?.label ?? "puesto"} ${pendingSwapSlotIndex + 1}` : team.name}</strong>
          <small>{players.length}/{rosterRule.maxPlayers} jugadores / {teamProActive ? "Equipo Pro activo" : "Equipo gratis"}</small>
        </div>
        {canEdit && showFormationTools ? (
          <button className="team-save-formation" onClick={onSaveFormation} type="button">
            <Save size={16} />
            {saveState || "Guardar formacion"}
          </button>
        ) : null}
      </header>

      {canEdit && showFormationTools ? (
        <div className={`team-slot-editor ${selectedPlayer ? "team-slot-editor--filled" : "team-slot-editor--empty"}`}>
          <div className="team-slot-editor__summary">
            <PlayerAvatar player={selectedPlayer} />
            <div>
              <span>Puesto seleccionado</span>
              <strong>{selectedSlot?.label ?? "Puesto"} {activeSlotIndex + 1}</strong>
              <small>{selectedPlayer ? `${selectedPlayer.display_name} / #${selectedPlayer.jersey_number ?? "-"}` : "Libre para asignar titular"}</small>
            </div>
          </div>
          <div className="team-slot-editor__actions">
            <select
            aria-label="Asignar jugador al puesto"
            value={selectedPlayer?.id ?? ""}
              onChange={(event) => onAssignSlot(activeSlotIndex, event.target.value)}
          >
            <option value="">Dejar puesto libre</option>
            {players.map((player) => (
              <option key={player.id} value={player.id}>
                #{player.jersey_number ?? "-"} {player.display_name} / {player.position ?? "Posicion"}
              </option>
            ))}
            </select>
            <button onClick={() => onClearSlot(activeSlotIndex)} type="button">Liberar</button>
          </div>
        </div>
      ) : null}

      {showFormationTools ? <div className="team-lineup-grid" aria-label="Titulares">
        {slots.map((slot, index) => {
          const player = slotPlayers[index];
          return (
            <button className={index === selectedSlotIndex ? "is-selected" : ""} key={`${slot.label}-${index}`} onClick={() => onSelectSlot(index)} type="button">
              <PlayerAvatar player={player} />
              <span>{slot.label} {index + 1}</span>
              <strong>{player?.alias || player?.display_name || "Libre"}</strong>
            </button>
          );
        })}
      </div> : null}

      {showBenchTools ? <div className="team-bench-panel">
        <div>
          <strong>Suplentes</strong>
          <span>{benchPlayers.length}/{rosterRule.substitutes}</span>
          {pendingSwapSlotIndex != null ? <p>Elegi un suplente para reemplazar a {selectedPlayer?.alias || selectedPlayer?.display_name || "este titular"}. El titular pasa al banco al guardar.</p> : null}
        </div>
        {benchPlayers.length ? (
          <div className="team-bench-list">
            {benchPlayers.map((player) => (
              <button
                disabled={!canEdit}
                key={player.id}
                onClick={() => {
                  if (pendingSwapSlotIndex != null && onUseBenchPlayer) onUseBenchPlayer(player.id);
                  else onAssignSlot(selectedSlotIndex, player.id);
                }}
                type="button"
              >
                <PlayerAvatar player={player} />
                <span>{player.alias || player.display_name}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="team-bench-empty">
            <p>{players.length ? "Sin suplentes cargados." : "Todavia no hay jugadores en el plantel."}</p>
            {canEdit && inviteHref && !rosterFull ? (
              <a href={inviteHref} rel="noreferrer" target="_blank">
                <UserCheck size={15} />
                Invitar jugadores por WhatsApp
              </a>
            ) : null}
          </div>
        )}
      </div> : null}

      {showInviteTools ? (
        <section className="team-invite-console">
          <div>
            <span>Link del plantel</span>
            <strong>{rosterFull ? "Plantel completo" : "Invita jugadores a tu equipo"}</strong>
            <p>
              {rosterFull
                ? `Ya llegaste al limite de ${rosterRule.maxPlayers} jugadores para ${rosterRule.label}.`
                : `El enlace abre la ficha de ${team.name} y respeta el limite de ${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes.`}
            </p>
          </div>
          {inviteHref && !rosterFull ? (
            <a href={inviteHref} rel="noreferrer" target="_blank">
              <UserCheck size={17} />
              Enviar enlace por WhatsApp
            </a>
          ) : (
            <button disabled type="button">
              <UserCheck size={17} />
              {rosterFull ? "Plantel completo" : "Link no disponible"}
            </button>
          )}
        </section>
      ) : null}

      {showBenchTools ? <div className="team-roster-tools">
        {inviteHref ? (
          <a aria-disabled={rosterFull} className={rosterFull ? "is-disabled" : ""} href={rosterFull ? undefined : inviteHref} rel="noreferrer" target="_blank">
            <UserCheck size={16} />
            {rosterFull ? "Plantel completo" : "Invitar jugadores"}
          </a>
        ) : null}
        <span>{rosterRule.label}: {rosterRule.starters} titulares + {rosterRule.substitutes} suplentes</span>
      </div> : null}

      {(showBenchTools || showInviteTools) ? <details className="team-roster-admin" open={showBenchTools}>
        <summary>{canEdit ? "Editar plantel" : "Ver plantel"}</summary>
        <div>
          {players.map((player) => {
            const canDelete = canEdit && player.profile_id !== team.owner_id;
            return (
              <article key={player.id}>
                <button className="team-roster-admin__player" onClick={() => onOpenPlayer(player.id)} type="button">
                  <PlayerAvatar player={player} />
                  <span>
                    <strong>{player.display_name}</strong>
                    <small>#{player.jersey_number ?? "-"} / {player.position ?? "Posicion"} / {player.goals} goles{player.role === "captain" ? " / Capitan" : ""}</small>
                  </span>
                </button>
                {canEdit ? (
                  <button
                    className={`team-roster-admin__captain ${player.role === "captain" ? "is-active" : ""}`}
                    disabled={player.role === "captain" || captainSavingId === player.id}
                    onClick={() => setCaptain(player.id)}
                    type="button"
                  >
                    {captainSavingId === player.id ? <LoaderCircle className="button-spinner" size={15} /> : <UserCheck size={15} />}
                    {player.role === "captain" ? "Capitan" : "Hacer capitan"}
                  </button>
                ) : null}
                {canDelete ? (
                  <button className="team-roster-admin__delete" disabled={deletingId === player.id} onClick={() => deletePlayer(player.id)} type="button">
                    {deletingId === player.id ? <LoaderCircle className="button-spinner" size={15} /> : <UserMinus size={15} />}
                    Quitar
                  </button>
                ) : null}
              </article>
            );
          })}
        </div>
      </details> : null}
    </section>
  );
}

function SquadSectionTabs({
  active,
  canEdit,
  onChange
}: {
  active: SquadPanel;
  canEdit: boolean;
  onChange: (panel: SquadPanel) => void;
}) {
  const items: Array<{ id: SquadPanel; label: string; helper: string; icon: ReactNode; managerOnly?: boolean }> = [
    { id: "field", label: "Titulares", helper: "Cancha", icon: <Shield size={16} /> },
    { id: "formation", label: "Formacion", helper: "Esquema", icon: <Save size={16} /> },
    { id: "bench", label: "Suplentes", helper: "Banco", icon: <Users size={16} /> },
    { id: "invite", label: "Invitar", helper: "WhatsApp", icon: <UserCheck size={16} /> },
    { id: "edit", label: "Editar club", helper: "Escudo", icon: <ShieldCheck size={16} />, managerOnly: true }
  ];
  const activeItem = items.find((item) => item.id === active);

  return (
    <section className="squad-section-nav" aria-label="Gestion de equipo">
      <nav className="squad-section-tabs" aria-label="Menu de equipo">
        {items.filter((item) => !item.managerOnly || canEdit).map((item) => (
          <button className={active === item.id ? "is-active" : ""} key={item.id} onClick={() => onChange(item.id)} type="button">
            {item.icon}
            <span>{item.label}</span>
            <small>{item.helper}</small>
          </button>
        ))}
      </nav>
      <p className="squad-section-hint">
        {activeItem?.label ?? "Equipo"}: {activeItem?.helper ?? "panel del club"}.
      </p>
    </section>
  );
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

function FulbitoFanCup({ tier }: { tier: CupTier }) {
  return (
    <svg className={`fulbito-fan-cup fulbito-fan-cup--${tier}`} viewBox="0 0 220 300" role="img" aria-label="Copa Fulbito">
      <defs>
        <linearGradient id="cup-silver" x1="35" x2="184" y1="15" y2="214" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".22" stopColor="#d8e5ee" />
          <stop offset=".48" stopColor="#8799a8" />
          <stop offset=".72" stopColor="#f8fbff" />
          <stop offset="1" stopColor="#667481" />
        </linearGradient>
        <linearGradient id="cup-gold-edge" x1="48" x2="177" y1="34" y2="247" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff3a5" />
          <stop offset=".46" stopColor="#d39c2b" />
          <stop offset="1" stopColor="#7c4c0f" />
        </linearGradient>
        <linearGradient id="cup-shadow" x1="30" x2="184" y1="12" y2="268" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#102233" stopOpacity=".08" />
          <stop offset=".72" stopColor="#06101b" stopOpacity=".42" />
          <stop offset="1" stopColor="#02050a" stopOpacity=".72" />
        </linearGradient>
        <radialGradient id="cup-glow" cx="44%" cy="20%" r="68%">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".88" />
          <stop offset=".24" stopColor="#ffffff" stopOpacity=".22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <filter id="cup-depth" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="18" stdDeviation="14" floodColor="#000000" floodOpacity=".46" />
          <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#f1c75b" floodOpacity=".28" />
        </filter>
      </defs>
      <g filter="url(#cup-depth)">
        <ellipse cx="110" cy="270" rx="64" ry="14" fill="#02060c" opacity=".42" />
        <path d="M64 246h92l12 22H52l12-22Z" fill="url(#cup-gold-edge)" />
        <path d="M73 219h74l9 30H64l9-30Z" fill="url(#cup-silver)" />
        <path d="M91 174h38l9 50H82l9-50Z" fill="url(#cup-gold-edge)" />
        <path d="M45 40h130c-2 58-14 105-37 134-17 21-40 21-57 0C58 145 47 98 45 40Z" fill="url(#cup-silver)" />
        <path d="M45 40h130c-4 22-31 35-65 35S49 62 45 40Z" fill="#f5fbff" opacity=".7" />
        <path d="M52 50c8 66 26 119 58 139 32-20 50-73 58-139" fill="none" stroke="url(#cup-shadow)" strokeWidth="13" opacity=".58" />
        <path d="M52 39c-33 10-44 47-32 76 8 19 24 31 48 39l7-22c-18-5-29-13-34-26-7-18 0-36 18-44l-7-23Z" fill="url(#cup-silver)" />
        <path d="M168 39c33 10 44 47 32 76-8 19-24 31-48 39l-7-22c18-5 29-13 34-26 7-18 0-36-18-44l7-23Z" fill="url(#cup-silver)" />
        <path d="M34 59c-14 13-16 34-8 50 6 12 17 19 33 25" fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="4" />
        <path d="M186 59c14 13 16 34 8 50-6 12-17 19-33 25" fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="4" />
        <path d="M74 50c7 52 22 94 43 127" fill="none" stroke="#ffffff" strokeOpacity=".42" strokeWidth="5" strokeLinecap="round" />
        <path d="M137 50c-3 43-12 80-28 111" fill="none" stroke="#ffffff" strokeOpacity=".14" strokeWidth="18" strokeLinecap="round" />
        <ellipse cx="92" cy="58" rx="45" ry="78" fill="url(#cup-glow)" opacity=".7" />
        <circle cx="110" cy="118" r="31" fill="#07101a" opacity=".86" />
        <path d="M94 122h32M110 101v42M98 107l24 24M122 107l-24 24" stroke="#f1c75b" strokeWidth="5" strokeLinecap="round" />
        <path d="M74 220h72" stroke="#ffffff" strokeOpacity=".45" strokeWidth="3" />
        <path d="M58 248h104" stroke="#ffffff" strokeOpacity=".34" strokeWidth="3" />
      </g>
    </svg>
  );
}

function CupTierSelector({
  active,
  hasLocalChampion,
  onChange
}: {
  active: CupTier;
  hasLocalChampion: boolean;
  onChange: (tier: CupTier) => void;
}) {
  return (
    <section className="cup-tier-selector" aria-label="Camino competitivo Fulbito">
      {cupTierCatalog.map((tier) => (
        <button
          className={`${active === tier.id ? "is-active" : ""} ${tier.id !== "local" && !hasLocalChampion ? "is-locked" : ""}`}
          disabled={tier.id !== "local" && !hasLocalChampion}
          key={tier.id}
          onClick={() => onChange(tier.id)}
          type="button"
        >
          <span>{tier.eyebrow}</span>
          <strong>{tier.label}</strong>
          {tier.id !== "local" && !hasLocalChampion ? <small>Bloqueado</small> : null}
        </button>
      ))}
    </section>
  );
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

function ChampionCard({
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

function CompetitionBracket({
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

function EmptyState({
  icon,
  title,
  children
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="empty-arena-state">
      <span>{icon}</span>
      <div>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
    </section>
  );
}

function SplashBall3D() {
  return (
    <div className="arena-splash__ball3d arena-splash__ball3d--sponsor">
      <img alt="" className="arena-splash__ball-fallback" src="/assets/fubia-2026-ball-brand.webp" />
      <SponsorShowpiece3D logoUrl="/assets/fubia-2026-ball-brand.webp" advertiserName="FUBIA 2026" sceneType="official_ball" />
    </div>
  );
}

function SplashScreen() {
  return (
    <div className="arena-splash" aria-label="Cargando Fulbito Arena">
      <span className="arena-splash__stadium" aria-hidden="true" />
      <span className="arena-splash__particles" aria-hidden="true" />
      <div className="arena-splash__scene">
        <span className="arena-splash__orbit arena-splash__orbit--cyan" aria-hidden="true" />
        <span className="arena-splash__orbit arena-splash__orbit--magenta" aria-hidden="true" />
        <span className="arena-splash__orbit arena-splash__orbit--gold" aria-hidden="true" />
        <div className="arena-splash__ball" aria-hidden="true">
          <SplashBall3D />
          <span className="arena-splash__shine" />
        </div>
        <span className="arena-splash__ground" aria-hidden="true" />
      </div>
      <div className="arena-splash__copy">
        <strong>Fulbito Arena</strong>
        <small>Modo torneo</small>
      </div>
      <span className="arena-splash__loading" aria-hidden="true"><i /></span>
    </div>
  );
}

function TeamPlayerInvitePanel({
  players,
  rosterRule,
  team,
  teamProActive,
  tournament
}: {
  players: ArenaPlayer[];
  rosterRule: ReturnType<typeof getRosterRule>;
  team: ArenaTeam;
  teamProActive: boolean;
  tournament: ArenaTournament | null;
}) {
  const [href, setHref] = useState("");
  const rosterFull = players.length >= rosterRule.maxPlayers;

  useEffect(() => {
    const currentTournament = tournament;
    if (!currentTournament?.slug || !team.slug) return;
    const tournamentId = currentTournament.id;
    const tournamentName = currentTournament.name;
    const tournamentSlug = currentTournament.slug;
    let cancelled = false;
    async function buildHref() {
      let joinUrl = `${window.location.origin}/?join=${encodeURIComponent(tournamentSlug)}&team=${encodeURIComponent(team.slug)}`;
      try {
        const response = await fetch("/api/invite-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: "team_player", tournamentId, teamId: team.id })
        });
        const result = (await response.json()) as { invite?: { code?: string }; error?: string };
        if (response.ok && result.invite?.code) {
          joinUrl = `${window.location.origin}/i/${encodeURIComponent(result.invite.code)}`;
        }
      } catch {
        // Keep legacy links usable if the token service is unavailable.
      }
      const premiumCopy = teamProActive ? " Tambien podes subir foto para tu carta Fulbito." : " En modo gratis cargas nombre, dorsal y apodo; la foto se habilita si el club activa Equipo Pro.";
      const text = `Te invito a sumarte a ${team.name} en ${tournamentName}. Entra a ${joinUrl}, carga tu ficha y queda en el plantel.${premiumCopy}`;
      if (!cancelled) setHref(whatsappShareHref(text));
    }
    buildHref();
    return () => {
      cancelled = true;
    };
  }, [team.id, team.name, team.slug, teamProActive, tournament?.id, tournament?.name, tournament?.slug]);

  return (
    <section className="player-invite-panel">
      <div>
        <span>Invitar plantel</span>
        <strong>{players.length}/{rosterRule.maxPlayers} jugadores</strong>
        <p>
          Compartile este link a los jugadores. Cada uno entra con Google y completa su ficha dentro de {team.name}.
          {teamProActive ? " Equipo Pro activo: fotos y cartas disponibles." : " Equipo gratis: sin fotos para cuidar storage."}
        </p>
      </div>
      {href && !rosterFull ? (
        <a href={href} rel="noreferrer" target="_blank">Invitar jugadores por WhatsApp</a>
      ) : (
        <button disabled type="button">{rosterFull ? "Plantel completo" : "Preparando link"}</button>
      )}
    </section>
  );
}

function PlayerSelfJoinPanel({
  data,
  players,
  rosterRule,
  team
}: {
  data: ArenaData;
  players: ArenaPlayer[];
  rosterRule: ReturnType<typeof getRosterRule>;
  team: ArenaTeam;
}) {
  const ownPlayer = data.user ? players.find((player) => player.profile_id === data.user?.id) : null;
  const rosterFull = players.length >= rosterRule.maxPlayers && !ownPlayer;

  return (
    <section className="player-self-panel">
      <header>
        <UserCheck size={18} />
        <div>
          <span>Entrada de jugador</span>
          <strong>{ownPlayer ? "Tu ficha ya esta en el plantel" : `Completa tu ficha en ${team.name}`}</strong>
          <small>{rosterRule.label}: {rosterRule.starters} titulares + {rosterRule.substitutes} suplentes. Una cuenta, una ficha por club. Solo vos podes editar tu ficha.</small>
        </div>
      </header>
      {ownPlayer ? (
        <>
          <div className="player-self-panel__ready">
            <PlayerAvatar player={ownPlayer} />
            <div>
              <strong>{ownPlayer.display_name}</strong>
              <span>#{ownPlayer.jersey_number ?? "-"} / {ownPlayer.alias ?? "Sin apodo"} / {ownPlayer.position ?? "Posicion"}</span>
            </div>
          </div>
          <details className="player-self-edit">
            <summary>Editar mi ficha</summary>
            <ArenaActions data={data} mode="self-player" selectedTeamId={team.id} />
          </details>
        </>
      ) : rosterFull ? (
        <p>El plantel esta completo. Pedile al capitan que libere un lugar o cambie la convocatoria.</p>
      ) : (
        <ArenaActions data={data} mode="self-player" selectedTeamId={team.id} />
      )}
    </section>
  );
}

function LiveMatchPanel({
  canManageLive,
  data,
  initialEvent,
  match
}: {
  canManageLive: boolean;
  data: ArenaData;
  initialEvent?: LiveStreamEvent | null;
  match: ArenaMatch;
}) {
  const [liveEvent, setLiveEvent] = useState<LiveStreamEvent | null>(initialEvent ?? null);
  const [mode, setMode] = useState<Extract<LiveStreamMode, "external_link" | "official_auto">>("external_link");
  const [provider, setProvider] = useState<LiveStreamProvider>("youtube");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const status = liveEventStatusLabel(liveEvent);
  const isLive = liveEvent?.lifecycle_status === "live" || liveEvent?.lifecycle_status === "testing";
  const canCreate = canManageLive && !liveEvent;
  const defaultTitle = `${match.homeTeam?.short_name ?? "Local"} vs ${match.awayTeam?.short_name ?? "Visitante"} - Fulbito Live`;
  const liveProvider = getLiveEventProvider(liveEvent);
  const liveWatchUrl = getLiveEventWatchUrl(liveEvent);
  const liveEventMinorBlocked = Boolean(liveEvent?.contains_minors && liveEvent.safety_review_status !== "approved");

  useEffect(() => {
    setLiveEvent(initialEvent ?? null);
    setMessage("");
  }, [initialEvent?.id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data.user) {
      setMessage("Entra con Google para crear una transmision.");
      return;
    }
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/live/events/auto-create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tournamentId: match.tournament_id,
          matchId: match.id,
          mode,
          streamProvider: provider,
          streamType: match.round_name.toLowerCase().includes("final") ? "final" : "match",
          title: String(form.get("title") || defaultTitle),
          description: String(form.get("description") || ""),
          watchUrl: String(form.get("watchUrl") || ""),
          visibility: String(form.get("visibility") || "public"),
          scheduledStartAt: match.scheduled_at,
          sponsorName: String(form.get("sponsorName") || ""),
          sponsorUrl: String(form.get("sponsorUrl") || ""),
          minorSafety: minorSafetyFromFormData(form)
        })
      });
      const result = await response.json() as { event?: LiveStreamEvent; reason?: string; error?: string };
      if (!response.ok || !result.event) throw new Error(result.reason || result.error || "No se pudo crear Fulbito Live.");
      setLiveEvent(result.event);
      setMessage(result.reason || "Transmision guardada.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear Fulbito Live.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`live-match-panel ${isLive ? "is-live" : ""}`}>
      <header>
        <RadioTower size={18} />
        <div>
          <span>Fulbito Live</span>
          <strong>{status}</strong>
          <small>El video queda en YouTube, Kick o la red elegida. Fulbito suma marcador, overlay, sponsor y replay.</small>
        </div>
      </header>

      {liveEvent ? (
        <article className="live-match-card">
          <div>
            <span>{liveEvent.mode === "official_auto" ? `Canal oficial ${streamProviderLabel(liveProvider)}` : `En vivo por ${streamProviderLabel(liveProvider)}`}</span>
            <strong>{liveEvent.title}</strong>
            <small>{liveEvent.sponsor_name ? `Sponsor: ${liveEvent.sponsor_name}` : "Sin sponsor cargado"}</small>
            {liveEvent.contains_minors ? <small>Menores: {liveEventMinorBlocked ? "pendiente admin" : "aprobado con chat controlado"}.</small> : null}
          </div>
          {liveEventMinorBlocked ? (
            <span className="live-match-card__blocked">
              <ShieldCheck size={16} />
              Aprobacion pendiente
            </span>
          ) : liveWatchUrl ? (
            <a href={liveWatchUrl} rel="noreferrer" target="_blank">
              <ExternalLink size={16} />
              {liveEvent.lifecycle_status === "complete" ? "Ver repeticion" : streamProviderCta(liveProvider)}
            </a>
          ) : null}
        </article>
      ) : null}

      {canCreate ? (
        <form className="live-create-form" onSubmit={submit}>
          <div className="live-mode-switch">
            <button className={mode === "external_link" ? "is-active" : ""} onClick={() => setMode("external_link")} type="button">Link externo</button>
            <button className={mode === "official_auto" ? "is-active" : ""} onClick={() => setMode("official_auto")} type="button">Canal oficial</button>
          </div>
          {mode === "external_link" ? (
            <div className="live-provider-switch" aria-label="Proveedor de transmision">
              {(["youtube", "kick", "external"] as LiveStreamProvider[]).map((item) => (
                <button
                  className={provider === item ? "is-active" : ""}
                  key={item}
                  onClick={() => setProvider(item)}
                  type="button"
                >
                  {streamProviderLabel(item)}
                </button>
              ))}
            </div>
          ) : null}
          <input name="title" placeholder="Titulo del vivo" defaultValue={defaultTitle} />
          {mode === "external_link" ? (
            <>
              <input
                name="watchUrl"
                placeholder={provider === "kick" ? "Link Kick, ejemplo https://kick.com/fulbitolatam" : provider === "youtube" ? "Link YouTube del vivo o replay" : "Link publico del vivo"}
              />
              <p className="live-provider-note">
                {provider === "kick"
                  ? "Kick se transmite desde OBS con Server/Key fuera de Fulbito. Aca solo pegamos el canal o link publico."
                  : "Fulbito no aloja video: ordena el partido, el overlay, los momentos y el link para compartir."}
              </p>
            </>
          ) : null}
          <div className="live-create-form__grid">
            <input name="sponsorName" placeholder="Sponsor opcional" />
            <select name="visibility" defaultValue="public">
              <option value="public">Publico</option>
              <option value="unlisted">No listado</option>
              <option value="private">Privado</option>
            </select>
          </div>
          <LiveStreamSafetyFields />
          <textarea name="description" placeholder="Notas internas o descripcion corta" rows={2} />
          <button disabled={busy} type="submit">
            {busy ? <LoaderCircle className="button-spinner" size={16} /> : <RadioTower size={16} />}
            {mode === "official_auto" ? "Reservar canal oficial" : "Guardar link en vivo"}
          </button>
        </form>
      ) : !liveEvent ? (
        <p className="live-match-note">El creador del torneo habilitado puede activar Fulbito Live para este partido.</p>
      ) : null}

      {message ? <p className="live-match-message">{message}</p> : null}
    </section>
  );
}

export function ArenaExperience({
  data,
  joinCode,
  inviteCode,
  inviteTeamCode,
  friendlyCode,
  paymentStatus,
  subscriptionPlan,
  initialTab,
  initialMatchId,
  initialFriendlyMatchId
}: {
  data: ArenaData;
  joinCode?: string;
  inviteCode?: string;
  inviteTeamCode?: string;
  friendlyCode?: string;
  paymentStatus?: string;
  subscriptionPlan?: string;
  initialTab?: string;
  initialMatchId?: string;
  initialFriendlyMatchId?: string;
}) {
  const inviteMode = Boolean(joinCode || inviteCode || inviteTeamCode);
  const ownedTeams = useMemo(
    () => data.user ? data.teams.filter((team) => team.owner_id === data.user?.id) : [],
    [data.teams, data.user]
  );
  const memberTeamIds = useMemo(() => {
    if (!data.user) return new Set<string>();
    return new Set(data.players.filter((player) => player.profile_id === data.user?.id).map((player) => player.team_id));
  }, [data.players, data.user]);
  const memberTeams = useMemo(
    () => data.user ? data.teams.filter((team) => memberTeamIds.has(team.id)) : [],
    [data.teams, data.user, memberTeamIds]
  );
  const ownedTeam = ownedTeams[0] ?? null;
  const memberTeam = memberTeams[0] ?? null;
  const squadTeams = ownedTeams.length ? ownedTeams : memberTeams;
  const personalTeamIds = useMemo(() => new Set([...ownedTeams, ...memberTeams].map((team) => team.id)), [ownedTeams, memberTeams]);
  const invitedTeam = inviteTeamCode
    ? data.teams.find((team) => team.slug === inviteTeamCode || team.id === inviteTeamCode || team.short_name.toLowerCase() === inviteTeamCode.toLowerCase())
    : inviteCode && data.teams.length === 1
      ? data.teams[0]
      : null;
  const playerInviteMode = Boolean((inviteTeamCode || inviteCode) && invitedTeam);
  const friendlyInvite = friendlyCode ? data.friendlyMatches.find((match) => match.invite_code === friendlyCode) : null;
  const requestedFriendlyMatchId = initialFriendlyMatchId && data.friendlyMatches.some((match) => match.id === initialFriendlyMatchId) ? initialFriendlyMatchId : "";
  const requestedMatchId = initialMatchId && data.matches.some((match) => match.id === initialMatchId) ? initialMatchId : "";
  const requestedInitialTab: TabId | null = isTabId(initialTab)
    ? initialTab
    : requestedFriendlyMatchId || requestedMatchId
      ? "matches"
      : null;
  const inferredTeam = playerInviteMode
    ? invitedTeam
    : inviteMode
      ? ownedTeam ?? null
      : data.user
        ? ownedTeam ?? memberTeam ?? null
        : data.teams[0] ?? null;
  const inferredAccountRoles = useMemo<AppRole[]>(() => {
    const roles: AppRole[] = data.user?.roles.length ? [...data.user.roles] : ["player"];
    if (!data.user) return uniqueRoles(roles);
    if (data.tournaments.some((tournament) => tournament.organizer_id === data.user?.id)) roles.push("organizer");
    if (ownedTeam) roles.push("captain");
    if (memberTeam) roles.push("player");
    if (data.venues.some((venue) => venue.owner_id === data.user?.id)) roles.push("venue_owner");
    if (inviteMode && !playerInviteMode) roles.push("captain");
    if (playerInviteMode) roles.push("player");
    return uniqueRoles(roles);
  }, [data.tournaments, data.user, data.venues, inviteMode, memberTeam, ownedTeam, playerInviteMode]);
  const preferredInitialRole = useMemo<AppRole>(() => {
    if (!data.user) return "player";
    if (playerInviteMode) return "player";
    if (inviteMode) return "captain";
    if (data.tournaments.some((tournament) => tournament.organizer_id === data.user?.id)) return "organizer";
    if (ownedTeam) return "captain";
    if (memberTeam) return "player";
    if (data.venues.some((venue) => venue.owner_id === data.user?.id)) return "venue_owner";
    return inferredAccountRoles[0] ?? "player";
  }, [data.tournaments, data.user, data.venues, inferredAccountRoles, inviteMode, memberTeam, ownedTeam, playerInviteMode]);

  const [showSplash, setShowSplash] = useState(true);
  const [commercialLayersReady, setCommercialLayersReady] = useState(false);
  const [active, setActive] = useState<TabId>(() => (inviteMode || playerInviteMode) && data.user ? "squad" : requestedInitialTab ?? "home");
  const [leagueView, setLeagueView] = useState<LeagueView>("classification");
  const [formationMode, setFormationMode] = useState<FieldMode>(data.activeTournament?.field_mode ?? "7v7");
  const [formationPresetId, setFormationPresetId] = useState(formationPresets[data.activeTournament?.field_mode ?? "7v7"][0].id);
  const [selectedTeamId, setSelectedTeamId] = useState(inferredTeam?.id ?? "");
  const [selectedVenueId, setSelectedVenueId] = useState("");
  const [venuePreviewId, setVenuePreviewId] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState(requestedMatchId || data.matches.find((match) => match.status !== "final")?.id || data.matches[0]?.id || "");
  const [selectedFriendlyMatchId, setSelectedFriendlyMatchId] = useState(requestedFriendlyMatchId);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(formationPresets[data.activeTournament?.field_mode ?? "7v7"][0].slots.length - 1);
  const [formationSlotOrder, setFormationSlotOrder] = useState<string[]>([]);
  const [formationSaveState, setFormationSaveState] = useState("");
  const [teamShareMessage, setTeamShareMessage] = useState("");
  const [fixtureShareMessage, setFixtureShareMessage] = useState("");
  const [teamEnrollMessage, setTeamEnrollMessage] = useState("");
  const [pendingTeamEnroll, setPendingTeamEnroll] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [playerCardModalId, setPlayerCardModalId] = useState<string | null>(null);
  const [squadPanel, setSquadPanel] = useState<SquadPanel>("field");
  const [focusTeamBadgeEditor, setFocusTeamBadgeEditor] = useState(false);
  const [pendingSwapSlotIndex, setPendingSwapSlotIndex] = useState<number | null>(null);
  const [loginFlow, setLoginFlow] = useState<"top" | "friendly" | "tournament" | null>(null);
  const [origin, setOrigin] = useState("");
  const [userRoles, setUserRoles] = useState<AppRole[]>(() => inferredAccountRoles);
  const [activeRole, setActiveRole] = useState<AppRole>(() => preferredInitialRole);
  const inferredRoleKey = inferredAccountRoles.join("|");
  const effectiveUserRoles = useMemo(() => uniqueRoles([...userRoles, ...inferredAccountRoles]), [inferredAccountRoles, userRoles]);
  const [roleMessage, setRoleMessage] = useState("");
  const [venueLocation, setVenueLocation] = useState<GeoPoint | null>(null);
  const [venueLocationAsked, setVenueLocationAsked] = useState(false);
  const [venueLocationStatus, setVenueLocationStatus] = useState("Mostrando canchas registradas.");
  const [showVenueForm, setShowVenueForm] = useState(false);
  const [friendlyFocus, setFriendlyFocus] = useState(Boolean(friendlyCode));
  const [tournamentFocus, setTournamentFocus] = useState(false);
  const [quickSubscriptionPlan, setQuickSubscriptionPlan] = useState<BillingPlanCode | null>(null);
  const [benefitsOverviewOpen, setBenefitsOverviewOpen] = useState(false);
  const [benefitsOverviewFocusKey, setBenefitsOverviewFocusKey] = useState(0);
  const [loginNextTarget, setLoginNextTarget] = useState("/");
  const [showFirstRunTutorial, setShowFirstRunTutorial] = useState(false);
  const [paymentReturnStatus, setPaymentReturnStatus] = useState(paymentStatus ?? "");
  const [sponsorTriggerKey, setSponsorTriggerKey] = useState(0);
  const [sponsorOverlayVisible, setSponsorOverlayVisible] = useState(false);
  const activeRef = useRef<TabId>(active);
  const modeFocusRef = useRef<"friendly" | "tournament" | null>(friendlyFocus ? "friendly" : tournamentFocus ? "tournament" : null);
  const historyReadyRef = useRef(false);
  const sponsorTabSwitchCountRef = useRef(0);
  const sponsorNextTabThresholdRef = useRef(3);
  const sponsorLastTriggeredAtRef = useRef(0);
  const subscriptionPlanHandledRef = useRef("");

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const splashTimer = window.setTimeout(() => setShowSplash(false), mobile ? 760 : 680);
    return () => window.clearTimeout(splashTimer);
  }, []);

  useEffect(() => {
    if (inviteMode || paymentReturnStatus) return;
    if (active !== "home") {
      setShowFirstRunTutorial(false);
      return;
    }
    try {
      if (window.localStorage.getItem("fulbito:first-run-tutorial:v1") !== "done") {
        const timer = window.setTimeout(() => setShowFirstRunTutorial(true), 900);
        return () => window.clearTimeout(timer);
      }
    } catch {
      setShowFirstRunTutorial(false);
    }
  }, [active, inviteMode, paymentReturnStatus]);

  const closeFirstRunTutorial = useCallback(() => {
    setShowFirstRunTutorial(false);
    try {
      window.localStorage.setItem("fulbito:first-run-tutorial:v1", "done");
    } catch {
      // LocalStorage can be unavailable in private browsing; closing still works for this session.
    }
  }, []);

  useEffect(() => {
    if (!data.user) {
      setCommercialLayersReady(false);
      setSponsorOverlayVisible(false);
      sponsorTabSwitchCountRef.current = 0;
      sponsorNextTabThresholdRef.current = 3;
      return;
    }
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    let idleId: number | null = null;
    let commercialDelayTimer: number | null = null;
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    commercialDelayTimer = window.setTimeout(() => {
      if (idleWindow.requestIdleCallback) {
        idleId = idleWindow.requestIdleCallback(() => setCommercialLayersReady(true), { timeout: 1200 });
      } else {
        setCommercialLayersReady(true);
      }
    }, mobile ? 5200 : 4200);
    return () => {
      if (idleId != null) idleWindow.cancelIdleCallback?.(idleId);
      if (commercialDelayTimer != null) window.clearTimeout(commercialDelayTimer);
    };
  }, [data.user]);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (paymentStatus) setPaymentReturnStatus(paymentStatus);
  }, [paymentStatus]);

  const clearPaymentReturnStatus = useCallback((reload = false) => {
    setPaymentReturnStatus("");
    if (typeof window === "undefined") return;
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("payment");
    const nextHref = `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}` || "/";
    window.history.replaceState({ ...(window.history.state ?? {}), fulbitoTab: activeRef.current, fulbitoMode: modeFocusRef.current }, "", nextHref);
    if (reload) window.location.reload();
  }, []);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    modeFocusRef.current = friendlyFocus ? "friendly" : tournamentFocus ? "tournament" : null;
  }, [friendlyFocus, tournamentFocus]);

  useEffect(() => {
    if (!data.user) return;
    const nextRoles = uniqueRoles([...userRoles, ...inferredAccountRoles]);
    setUserRoles((current) => sameRoles(current, nextRoles) ? current : nextRoles);
    setActiveRole((current) => {
      if (current !== "player" && nextRoles.includes(current)) return current;
      return preferredInitialRole;
    });
  }, [data.user, inferredAccountRoles, inferredRoleKey, preferredInitialRole, userRoles]);

  useEffect(() => {
    if (!data.user || hasAcceptedCurrentLegalVersions(data.legalAcceptances)) return;
    void fetch("/api/legal/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "app_session" })
    }).catch(() => {
      // El callback de Google ya registra la aceptacion; esto cubre sesiones antiguas.
    });
  }, [data.legalAcceptances, data.user]);

  const scrollActiveSurfaceToTop = useCallback((behavior: ScrollBehavior = "auto") => {
    if (typeof window === "undefined") return;
    const reset = () => {
      const screen = document.querySelector(".game-screen") as HTMLElement | null;
      const shell = document.querySelector(".game-app-shell") as HTMLElement | null;
      screen?.scrollTo({ top: 0, behavior });
      shell?.scrollTo({ top: 0, behavior });
      window.scrollTo({ top: 0, behavior });
    };
    window.setTimeout(() => {
      reset();
      window.requestAnimationFrame(reset);
    }, 0);
  }, []);

  useEffect(() => {
    scrollActiveSurfaceToTop();
  }, [active, scrollActiveSurfaceToTop]);

  const writeAppNavigationState = useCallback((
    next: TabId,
    options: { friendlyMatchId?: string | null; matchId?: string | null; mode?: "friendly" | "tournament" | null; replace?: boolean } = {}
  ) => {
    if (typeof window === "undefined") return;
    const nextUrl = new URL(window.location.href);
    nextUrl.pathname = "/app";
    nextUrl.hash = "";
    nextUrl.searchParams.delete("start");
    nextUrl.searchParams.delete("friendly");
    nextUrl.searchParams.delete("friendlyMatch");
    nextUrl.searchParams.delete("match");
    nextUrl.searchParams.set("tab", next);
    if (options.friendlyMatchId) nextUrl.searchParams.set("friendlyMatch", options.friendlyMatchId);
    if (options.matchId) nextUrl.searchParams.set("match", options.matchId);
    const historyState = {
      ...(window.history.state ?? {}),
      fulbitoTab: next,
      fulbitoMode: options.mode ?? null,
      fulbitoFriendlyMatchId: options.friendlyMatchId ?? null,
      fulbitoMatchId: options.matchId ?? null
    };
    const nextHref = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
    if (options.replace) {
      window.history.replaceState(historyState, "", nextHref);
      return;
    }
    window.history.pushState(historyState, "", nextHref);
  }, []);

  const setActiveTab = useCallback((next: TabId) => {
    if (activeRef.current === next) {
      scrollActiveSurfaceToTop("smooth");
      return;
    }
    setShowFirstRunTutorial(false);
    if (next !== "matches") setSelectedFriendlyMatchId("");
    writeAppNavigationState(next);
    activeRef.current = next;
    setActive(next);
    scrollActiveSurfaceToTop();
    if (data.user && commercialLayersReady && !showSplash && !sponsorOverlayVisible) {
      sponsorTabSwitchCountRef.current += 1;
      const now = Date.now();
      const cooldownReady = now - sponsorLastTriggeredAtRef.current >= sponsorNavigationCooldownMs;
      if (sponsorTabSwitchCountRef.current >= sponsorNextTabThresholdRef.current && cooldownReady) {
        sponsorTabSwitchCountRef.current = 0;
        sponsorNextTabThresholdRef.current = pickSponsorNavigationInterval();
        sponsorLastTriggeredAtRef.current = now;
        setSponsorTriggerKey((current) => current + 1);
      }
    }
  }, [commercialLayersReady, data.user, scrollActiveSurfaceToTop, showSplash, sponsorOverlayVisible, writeAppNavigationState]);

  useEffect(() => {
    function handleSubscriptionPlan(event: Event) {
      const detail = (event as CustomEvent<BillingPlanCode | null>).detail;
      const planCode = detail === "team_pro" || detail === "tournament_pro" || detail === "featured_venue" || detail === "sponsor" ? detail : null;
      setFriendlyFocus(false);
      setTournamentFocus(false);
      modeFocusRef.current = null;
      setQuickSubscriptionPlan(planCode);
      setBenefitsOverviewOpen(false);
      setActiveTab("home");
      window.setTimeout(() => document.getElementById("pro")?.scrollIntoView({ block: "center", behavior: "smooth" }), 90);
    }

    function handleOpenProBenefits() {
      setFriendlyFocus(false);
      setTournamentFocus(false);
      modeFocusRef.current = null;
      setQuickSubscriptionPlan(null);
      setBenefitsOverviewOpen(true);
      setBenefitsOverviewFocusKey((current) => current + 1);
      setActiveTab("home");
      if (window.location.hash !== "#pro") window.history.replaceState({ ...(window.history.state ?? {}), fulbitoTab: "home", fulbitoMode: null }, "", "#pro");
    }

    window.addEventListener("fulbito:open-subscription-plan", handleSubscriptionPlan);
    window.addEventListener("fulbito:open-pro-benefits", handleOpenProBenefits);
    return () => {
      window.removeEventListener("fulbito:open-subscription-plan", handleSubscriptionPlan);
      window.removeEventListener("fulbito:open-pro-benefits", handleOpenProBenefits);
    };
  }, [setActiveTab]);

  useEffect(() => {
    if (!data.user) return;
    const planCode = subscriptionPlan === "team_pro" || subscriptionPlan === "tournament_pro" || subscriptionPlan === "featured_venue" || subscriptionPlan === "sponsor" ? subscriptionPlan : null;
    if (!planCode) return;
    const planKey = `${data.user.id}:${planCode}`;
    if (subscriptionPlanHandledRef.current === planKey) return;
    subscriptionPlanHandledRef.current = planKey;
    setFriendlyFocus(false);
    setTournamentFocus(false);
    modeFocusRef.current = null;
    setQuickSubscriptionPlan(planCode);
    setBenefitsOverviewOpen(false);
    setActiveTab("home");
    window.setTimeout(() => document.getElementById("pro")?.scrollIntoView({ block: "center", behavior: "smooth" }), 120);
  }, [data.user, setActiveTab, subscriptionPlan]);

  useEffect(() => {
    if (!benefitsOverviewOpen || active !== "home") return;
    let attempts = 0;
    let timer: number | null = null;

    function focusBenefitsOverview() {
      const proSection = document.getElementById("pro");
      if (!proSection && attempts < 12) {
        attempts += 1;
        timer = window.setTimeout(focusBenefitsOverview, 80);
        return;
      }
      proSection?.scrollIntoView({ block: "start", behavior: "smooth" });
      window.dispatchEvent(new Event("fulbito:show-active-benefits"));
    }

    timer = window.setTimeout(focusBenefitsOverview, 60);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [active, benefitsOverviewFocusKey, benefitsOverviewOpen]);

  const pushModeState = useCallback((mode: "friendly" | "tournament") => {
    if (typeof window === "undefined") return;
    window.history.pushState({ ...(window.history.state ?? {}), fulbitoTab: "home", fulbitoMode: mode }, "", window.location.href);
  }, []);

  const closeModeFocus = useCallback(() => {
    setFriendlyFocus(false);
    setTournamentFocus(false);
    modeFocusRef.current = null;
    if (typeof window !== "undefined") {
      window.history.replaceState({ ...(window.history.state ?? {}), fulbitoTab: "home", fulbitoMode: null }, "", "/app");
    }
  }, []);

  const startGoogleLogin = useCallback(async (nextTarget = "/app", role: AppRole = "player", flow: "top" | "friendly" | "tournament" = "top") => {
    if (!data.configured) {
      window.alert("Supabase todavia no esta configurado en este entorno.");
      return;
    }
    setLoginFlow(flow);
    try {
      const siteOrigin = window.location.origin;
      const callbackUrl = new URL("/auth/callback", siteOrigin);
      callbackUrl.searchParams.set("next", sanitizeInternalNext(nextTarget));
      callbackUrl.searchParams.set("role", role);
      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString()
        }
      });
      if (error) throw error;
    } catch (error) {
      setLoginFlow(null);
      window.alert(error instanceof Error ? error.message : "No se pudo iniciar sesion con Google.");
    }
  }, [data.configured]);

  useEffect(() => {
    if (historyReadyRef.current) return;
    historyReadyRef.current = true;
    window.history.replaceState({
      ...(window.history.state ?? {}),
      fulbitoTab: activeRef.current,
      fulbitoMode: modeFocusRef.current,
      fulbitoFriendlyMatchId: selectedFriendlyMatchId || null,
      fulbitoMatchId: selectedMatchId || null
    }, "", window.location.href);

    function handlePopState(event: PopStateEvent) {
      const nextTab = event.state?.fulbitoTab;
      const nextMode = event.state?.fulbitoMode === "friendly" || event.state?.fulbitoMode === "tournament" ? event.state.fulbitoMode : null;
      const nextFriendlyMatchId = typeof event.state?.fulbitoFriendlyMatchId === "string" ? event.state.fulbitoFriendlyMatchId : "";
      const nextMatchId = typeof event.state?.fulbitoMatchId === "string" ? event.state.fulbitoMatchId : "";
      setFriendlyFocus(nextMode === "friendly");
      setTournamentFocus(nextMode === "tournament");
      modeFocusRef.current = nextMode;
      setSelectedFriendlyMatchId(nextFriendlyMatchId);
      if (nextMatchId) setSelectedMatchId(nextMatchId);
      if (isTabId(nextTab)) {
        activeRef.current = nextTab;
        setActive(nextTab);
        return;
      }
      if (activeRef.current !== "home") {
        window.history.pushState({ ...(window.history.state ?? {}), fulbitoTab: "home", fulbitoMode: null }, "", window.location.href);
        activeRef.current = "home";
        setActive("home");
      }
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const nextMatch = useMemo(() => data.matches.find((match) => match.status !== "final") ?? data.matches[0], [data.matches]);
  const selectedMatch = data.matches.find((match) => match.id === selectedMatchId) ?? nextMatch;
  const liveEventByMatch = useMemo(() => {
    return data.liveEvents.reduce<Map<string, LiveStreamEvent>>((map, event) => {
      if (!event.match_id) return map;
      const current = map.get(event.match_id);
      if (!current) {
        map.set(event.match_id, event);
        return map;
      }
      map.set(event.match_id, getLiveEventForMatch([current, event], event.match_id) ?? current);
      return map;
    }, new Map());
  }, [data.liveEvents]);
  const selectedMatchLiveEvent = selectedMatch ? liveEventByMatch.get(selectedMatch.id) ?? null : null;
  const selectedMatchReplayClips = useMemo(() => {
    if (!selectedMatchLiveEvent) return [];
    return data.replayClips
      .filter((clip) => clip.live_stream_event_id === selectedMatchLiveEvent.id)
      .sort((a, b) => a.sort_order - b.sort_order || a.starts_at_seconds - b.starts_at_seconds);
  }, [data.replayClips, selectedMatchLiveEvent]);
  const selectedTeam = selectedTeamId === "__new__"
    ? undefined
    : data.teams.find((team) => team.id === selectedTeamId) ?? (inviteMode && !inferredTeam ? undefined : inferredTeam ?? undefined);
  const selectedTeamIsPersonal = Boolean(selectedTeam && squadTeams.some((team) => team.id === selectedTeam.id));
  const selectedTeamFormation = selectedTeam ? data.teamFormations.find((formation) => formation.team_id === selectedTeam.id) : undefined;
  const nearbyVenues = useMemo(() => {
    if (!venueLocation) return data.venues;
    return data.venues
      .map((venue) => ({ venue, distance: distanceKm(venueLocation, venue) }))
      .filter((item) => item.distance <= 50 || item.venue.owner_id === data.user?.id)
      .sort((a, b) => a.distance - b.distance)
      .map((item) => item.venue);
  }, [data.user?.id, data.venues, venueLocation]);
  const visibleAdCampaigns = useMemo(() => {
    const now = Date.now();
    return data.adCampaigns.filter((campaign) => {
      if (campaign.status !== "active") return false;
      if (new Date(campaign.starts_at).getTime() > now) return false;
      if (campaign.ends_at && new Date(campaign.ends_at).getTime() < now) return false;
      if (campaign.scope === "national") return true;
      if (!venueLocation) return true;
      if (typeof campaign.latitude !== "number" || typeof campaign.longitude !== "number") return false;
      return distanceKm(venueLocation, {
        id: campaign.id,
        owner_id: null,
        name: campaign.advertiser_name,
        slug: campaign.id,
        neighborhood: "",
        address: null,
        latitude: campaign.latitude,
        longitude: campaign.longitude,
        price_per_hour: 0,
        inscription_fee: 0,
        commission_rate: 0,
        status: "active",
        surface: null,
        open_hours: null
      }) <= campaign.radius_km;
    });
  }, [data.adCampaigns, venueLocation]);
  const sponsorSplashCampaigns = useMemo(() => {
    return visibleAdCampaigns.filter((campaign) => campaign.splash_enabled || ["sponsor_splash", "both"].includes(campaign.placement));
  }, [visibleAdCampaigns]);
  const ledBoardsVisible = Boolean(data.user && commercialLayersReady && !showSplash && !sponsorOverlayVisible && !playerCardModalId);
  const latestMercadoPagoRequest = useMemo(() => {
    return data.paymentRequests
      .filter((request) => request.payment_provider === "mercadopago")
      .filter((request) => !data.user || request.requester_id === data.user.id)
      .sort((left, right) => {
        const leftTime = new Date(left.updated_at || left.created_at).getTime();
        const rightTime = new Date(right.updated_at || right.created_at).getTime();
        return rightTime - leftTime;
      })[0] ?? null;
  }, [data.paymentRequests, data.user]);
  const paymentReturnInfo = useMemo(() => paymentReturnDetails(paymentReturnStatus, latestMercadoPagoRequest), [latestMercadoPagoRequest, paymentReturnStatus]);
  const selectedVenue = selectedVenueId ? nearbyVenues.find((venue) => venue.id === selectedVenueId) : undefined;
  const previewVenue = venuePreviewId ? nearbyVenues.find((venue) => venue.id === venuePreviewId) : undefined;
  const selectedPlayers = data.players.filter((player) => player.team_id === selectedTeam?.id);
  const selectedPlayer = selectedPlayers.find((player) => player.id === selectedPlayerId) ?? null;
  const modalPlayer = selectedPlayers.find((player) => player.id === playerCardModalId) ?? null;
  const selectedTeamEnrolledInActiveTournament = Boolean(
    selectedTeam &&
    data.activeTournament &&
    data.tournamentTeams.some((row) => row.tournament_id === data.activeTournament?.id && row.team_id === selectedTeam.id)
  );
  const selectedTeamProActive = Boolean(
    selectedTeam &&
    data.entitlements.some((entitlement) => {
      if (entitlement.plan_code !== "team_pro" || entitlement.target_type !== "team") return false;
      if (entitlement.target_id !== selectedTeam.id) return false;
      return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now();
    })
  );
  const groups = useMemo(() => buildClassificationGroups({
    tournament: data.activeTournament,
    tournamentTeams: data.tournamentTeams,
    standings: data.standings,
    teams: data.teams
  }), [data.activeTournament, data.standings, data.teams, data.tournamentTeams]);
  const tournamentMatches = useMemo(() => data.activeTournament ? data.matches.filter((match) => match.tournament_id === data.activeTournament?.id) : data.matches, [data.activeTournament, data.matches]);
  const tournamentRoundSummaries = useMemo(() => buildRoundSummaries(tournamentMatches), [tournamentMatches]);
  const currentTournamentRound = useMemo(() => featuredRoundSummary(tournamentRoundSummaries), [tournamentRoundSummaries]);
  const personalTournamentMatches = useMemo(() => {
    return data.matches
      .filter((match) => personalTeamIds.has(match.home_team_id ?? "") || personalTeamIds.has(match.away_team_id ?? ""))
      .sort((left, right) => {
        const leftTime = left.scheduled_at ? new Date(left.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
        const rightTime = right.scheduled_at ? new Date(right.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
        return leftTime - rightTime;
      });
  }, [data.matches, personalTeamIds]);
  const personalFriendlyMatches = useMemo(() => {
    return data.friendlyMatches
      .filter((match) => match.status !== "cancelled")
      .filter((match) => personalTeamIds.has(match.home_team_id) || Boolean(match.away_team_id && personalTeamIds.has(match.away_team_id)))
      .sort((left, right) => {
        const leftTime = left.scheduled_at ? new Date(left.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
        const rightTime = right.scheduled_at ? new Date(right.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
        return leftTime - rightTime;
      });
  }, [data.friendlyMatches, personalTeamIds]);
  const ownedTeamIdSet = useMemo(() => new Set(ownedTeams.map((team) => team.id)), [ownedTeams]);
  const arenaTeamById = useMemo(() => new Map(data.teams.map((team) => [team.id, team])), [data.teams]);
  const arenaVenueById = useMemo(() => new Map(data.venues.map((venue) => [venue.id, venue])), [data.venues]);
  const selectedFriendlyMatch = useMemo(() => {
    const match = personalFriendlyMatches.find((item) => item.id === selectedFriendlyMatchId) ?? null;
    if (!match) return null;
    return {
      ...match,
      homeTeam: match.homeTeam ?? arenaTeamById.get(match.home_team_id) ?? null,
      awayTeam: match.awayTeam ?? (match.away_team_id ? arenaTeamById.get(match.away_team_id) ?? null : null),
      venue: match.venue ?? (match.venue_id ? arenaVenueById.get(match.venue_id) ?? null : null)
    };
  }, [arenaTeamById, arenaVenueById, personalFriendlyMatches, selectedFriendlyMatchId]);
  const knockoutRounds = useMemo(() => {
    const bracketSize = getKnockoutBracketSize(data.activeTournament, data.teams.length);
    return bracketSize ? buildKnockoutRoundsBySize(bracketSize) : [];
  }, [data.activeTournament, data.teams.length]);
  const currentFormation = getFormationPreset(formationMode, formationPresetId);
  useEffect(() => {
    if (!selectedTeam) return;
    const tournamentFieldMode = (inviteMode || selectedTeamEnrolledInActiveTournament) ? data.activeTournament?.field_mode : undefined;
    const savedMode = selectedTeamFormation?.field_mode ?? tournamentFieldMode ?? "7v7";
    const savedPresetId = formationPresets[savedMode].some((preset) => preset.id === selectedTeamFormation?.formation)
      ? selectedTeamFormation?.formation ?? formationPresets[savedMode][0].id
      : formationPresets[savedMode][0].id;
    const nextPreset = getFormationPreset(savedMode, savedPresetId);
    setFormationMode(savedMode);
    setFormationPresetId(savedPresetId);
    setFormationSlotOrder(selectedTeamFormation?.slot_order ?? []);
    setSelectedSlotIndex((current) => Math.min(current, nextPreset.slots.length - 1));
  }, [data.activeTournament?.field_mode, inviteMode, selectedTeam?.id, selectedTeamEnrolledInActiveTournament, selectedTeamFormation?.field_mode, selectedTeamFormation?.formation, selectedTeamFormation?.slot_order, selectedTeamFormation?.updated_at]);
  const selectedSlot = currentFormation.slots[selectedSlotIndex] ?? currentFormation.slots[0];
  const rosterRule = getRosterRule((inviteMode || selectedTeamEnrolledInActiveTournament) ? data.activeTournament?.field_mode : selectedTeamFormation?.field_mode ?? formationMode);
  const isTeamManager = Boolean(
    data.user &&
    selectedTeam?.owner_id === data.user.id
  );
  const selectedTeamNeedsTournamentEnrollment = Boolean(
    inviteMode &&
    isTeamManager &&
    selectedTeam &&
    data.activeTournament &&
    !selectedTeamEnrolledInActiveTournament
  );
  const formationSlotPlayers = useMemo(
    () => buildFormationSlotPlayers(selectedPlayers, formationSlotOrder, currentFormation.slots.length),
    [currentFormation.slots.length, formationSlotOrder, selectedPlayers]
  );
  const formationBenchPlayers = useMemo(() => {
    const activeIds = new Set(formationSlotPlayers.filter(Boolean).map((player) => player?.id));
    return selectedPlayers.filter((player) => !activeIds.has(player.id));
  }, [formationSlotPlayers, selectedPlayers]);
  const selectedFormationSlotPlayer = formationSlotPlayers[selectedSlotIndex] ?? null;
  const [selectedTeamPlayerInviteHref, setSelectedTeamPlayerInviteHref] = useState("");
  useEffect(() => {
    const inviteTeam = selectedTeam;
    if (selectedTeamNeedsTournamentEnrollment) {
      setSelectedTeamPlayerInviteHref("");
      return;
    }
    if (!inviteTeam || !origin) {
      setSelectedTeamPlayerInviteHref("");
      return;
    }
    let cancelled = false;
    const inviteTeamId = inviteTeam.id;
    const inviteTeamName = inviteTeam.name;
    const teamCode = inviteTeam.slug || inviteTeamId;
    if (!teamCode) {
      setSelectedTeamPlayerInviteHref("");
      return;
    }
    const tournament = data.activeTournament;
    const hasTournamentContext = Boolean(tournament?.slug && selectedTeamEnrolledInActiveTournament);
    const joinQuery = hasTournamentContext && tournament
      ? `join=${encodeURIComponent(tournament.slug)}&team=${encodeURIComponent(teamCode)}`
      : `team=${encodeURIComponent(teamCode)}`;
    async function buildHref() {
      let joinUrl = `${origin}/?${joinQuery}`;
      try {
        const response = await fetch("/api/invite-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: "team_player",
            tournamentId: hasTournamentContext && tournament ? tournament.id : null,
            teamId: inviteTeamId
          })
        });
        const result = (await response.json()) as { invite?: { code?: string }; error?: string };
        if (response.ok && result.invite?.code) {
          joinUrl = `${origin}/i/${encodeURIComponent(result.invite.code)}`;
        }
      } catch {
        // Legacy fallback keeps the invite button usable during transient API errors.
      }
      const premiumCopy = selectedTeamProActive
        ? " Tambien podes subir foto para tu carta Fulbito."
        : " En modo gratis cargas nombre, dorsal y apodo; la foto se habilita si el club activa Equipo Pro.";
      const tournamentCopy = hasTournamentContext && tournament ? ` en ${tournament.name}` : "";
      const text = `Te invito a sumarte a ${inviteTeamName}${tournamentCopy}. Entra a ${joinUrl}, carga tu ficha y queda en el plantel.${premiumCopy}`;
      if (!cancelled) setSelectedTeamPlayerInviteHref(whatsappShareHref(text));
    }
    buildHref();
    return () => {
      cancelled = true;
    };
  }, [data.activeTournament, origin, selectedTeam, selectedTeamEnrolledInActiveTournament, selectedTeamNeedsTournamentEnrollment, selectedTeamProActive]);
  const enrollSelectedTeamInTournament = useCallback(async () => {
    if (!selectedTeam || !data.activeTournament) return;
    setTeamEnrollMessage("");
    setPendingTeamEnroll(true);
    try {
      const response = await fetch("/api/tournament-teams", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tournamentId: data.activeTournament.id,
          teamId: selectedTeam.id,
          inviteCode: inviteCode || null
        })
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo inscribir el equipo.");
      setTeamEnrollMessage(`${selectedTeam.name} quedo inscripto. Actualizando...`);
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      setTeamEnrollMessage(error instanceof Error ? error.message : "No se pudo inscribir el equipo.");
      window.setTimeout(() => setTeamEnrollMessage(""), 3200);
    } finally {
      setPendingTeamEnroll(false);
    }
  }, [data.activeTournament, inviteCode, selectedTeam]);
  const shareTeamLineup = useCallback(async () => {
    if (!selectedTeam) return;
    setTeamShareMessage("Generando plantilla WebP...");
    try {
      const { createTeamLineupShareFile } = await loadShareCardRenderers();
      const file = await createTeamLineupShareFile(selectedTeam, currentFormation.slots, formationSlotPlayers, formationBenchPlayers, formationMode, currentFormation);
      const title = `${selectedTeam.name} en Fulbito Arena`;
      const text = `${selectedTeam.name} | ${formationMode} ${currentFormation.shape} | Plantel Fulbito`;
      if (isMobileShareRuntime() && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        setTeamShareMessage("Plantilla compartida.");
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1200);
        await navigator.clipboard?.writeText(`${text} ${window.location.href}`.trim());
        setTeamShareMessage("Plantilla descargada y texto copiado.");
      }
    } catch {
      setTeamShareMessage("No se pudo generar la plantilla.");
    }
    window.setTimeout(() => setTeamShareMessage(""), 2400);
  }, [currentFormation, formationBenchPlayers, formationMode, formationSlotPlayers, selectedTeam]);
  const socialLandingUrl = useCallback(() => {
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
    if (base && data.activeTournament?.slug) return `${base}/?join=${encodeURIComponent(data.activeTournament.slug)}`;
    if (typeof window !== "undefined") return window.location.href;
    return base || "";
  }, [data.activeTournament?.slug, origin]);
  const shareMarketingFile = useCallback(async (file: File, title: string, text: string, successMessage: string) => {
    const landingUrl = socialLandingUrl();
    if (isMobileShareRuntime() && navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title, text, url: landingUrl, files: [file] });
      setFixtureShareMessage(successMessage);
    } else {
      const fileUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = fileUrl;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1200);
      try {
        await navigator.clipboard?.writeText(`${text} ${landingUrl}`.trim());
        setFixtureShareMessage("Imagen descargada y texto copiado para WhatsApp.");
      } catch {
        setFixtureShareMessage("Imagen descargada. Podes reenviarla por WhatsApp.");
      }
    }
    window.setTimeout(() => setFixtureShareMessage(""), 2800);
  }, [socialLandingUrl]);
  const shareMatchFixture = useCallback(async (match?: ArenaMatch | null) => {
    const targetMatch = match ?? selectedMatch;
    if (!targetMatch) return;
    setFixtureShareMessage("Generando fixture WebP...");
    try {
      const { createMatchFixtureShareFile } = await loadShareCardRenderers();
      const file = await createMatchFixtureShareFile(targetMatch, data.activeTournament);
      const home = targetMatch.homeTeam?.name ?? "Local";
      const away = targetMatch.awayTeam?.name ?? "Visitante";
      const title = `${home} vs ${away} en Fulbito Arena`;
      const text = `${home} vs ${away} / ${formatDate(targetMatch.scheduled_at)} / ${targetMatch.venue?.name ?? "Cancha a confirmar"}. Fixture generado en Fulbito Arena.`;
      await shareMarketingFile(file, title, text, "Fixture compartido.");
    } catch {
      setFixtureShareMessage("No se pudo generar el fixture.");
      window.setTimeout(() => setFixtureShareMessage(""), 2600);
    }
  }, [data.activeTournament, selectedMatch, shareMarketingFile]);
  const openFriendlyMatch = useCallback((match: FriendlyMatch) => {
    setFriendlyFocus(false);
    setTournamentFocus(false);
    modeFocusRef.current = null;
    setSelectedMatchId(data.matches.find((item) => item.status !== "final")?.id ?? data.matches[0]?.id ?? "");
    setSelectedFriendlyMatchId(match.id);
    activeRef.current = "matches";
    setActive("matches");
    writeAppNavigationState("matches", { friendlyMatchId: match.id });
    scrollActiveSurfaceToTop("smooth");
  }, [data.matches, scrollActiveSurfaceToTop, writeAppNavigationState]);

  const closeFriendlyMatchDetail = useCallback(() => {
    setSelectedFriendlyMatchId("");
    writeAppNavigationState("matches", { replace: true });
    scrollActiveSurfaceToTop("smooth");
  }, [scrollActiveSurfaceToTop, writeAppNavigationState]);
  const shareVenueRegistration = useCallback(async () => {
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
    const url = `${base}/app?start=venues`;
    const title = "Registra tu cancha en Fulbito Arena";
    const text = "Tu cancha puede aparecer en Fulbito Arena: mapa, WhatsApp, fotos, precios, torneos e invitaciones para equipos. Registrala gratis y activa Cancha Pro cuando quieras destacarla.";
    setFixtureShareMessage("Generando placa WebP para canchas...");
    try {
      const { createVenueRegistrationShareFile } = await loadShareCardRenderers();
      const file = await createVenueRegistrationShareFile();
      if (isMobileShareRuntime() && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, url, files: [file] });
        setFixtureShareMessage("Imagen de alta de cancha compartida.");
      } else {
        const fileUrl = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = fileUrl;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1200);
        try {
          await navigator.clipboard?.writeText(`${text} ${url}`.trim());
          setFixtureShareMessage("Imagen descargada y enlace copiado para WhatsApp.");
        } catch {
          setFixtureShareMessage("Imagen descargada. Podes reenviarla por WhatsApp.");
        }
      }
    } catch {
      try {
        await navigator.clipboard?.writeText(`${text} ${url}`.trim());
        setFixtureShareMessage("No se pudo generar la imagen. Enlace copiado.");
      } catch {
        setFixtureShareMessage("No se pudo compartir el alta de canchas.");
      }
    }
    window.setTimeout(() => setFixtureShareMessage(""), 3000);
  }, [origin]);
  const shareVenuesDirectory = useCallback(async () => {
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
    const url = `${base}/app?start=venues`;
    const countLabel = venueLocation ? `${nearbyVenues.length} canchas cerca` : `${data.venues.length} canchas cargadas`;
    const title = "Canchas para jugar en Fulbito Arena";
    const text = `Mira ${countLabel} en Fulbito Arena: mapa, precios, WhatsApp y Google Maps para elegir donde jugar.`;
    try {
      if (isMobileShareRuntime() && navigator.share) {
        await navigator.share({ title, text, url });
        setFixtureShareMessage("Mapa de canchas compartido.");
      } else {
        await navigator.clipboard?.writeText(`${text} ${url}`.trim());
        setFixtureShareMessage("Link de canchas copiado para compartir.");
      }
    } catch {
      setFixtureShareMessage("No se pudo compartir el mapa de canchas.");
    }
    window.setTimeout(() => setFixtureShareMessage(""), 2600);
  }, [data.venues.length, nearbyVenues.length, origin, venueLocation]);
  const shareGroupFixture = useCallback(async (group: ArenaTeam[], groupIndex: number) => {
    const groupCode = String.fromCharCode(65 + groupIndex);
    setFixtureShareMessage(`Generando Grupo ${groupCode} WebP...`);
    try {
      const groupMatches = tournamentMatches
        .filter((match) => match.group_code === groupCode || (!match.group_code && group.some((team) => team.id === match.home_team_id || team.id === match.away_team_id)))
        .sort((left, right) =>
          (left.scheduled_at ? new Date(left.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER) -
          (right.scheduled_at ? new Date(right.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER) ||
          left.match_order - right.match_order
        );
      const { createGroupFixtureShareFile } = await loadShareCardRenderers();
      const file = await createGroupFixtureShareFile({
        group,
        groupCode,
        matches: groupMatches,
        tournament: data.activeTournament
      });
      const tournamentName = data.activeTournament?.name ?? "Fulbito Arena";
      const text = `Grupo ${groupCode} de ${tournamentName}: tabla, integrantes y proximos cruces para compartir en WhatsApp.`;
      await shareMarketingFile(file, `Grupo ${groupCode} / ${tournamentName}`, text, `Grupo ${groupCode} compartido.`);
    } catch {
      setFixtureShareMessage("No se pudo generar el grupo.");
      window.setTimeout(() => setFixtureShareMessage(""), 2600);
    }
  }, [data.activeTournament, shareMarketingFile, tournamentMatches]);
  const shareLeagueRound = useCallback(async (round?: RoundSummary | null) => {
    const rankingTeams = data.standings.length ? data.standings : data.teams;
    const targetRound = round ?? currentTournamentRound;
    const tournamentName = data.activeTournament?.name ?? "Fulbito Arena";
    setFixtureShareMessage(`Generando tabla ${targetRound?.label ?? ""} WebP...`.trim());
    try {
      const { createLeagueRoundShareFile } = await loadShareCardRenderers();
      const file = await createLeagueRoundShareFile({
        teams: rankingTeams,
        matches: tournamentMatches,
        round: targetRound,
        tournament: data.activeTournament
      });
      const podium = rankingTeams.slice(0, 5)
        .map((team, index) => `${index + 1}. ${team.short_name} ${team.points ?? 0} pts`)
        .join(" / ");
      const roundText = targetRound
        ? targetRound.finalCount >= targetRound.matches.length
          ? `Se completo la ${targetRound.label}`
          : `${targetRound.label} en juego`
        : "Tabla general actualizada";
      const byeLabel = roundByeLabel(targetRound, rankingTeams);
      const byeText = byeLabel ? ` Libre: ${byeLabel}.` : "";
      const text = `${tournamentName}: ${roundText}.${byeText} Posiciones: ${podium}. Segui fixture, tabla y equipos en Fulbito Arena.`;
      await shareMarketingFile(file, `${targetRound?.label ?? "Tabla"} / ${tournamentName}`, text, "Tabla compartida.");
    } catch {
      setFixtureShareMessage("No se pudo generar la tabla.");
      window.setTimeout(() => setFixtureShareMessage(""), 2600);
    }
  }, [currentTournamentRound, data.activeTournament, data.standings, data.teams, shareMarketingFile, tournamentMatches]);
  const slotOrderFromCurrent = useCallback(() => {
    return Array.from({ length: currentFormation.slots.length }, (_, index) => formationSlotPlayers[index]?.id ?? formationSlotOrder[index] ?? "");
  }, [currentFormation.slots.length, formationSlotOrder, formationSlotPlayers]);
  const persistFormationSlotOrder = useCallback(async (slotOrder: string[], successLabel = "Guardada") => {
    setFormationSaveState("Guardando...");
    if (!data.user || !selectedTeam || selectedTeam.owner_id !== data.user.id) {
      setFormationSaveState("Solo creador");
      window.setTimeout(() => setFormationSaveState(""), 2200);
      return false;
    }
    const supabase = await getBrowserSupabaseClient();
    const { error } = await supabase
      .from("team_formation_settings")
      .upsert({
        team_id: selectedTeam.id,
        field_mode: formationMode,
        formation: formationPresetId,
        slot_order: slotOrder,
        updated_by: data.user.id,
        updated_at: new Date().toISOString()
      }, { onConflict: "team_id" });
    if (error) {
      setFormationSaveState("Error");
      window.setTimeout(() => setFormationSaveState(""), 2600);
      return false;
    }
    setFormationSaveState(successLabel);
    window.setTimeout(() => setFormationSaveState(""), 1800);
    return true;
  }, [data.user, formationMode, formationPresetId, selectedTeam]);
  const assignPlayerToFormationSlot = useCallback((slotIndex: number, playerId: string) => {
    const next = slotOrderFromCurrent();
    next.forEach((value, index) => {
      if (playerId && value === playerId) next[index] = "";
    });
    next[slotIndex] = playerId;
    setFormationSlotOrder(next);
    setSelectedSlotIndex(slotIndex);
    setSelectedPlayerId(playerId || null);
    void persistFormationSlotOrder(next, "Cambio guardado");
  }, [persistFormationSlotOrder, slotOrderFromCurrent]);
  const clearFormationSlot = useCallback((slotIndex: number) => {
    const next = slotOrderFromCurrent();
    next[slotIndex] = "";
    setFormationSlotOrder(next);
    setSelectedSlotIndex(slotIndex);
    setSelectedPlayerId(null);
    void persistFormationSlotOrder(next, "Puesto liberado");
  }, [persistFormationSlotOrder, slotOrderFromCurrent]);
  const saveSelectedTeamFormation = useCallback(async () => {
    await persistFormationSlotOrder(slotOrderFromCurrent());
  }, [persistFormationSlotOrder, slotOrderFromCurrent]);
  const deleteSelectedTeamPlayer = useCallback(async (playerId: string) => {
    if (!data.user || !selectedTeam || selectedTeam.owner_id !== data.user.id) return;
    const supabase = await getBrowserSupabaseClient();
    const { error } = await supabase
      .from("team_members")
      .delete()
      .eq("id", playerId)
      .eq("team_id", selectedTeam.id);
    if (error) {
      setFormationSaveState(error.message);
      window.setTimeout(() => setFormationSaveState(""), 2600);
      return;
    }
    setFormationSlotOrder((current) => current.map((item) => item === playerId ? "" : item));
    window.setTimeout(() => window.location.reload(), 700);
  }, [data.user, selectedTeam]);
  const setSelectedTeamCaptain = useCallback(async (playerId: string) => {
    if (!data.user || !selectedTeam || selectedTeam.owner_id !== data.user.id) return;
    const supabase = await getBrowserSupabaseClient();
    const { error } = await supabase
      .from("team_members")
      .update({ role: "captain" })
      .eq("id", playerId)
      .eq("team_id", selectedTeam.id);
    if (error) {
      setFormationSaveState(error.message);
      window.setTimeout(() => setFormationSaveState(""), 2600);
      return;
    }
    const { error: demoteError } = await supabase
      .from("team_members")
      .update({ role: "player" })
      .eq("team_id", selectedTeam.id)
      .eq("role", "captain")
      .neq("id", playerId);
    if (demoteError) {
      setFormationSaveState(demoteError.message);
      window.setTimeout(() => setFormationSaveState(""), 2600);
      return;
    }
    setFormationSaveState("Capitan actualizado");
    window.setTimeout(() => window.location.reload(), 700);
  }, [data.user, selectedTeam]);
  const openFormationPlayer = useCallback((playerId: string, slotIndex: number) => {
    setSelectedSlotIndex(slotIndex);
    setSelectedPlayerId(playerId);
  }, []);
  const swapFormationSlots = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    const next = slotOrderFromCurrent();
    const fromPlayerId = next[fromIndex];
    const toPlayerId = next[toIndex];
    if (!fromPlayerId || !toPlayerId) return;
    next[fromIndex] = toPlayerId;
    next[toIndex] = fromPlayerId;
    setFormationSlotOrder(next);
    setSelectedSlotIndex(toIndex);
    setSelectedPlayerId(fromPlayerId);
    setPendingSwapSlotIndex(null);
    void persistFormationSlotOrder(next, "Posiciones cambiadas");
  }, [persistFormationSlotOrder, slotOrderFromCurrent]);
  const startSwapForPlayer = useCallback((playerId: string) => {
    const slotIndex = formationSlotPlayers.findIndex((player) => player?.id === playerId);
    if (slotIndex < 0) return;
    setSelectedSlotIndex(slotIndex);
    setPendingSwapSlotIndex(slotIndex);
    setSquadPanel("bench");
  }, [formationSlotPlayers]);
  const useBenchPlayerForPendingSwap = useCallback((playerId: string) => {
    if (pendingSwapSlotIndex == null) return;
    const next = slotOrderFromCurrent();
    next.forEach((value, index) => {
      if (value === playerId) next[index] = "";
    });
    next[pendingSwapSlotIndex] = playerId;
    setFormationSlotOrder(next);
    setSelectedSlotIndex(pendingSwapSlotIndex);
    setSelectedPlayerId(playerId);
    setPendingSwapSlotIndex(null);
    setSquadPanel("field");
    void persistFormationSlotOrder(next, "Cambio guardado");
  }, [pendingSwapSlotIndex, persistFormationSlotOrder, slotOrderFromCurrent]);
  const openTeamBadgeEditor = useCallback(() => {
    setFocusTeamBadgeEditor(true);
    setSquadPanel("edit");
  }, []);
  const myTeam = ownedTeam ?? memberTeam ?? null;
  const hasCreatedTournament = Boolean(data.user && data.tournaments.some((tournament) => tournament.organizer_id === data.user?.id));
  const canManageSelectedMatchLive = Boolean(
    data.user &&
    selectedMatch &&
    data.activeTournament &&
    selectedMatch.tournament_id === data.activeTournament.id &&
    (data.activeTournament.organizer_id === data.user.id || effectiveUserRoles.includes("admin") || effectiveUserRoles.includes("venue_owner"))
  );

  useEffect(() => {
    if (!data.user || !inferredTeam?.id) return;
    setSelectedTeamId((current) => current || inferredTeam.id);
  }, [data.user, inferredTeam?.id]);

  useEffect(() => {
    if (!focusTeamBadgeEditor || squadPanel !== "edit") return;
    const timers = [90, 240, 520].map((delay) => window.setTimeout(() => {
      const target = document.getElementById("team-badge-editor") ?? document.getElementById("team-edit-panel");
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      setFocusTeamBadgeEditor(false);
    }, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [focusTeamBadgeEditor, squadPanel]);

  useEffect(() => {
    if (selectedVenueId && !nearbyVenues.some((venue) => venue.id === selectedVenueId)) setSelectedVenueId("");
    if (venuePreviewId && !nearbyVenues.some((venue) => venue.id === venuePreviewId)) setVenuePreviewId("");
  }, [nearbyVenues, selectedVenueId, venuePreviewId]);

  useEffect(() => {
    if (!venuePreviewId) return;
    const timer = window.setTimeout(() => {
      setVenuePreviewId((current) => current === venuePreviewId ? "" : current);
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [venuePreviewId]);

  const requestVenueLocation = useCallback(() => {
    setVenueLocationAsked(true);
    if (!navigator.geolocation) {
      setVenueLocationStatus("Tu navegador no permite ubicacion. Mostramos todas las canchas registradas.");
      return;
    }
    setVenueLocationStatus("Buscando canchas a 50 km de tu ubicacion...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6))
        };
        setVenueLocation(point);
        setVenueLocationStatus("Mostrando canchas registradas hasta 50 km de tu ubicacion.");
      },
      () => {
        setVenueLocationStatus("No se pudo tomar tu ubicacion. Mostramos todas las canchas registradas.");
      },
      { enableHighAccuracy: true, maximumAge: 120000, timeout: 12000 }
    );
  }, []);

  useEffect(() => {
    if (active !== "venues" || !data.user || venueLocationAsked) return;
    requestVenueLocation();
  }, [active, data.user, requestVenueLocation, venueLocationAsked]);

  useEffect(() => {
    if (inviteMode) return;
    const params = new URLSearchParams(window.location.search);
    const startTarget = params.get("start");
    const startHash = window.location.hash;
    const hasStartIntent = startTarget === "tournament"
      || startTarget === "friendly"
      || startTarget === "squad"
      || startTarget === "venues"
      || startHash === "#pro"
      || startHash === "#friendly";
    if (!hasStartIntent) return;
    if (!data.user && startTarget !== "venues") return;
    if (startTarget === "tournament" || startHash === "#pro") {
      activeRef.current = "home";
      setActive("home");
      setFriendlyFocus(false);
      setTournamentFocus(true);
      window.setTimeout(() => {
        window.dispatchEvent(new Event("fulbito:open-my-tournaments"));
        document.getElementById("my-tournaments")?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 140);
    } else if (startTarget === "friendly" || startHash === "#friendly") {
      activeRef.current = "home";
      setActive("home");
      setFriendlyFocus(true);
      setTournamentFocus(false);
      if (!venueLocationAsked) requestVenueLocation();
      window.setTimeout(() => {
        window.dispatchEvent(new Event("fulbito:open-friendly"));
        document.getElementById("friendly")?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 140);
    } else if (startTarget === "squad") {
      activeRef.current = "squad";
      setSelectedTeamId(squadTeams[0]?.id ?? "__new__");
      setActive("squad");
    } else if (startTarget === "venues") {
      activeRef.current = "venues";
      setActive("venues");
      setShowVenueForm(Boolean(data.user));
    }
    const modeTarget = startTarget === "friendly" || startHash === "#friendly"
      ? "friendly"
      : startTarget === "tournament" || startHash === "#pro"
        ? "tournament"
        : null;
    window.history.replaceState({ ...(window.history.state ?? {}), fulbitoTab: activeRef.current, fulbitoMode: null }, "", "/app");
    if (modeTarget) {
      window.history.pushState({ ...(window.history.state ?? {}), fulbitoTab: "home", fulbitoMode: modeTarget }, "", "/app");
      modeFocusRef.current = modeTarget;
    }
  }, [data.user, inviteMode, requestVenueLocation, squadTeams, venueLocationAsked]);

  useEffect(() => {
    if (!data.user || inviteMode || active !== "home") return;
    const modeTarget = friendlyFocus ? "friendly" : tournamentFocus ? "tournament" : null;
    if (!modeTarget) return;

    let cancelled = false;
    const delays = [0, 90, 220, 460];
    const timers = delays.map((delay) => window.setTimeout(() => {
      if (cancelled) return;
      if (modeTarget === "friendly") {
        window.dispatchEvent(new Event("fulbito:open-friendly"));
        document.getElementById("friendly")?.scrollIntoView({ block: "start", behavior: delay > 0 ? "smooth" : "auto" });
        return;
      }
      window.dispatchEvent(new Event("fulbito:open-my-tournaments"));
      document.getElementById("my-tournaments")?.scrollIntoView({ block: "start", behavior: delay > 0 ? "smooth" : "auto" });
    }, delay));

    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [active, data.user, friendlyFocus, inviteMode, tournamentFocus]);

  useEffect(() => {
    if (inviteCode) {
      setLoginNextTarget(`/app?invite=${encodeURIComponent(inviteCode)}`);
      return;
    }
    if (joinCode || inviteTeamCode) {
      const query = [
        joinCode ? `join=${encodeURIComponent(joinCode)}` : "",
        inviteTeamCode ? `team=${encodeURIComponent(inviteTeamCode)}` : ""
      ].filter(Boolean).join("&");
      setLoginNextTarget(query ? `/app?${query}` : "/app");
    }
  }, [inviteCode, inviteTeamCode, joinCode]);

  function openLoginPanel(nextTarget = "/app") {
    setLoginNextTarget(nextTarget);
    setActiveTab("home");
    window.setTimeout(() => {
      document.getElementById("login")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
  }

  function openTournamentStarter() {
    setLoginNextTarget("/app?start=tournament#pro");
    if (!data.user) {
      void startGoogleLogin("/app?start=tournament#pro", "organizer", "tournament");
      return;
    }
    setActiveTab("home");
    setFriendlyFocus(false);
    setTournamentFocus(true);
    modeFocusRef.current = "tournament";
    pushModeState("tournament");
    window.setTimeout(() => {
      window.dispatchEvent(new Event("fulbito:open-my-tournaments"));
      document.getElementById("my-tournaments")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  }

  function openFriendlyStarter() {
    setLoginNextTarget("/app?start=friendly#friendly");
    if (!data.user) {
      void startGoogleLogin("/app?start=friendly#friendly", "captain", "friendly");
      return;
    }
    setActiveTab("home");
    setFriendlyFocus(true);
    setTournamentFocus(false);
    modeFocusRef.current = "friendly";
    pushModeState("friendly");
    if (!venueLocationAsked) requestVenueLocation();
    window.setTimeout(() => {
      window.dispatchEvent(new Event("fulbito:open-friendly"));
      document.getElementById("friendly")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  }

  function openMyTournaments() {
    if (!data.user) {
      openLoginPanel();
      return;
    }
    setActiveTab("home");
    setFriendlyFocus(false);
    setTournamentFocus(true);
    modeFocusRef.current = "tournament";
    pushModeState("tournament");
    window.setTimeout(() => {
      window.dispatchEvent(new Event("fulbito:open-my-tournaments"));
      document.getElementById("my-tournaments")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  }

  const openPersonalSquad = useCallback(() => {
    setSquadPanel("field");
    setPendingSwapSlotIndex(null);
    setSelectedPlayerId(null);
    setPlayerCardModalId(null);
    setSelectedTeamId(data.user ? squadTeams[0]?.id ?? "__new__" : data.teams[0]?.id ?? "__new__");
    setActiveTab("squad");
  }, [data.teams, data.user, setActiveTab, squadTeams]);

  const openTeam = useCallback((teamId: string) => {
    setSelectedTeamId(teamId);
    setSquadPanel("field");
    setPendingSwapSlotIndex(null);
    setActiveTab("squad");
  }, [setActiveTab]);

  const openVenue = useCallback((venueId: string) => {
    setSelectedVenueId(venueId);
    setVenuePreviewId("");
    setActiveTab("venues");
    window.setTimeout(() => {
      document.getElementById("venue-spotlight")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 90);
  }, [setActiveTab]);

  const previewVenueFromMap = useCallback((venueId: string) => {
    setVenuePreviewId(venueId);
    setSelectedVenueId("");
    setActiveTab("venues");
  }, [setActiveTab]);

  function openVenuesMarketplace() {
    setActiveTab("venues");
    if (!venueLocationAsked) requestVenueLocation();
    window.setTimeout(() => {
      document.querySelector(".venues-marketplace")?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 70);
  }

  function openVenueRegistration() {
    setLoginNextTarget("/app?start=venues");
    if (!data.user) {
      void startGoogleLogin("/app?start=venues", "venue_owner", "top");
      return;
    }
    setActiveTab("venues");
    setShowVenueForm(true);
    window.setTimeout(() => {
      document.querySelector(".venue-register-panel")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  }

  function openOwnerVenuesDashboard() {
    if (!data.user) {
      void startGoogleLogin("/mis-canchas", "venue_owner", "top");
      return;
    }
    window.location.assign("/mis-canchas");
  }

  const openMatch = useCallback((match: ArenaMatch) => {
    setFriendlyFocus(false);
    setTournamentFocus(false);
    modeFocusRef.current = null;
    setSelectedFriendlyMatchId("");
    setSelectedMatchId(match.id);
    activeRef.current = "matches";
    setActive("matches");
    writeAppNavigationState("matches", { matchId: match.id });
    scrollActiveSurfaceToTop("smooth");
  }, [scrollActiveSurfaceToTop, writeAppNavigationState]);

  async function addRole(role: AppRole) {
    if (!data.user) return;
    setRoleMessage("");
    if (role === "referee" || role === "admin") {
      setRoleMessage("Ese permiso lo asigna Fulbito o el organizador desde el panel operativo.");
      return;
    }
    try {
      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase.from("user_roles").upsert({ user_id: data.user.id, role }, { onConflict: "user_id,role" });
      if (error) throw error;
      setUserRoles((current) => current.includes(role) ? current : [...current, role]);
      setActiveRole(role);
      setRoleMessage(`Rol activado: ${roleCatalog[role].label}.`);
    } catch (error) {
      setRoleMessage(error instanceof Error ? error.message : "No se pudo activar el rol.");
    }
  }

  function renderHome() {
    const showFriendlyFocus = !inviteMode && Boolean(data.user) && friendlyFocus;
    const showTournamentFocus = !inviteMode && Boolean(data.user) && tournamentFocus && !showFriendlyFocus;
    const showModeFocus = showFriendlyFocus || showTournamentFocus;
    return (
      <>
        {inviteMode ? (
          <section className="join-tournament-banner join-tournament-banner--priority">
            <Trophy size={20} />
            <div>
              <span>{playerInviteMode ? "Invitacion al plantel" : "Invitacion recibida"}</span>
              <strong>{playerInviteMode ? invitedTeam?.name : data.activeTournament?.name}</strong>
              <small>{playerInviteMode ? `Este link te suma al equipo en ${data.activeTournament?.name}.` : "Este link te lleva a la misma copa que creo el organizador."}</small>
            </div>
            <button
              onClick={() => {
                if (!data.user) {
                  openLoginPanel();
                  return;
                }
                if (playerInviteMode && invitedTeam) {
                  openTeam(invitedTeam.id);
                  return;
                }
                openPersonalSquad();
              }}
              type="button"
            >
              {playerInviteMode ? "Cargar ficha" : "Cargar equipo"}
            </button>
          </section>
        ) : null}

        {!inviteMode && friendlyInvite ? (
          <section className="join-tournament-banner join-tournament-banner--friendly">
            <Flag size={20} />
            <div>
              <span>Desafio amistoso</span>
              <strong>{friendlyInvite.homeTeam?.name ?? "Equipo rival"} busca rival</strong>
              <small>{friendlyInvite.field_mode} / {formatDate(friendlyInvite.scheduled_at)}. Entra con tu equipo para aceptar.</small>
            </div>
            <button
              onClick={() => {
                if (!data.user) {
                  void startGoogleLogin(`/app?friendly=${encodeURIComponent(friendlyInvite.invite_code)}#friendly`, "captain", "friendly");
                  return;
                }
                setTournamentFocus(false);
                setFriendlyFocus(true);
                window.dispatchEvent(new Event("fulbito:open-friendly"));
              }}
              type="button"
            >
              {data.user ? "Ver desafio" : "Entrar"}
            </button>
          </section>
        ) : null}

        {!inviteMode && !showModeFocus ? (
          <StartGuidePanel
            data={data}
            hasCreatedTournament={hasCreatedTournament}
            memberTeam={memberTeam}
            myTeam={myTeam}
            onCreateTournament={openTournamentStarter}
            onCreateFriendly={openFriendlyStarter}
            onOpenTeam={openTeam}
            onOpenVenues={() => {
              if (!data.user) {
                void startGoogleLogin("/app?start=venues", "venue_owner", "top");
                return;
              }
              setActiveTab("venues");
              setShowVenueForm(true);
            }}
            ownedTeam={ownedTeam}
          >
            <PublicInteractiveDemo data={data} onOpenTeam={openTeam} />
          </StartGuidePanel>
        ) : null}

        {showTournamentFocus ? (
          <section className="mode-focus-panel mode-focus-panel--tournament">
            <div>
              <span>Modo torneo</span>
              <h2>Torneos</h2>
              <p>Revisa torneos donde participa tu equipo, ligas que organizas y pagos pendientes. Crear un torneo nuevo es una accion separada.</p>
            </div>
            <button onClick={closeModeFocus} type="button">Inicio</button>
          </section>
        ) : null}

        {!inviteMode && data.user && !showModeFocus && nextMatch ? (
          <MatchTile liveEvent={liveEventByMatch.get(nextMatch.id)} match={nextMatch} featured onOpen={() => openMatch(nextMatch)} />
        ) : !inviteMode && data.user && !showModeFocus ? (
          <EmptyState icon={<CalendarDays />} title="Tu calendario empieza vacio">
            Crea un torneo, carga tu equipo o espera una invitacion. Cuando haya fixtures reales, aparecen aca.
          </EmptyState>
        ) : null}

        {data.user && !inviteMode && !showModeFocus ? (
          <section className="mini-grid">
            <MiniStat icon={<Trophy />} label={data.activeTournament ? formatLabels[data.activeTournament.format] : "Formato"} onClick={() => setActiveTab("league")} value={data.activeTournament?.name ?? "Torneo"} />
            <MiniStat icon={<Users />} label="Mis equipos" onClick={openPersonalSquad} value={squadTeams.length} />
            <MiniStat icon={<CalendarDays />} label="Partidos" onClick={() => setActiveTab("matches")} value={data.matches.length} />
            <MiniStat icon={<Trophy />} label="Mis torneos" onClick={openMyTournaments} value={data.tournaments.length} />
          </section>
        ) : null}

        {!inviteMode && data.user && showFriendlyFocus ? (
          <FriendlyPanel
            data={data}
            focusMode={showFriendlyFocus}
            focusCode={friendlyCode}
            nearbyVenues={nearbyVenues}
            onCloseFocus={closeModeFocus}
            onCreateTeam={openPersonalSquad}
            onOpenTeamPro={() => {
              window.dispatchEvent(new CustomEvent("fulbito:open-payment-plan", { detail: "team_pro" }));
              window.setTimeout(() => document.getElementById("pro")?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
            }}
            onRequestVenueLocation={requestVenueLocation}
            ownedTeam={ownedTeam}
            venueLocation={venueLocation}
            venueLocationStatus={venueLocationStatus}
          />
        ) : null}

        {!inviteMode && data.user && !showModeFocus ? <LiveChannelStrip /> : null}

        {!inviteMode && data.user && !showModeFocus ? (
          <DrawLiveTeaser
            data={data}
            onOpenMatches={() => setActiveTab("matches")}
            onOpenTournaments={openMyTournaments}
            tournament={data.activeTournament}
          />
        ) : null}

        {(data.user || inviteMode) && !showModeFocus ? <section className="console-panel">
          {!data.user || inviteMode ? (
            <ScreenHeader
              eyebrow={inviteMode ? playerInviteMode ? "Entrada de jugador" : "Entrada de equipo" : "Crear torneo"}
              title={inviteMode ? data.user ? playerInviteMode ? "Completa tu ficha" : "Carga tu club invitado" : "Entra para sumarte" : "Crea tu torneo barrial"}
            >
              {inviteMode
                ? data.user
                  ? playerInviteMode
                    ? "Carga tus datos como jugador para que el capitan te vea en el plantel."
                    : "Completa o inscribi tu equipo en esta copa. Despues podes volver al inicio para crear otra arena."
                  : playerInviteMode
                    ? "Primero entra con Google. Al volver, Fulbito te lleva directo a completar tu ficha."
                    : "Primero entra con Google. Al volver, Fulbito te lleva directo a cargar el equipo para esta copa."
                : "Entra con Google para armar una copa, elegir formato, invitar equipos y seguir el torneo desde el celular."}
            </ScreenHeader>
          ) : null}
          {inviteMode && data.user ? (
            <div className="join-focus-actions">
              <button className="join-focus-button" onClick={() => setActiveTab("squad")} type="button">
                {playerInviteMode ? `Completar ficha en ${invitedTeam?.name}` : `Cargar equipo en ${data.activeTournament?.name}`}
                <ChevronRight size={18} />
              </button>
              <button className="join-secondary-button" onClick={() => { window.location.href = "/"; }} type="button">
                Crear nueva copa
              </button>
            </div>
          ) : data.user ? (
            <RoleConsole
              activeRole={activeRole}
              message={roleMessage}
              team={myTeam}
              onAddRole={addRole}
              onChangeRole={setActiveRole}
              roles={effectiveUserRoles}
              user={data.user}
            />
          ) : (
            <LoginPanel configured={data.configured} inviteCode={inviteCode} joinCode={joinCode} nextTarget={loginNextTarget} playerInvite={playerInviteMode} teamCode={inviteTeamCode} tournamentName={data.activeTournament?.name} />
          )}
        </section> : null}
        {!inviteMode && data.user && !showModeFocus && benefitsOverviewOpen ? (
          <>
            <section className="subscription-flow-gate subscription-flow-gate--benefits-overview">
              <div>
                <span>Mis beneficios Pro</span>
                <strong>Beneficios activos y disponibles</strong>
                <small>Arriba ves lo que ya tenes activo. Abajo podes abrir cada beneficio disponible y revisar que incluye antes de pagar o renovar.</small>
              </div>
              <button onClick={() => setBenefitsOverviewOpen(false)} type="button">Cerrar</button>
            </section>
            <PaymentConsole
              data={data}
              onOpenLeague={() => setActiveTab("league")}
              onOpenMatches={() => setActiveTab("matches")}
              onOpenTeam={openTeam}
              planCodes={benefitOverviewPlanCodes}
            />
          </>
        ) : null}
        {!inviteMode && data.user && !showModeFocus && quickSubscriptionPlan ? (
          <>
            <section className="subscription-flow-gate">
              <div>
                <span>Sistema de beneficios Pro</span>
                <strong>{subscriptionPlanLabel(quickSubscriptionPlan)}</strong>
                <small>Desde aca podes contratar o renovar segun el estado de tu beneficio.</small>
              </div>
              <button onClick={() => setQuickSubscriptionPlan(null)} type="button">Cerrar</button>
            </section>
            <PaymentConsole
              data={data}
              onOpenLeague={() => setActiveTab("league")}
              onOpenMatches={() => setActiveTab("matches")}
              onOpenTeam={openTeam}
              planCodes={[quickSubscriptionPlan]}
            />
          </>
        ) : null}
        {!inviteMode && showTournamentFocus ? (
          <PaymentConsole
            data={data}
            onOpenLeague={() => setActiveTab("league")}
            onOpenMatches={() => setActiveTab("matches")}
            onOpenTeam={openTeam}
            planCodes={["tournament_pro"]}
            tournamentHub
          />
        ) : null}
      </>
    );
  }

  function renderMatches() {
    const hasPersonalAgenda = personalFriendlyMatches.length || personalTournamentMatches.length;
    const tournamentFixture = tournamentMatches.filter((match) => !personalTournamentMatches.some((ownMatch) => ownMatch.id === match.id));
    return (
      <>
        <ScreenHeader eyebrow="Agenda" title="Partidos">
          Tu fixture personal separa amistosos, partidos propios de torneo y el calendario general de la copa.
        </ScreenHeader>
        {selectedFriendlyMatch ? (
          <FriendlyMatchDetail
            effectiveRoles={effectiveUserRoles}
            match={selectedFriendlyMatch}
            onBack={closeFriendlyMatchDetail}
            onOpenTeam={openTeam}
            onOpenVenue={openVenue}
            ownedTeamIds={ownedTeamIdSet}
            players={data.players}
            teamFormations={data.teamFormations}
            userId={data.user?.id}
          />
        ) : selectedMatch ? (
          <>
            <section className="match-detail-console">
              <div className="match-detail-console__stage">
                <button onClick={() => selectedMatch.homeTeam && openTeam(selectedMatch.homeTeam.id)} type="button">
                  <TeamCrest team={selectedMatch.homeTeam} size="large" />
                  <strong>{selectedMatch.homeTeam?.name ?? "Local"}</strong>
                </button>
                <em>{selectedMatch.status === "final" ? `${selectedMatch.home_score} - ${selectedMatch.away_score}` : "VS"}</em>
                <button onClick={() => selectedMatch.awayTeam && openTeam(selectedMatch.awayTeam.id)} type="button">
                  <TeamCrest team={selectedMatch.awayTeam} size="large" />
                  <strong>{selectedMatch.awayTeam?.name ?? "Visitante"}</strong>
                </button>
              </div>
              <footer>
                <button onClick={() => selectedMatch.venue && openVenue(selectedMatch.venue.id)} type="button">
                  <MapPinned size={16} />
                  {selectedMatch.venue?.name ?? "Cancha a confirmar"}
                </button>
                <span>{formatDate(selectedMatch.scheduled_at)}</span>
              </footer>
            </section>
            <section className="fixture-share-strip">
              <button onClick={() => shareMatchFixture(selectedMatch)} type="button">
                <Share2 size={16} />
                {selectedMatch.id === nextMatch?.id ? "Compartir proximo partido" : "Compartir este partido"}
              </button>
              {nextMatch && selectedMatch.id !== nextMatch.id ? (
                <button onClick={() => shareMatchFixture(nextMatch)} type="button">
                  <CalendarDays size={16} />
                  Compartir proxima fecha
                </button>
              ) : null}
              {fixtureShareMessage ? <p>{fixtureShareMessage}</p> : null}
            </section>
            <MatchReplayPanel canManageLive={canManageSelectedMatchLive} clips={selectedMatchReplayClips} event={selectedMatchLiveEvent} match={selectedMatch} />
            <LiveMatchPanel canManageLive={canManageSelectedMatchLive} data={data} initialEvent={selectedMatchLiveEvent} match={selectedMatch} />
          </>
        ) : null}

        <section className="fixture-section fixture-section--personal">
          <header>
            <span>Mi agenda</span>
            <strong>{hasPersonalAgenda ? `${personalFriendlyMatches.length + personalTournamentMatches.length} partidos vinculados` : "Sin partidos propios"}</strong>
          </header>
          {hasPersonalAgenda ? (
            <div className="match-stack">
              {personalFriendlyMatches.map((match) => (
                <FriendlyMatchTile
                  key={`friendly-${match.id}`}
                  match={match}
                  onOpen={() => openFriendlyMatch(match)}
                />
              ))}
              {personalTournamentMatches.map((match) => <MatchTile key={match.id} liveEvent={liveEventByMatch.get(match.id)} match={match} onOpen={() => { setSelectedFriendlyMatchId(""); openMatch(match); }} />)}
            </div>
          ) : (
            <EmptyState icon={<CalendarDays />} title="Todavia no tenes fixture personal">
              Cuando tu equipo tenga amistosos o partidos de torneo, aparecen primero aca.
            </EmptyState>
          )}
        </section>

        <section className="fixture-section">
          <header>
            <span>{data.activeTournament ? "Fixture del torneo" : "Calendario general"}</span>
            <strong>{data.activeTournament?.name ?? "Partidos disponibles"}</strong>
          </header>
          {tournamentFixture.length ? (
            <div className="match-stack">{tournamentFixture.map((match) => <MatchTile key={match.id} liveEvent={liveEventByMatch.get(match.id)} match={match} onOpen={() => { setSelectedFriendlyMatchId(""); openMatch(match); }} />)}</div>
          ) : data.matches.length && !personalTournamentMatches.length ? (
            <div className="match-stack">{data.matches.map((match) => <MatchTile key={match.id} liveEvent={liveEventByMatch.get(match.id)} match={match} onOpen={() => { setSelectedFriendlyMatchId(""); openMatch(match); }} />)}</div>
          ) : (
            <EmptyState icon={<Trophy />} title="Sin fixture adicional">
              Los partidos de torneo que no sean tuyos aparecen aca cuando la copa tenga calendario.
            </EmptyState>
          )}
        </section>

        <section className="console-panel flow-compact">
          <article><Flag /><strong>Veedor</strong><span>Carga marcador</span></article>
          <article><MapPinned /><strong>Cancha</strong><span>Valida acta</span></article>
          <article><Trophy /><strong>Tabla</strong><span>Se recalcula</span></article>
        </section>
        <ArenaActions data={data} mode="result" />
      </>
    );
  }
  function renderLeague() {
    const rankingTeams = data.standings.length ? data.standings : data.teams;
    const tournamentName = data.activeTournament?.name ?? "Liga";
    const compactLeagueTournamentName = compactTournamentName(tournamentName, 36);
    const isLeagueTournament = data.activeTournament?.format === "league";
    return (
      <>
        <ScreenHeader eyebrow={isLeagueTournament ? "Liga por fechas" : "Camino a la copa"} title={compactLeagueTournamentName}>
          {isLeagueTournament
            ? "Apertura todos contra todos: fechas, resultados, posiciones y placas listas para mover el torneo."
            : "Clasificacion por grupos, tabla automatica y eliminatorias con camino visual hacia la final."}
        </ScreenHeader>
        {isLeagueTournament ? (
          <LeagueRoundPanel activeRound={currentTournamentRound} onShareRound={shareLeagueRound} summaries={tournamentRoundSummaries} teams={rankingTeams} />
        ) : (
          <CompetitionTabs active={leagueView} onChange={setLeagueView} />
        )}
        {data.teams.length ? (
          <>
            {isLeagueTournament || leagueView === "classification" ? (
              <>
                <StandingCompact onTeamOpen={openTeam} teams={rankingTeams} />
                <ClassificationTables
                  groups={groups}
                  onShareGroup={isLeagueTournament ? undefined : shareGroupFixture}
                  onTeamOpen={openTeam}
                  shareMessage={fixtureShareMessage}
                  tournamentName={tournamentName}
                  variant={isLeagueTournament ? "league" : "groups"}
                />
              </>
            ) : (
              <CompetitionBracket matches={tournamentMatches} onTeamOpen={openTeam} players={data.players} rounds={knockoutRounds} teams={rankingTeams} tournament={data.activeTournament} />
            )}
          </>
        ) : (
          <EmptyState icon={<Trophy />} title="Sin tabla todavia">
            La clasificacion aparece cuando haya equipos reales en tu torneo.
          </EmptyState>
        )}
      </>
    );
  }

  function renderSquad() {
    const slotDraft = {
      label: `${selectedSlot.label} ${selectedSlotIndex + 1}`,
      jersey: selectedSlotIndex + 1,
      position: positionLabels[selectedSlot.label] ?? selectedSlot.label
    };

    if (!selectedTeam) {
      return (
        <div className="squad-screen-flow">
          <ScreenHeader compact eyebrow="Tu club" title="Crea tu equipo">
            {inviteMode
              ? `${data.activeTournament?.name} es ${rosterRule.label}: ${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes.`
              : "Todavia no tenes un equipo asociado a tu cuenta. Cargalo para activar plantel, escudo y formacion."}
          </ScreenHeader>
          <EmptyState icon={<Shield />} title="No hay equipo propio">
            Empeza por crear tu club. Despues vas a poder cargar jugadores desde la canchita.
          </EmptyState>
          <ArenaActions data={data} mode="squad" />
          {data.user ? <PaymentConsole data={data} planCodes={["team_pro"]} /> : null}
        </div>
      );
    }

    const firstFieldPlayer = formationSlotPlayers.find((player): player is ArenaPlayer => Boolean(player)) ?? null;
    const tacticalPlayer = selectedPlayer ?? selectedFormationSlotPlayer ?? firstFieldPlayer;
    const ownSelectedTeamPlayer = data.user ? selectedPlayers.find((player) => player.profile_id === data.user?.id) ?? null : null;
    const renderFormationPanel = () => (
      <FormationPanel
        isManager={isTeamManager}
        mode={formationMode}
        onModeChange={(mode) => {
          setFormationMode(mode);
          const nextPreset = formationPresets[mode][0];
          setFormationPresetId(nextPreset.id);
          setSelectedSlotIndex(Math.min(selectedSlotIndex, nextPreset.slots.length - 1));
        }}
        onPresetChange={(presetId) => {
          const nextPreset = getFormationPreset(formationMode, presetId);
          setFormationPresetId(presetId);
          setSelectedSlotIndex(Math.min(selectedSlotIndex, nextPreset.slots.length - 1));
        }}
        onEditTeamPhoto={openTeamBadgeEditor}
        onOpenPlayer={openFormationPlayer}
        onSelectSlot={setSelectedSlotIndex}
        onSwapSlots={swapFormationSlots}
        pendingSwapSlotIndex={pendingSwapSlotIndex}
        players={formationSlotPlayers}
        preset={currentFormation}
        presetId={formationPresetId}
        selectedSlotIndex={selectedSlotIndex}
        team={selectedTeam}
        lockedMode={inviteMode}
      />
    );

    return (
      <div className="squad-screen-flow">
        <ScreenHeader compact eyebrow={isTeamManager ? "Panel del club" : "Club"} title="Equipo">
          {inviteMode
            ? `${rosterRule.label}: hasta ${rosterRule.maxPlayers} jugadores (${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes).`
            : `${selectedTeam.name}: toca un jugador para ver su card o usa los botones para gestionar formacion, suplentes e invitaciones.`}
        </ScreenHeader>
        <SquadSectionTabs
          active={squadPanel}
          canEdit={isTeamManager}
          onChange={(panel) => {
            setSquadPanel(panel);
            if (panel !== "bench") setPendingSwapSlotIndex(null);
          }}
        />
        {selectedTeamNeedsTournamentEnrollment ? (
          <section className="player-invite-panel player-invite-panel--locked">
            <div>
              <span>Paso pendiente</span>
              <strong>Inscribi {selectedTeam.name} en esta copa</strong>
              <p>El link de jugadores se habilita despues de asociar el club a {data.activeTournament?.name}. Asi cada ficha cae en el torneo correcto.</p>
            </div>
            <button disabled={pendingTeamEnroll} onClick={enrollSelectedTeamInTournament} type="button">
              {pendingTeamEnroll ? <LoaderCircle className="button-spinner" size={16} /> : <ShieldCheck size={16} />}
              {pendingTeamEnroll ? "Inscribiendo" : "Inscribir equipo"}
            </button>
            {teamEnrollMessage ? <p className="player-invite-panel__message">{teamEnrollMessage}</p> : null}
          </section>
        ) : null}
        {data.user && (playerInviteMode || selectedTeam.owner_id === data.user.id || ownSelectedTeamPlayer) ? (
          <PlayerSelfJoinPanel data={data} players={selectedPlayers} rosterRule={rosterRule} team={selectedTeam} />
        ) : null}
        {squadPanel === "field" ? (
          <section className="squad-tactical-stage">
            <div className="squad-tactical-stage__pitch">
              {renderFormationPanel()}
            </div>
            <PlayerTacticalCard
              canManage={isTeamManager}
              onChangePlayer={startSwapForPlayer}
              onFullCard={setPlayerCardModalId}
              onOpenFormationTools={() => setSquadPanel("formation")}
              player={tacticalPlayer}
              slotLabel={`${selectedSlot.label} ${selectedSlotIndex + 1}`}
              team={selectedTeam}
            />
          </section>
        ) : renderFormationPanel()}
        {squadPanel === "field" ? (
          <SquadBenchRail
            benchPlayers={formationBenchPlayers}
            canManage={isTeamManager}
            inviteHref={selectedTeamPlayerInviteHref}
            onOpenPlayer={setSelectedPlayerId}
            onShareTeam={shareTeamLineup}
            onUseBenchPlayer={useBenchPlayerForPendingSwap}
            pendingSwap={pendingSwapSlotIndex != null}
            rosterRule={rosterRule}
            shareMessage={teamShareMessage}
          />
        ) : null}
        {squadPanel === "formation" || squadPanel === "bench" || squadPanel === "invite" ? (
          <TeamFormationManager
            activePanel={squadPanel}
            benchPlayers={formationBenchPlayers}
            canEdit={isTeamManager}
            inviteHref={selectedTeamPlayerInviteHref}
            onAssignSlot={assignPlayerToFormationSlot}
            onClearSlot={clearFormationSlot}
            onDeletePlayer={deleteSelectedTeamPlayer}
            onOpenPlayer={setPlayerCardModalId}
            onSaveFormation={saveSelectedTeamFormation}
            onSetCaptain={setSelectedTeamCaptain}
            onSelectSlot={setSelectedSlotIndex}
            onUseBenchPlayer={useBenchPlayerForPendingSwap}
            pendingSwapSlotIndex={pendingSwapSlotIndex}
            players={selectedPlayers}
            rosterRule={rosterRule}
            saveState={formationSaveState}
            selectedSlotIndex={selectedSlotIndex}
            slots={currentFormation.slots}
            slotPlayers={formationSlotPlayers}
            team={selectedTeam}
            teamProActive={selectedTeamProActive}
          />
        ) : null}
        {squadPanel === "formation" ? <section className={`slot-editor-console ${isTeamManager ? "" : "slot-editor-console--public"}`}>
          <div>
            <UserCheck size={18} />
            <strong>{slotDraft.label}</strong>
            <span>{isTeamManager ? (selectedFormationSlotPlayer ? "Puesto ocupado" : "Alta rapida desde formacion") : "Ficha publica del puesto"}</span>
          </div>
          {isTeamManager && !selectedFormationSlotPlayer ? (
            <ArenaActions data={data} mode="slot" selectedTeamId={selectedTeam?.id} slotDraft={slotDraft} />
          ) : isTeamManager && selectedFormationSlotPlayer ? (
            <p>Este puesto lo ocupa {selectedFormationSlotPlayer.display_name}. Para reemplazarlo elegi un suplente en el panel del creador y guarda la formacion.</p>
          ) : (
            <p>Toca un jugador cargado para ver su card. Solo el creador del club puede modificar escudo, formacion, sustituciones y bajas.</p>
          )}
        </section> : null}
        {squadPanel === "field" && selectedTeamIsPersonal && squadTeams.length > 1 ? (
          <TeamCarousel onSelect={setSelectedTeamId} selectedTeamId={selectedTeam.id} teams={squadTeams} />
        ) : null}
        {squadPanel === "edit" && isTeamManager ? (
          <section className="team-edit-panel-anchor" id="team-edit-panel">
            <ArenaActions data={data} mode="squad" selectedTeamId={selectedTeam?.id} teamEditorOnly />
          </section>
        ) : null}
        {squadPanel === "edit" && data.user && isTeamManager ? <PaymentConsole data={data} planCodes={["team_pro"]} /> : null}
        {modalPlayer ? <PlayerCardModal canManage={isTeamManager} onChangePlayer={startSwapForPlayer} onClose={() => setPlayerCardModalId(null)} player={modalPlayer} team={selectedTeam} /> : null}
      </div>
    );
  }

  function renderVenues() {
    return (
      <VenuesScreen
        fixtureShareMessage={fixtureShareMessage}
        nearbyVenues={nearbyVenues}
        onClearVenuePreview={() => setVenuePreviewId("")}
        onFindVenue={openVenuesMarketplace}
        onManageVenues={openOwnerVenuesDashboard}
        onOpenVenue={openVenue}
        onPreviewVenue={previewVenueFromMap}
        onRegisterVenue={openVenueRegistration}
        onRequestLocation={requestVenueLocation}
        onShareVenues={shareVenuesDirectory}
        onToggleVenueForm={() => setShowVenueForm((current) => !current)}
        ownerId={data.user?.id ?? null}
        previewVenue={previewVenue}
        registerForm={
          <ArenaActions data={data} mode="venue" />
        }
        selectedVenue={selectedVenue}
        showVenueForm={showVenueForm}
        venueLocation={venueLocation}
        venueLocationStatus={venueLocationStatus}
        venuePromo={venueFounderPromoCopy(data)}
        venues={data.venues}
      />
    );
  }

  const screens: Record<TabId, () => ReactNode> = {
    home: renderHome,
    matches: renderMatches,
    league: renderLeague,
    squad: renderSquad,
    venues: renderVenues
  };

  function handleTabSelect(tabId: TabId) {
    if (tabId === "squad") {
      closeModeFocus();
      openPersonalSquad();
      return;
    }
    if (tabId === "home") {
      closeModeFocus();
    } else {
      setFriendlyFocus(false);
      setTournamentFocus(false);
      modeFocusRef.current = null;
    }
    setActiveTab(tabId);
  }

  return (
    <div className="game-app-shell">
      {showSplash ? <SplashScreen /> : null}
      {data.user && commercialLayersReady ? <SponsorSplashOverlay campaigns={sponsorSplashCampaigns} enabled={!showSplash && !sponsorOverlayVisible} onVisibilityChange={setSponsorOverlayVisible} triggerKey={sponsorTriggerKey} userId={data.user.id} /> : null}
      {showFirstRunTutorial ? <FirstRunTutorial onClose={closeFirstRunTutorial} /> : null}
      {paymentReturnInfo ? (
        <PaymentReturnModal
          details={paymentReturnInfo}
          onClose={() => clearPaymentReturnStatus(false)}
          onRefresh={() => clearPaymentReturnStatus(true)}
          request={latestMercadoPagoRequest}
        />
      ) : null}
      {ledBoardsVisible ? <ArenaAdBoards campaigns={visibleAdCampaigns} /> : null}
      <GameTopbar
        adminNotifications={data.user && hasAllowedAdminAccess(data.user.roles, data.user.email) ? (
          <AdminRealtimeNotifications adminId={data.user.id} initialNotifications={data.userNotifications} variant="topbar" />
        ) : null}
        onHome={() => { closeModeFocus(); setActiveTab("home"); }}
        sourceLabel={data.source === "supabase" ? "Online" : "Demo"}
        userMenu={(
          <UserMenu
            activeTournament={data.activeTournament}
            configured={data.configured}
            entitlements={data.entitlements}
            loginPending={loginFlow === "top"}
            onLogin={() => { void startGoogleLogin(loginNextTarget, playerInviteMode ? "player" : inviteMode ? "captain" : "player", "top"); }}
            paymentRequests={data.paymentRequests}
            supportMessages={data.supportMessages}
            supportTickets={data.supportTickets}
            team={myTeam}
            user={data.user}
            userNotifications={data.userNotifications}
            venues={data.venues}
          />
        )}
      />

      <main className="game-screen" key={active}>
        {screens[active]()}
      </main>

      <GameTabbar
        active={active}
        getItemClassName={(item) => item.id === "venues" && active === item.id ? "is-venue-tab" : ""}
        items={tabs}
        onSelect={handleTabSelect}
      />
    </div>
  );
}

