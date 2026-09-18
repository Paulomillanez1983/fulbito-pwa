"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ClipboardList, ShieldCheck, UserPlus } from "lucide-react";
import type { ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, MatchEvent, MatchEventKind, PlayerSuspension, TournamentStaff, TournamentStaffRole } from "@/lib/types";

const eventCopy: Record<MatchEventKind, string> = {
  goal: "Gol",
  assist: "Asistencia",
  yellow_card: "Amarilla",
  red_card: "Roja",
  mvp: "MVP",
  injury: "Lesion",
  note: "Nota"
};

const staffRoleCopy: Record<"admin" | "referee" | "scorekeeper", string> = {
  admin: "Operador del torneo",
  referee: "Arbitro",
  scorekeeper: "Planillero"
};

type MatchSheetPayload = {
  eventKind: MatchEventKind;
  matchId: string;
  minute: number | null;
  notes: string;
  playerId: string;
  suspensionMatches: number;
  teamId: string;
};

function playerLabel(player: ArenaPlayer) {
  const shirt = player.jersey_number !== null && player.jersey_number !== undefined ? `#${player.jersey_number} ` : "";
  return `${shirt}${player.display_name || player.alias || "Jugador"}`;
}

function matchLabel(match: ArenaMatch, teamMap: Map<string, ArenaTeam>) {
  const home = match.home_team_id ? teamMap.get(match.home_team_id) : null;
  const away = match.away_team_id ? teamMap.get(match.away_team_id) : null;
  return `${match.round_name || "Fecha"} ${match.match_order ? `#${match.match_order}` : ""} / ${home?.short_name || home?.name || "Local"} vs ${away?.short_name || away?.name || "Visitante"}`;
}

function teamIdsForMatch(match: ArenaMatch | null, teams: ArenaTeam[]) {
  const ids = match ? [match.home_team_id, match.away_team_id] : teams.map((team) => team.id);
  return Array.from(new Set(ids.filter(Boolean) as string[]));
}

export function TournamentOperationsPanel({
  canManageStaff,
  initialMatchEvents,
  initialStaff,
  initialSuspensions,
  matches,
  players,
  teams,
  tournament
}: {
  canManageStaff: boolean;
  initialMatchEvents: MatchEvent[];
  initialStaff: TournamentStaff[];
  initialSuspensions: PlayerSuspension[];
  matches: ArenaMatch[];
  players: ArenaPlayer[];
  teams: ArenaTeam[];
  tournament: ArenaTournament;
}) {
  const [matchEvents, setMatchEvents] = useState(initialMatchEvents);
  const [suspensions, setSuspensions] = useState(initialSuspensions);
  const [staff, setStaff] = useState(initialStaff);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [staffBusy, setStaffBusy] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"scorekeeper" | "referee" | "admin">("scorekeeper");
  const firstMatch = matches[0] ?? null;
  const initialTeamId = teamIdsForMatch(firstMatch, teams)[0] ?? "";
  const [selectedMatchId, setSelectedMatchId] = useState(firstMatch?.id ?? "");
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId);
  const [selectedPlayerId, setSelectedPlayerId] = useState(players.find((player) => player.team_id === initialTeamId)?.id ?? "");
  const [selectedEventKind, setSelectedEventKind] = useState<MatchEventKind>("goal");
  const [minuteValue, setMinuteValue] = useState("");
  const [notes, setNotes] = useState("");
  const [suspensionMatches, setSuspensionMatches] = useState("1");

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
  const selectedMatch = matches.find((match) => match.id === selectedMatchId) ?? firstMatch;
  const matchTeamIds = teamIdsForMatch(selectedMatch, teams);
  const playerOptions = selectedTeamId ? playersByTeam.get(selectedTeamId) ?? [] : [];
  const recentEvents = [...matchEvents]
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
    .slice(0, 8);
  const activeSuspensions = suspensions.filter((suspension) => suspension.status === "active" || suspension.status === "pending");
  const requiresPlayer = selectedEventKind !== "note";

  function selectMatch(matchId: string) {
    const nextMatch = matches.find((match) => match.id === matchId) ?? null;
    const nextTeamId = teamIdsForMatch(nextMatch, teams)[0] ?? "";
    setSelectedMatchId(matchId);
    setSelectedTeamId(nextTeamId);
    setSelectedPlayerId(playersByTeam.get(nextTeamId)?.[0]?.id ?? "");
  }

  function selectTeam(teamId: string) {
    setSelectedTeamId(teamId);
    setSelectedPlayerId(playersByTeam.get(teamId)?.[0]?.id ?? "");
  }

  async function submitMatchSheet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setBusy(true);
    const payload: MatchSheetPayload = {
      eventKind: selectedEventKind,
      matchId: selectedMatchId,
      minute: minuteValue === "" ? null : Number(minuteValue),
      notes,
      playerId: selectedPlayerId,
      suspensionMatches: Number(suspensionMatches) || 1,
      teamId: selectedTeamId
    };

    try {
      const response = await fetch(`/api/tournaments/${tournament.id}/match-sheet`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = (await response.json()) as { event?: MatchEvent; suspension?: PlayerSuspension | null; error?: string };
      if (!response.ok || !result.event) throw new Error(result.error || "No se pudo cargar el acta.");
      setMatchEvents((current) => [...current.filter((item) => item.id !== result.event?.id), result.event as MatchEvent]);
      if (result.suspension) {
        setSuspensions((current) => [...current.filter((item) => item.id !== result.suspension?.id), result.suspension as PlayerSuspension]);
      }
      setMinuteValue("");
      setNotes("");
      setNotice(result.suspension ? "Evento guardado y sancion creada." : "Evento guardado en el acta.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo cargar el acta.");
    } finally {
      setBusy(false);
    }
  }

  async function inviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setStaffBusy(true);
    try {
      const response = await fetch(`/api/tournaments/${tournament.id}/staff`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole })
      });
      const result = (await response.json()) as { staff?: TournamentStaff; error?: string };
      if (!response.ok || !result.staff) throw new Error(result.error || "No se pudo invitar al operador.");
      setStaff((current) => [...current.filter((item) => item.id !== result.staff?.id), result.staff as TournamentStaff]);
      setInviteEmail("");
      setNotice("Acceso operativo creado. Cuando esa persona entre con Google, queda activo para este torneo.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo invitar al operador.");
    } finally {
      setStaffBusy(false);
    }
  }

  return (
    <main className="operator-page">
      <section className="operator-hero">
        <div>
          <span>Panel operativo</span>
          <h1>{tournament.name}</h1>
          <p>Gestiona actas, goles, tarjetas, sanciones y operadores sin acceder al panel administrativo global.</p>
          <div className="operator-hero__actions">
            <a href={`/t/${tournament.slug}`}>Portal publico</a>
            <a href="/">Volver a Fulbito</a>
          </div>
        </div>
        <aside>
          <ShieldCheck size={20} />
          <strong>Acceso limitado</strong>
          <small>Solo este torneo. Sin precios, pagos, usuarios globales ni admin interno.</small>
        </aside>
      </section>

      <section className="operator-scoreboard">
        <article><ClipboardList size={17} /><strong>{matches.length}</strong><span>Partidos</span></article>
        <article><strong>{matchEvents.length}</strong><span>Eventos de acta</span></article>
        <article className={activeSuspensions.length ? "is-alert" : ""}><strong>{activeSuspensions.length}</strong><span>Sanciones abiertas</span></article>
        <article><strong>{staff.filter((person) => person.status === "active").length}</strong><span>Operadores activos</span></article>
      </section>

      {notice ? <p className="operator-notice">{notice}</p> : null}

      <section className="operator-grid">
        <form className="operator-card operator-sheet" onSubmit={submitMatchSheet}>
          <header>
            <span>Acta del partido</span>
            <h2>Cargar evento</h2>
          </header>
          <div className="operator-form-grid">
            <label className="operator-field-wide">
              <span>Partido</span>
              <select disabled={!matches.length || busy} onChange={(event) => selectMatch(event.target.value)} value={selectedMatchId}>
                {matches.length ? matches.map((match) => (
                  <option key={match.id} value={match.id}>{matchLabel(match, teamMap)}</option>
                )) : <option value="">Sin fixture</option>}
              </select>
            </label>
            <label>
              <span>Evento</span>
              <select disabled={busy} onChange={(event) => setSelectedEventKind(event.target.value as MatchEventKind)} value={selectedEventKind}>
                {(Object.entries(eventCopy) as Array<[MatchEventKind, string]>).map(([kind, label]) => (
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
              <span>Minuto</span>
              <input disabled={busy} max={180} min={0} onChange={(event) => setMinuteValue(event.target.value)} type="number" value={minuteValue} />
            </label>
            <label>
              <span>Fechas roja</span>
              <input disabled={busy || selectedEventKind !== "red_card"} max={12} min={1} onChange={(event) => setSuspensionMatches(event.target.value)} type="number" value={suspensionMatches} />
            </label>
            <label className="operator-field-wide">
              <span>Nota</span>
              <input disabled={busy} maxLength={180} onChange={(event) => setNotes(event.target.value)} placeholder="Detalle breve del acta" type="text" value={notes} />
            </label>
          </div>
          <button disabled={busy || !selectedMatchId || (requiresPlayer && (!selectedTeamId || !selectedPlayerId))} type="submit">
            {busy ? "Guardando..." : "Guardar evento"}
          </button>
        </form>

        <section className="operator-card">
          <header>
            <span>Ultimos eventos</span>
            <h2>Acta viva</h2>
          </header>
          <div className="operator-event-list">
            {recentEvents.length ? recentEvents.map((event) => {
              const player = event.player_id ? playerMap.get(event.player_id) : null;
              const team = event.team_id ? teamMap.get(event.team_id) : null;
              return (
                <article data-kind={event.event_kind} key={event.id}>
                  <b>{event.minute !== null ? `${event.minute}'` : "--"}</b>
                  <strong>{eventCopy[event.event_kind]}</strong>
                  <span>{player?.display_name || team?.name || event.notes || "Acta"}</span>
                </article>
              );
            }) : <p className="operator-empty">Todavia no hay eventos cargados.</p>}
          </div>
        </section>

        <section className="operator-card">
          <header>
            <span>Disciplina</span>
            <h2>Sanciones</h2>
          </header>
          <div className="operator-sanction-list">
            {activeSuspensions.length ? activeSuspensions.map((suspension) => {
              const player = suspension.player_id ? playerMap.get(suspension.player_id) : null;
              const team = suspension.team_id ? teamMap.get(suspension.team_id) : null;
              return (
                <article key={suspension.id}>
                  <strong>{player?.display_name ?? "Jugador"}</strong>
                  <span>{team?.name ?? "Equipo"} / {suspension.reason}</span>
                  <small>{Math.max(0, suspension.matches_to_serve - suspension.served_matches)} fechas pendientes</small>
                </article>
              );
            }) : <p className="operator-empty">Sin sanciones abiertas.</p>}
          </div>
        </section>

        {canManageStaff ? (
          <form className="operator-card operator-staff-form" onSubmit={inviteStaff}>
            <header>
              <span>Accesos</span>
              <h2>Invitar operador</h2>
            </header>
            <label>
              <span>Email</span>
              <input disabled={staffBusy} onChange={(event) => setInviteEmail(event.target.value)} placeholder="email@ejemplo.com" type="email" value={inviteEmail} />
            </label>
            <label>
              <span>Rol</span>
              <select disabled={staffBusy} onChange={(event) => setInviteRole(event.target.value as "scorekeeper" | "referee" | "admin")} value={inviteRole}>
                {(Object.entries(staffRoleCopy) as Array<["admin" | "referee" | "scorekeeper", string]>).map(([role, label]) => (
                  <option key={role} value={role}>{label}</option>
                ))}
              </select>
            </label>
            <button disabled={staffBusy || !inviteEmail.trim()} type="submit">
              <UserPlus size={16} />
              {staffBusy ? "Invitando..." : "Crear acceso"}
            </button>
            <div className="operator-staff-list">
              {staff.length ? staff.map((person) => (
                <span key={person.id}>
                  <strong>{person.invited_email || person.user_id || "Operador"}</strong>
                  <small>{person.role} / {person.status}</small>
                </span>
              )) : <p className="operator-empty">Sin operadores invitados todavia.</p>}
            </div>
          </form>
        ) : null}
      </section>
    </main>
  );
}
