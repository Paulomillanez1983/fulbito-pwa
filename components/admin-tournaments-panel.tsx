"use client";

import { useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { Ban, CalendarDays, CheckCircle2, ClipboardList, Clock3, Crown, Filter, Megaphone, MapPin, Medal, Newspaper, Search, ShieldCheck, Trophy, UserCog, Users } from "lucide-react";
import { AdminListControls, useAdminPager } from "@/components/admin-list-controls";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import type { AccountEntitlement, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, FieldMode, MatchEvent, MatchEventKind, PlayerSuspension, TournamentDocument, TournamentFormat, TournamentPost, TournamentSponsor, TournamentStaff } from "@/lib/types";

type AdminProfile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
};

type AdminTournament = ArenaTournament & {
  created_at: string;
  updated_at: string;
  rules?: string | null;
};

type AdminTournamentTeam = ArenaTournamentTeam & {
  created_at?: string;
};

type AdminTournamentVenue = Pick<ArenaVenue, "id" | "name" | "neighborhood" | "address" | "status">;

type AdminInviteLink = {
  id: string;
  kind: "tournament_team" | "team_player";
  tournament_id: string | null;
  team_id: string | null;
  created_by: string;
  expires_at: string | null;
  revoked_at: string | null;
  max_uses: number | null;
  use_count: number;
  created_at: string;
};

type AdminInviteAcceptance = {
  id: string;
  invite_link_id: string;
  tournament_id: string | null;
  team_id: string | null;
  accepted_by: string | null;
  accepted_at: string;
};

type TournamentBucket = "all" | "pending" | "active" | "completed" | "archived" | "stale";
type TournamentSort = "recent" | "oldest" | "active_time" | "teams" | "zone" | "name";

type TeamStats = {
  team: ArenaTeam;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  gc: number;
  dg: number;
  points: number;
  rating: number;
  championBonus: number;
};

const statusCopy: Record<string, { label: string; tone: string }> = {
  draft: { label: "Borrador", tone: "pending" },
  registration: { label: "Inscripcion", tone: "pending" },
  active: { label: "Activo", tone: "active" },
  completed: { label: "Finalizado", tone: "completed" },
  archived: { label: "Archivado", tone: "archived" }
};

const formatCopy: Record<TournamentFormat, string> = {
  league: "Liga",
  world_cup: "Grupos + eliminatoria",
  knockout: "Eliminatoria directa"
};

const fieldCopy: Record<FieldMode, string> = {
  "5v5": "Futbol 5",
  "7v7": "Futbol 7",
  "11v11": "Futbol 11"
};

const matchEventCopy: Record<MatchEventKind, string> = {
  goal: "Gol",
  assist: "Asistencia",
  yellow_card: "Amarilla",
  red_card: "Roja",
  mvp: "MVP",
  injury: "Lesion",
  note: "Nota"
};

type MatchSheetPayload = {
  matchId: string;
  eventKind: MatchEventKind;
  teamId: string;
  playerId: string;
  minute: number | null;
  notes: string;
  suspensionMatches: number;
};

type TournamentSheetRow = {
  tournament: AdminTournament;
  enrolledTeams: ArenaTeam[];
  matches: ArenaMatch[];
  rowMatchEvents: MatchEvent[];
  activeSuspensions: PlayerSuspension[];
};

function formatDate(value?: string | null) {
  if (!value) return "Sin fecha";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Sin fecha";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = months[date.getUTCMonth()] ?? "mes";
  const year = date.getUTCFullYear();
  return `${day}-${month}-${year}`;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("es-AR", { currency: "ARS", maximumFractionDigits: 0, style: "currency" }).format(value);
}

function daysFrom(value?: string | null) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 0;
  return Math.max(0, Math.floor((Date.now() - time) / 86400000));
}

function ageLabel(days: number) {
  if (days <= 0) return "Hoy";
  if (days === 1) return "1 dia";
  if (days < 30) return `${days} dias`;
  const months = Math.floor(days / 30);
  return months === 1 ? "1 mes" : `${months} meses`;
}

function tournamentRegisterNumber(tournament: AdminTournament) {
  const date = new Date(tournament.created_at);
  const datePart = Number.isNaN(date.getTime())
    ? "SINFECHA"
    : `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  return `TOR-${datePart}-${tournament.id.replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

function isActiveEntitlement(entitlement: AccountEntitlement) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() >= Date.now();
}

function scoreFor(team: TeamStats, championId?: string | null) {
  const championBonus = championId === team.team.id ? 80 : 0;
  return Math.max(0, Math.round(50 + team.points * 4 + team.won * 5 + team.gf + team.dg * 2 - team.lost * 2 + championBonus));
}

function computeTournamentRanking(teams: ArenaTeam[], matches: ArenaMatch[], championId?: string | null) {
  const table = new Map<string, TeamStats>();
  teams.forEach((team) => {
    table.set(team.id, {
      team,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      gc: 0,
      dg: 0,
      points: 0,
      rating: 0,
      championBonus: championId === team.id ? 80 : 0
    });
  });

  matches.forEach((match) => {
    if (match.status !== "final" || match.home_score === null || match.away_score === null) return;
    const home = match.home_team_id ? table.get(match.home_team_id) : null;
    const away = match.away_team_id ? table.get(match.away_team_id) : null;
    if (!home || !away) return;

    home.played += 1;
    away.played += 1;
    home.gf += match.home_score;
    home.gc += match.away_score;
    away.gf += match.away_score;
    away.gc += match.home_score;

    if (match.home_score > match.away_score) {
      home.won += 1;
      away.lost += 1;
      home.points += 3;
    } else if (match.home_score < match.away_score) {
      away.won += 1;
      home.lost += 1;
      away.points += 3;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }

    home.dg = home.gf - home.gc;
    away.dg = away.gf - away.gc;
  });

  const rows = [...table.values()].map((row) => ({ ...row, rating: scoreFor(row, championId) }));
  return rows.sort((left, right) => {
    return right.rating - left.rating ||
      right.points - left.points ||
      right.dg - left.dg ||
      right.gf - left.gf ||
      left.team.name.localeCompare(right.team.name);
  });
}

function detectFinalMatch(matches: ArenaMatch[]) {
  return matches
    .filter((match) => match.status === "final" && match.home_score !== null && match.away_score !== null)
    .sort((left, right) => {
      const leftFinal = `${left.phase} ${left.round_name}`.toLowerCase().includes("final") ? 1 : 0;
      const rightFinal = `${right.phase} ${right.round_name}`.toLowerCase().includes("final") ? 1 : 0;
      if (rightFinal !== leftFinal) return rightFinal - leftFinal;
      const leftTime = left.scheduled_at ? new Date(left.scheduled_at).getTime() : 0;
      const rightTime = right.scheduled_at ? new Date(right.scheduled_at).getTime() : 0;
      return rightTime - leftTime || right.match_order - left.match_order;
    })[0] ?? null;
}

function winnerIdFromMatch(match: ArenaMatch | null) {
  if (!match || match.home_score === null || match.away_score === null) return null;
  if (match.home_score > match.away_score) return match.home_team_id;
  if (match.away_score > match.home_score) return match.away_team_id;
  return null;
}

function bucketForTournament(tournament: AdminTournament, teamCount: number) {
  const age = daysFrom(tournament.created_at);
  if (tournament.status === "completed") return "completed" as TournamentBucket;
  if (tournament.status === "archived") return "archived" as TournamentBucket;
  if (["draft", "registration"].includes(tournament.status) && age >= 10 && teamCount === 0) return "stale" as TournamentBucket;
  if (["draft", "registration"].includes(tournament.status)) return "pending" as TournamentBucket;
  return "active" as TournamentBucket;
}

function zoneFor(venue?: AdminTournamentVenue | null, organizer?: AdminProfile | null) {
  return venue?.neighborhood || venue?.address || organizer?.display_name || "Sin zona";
}

function teamBadge(team: ArenaTeam, compact = false) {
  const badgeUrl = team.badge_icon_url || team.badge_url;
  return (
    <span
      className={`admin-tournament-team-badge ${compact ? "is-compact" : ""}`}
      data-frame-shape={storedImageFrameShape(team.badge_frame, "shield")}
      style={{ "--team-color": team.primary_color || "#f1c75b", ...storedImageFrameCssVars(team.badge_frame, "shield") } as CSSProperties}
    >
      {badgeUrl ? <img alt="" src={badgeUrl} /> : team.short_name.slice(0, 3)}
    </span>
  );
}

function playerLabel(player: ArenaPlayer) {
  const shirt = player.jersey_number !== null && player.jersey_number !== undefined ? `#${player.jersey_number} ` : "";
  return `${shirt}${player.display_name || player.alias || "Jugador"}`;
}

function matchLabel(match: ArenaMatch, teamMap: Map<string, ArenaTeam>) {
  const home = match.home_team_id ? teamMap.get(match.home_team_id) : null;
  const away = match.away_team_id ? teamMap.get(match.away_team_id) : null;
  return `${match.round_name || "Fecha"} ${match.match_order ? `#${match.match_order}` : ""} / ${home?.short_name || home?.name || "Local"} vs ${away?.short_name || away?.name || "Visitante"}`;
}

function teamIdsForSheetMatch(match: ArenaMatch | null, row: TournamentSheetRow) {
  const ids = match
    ? [match.home_team_id, match.away_team_id]
    : row.enrolledTeams.map((team) => team.id);
  return Array.from(new Set(ids.filter(Boolean) as string[]));
}

function MatchSheetQuickForm({
  busy,
  onSubmit,
  playerMap,
  playersByTeam,
  row,
  teamMap
}: {
  busy: boolean;
  onSubmit: (payload: MatchSheetPayload) => Promise<void>;
  playerMap: Map<string, ArenaPlayer>;
  playersByTeam: Map<string, ArenaPlayer[]>;
  row: TournamentSheetRow;
  teamMap: Map<string, ArenaTeam>;
}) {
  const firstMatch = row.matches[0] ?? null;
  const initialTeamId = teamIdsForSheetMatch(firstMatch, row)[0] ?? "";
  const [selectedMatchId, setSelectedMatchId] = useState(firstMatch?.id ?? "");
  const [selectedEventKind, setSelectedEventKind] = useState<MatchEventKind>("goal");
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId);
  const [selectedPlayerId, setSelectedPlayerId] = useState(playersByTeam.get(initialTeamId)?.[0]?.id ?? "");
  const [minuteValue, setMinuteValue] = useState("");
  const [notes, setNotes] = useState("");
  const [suspensionMatches, setSuspensionMatches] = useState("1");

  const selectedMatch = row.matches.find((match) => match.id === selectedMatchId) ?? firstMatch;
  const matchTeamIds = teamIdsForSheetMatch(selectedMatch, row);
  const playerOptions = selectedTeamId ? playersByTeam.get(selectedTeamId) ?? [] : [];
  const requiresPlayer = selectedEventKind !== "note";
  const recentEvents = [...row.rowMatchEvents]
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
    .slice(0, 5);

  function selectMatch(matchId: string) {
    const nextMatch = row.matches.find((match) => match.id === matchId) ?? null;
    const nextTeamId = teamIdsForSheetMatch(nextMatch, row)[0] ?? "";
    setSelectedMatchId(matchId);
    setSelectedTeamId(nextTeamId);
    setSelectedPlayerId(playersByTeam.get(nextTeamId)?.[0]?.id ?? "");
  }

  function selectTeam(teamId: string) {
    setSelectedTeamId(teamId);
    setSelectedPlayerId(playersByTeam.get(teamId)?.[0]?.id ?? "");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMatchId) return;
    await onSubmit({
      matchId: selectedMatchId,
      eventKind: selectedEventKind,
      teamId: selectedTeamId,
      playerId: selectedPlayerId,
      minute: minuteValue === "" ? null : Number(minuteValue),
      notes,
      suspensionMatches: Number(suspensionMatches) || 1
    });
    setMinuteValue("");
    setNotes("");
  }

  return (
    <form className="admin-match-sheet" onSubmit={handleSubmit}>
      <header>
        <div>
          <span>Planilla rapida</span>
          <strong>{row.rowMatchEvents.length} eventos cargados</strong>
        </div>
        <small>{row.activeSuspensions.length ? `${row.activeSuspensions.length} sanciones abiertas` : "Sin sanciones abiertas"}</small>
      </header>

      <div className="admin-match-sheet__grid">
        <label>
          <span>Partido</span>
          <select disabled={!row.matches.length || busy} onChange={(event) => selectMatch(event.target.value)} value={selectedMatchId}>
            {row.matches.length ? row.matches.map((match) => (
              <option key={match.id} value={match.id}>{matchLabel(match, teamMap)}</option>
            )) : <option value="">Sin fixture</option>}
          </select>
        </label>
        <label>
          <span>Evento</span>
          <select disabled={busy} onChange={(event) => setSelectedEventKind(event.target.value as MatchEventKind)} value={selectedEventKind}>
            {(Object.entries(matchEventCopy) as Array<[MatchEventKind, string]>).map(([kind, label]) => (
              <option key={kind} value={kind}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Equipo</span>
          <select disabled={!matchTeamIds.length || busy} onChange={(event) => selectTeam(event.target.value)} value={selectedTeamId}>
            {matchTeamIds.length ? matchTeamIds.map((teamId) => {
              const team = teamMap.get(teamId);
              return <option key={teamId} value={teamId}>{team?.name ?? "Equipo"}</option>;
            }) : <option value="">Sin equipos</option>}
          </select>
        </label>
        <label>
          <span>Jugador</span>
          <select disabled={!playerOptions.length || busy} onChange={(event) => setSelectedPlayerId(event.target.value)} value={selectedPlayerId}>
            {playerOptions.length ? playerOptions.map((player) => (
              <option key={player.id} value={player.id}>{playerLabel(player)}</option>
            )) : <option value="">Sin plantel</option>}
          </select>
        </label>
        <label>
          <span>Min.</span>
          <input disabled={busy} max={180} min={0} onChange={(event) => setMinuteValue(event.target.value)} type="number" value={minuteValue} />
        </label>
        <label>
          <span>Fechas roja</span>
          <input disabled={busy || selectedEventKind !== "red_card"} max={12} min={1} onChange={(event) => setSuspensionMatches(event.target.value)} type="number" value={suspensionMatches} />
        </label>
        <label className="admin-match-sheet__wide">
          <span>Nota</span>
          <input disabled={busy} maxLength={180} onChange={(event) => setNotes(event.target.value)} placeholder="Detalle breve del acta" type="text" value={notes} />
        </label>
      </div>

      <div className="admin-match-sheet__actions">
        <button disabled={busy || !selectedMatchId || (requiresPlayer && (!selectedTeamId || !selectedPlayerId))} type="submit">
          {busy ? "Guardando..." : "Cargar evento"}
        </button>
        <small>{selectedEventKind === "red_card" ? "La roja crea sancion activa." : selectedEventKind === "yellow_card" ? "Cada 3 amarillas crea sancion." : "Impacta el portal publico."}</small>
      </div>

      {recentEvents.length ? (
        <div className="admin-match-event-log" aria-label="Ultimos eventos del torneo">
          {recentEvents.map((event) => {
            const player = event.player_id ? playerMap.get(event.player_id) : null;
            const team = event.team_id ? teamMap.get(event.team_id) : null;
            return (
              <span className="admin-match-event-chip" data-kind={event.event_kind} key={event.id}>
                <b>{event.minute !== null ? `${event.minute}'` : "--"}</b>
                <strong>{matchEventCopy[event.event_kind]}</strong>
                <small>{player?.display_name || team?.short_name || "Acta"}</small>
              </span>
            );
          })}
        </div>
      ) : null}
    </form>
  );
}

export function AdminTournamentsPanel({
  draws,
  documents,
  entitlements,
  inviteAcceptances,
  inviteLinks,
  matchEvents,
  matches,
  players,
  posts,
  profiles,
  sponsors,
  staff,
  suspensions,
  teams,
  tournamentTeams,
  tournaments,
  venues
}: {
  draws: ArenaTournamentDraw[];
  documents: TournamentDocument[];
  entitlements: AccountEntitlement[];
  inviteAcceptances: AdminInviteAcceptance[];
  inviteLinks: AdminInviteLink[];
  matchEvents: MatchEvent[];
  matches: ArenaMatch[];
  players: ArenaPlayer[];
  posts: TournamentPost[];
  profiles: AdminProfile[];
  sponsors: TournamentSponsor[];
  staff: TournamentStaff[];
  suspensions: PlayerSuspension[];
  teams: ArenaTeam[];
  tournamentTeams: AdminTournamentTeam[];
  tournaments: AdminTournament[];
  venues: AdminTournamentVenue[];
}) {
  const [bucket, setBucket] = useState<TournamentBucket>("all");
  const [query, setQuery] = useState("");
  const [zone, setZone] = useState("all");
  const [sort, setSort] = useState<TournamentSort>("recent");
  const [busyReminderId, setBusyReminderId] = useState("");
  const [busySheetId, setBusySheetId] = useState("");
  const [localMatchEvents, setLocalMatchEvents] = useState(matchEvents);
  const [localSuspensions, setLocalSuspensions] = useState(suspensions);
  const [notice, setNotice] = useState("");

  const profileMap = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles]);
  const venueMap = useMemo(() => new Map(venues.map((venue) => [venue.id, venue])), [venues]);
  const teamMap = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const playerMap = useMemo(() => new Map(players.map((player) => [player.id, player])), [players]);
  const playersByTeam = useMemo(() => {
    return players.reduce<Map<string, ArenaPlayer[]>>((groups, player) => {
      const list = groups.get(player.team_id) ?? [];
      list.push(player);
      list.sort((left, right) => (left.jersey_number ?? 999) - (right.jersey_number ?? 999) || left.display_name.localeCompare(right.display_name));
      groups.set(player.team_id, list);
      return groups;
    }, new Map());
  }, [players]);
  const inviteAcceptanceCountByLink = useMemo(() => {
    return inviteAcceptances.reduce<Map<string, number>>((counts, acceptance) => {
      counts.set(acceptance.invite_link_id, (counts.get(acceptance.invite_link_id) ?? 0) + 1);
      return counts;
    }, new Map());
  }, [inviteAcceptances]);
  const tournamentProIds = useMemo(() => new Set(entitlements
    .filter((entitlement) => entitlement.plan_code === "tournament_pro" && entitlement.target_type === "tournament" && entitlement.target_id && isActiveEntitlement(entitlement))
    .map((entitlement) => entitlement.target_id as string)), [entitlements]);
  const venueProIds = useMemo(() => new Set(entitlements
    .filter((entitlement) => entitlement.plan_code === "featured_venue" && entitlement.target_type === "venue" && entitlement.target_id && isActiveEntitlement(entitlement))
    .map((entitlement) => entitlement.target_id as string)), [entitlements]);

  const tournamentRows = useMemo(() => {
    return tournaments.map((tournament) => {
      const organizer = tournament.organizer_id ? profileMap.get(tournament.organizer_id) ?? null : null;
      const venue = tournament.venue_id ? venueMap.get(tournament.venue_id) ?? null : null;
      const enrollments = tournamentTeams.filter((row) => row.tournament_id === tournament.id);
      const enrolledTeams = enrollments
        .map((enrollment) => enrollment.team_id ? teamMap.get(enrollment.team_id) ?? null : null)
        .filter(Boolean) as ArenaTeam[];
      const tournamentMatches = matches.filter((match) => match.tournament_id === tournament.id);
      const finalMatches = tournamentMatches.filter((match) => match.status === "final");
      const finalMatch = detectFinalMatch(tournamentMatches);
      const officialChampionId = winnerIdFromMatch(finalMatch);
      const preliminaryRanking = computeTournamentRanking(enrolledTeams, tournamentMatches, officialChampionId);
      const rankingLeader = preliminaryRanking.find((rank) => rank.played > 0) ?? null;
      const champion = officialChampionId
        ? teamMap.get(officialChampionId) ?? null
        : tournament.status === "completed"
          ? rankingLeader?.team ?? null
          : null;
      const championSource = officialChampionId ? "Final oficial" : champion && rankingLeader ? "Ranking estimado" : "Sin campeon";
      const ranking = computeTournamentRanking(enrolledTeams, tournamentMatches, champion?.id ?? null);
      const createdDays = daysFrom(tournament.created_at);
      const bucketName = bucketForTournament(tournament, enrolledTeams.length);
      const zoneName = zoneFor(venue, organizer);
      const officialDraw = draws.find((draw) => draw.tournament_id === tournament.id && draw.mode === "official");
      const hasTournamentPro = tournamentProIds.has(tournament.id);
      const commercialOrigin = tournament.commercial_origin ?? (hasTournamentPro ? "paid_tournament_pro" : "legacy");
      const commercialStatus = tournament.commercial_status ?? (hasTournamentPro ? "active" : "unverified");
      const sourceVenueProActive = Boolean(tournament.commercial_source_venue_id && venueProIds.has(tournament.commercial_source_venue_id));
      const includedByVenuePro = commercialOrigin === "venue_pro_included";
      const commercialActive = commercialStatus === "active" && (
        hasTournamentPro ||
        commercialOrigin === "admin_grant" ||
        (includedByVenuePro && sourceVenueProActive)
      );
      const commercialRisk = !commercialActive;
      const commercialLabel = hasTournamentPro
        ? "Pago Torneo PRO activo"
        : includedByVenuePro
          ? sourceVenueProActive
            ? "Incluido por Cancha PRO"
            : "Cancha PRO vencida o sin entitlement"
          : commercialOrigin === "admin_grant" && commercialStatus === "active"
            ? "Activado por admin"
            : commercialStatus === "pending_payment"
              ? "Pago pendiente"
              : "Sin respaldo comercial";
      const tournamentInviteLinks = inviteLinks.filter((invite) => invite.tournament_id === tournament.id);
      const activeInviteLinks = tournamentInviteLinks.filter((invite) => {
        if (invite.revoked_at) return false;
        if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) return false;
        if (invite.max_uses !== null && invite.use_count >= invite.max_uses) return false;
        return true;
      });
      const inviteAcceptanceCount = tournamentInviteLinks.reduce((total, invite) => total + (inviteAcceptanceCountByLink.get(invite.id) ?? 0), 0);
      const inviteAuditLabel = tournamentInviteLinks.length
        ? `${activeInviteLinks.length} links activos / ${inviteAcceptanceCount} aceptaciones`
        : "Sin links tokenizados";
      const rowPosts = posts.filter((post) => post.tournament_id === tournament.id);
      const publishedPosts = rowPosts.filter((post) => post.status === "published");
      const rowDocuments = documents.filter((document) => document.tournament_id === tournament.id);
      const publishedDocuments = rowDocuments.filter((document) => document.status === "published");
      const rowSponsors = sponsors.filter((sponsor) => sponsor.tournament_id === tournament.id);
      const activeSponsors = rowSponsors.filter((sponsor) => sponsor.status === "active");
      const pendingSponsors = rowSponsors.filter((sponsor) => sponsor.status === "pending");
      const rowStaff = staff.filter((person) => person.tournament_id === tournament.id);
      const activeStaff = rowStaff.filter((person) => person.status === "active");
      const staffRoles = new Set(activeStaff.map((person) => person.role));
      const missingStaffRoles = [
        ["referee", "arbitro"],
        ["scorekeeper", "planillero"],
        ["sponsor_manager", "sponsors"]
      ].filter(([role]) => !staffRoles.has(role as TournamentStaff["role"])).map(([, label]) => label);
      const rowMatchEvents = localMatchEvents.filter((event) => event.tournament_id === tournament.id);
      const rowSuspensions = localSuspensions.filter((suspension) => suspension.tournament_id === tournament.id);
      const activeSuspensions = rowSuspensions.filter((suspension) => suspension.status === "active" || suspension.status === "pending");
      const publicVisibility = tournament.public_visibility ?? "public";
      const structureLabel = [
        tournament.edition_label || "Sin edicion",
        tournament.category_label || "Sin categoria",
        tournament.division_label || "Sin division"
      ].join(" / ");
      const portalReady = commercialActive && publicVisibility !== "private" && (
        tournamentMatches.length > 0 ||
        publishedPosts.length > 0 ||
        publishedDocuments.length > 0 ||
        activeSponsors.length > 0
      );
      const operationalScore = [
        commercialActive,
        publicVisibility !== "private",
        Boolean(tournament.edition_label && tournament.category_label && tournament.division_label),
        enrolledTeams.length > 0,
        tournamentMatches.length > 0,
        publishedPosts.length > 0,
        publishedDocuments.length > 0,
        activeSponsors.length > 0,
        rowMatchEvents.length > 0,
        missingStaffRoles.length === 0
      ].filter(Boolean).length;
      const sponsorRevenue = rowSponsors.reduce((total, sponsor) => total + (sponsor.paid_amount ?? 0), 0);

      return {
        tournament,
        registerNumber: tournamentRegisterNumber(tournament),
        organizer,
        venue,
        zoneName,
        enrollments,
        enrolledTeams,
        matches: tournamentMatches,
        finalMatches,
        ranking,
        champion,
        championSource,
        bucket: bucketName,
        ageDays: createdDays,
        hasTournamentPro,
        includedByVenuePro,
        sourceVenueProActive,
        commercialOrigin,
        commercialStatus,
        commercialActive,
        commercialRisk,
        commercialLabel,
        activeInviteLinks,
        inviteAcceptanceCount,
        inviteAuditLabel,
        tournamentInviteLinks,
        officialDraw,
        rowPosts,
        publishedPosts,
        rowDocuments,
        publishedDocuments,
        rowSponsors,
        activeSponsors,
        pendingSponsors,
        rowStaff,
        activeStaff,
        missingStaffRoles,
        rowMatchEvents,
        rowSuspensions,
        activeSuspensions,
        publicVisibility,
        structureLabel,
        portalReady,
        operationalScore,
        sponsorRevenue
      };
    });
  }, [documents, draws, inviteAcceptanceCountByLink, inviteLinks, localMatchEvents, localSuspensions, matches, posts, profileMap, sponsors, staff, teamMap, tournamentProIds, tournamentTeams, tournaments, venueMap, venueProIds]);

  const zones = useMemo(() => {
    return Array.from(new Set(tournamentRows.map((row) => row.zoneName))).sort((a, b) => a.localeCompare(b));
  }, [tournamentRows]);

  const counts = useMemo<Record<TournamentBucket, number>>(() => ({
    all: tournamentRows.length,
    pending: tournamentRows.filter((row) => row.bucket === "pending").length,
    active: tournamentRows.filter((row) => row.bucket === "active").length,
    completed: tournamentRows.filter((row) => row.bucket === "completed").length,
    archived: tournamentRows.filter((row) => row.bucket === "archived").length,
    stale: tournamentRows.filter((row) => row.bucket === "stale").length
  }), [tournamentRows]);
  const commercialCounts = useMemo(() => ({
    paid: tournamentRows.filter((row) => row.hasTournamentPro).length,
    includedVenue: tournamentRows.filter((row) => row.includedByVenuePro && row.sourceVenueProActive).length,
    risk: tournamentRows.filter((row) => row.commercialRisk).length
  }), [tournamentRows]);
  const inviteCounts = useMemo(() => ({
    activeLinks: tournamentRows.reduce((total, row) => total + row.activeInviteLinks.length, 0),
    acceptances: tournamentRows.reduce((total, row) => total + row.inviteAcceptanceCount, 0)
  }), [tournamentRows]);
  const productCounts = useMemo(() => ({
    portalReady: tournamentRows.filter((row) => row.portalReady).length,
    activeSponsors: tournamentRows.reduce((total, row) => total + row.activeSponsors.length, 0),
    openSuspensions: tournamentRows.reduce((total, row) => total + row.activeSuspensions.length, 0),
    staffGaps: tournamentRows.filter((row) => row.missingStaffRoles.length > 0).length
  }), [tournamentRows]);

  const globalRanking = useMemo(() => {
    const grouped = new Map<string, TeamStats>();
    tournamentRows.forEach((row) => {
      row.ranking.forEach((rank) => {
        const current = grouped.get(rank.team.id);
        if (!current) {
          grouped.set(rank.team.id, { ...rank });
          return;
        }
        current.played += rank.played;
        current.won += rank.won;
        current.drawn += rank.drawn;
        current.lost += rank.lost;
        current.gf += rank.gf;
        current.gc += rank.gc;
        current.dg = current.gf - current.gc;
        current.points += rank.points;
        current.championBonus += rank.championBonus;
        current.rating = Math.max(current.rating, rank.rating) + Math.round(rank.rating * 0.22);
      });
    });
    return [...grouped.values()]
      .sort((left, right) => right.rating - left.rating || right.points - left.points || right.dg - left.dg)
      .slice(0, 8);
  }, [tournamentRows]);

  const visibleRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const filtered = tournamentRows.filter((row) => {
      if (bucket !== "all" && row.bucket !== bucket) return false;
      if (zone !== "all" && row.zoneName !== zone) return false;
      if (!normalized) return true;
      const haystack = [
        row.tournament.name,
        row.tournament.slug,
        row.registerNumber,
        row.tournament.status,
        row.tournament.field_mode,
        row.zoneName,
        row.commercialLabel,
        row.commercialOrigin,
        row.commercialStatus,
        row.inviteAuditLabel,
        row.structureLabel,
        row.publicVisibility,
        ...row.rowSponsors.map((sponsor) => sponsor.sponsor_name),
        row.organizer?.display_name,
        row.venue?.name,
        row.champion?.name,
        ...row.enrolledTeams.map((team) => team.name)
      ].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(normalized);
    });

    return filtered.sort((left, right) => {
      if (sort === "oldest") return new Date(left.tournament.created_at).getTime() - new Date(right.tournament.created_at).getTime();
      if (sort === "active_time") return right.ageDays - left.ageDays;
      if (sort === "teams") return right.enrolledTeams.length - left.enrolledTeams.length || right.matches.length - left.matches.length;
      if (sort === "zone") return left.zoneName.localeCompare(right.zoneName) || left.tournament.name.localeCompare(right.tournament.name);
      if (sort === "name") return left.tournament.name.localeCompare(right.tournament.name);
      return new Date(right.tournament.created_at).getTime() - new Date(left.tournament.created_at).getTime();
    });
  }, [bucket, query, sort, tournamentRows, zone]);
  const tournamentPager = useAdminPager(visibleRows, 8);

  async function sendTournamentReminder(tournamentId: string) {
    setNotice("");
    setBusyReminderId(tournamentId);
    try {
      const response = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "tournament_reminder", tournamentId })
      });
      const result = (await response.json()) as { sent?: number; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo enviar el recordatorio.");
      setNotice(`Recordatorio enviado a ${result.sent ?? 0} integrante${(result.sent ?? 0) === 1 ? "" : "s"} del torneo.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo enviar el recordatorio.");
    } finally {
      setBusyReminderId("");
    }
  }

  async function submitMatchSheet(payload: MatchSheetPayload) {
    setNotice("");
    setBusySheetId(payload.matchId);
    try {
      const response = await fetch("/api/admin/tournament-match-sheet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = (await response.json()) as { event?: MatchEvent; suspension?: PlayerSuspension | null; error?: string };
      if (!response.ok || !result.event) throw new Error(result.error || "No se pudo cargar el evento del acta.");
      setLocalMatchEvents((current) => [...current.filter((event) => event.id !== result.event?.id), result.event as MatchEvent]);
      if (result.suspension) {
        setLocalSuspensions((current) => [...current.filter((suspension) => suspension.id !== result.suspension?.id), result.suspension as PlayerSuspension]);
      }
      setNotice(result.suspension ? "Evento cargado y sancion creada automaticamente." : "Evento cargado en la planilla del torneo.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo cargar el evento del acta.");
    } finally {
      setBusySheetId("");
    }
  }

  return (
    <main className="admin-shell admin-tournaments-shell">
      <a className="admin-floating-app-link" href="/app">Ver app</a>
      <header className="admin-topbar admin-topbar--ops">
        <a className="admin-brand-link" href="/admin">
          <span className="admin-brand-mark">FA</span>
          <span>
            Fulbito Arena
            <small>Torneos</small>
          </span>
        </a>
        <div className="admin-topbar-actions">
          <span>Admin activo</span>
          <a href="/admin">Panel completo</a>
          <a href="/admin/precios">Precios</a>
          <a href="/admin/publicidad">Publicidad</a>
          <a href="/admin/canchas">Canchas</a>
          <a href="/app">Ver app</a>
        </div>
      </header>

      <section className="admin-hero admin-hero--ops admin-tournaments-hero">
        <span>Control de competencias</span>
        <h1>Torneos, campeones y ranking</h1>
        <p>Controla copas, inscripciones, fixture, ranking y respaldo comercial.</p>
        <div className="admin-hero-actions">
          <a href="#torneos">Ver torneos</a>
          <a href="#ranking">Ranking deportivo</a>
          <a href="/admin/precios">Precios y renovacion</a>
          <a href="/admin">Pagos y resultados</a>
        </div>
      </section>

      <section className="admin-tournament-scoreboard" aria-label="Resumen de torneos">
        <article><Clock3 size={18} /><strong>{counts.pending}</strong><span>Pendientes</span></article>
        <article className={counts.active ? "is-live" : ""}><ShieldCheck size={18} /><strong>{counts.active}</strong><span>Activos</span></article>
        <article><Crown size={18} /><strong>{counts.completed}</strong><span>Finalizados</span></article>
        <article className={counts.stale ? "is-hot" : ""}><CalendarDays size={18} /><strong>{counts.stale}</strong><span>Sin avanzar +10 dias</span></article>
        <article><Users size={18} /><strong>{tournamentRows.reduce((total, row) => total + row.enrolledTeams.length, 0)}</strong><span>Inscripciones</span></article>
        <article><Trophy size={18} /><strong>{commercialCounts.paid}</strong><span>Pago Torneo PRO</span></article>
        <article><MapPin size={18} /><strong>{commercialCounts.includedVenue}</strong><span>Incluidos Cancha PRO</span></article>
        <article className={commercialCounts.risk ? "is-hot" : ""}><ShieldCheck size={18} /><strong>{commercialCounts.risk}</strong><span>Sin respaldo comercial</span></article>
        <article><Users size={18} /><strong>{inviteCounts.activeLinks}</strong><span>Links activos</span></article>
        <article><CheckCircle2 size={18} /><strong>{inviteCounts.acceptances}</strong><span>Aceptaciones token</span></article>
        <article className={productCounts.portalReady ? "is-live" : ""}><Newspaper size={18} /><strong>{productCounts.portalReady}</strong><span>Portales listos</span></article>
        <article><Megaphone size={18} /><strong>{productCounts.activeSponsors}</strong><span>Sponsors activos</span></article>
        <article className={productCounts.openSuspensions ? "is-hot" : ""}><Ban size={18} /><strong>{productCounts.openSuspensions}</strong><span>Sanciones abiertas</span></article>
        <article className={productCounts.staffGaps ? "is-hot" : ""}><UserCog size={18} /><strong>{productCounts.staffGaps}</strong><span>Sin staff minimo</span></article>
      </section>

      <section className="admin-tournament-controls" id="torneos">
        <div className="admin-tournament-tabs" aria-label="Estados de torneos">
          {[
            ["all", "Todos"],
            ["pending", "Pendientes"],
            ["active", "Activos"],
            ["completed", "Finalizados"],
            ["stale", "Atascados"],
            ["archived", "Archivados"]
          ].map(([value, label]) => (
            <button className={bucket === value ? "is-active" : ""} key={value} onClick={() => setBucket(value as TournamentBucket)} type="button">
              <span>{label}</span>
              <strong>{counts[value as TournamentBucket]}</strong>
            </button>
          ))}
        </div>

        <div className="admin-tournament-filters">
          <label>
            <Search size={16} />
            <input onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, registro, zona, usuario o equipo" type="search" value={query} />
          </label>
          <label>
            <MapPin size={16} />
            <select onChange={(event) => setZone(event.target.value)} value={zone}>
              <option value="all">Todas las zonas</option>
              {zones.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <Filter size={16} />
            <select onChange={(event) => setSort(event.target.value as TournamentSort)} value={sort}>
              <option value="recent">Mas recientes</option>
              <option value="oldest">Mas antiguos</option>
              <option value="active_time">Mas tiempo activos</option>
              <option value="teams">Mas equipos</option>
              <option value="zone">Por zona</option>
              <option value="name">Por nombre</option>
            </select>
          </label>
        </div>
      </section>

      {notice ? <p className="admin-notice">{notice}</p> : null}

      <AdminListControls
        count={visibleRows.length}
        label="torneos"
        onQueryChange={setQuery}
        page={tournamentPager.page}
        query={query}
        setPage={tournamentPager.setPage}
        showSearch={false}
        totalPages={tournamentPager.totalPages}
      />

      <section className="admin-tournament-grid">
        {tournamentPager.pageItems.length ? tournamentPager.pageItems.map((row) => {
          const status = statusCopy[row.tournament.status] ?? { label: row.tournament.status, tone: "pending" };
          const quota = row.tournament.max_teams ? `${row.enrolledTeams.length}/${row.tournament.max_teams}` : String(row.enrolledTeams.length);
          const topRanking = row.ranking.slice(0, 4);
          return (
            <article className={`admin-tournament-card admin-tournament-card--${status.tone}`} key={row.tournament.id}>
              <header>
                {row.tournament.hero_url ? (
                  <img className="admin-tournament-card__cover" alt="" src={row.tournament.hero_url} />
                ) : (
                  <span className="admin-tournament-card__cover admin-tournament-card__cover--empty">OG</span>
                )}
                <div>
                  <span>{row.registerNumber}</span>
                  <h2>{row.tournament.name}</h2>
                  <small>{formatCopy[row.tournament.format]} / {fieldCopy[row.tournament.field_mode]} / {row.zoneName}</small>
                </div>
                <b>{status.label}</b>
              </header>

              <div className="admin-tournament-card__meta">
                <span>Creado <strong>{formatDate(row.tournament.created_at)}</strong></span>
                <span>Edad <strong>{ageLabel(row.ageDays)}</strong></span>
                <span>Equipos <strong>{quota}</strong></span>
                <span>Partidos <strong>{row.finalMatches.length}/{row.matches.length}</strong></span>
                <span>Organizador <strong>{row.organizer?.display_name ?? "Sin perfil"}</strong></span>
                <span>Sede <strong>{row.venue?.name ?? "Sin sede fija"}</strong></span>
              </div>

              <div className="admin-tournament-card__status">
                <span className={row.commercialActive ? "is-pro" : row.commercialRisk ? "is-alert" : ""}>{row.commercialLabel}</span>
                <span>{row.officialDraw ? "Sorteo oficial guardado" : "Sin sorteo oficial"}</span>
                <span>{row.tournament.starts_on ? `Inicio ${formatDate(row.tournament.starts_on)}` : "Sin fecha de inicio"}</span>
                <span>{row.inviteAuditLabel}</span>
                <span>{row.tournament.hero_url ? "Preview WhatsApp con imagen propia" : "Preview WhatsApp con fallback"}</span>
                {row.tournament.commercial_note ? <span>{row.tournament.commercial_note}</span> : null}
              </div>

              <section className="admin-tournament-ops">
                <article className={row.portalReady ? "is-ready" : "is-missing"}>
                  <Newspaper size={17} />
                  <div>
                    <span>Portal publico</span>
                    <strong>{row.portalReady ? "Listo" : "Incompleto"} / {row.operationalScore}/10</strong>
                    <small>{row.structureLabel}</small>
                    <small>{row.publicVisibility === "private" ? "Privado" : <a href={`/t/${row.tournament.slug}`} target="_blank" rel="noreferrer">Abrir /t/{row.tournament.slug}</a>}</small>
                  </div>
                </article>
                <article className={row.activeSponsors.length ? "is-ready" : "is-missing"}>
                  <Megaphone size={17} />
                  <div>
                    <span>Sponsors</span>
                    <strong>{row.activeSponsors.length} activos / {row.pendingSponsors.length} pendientes</strong>
                    <small>{row.sponsorRevenue ? `${formatMoney(row.sponsorRevenue)} cargados` : "Sin monto cargado"}</small>
                    <small>{row.activeSponsors[0]?.sponsor_name ?? "Sin sponsor activo"}</small>
                  </div>
                </article>
                <article className={row.rowMatchEvents.length || row.activeSuspensions.length ? "is-ready" : "is-missing"}>
                  <ClipboardList size={17} />
                  <div>
                    <span>Acta y sanciones</span>
                    <strong>{row.rowMatchEvents.length} eventos / {row.activeSuspensions.length} sanciones</strong>
                    <small>{row.rowMatchEvents.length ? "Planilla operativa iniciada" : "Sin eventos de acta"}</small>
                    <small>{row.activeSuspensions.length ? "Revisar sanciones abiertas" : "Sin sanciones abiertas"}</small>
                  </div>
                </article>
                <article className={row.missingStaffRoles.length ? "is-missing" : "is-ready"}>
                  <UserCog size={17} />
                  <div>
                    <span>Staff multiusuario</span>
                    <strong>{row.activeStaff.length} activos</strong>
                    <small>{row.missingStaffRoles.length ? `Falta ${row.missingStaffRoles.join(", ")}` : "Roles minimos cubiertos"}</small>
                    <small>{row.publishedPosts.length} comunicados / {row.publishedDocuments.length} documentos</small>
                  </div>
                </article>
              </section>

              <MatchSheetQuickForm
                busy={Boolean(busySheetId && row.matches.some((match) => match.id === busySheetId))}
                onSubmit={submitMatchSheet}
                playerMap={playerMap}
                playersByTeam={playersByTeam}
                row={row}
                teamMap={teamMap}
              />

              <div className="admin-tournament-actions">
                <button disabled={busyReminderId === row.tournament.id || row.enrolledTeams.length === 0} onClick={() => sendTournamentReminder(row.tournament.id)} type="button">
                  {busyReminderId === row.tournament.id ? "Enviando..." : "Enviar recordatorio"}
                </button>
                <small>{row.enrolledTeams.length ? "Notifica organizador, equipos y jugadores." : "Sin equipos para notificar."}</small>
              </div>

              <section className="admin-tournament-champion">
                <div>
                  <Medal size={18} />
                  <span>{row.championSource}</span>
                </div>
                {row.champion ? (
                  <div className="admin-tournament-champion__team">
                    {teamBadge(row.champion)}
                    <strong>{row.champion.name}</strong>
                  </div>
                ) : (
                  <p>Todavia no hay campeon. Se completa cuando exista una final aprobada o el torneo quede cerrado.</p>
                )}
              </section>

              <section className="admin-tournament-ranking">
                <header>
                  <span>Ranking del torneo</span>
                  <small>Puntos + goles + DG + bonus campeon</small>
                </header>
                {topRanking.length ? topRanking.map((rank, index) => (
                  <div className="admin-tournament-rank-row" key={rank.team.id}>
                    <span>{index + 1}</span>
                    {teamBadge(rank.team, true)}
                    <strong>{rank.team.name}</strong>
                    <small>{rank.points} pts / DG {rank.dg}</small>
                    <b>{rank.rating}</b>
                  </div>
                )) : (
                  <p className="admin-tournament-empty-line">Sin equipos inscritos todavia.</p>
                )}
              </section>
            </article>
          );
        }) : (
          <article className="admin-empty">
            <Trophy size={24} />
            <strong>No hay torneos con este filtro.</strong>
            <span>Cambia estado, zona o busqueda para revisar otra bandeja.</span>
          </article>
        )}
      </section>

      <section className="admin-global-ranking" id="ranking">
        <header>
          <span>Ranking acumulado</span>
          <h2>Equipos con mejor desempeno</h2>
          <p>Este ranking operativo suma rendimiento en torneos cargados. Sirve como base para futuras divisiones regionales, provinciales y Fulbito Cup.</p>
        </header>
        <div>
          {globalRanking.length ? globalRanking.map((rank, index) => (
            <article key={rank.team.id}>
              <span>{index + 1}</span>
              {teamBadge(rank.team)}
              <div>
                <strong>{rank.team.name}</strong>
                <small>{rank.played} PJ / {rank.won} G / DG {rank.dg} / {rank.championBonus ? "campeon" : "sin titulo"}</small>
              </div>
              <b>{rank.rating}</b>
            </article>
          )) : (
            <article className="admin-empty">
              <Users size={22} />
              <strong>Sin ranking todavia.</strong>
              <span>Cuando haya equipos y resultados finales, Fulbito arma el ranking.</span>
            </article>
          )}
        </div>
      </section>
    </main>
  );
}
