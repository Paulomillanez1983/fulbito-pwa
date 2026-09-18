import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentTeam, ArenaVenue, MatchEvent, PlayerSuspension, TournamentDocument, TournamentPost, TournamentSponsor } from "@/lib/types";

type TournamentPageProps = {
  params: Promise<{ slug: string }>;
};

type PublicVenue = Pick<ArenaVenue, "id" | "name" | "neighborhood" | "address" | "cover_url" | "logo_url">;

export const dynamic = "force-dynamic";
export const revalidate = 0;

function formatDateTime(value?: string | null) {
  if (!value) return "A confirmar";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "A confirmar";
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires"
  }).format(date);
}

function formatDate(value?: string | null) {
  if (!value) return "A confirmar";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "A confirmar";
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeZone: "America/Argentina/Buenos_Aires"
  }).format(date);
}

function matchScore(match: ArenaMatch) {
  if (match.home_score === null || match.away_score === null) return match.status === "scheduled" ? "vs" : match.status;
  return `${match.home_score} - ${match.away_score}`;
}

const publicEventCopy: Record<MatchEvent["event_kind"], string> = {
  goal: "Gol",
  assist: "Asist.",
  yellow_card: "Amarilla",
  red_card: "Roja",
  mvp: "MVP",
  injury: "Lesion",
  note: "Nota"
};

function buildStandings(teams: ArenaTeam[], matches: ArenaMatch[]) {
  const table = new Map<string, ArenaTeam>();
  teams.forEach((team) => {
    table.set(team.id, {
      ...team,
      drawn: 0,
      goalDiff: 0,
      goalsAgainst: 0,
      goalsFor: 0,
      lost: 0,
      played: 0,
      points: 0,
      won: 0
    });
  });

  matches.forEach((match) => {
    if (match.status !== "final" || match.home_score === null || match.away_score === null) return;
    const home = match.home_team_id ? table.get(match.home_team_id) : null;
    const away = match.away_team_id ? table.get(match.away_team_id) : null;
    if (!home || !away) return;

    home.played = (home.played ?? 0) + 1;
    away.played = (away.played ?? 0) + 1;
    home.goalsFor = (home.goalsFor ?? 0) + match.home_score;
    home.goalsAgainst = (home.goalsAgainst ?? 0) + match.away_score;
    away.goalsFor = (away.goalsFor ?? 0) + match.away_score;
    away.goalsAgainst = (away.goalsAgainst ?? 0) + match.home_score;

    if (match.home_score > match.away_score) {
      home.won = (home.won ?? 0) + 1;
      away.lost = (away.lost ?? 0) + 1;
      home.points = (home.points ?? 0) + 3;
    } else if (match.home_score < match.away_score) {
      away.won = (away.won ?? 0) + 1;
      home.lost = (home.lost ?? 0) + 1;
      away.points = (away.points ?? 0) + 3;
    } else {
      home.drawn = (home.drawn ?? 0) + 1;
      away.drawn = (away.drawn ?? 0) + 1;
      home.points = (home.points ?? 0) + 1;
      away.points = (away.points ?? 0) + 1;
    }

    home.goalDiff = (home.goalsFor ?? 0) - (home.goalsAgainst ?? 0);
    away.goalDiff = (away.goalsFor ?? 0) - (away.goalsAgainst ?? 0);
  });

  return [...table.values()].sort((left, right) => {
    return (right.points ?? 0) - (left.points ?? 0) ||
      (right.goalDiff ?? 0) - (left.goalDiff ?? 0) ||
      (right.goalsFor ?? 0) - (left.goalsFor ?? 0) ||
      left.name.localeCompare(right.name);
  });
}

function buildScorers(events: MatchEvent[], players: ArenaPlayer[], teams: ArenaTeam[]) {
  const playerById = new Map(players.map((player) => [player.id, player]));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const rows = new Map<string, {
    assists: number;
    goals: number;
    mvp: number;
    player: ArenaPlayer;
    red: number;
    team: ArenaTeam | null;
    yellow: number;
  }>();

  events.forEach((event) => {
    if (!event.player_id) return;
    const player = playerById.get(event.player_id);
    if (!player) return;
    const current = rows.get(player.id) ?? {
      assists: 0,
      goals: 0,
      mvp: 0,
      player,
      red: 0,
      team: event.team_id ? teamById.get(event.team_id) ?? null : null,
      yellow: 0
    };
    if (event.event_kind === "goal") current.goals += 1;
    if (event.event_kind === "assist") current.assists += 1;
    if (event.event_kind === "mvp") current.mvp += 1;
    if (event.event_kind === "yellow_card") current.yellow += 1;
    if (event.event_kind === "red_card") current.red += 1;
    rows.set(player.id, current);
  });

  return [...rows.values()]
    .filter((row) => row.goals > 0 || row.assists > 0 || row.mvp > 0)
    .sort((left, right) => right.goals - left.goals || right.assists - left.assists || right.mvp - left.mvp || left.player.display_name.localeCompare(right.player.display_name));
}

function buildFairPlay(events: MatchEvent[], teams: ArenaTeam[]) {
  const rows = new Map(teams.map((team) => [team.id, { red: 0, score: 0, team, yellow: 0 }]));
  events.forEach((event) => {
    if (!event.team_id || (event.event_kind !== "yellow_card" && event.event_kind !== "red_card")) return;
    const row = rows.get(event.team_id);
    if (!row) return;
    if (event.event_kind === "yellow_card") row.yellow += 1;
    if (event.event_kind === "red_card") row.red += 1;
    row.score = row.yellow + row.red * 3;
  });
  return [...rows.values()].sort((left, right) => left.score - right.score || left.red - right.red || left.yellow - right.yellow || left.team.name.localeCompare(right.team.name));
}

export default async function PublicTournamentPage({ params }: TournamentPageProps) {
  const { slug } = await params;
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="public-tournament-page">
        <section className="public-tournament-empty">
          <span>Fulbito Arena</span>
          <h1>El portal no esta configurado</h1>
          <p>Faltan las variables de entorno de Supabase para mostrar torneos publicados.</p>
        </section>
      </main>
    );
  }

  const { data: tournamentData } = await supabase
    .from("tournaments")
    .select("*")
    .eq("slug", slug)
    .eq("commercial_status", "active")
    .in("public_visibility", ["public", "unlisted"])
    .maybeSingle();

  const tournament = tournamentData as ArenaTournament | null;
  if (!tournament) {
    return (
      <main className="public-tournament-page">
        <section className="public-tournament-empty">
          <span>Fulbito Arena</span>
          <h1>Torneo no publicado</h1>
          <p>El torneo no existe, esta privado o todavia no tiene activacion comercial.</p>
          <a href="/">Volver a Fulbito</a>
        </section>
      </main>
    );
  }

  const [
    tournamentTeamsResult,
    matchesResult,
    postsResult,
    documentsResult,
    sponsorsResult,
    suspensionsResult,
    matchEventsResult,
    venueResult
  ] = await Promise.all([
    supabase.from("tournament_teams").select("tournament_id,team_id,group_code,seed,status,created_at").eq("tournament_id", tournament.id),
    supabase.from("matches").select("*").eq("tournament_id", tournament.id).order("scheduled_at", { ascending: true, nullsFirst: false }).order("match_order", { ascending: true }),
    supabase.from("tournament_posts").select("*").eq("tournament_id", tournament.id).eq("status", "published").order("pinned", { ascending: false }).order("published_at", { ascending: false, nullsFirst: false }).limit(12),
    supabase.from("tournament_documents").select("*").eq("tournament_id", tournament.id).eq("status", "published").order("created_at", { ascending: false }).limit(12),
    supabase.from("tournament_sponsors").select("*").eq("tournament_id", tournament.id).eq("status", "active").order("starts_at", { ascending: false, nullsFirst: false }).limit(16),
    supabase.from("player_suspensions").select("*").eq("tournament_id", tournament.id).in("status", ["pending", "active"]).order("created_at", { ascending: false }).limit(40),
    supabase.from("match_events").select("*").eq("tournament_id", tournament.id).order("created_at", { ascending: true }).limit(800),
    tournament.venue_id ? supabase.from("venues").select("id,name,neighborhood,address,cover_url,logo_url").eq("id", tournament.venue_id).maybeSingle() : Promise.resolve({ data: null })
  ]);

  const tournamentTeams = ((tournamentTeamsResult.data ?? []) as ArenaTournamentTeam[]).filter((row) => row.status !== "rejected");
  const teamIds = Array.from(new Set(tournamentTeams.map((row) => row.team_id).filter(Boolean)));
  const [teamsResult, playersResult] = teamIds.length
    ? await Promise.all([
        supabase.from("teams").select("*").in("id", teamIds),
        supabase.from("team_members").select("*").in("team_id", teamIds).order("team_id", { ascending: true }).order("jersey_number", { ascending: true, nullsFirst: false })
      ])
    : [{ data: [] }, { data: [] }];

  const matches = (matchesResult.data ?? []) as ArenaMatch[];
  const teams = (teamsResult.data ?? []) as ArenaTeam[];
  const players = (playersResult.data ?? []) as ArenaPlayer[];
  const posts = (postsResult.data ?? []) as TournamentPost[];
  const documents = (documentsResult.data ?? []) as TournamentDocument[];
  const sponsors = ((sponsorsResult.data ?? []) as TournamentSponsor[]).filter((sponsor) => {
    const now = Date.now();
    const starts = sponsor.starts_at ? new Date(sponsor.starts_at).getTime() : 0;
    const ends = sponsor.ends_at ? new Date(sponsor.ends_at).getTime() : Number.POSITIVE_INFINITY;
    return starts <= now && ends >= now;
  });
  const suspensions = (suspensionsResult.data ?? []) as PlayerSuspension[];
  const matchEvents = (matchEventsResult.data ?? []) as MatchEvent[];
  const venue = venueResult.data as PublicVenue | null;
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const playerById = new Map(players.map((player) => [player.id, player]));
  const playersByTeam = players.reduce<Map<string, ArenaPlayer[]>>((groups, player) => {
    const list = groups.get(player.team_id) ?? [];
    list.push(player);
    groups.set(player.team_id, list);
    return groups;
  }, new Map());
  const standings = buildStandings(teams, matches.filter((match) => match.phase === "groups" || match.phase === "league"));
  const scorerRows = buildScorers(matchEvents, players, teams).slice(0, 12);
  const fairPlayRows = buildFairPlay(matchEvents, teams).slice(0, 10);
  const featuredPost = posts[0] ?? null;
  const heroImage = tournament.hero_url || venue?.cover_url || sponsors.find((sponsor) => sponsor.logo_url)?.logo_url || "";

  return (
    <main className="public-tournament-page">
      <section className="public-tournament-hero" style={heroImage ? { backgroundImage: `linear-gradient(90deg, rgba(6, 10, 14, 0.92), rgba(6, 10, 14, 0.48)), url(${heroImage})` } : undefined}>
        <div className="public-tournament-hero__copy">
          <span>{tournament.edition_label || "Torneo Fulbito"} / {tournament.category_label || "Categoria libre"} / {tournament.division_label || "Division general"}</span>
          <h1>{tournament.name}</h1>
          <p>{tournament.public_summary || "Fixture, tabla, comunicados, sponsors y sanciones oficiales del torneo."}</p>
          <div className="public-tournament-hero__facts">
            <strong>{teams.length} equipos</strong>
            <strong>{matches.length} partidos</strong>
            <strong>{sponsors.length} sponsors</strong>
            <strong>{suspensions.length} sanciones abiertas</strong>
          </div>
        </div>
        <aside className="public-tournament-hero__panel">
          <span>Inicio</span>
          <strong>{formatDate(tournament.starts_on)}</strong>
          <small>{venue?.name ?? "Sede a confirmar"}</small>
          <small>{tournament.contact_name || tournament.contact_phone ? `${tournament.contact_name ?? "Contacto"} ${tournament.contact_phone ?? ""}` : "Organizacion Fulbito"}</small>
          <a className="public-tournament-operate-link" href={`/t/${tournament.slug}/operar`}>Operar torneo</a>
        </aside>
      </section>

      {sponsors.length ? (
        <section className="public-sponsor-strip" aria-label="Sponsors del torneo">
          {sponsors.map((sponsor) => (
            <a href={sponsor.target_url ?? "#"} key={sponsor.id} rel="noreferrer" target={sponsor.target_url ? "_blank" : undefined}>
              {sponsor.logo_url ? <img alt="" src={sponsor.logo_url} /> : null}
              <span>{sponsor.sponsor_name}</span>
              <small>{sponsor.package_code}</small>
            </a>
          ))}
        </section>
      ) : null}

      <section className="public-tournament-grid">
        <article className="public-tournament-section public-tournament-section--fixture">
          <header>
            <span>Fixture</span>
            <h2>Partidos</h2>
          </header>
          <div className="public-match-list">
            {matches.length ? matches.map((match) => {
              const home = match.home_team_id ? teamById.get(match.home_team_id) : null;
              const away = match.away_team_id ? teamById.get(match.away_team_id) : null;
              const events = matchEvents
                .filter((event) => event.match_id === match.id)
                .sort((left, right) => (left.minute ?? 999) - (right.minute ?? 999) || new Date(left.created_at).getTime() - new Date(right.created_at).getTime());
              return (
                <div className="public-match-row" key={match.id}>
                  <small>{match.round_name} / {match.group_code || match.phase}</small>
                  <div>
                    <strong>{home?.short_name || home?.name || "Local"}</strong>
                    <b>{matchScore(match)}</b>
                    <strong>{away?.short_name || away?.name || "Visitante"}</strong>
                  </div>
                  <span>{formatDateTime(match.scheduled_at)}{events.length ? ` / ${events.length} eventos` : ""}</span>
                  {events.length ? (
                    <div className="public-match-events">
                      {events.slice(0, 6).map((event) => {
                        const eventPlayer = event.player_id ? playerById.get(event.player_id) : null;
                        const eventTeam = event.team_id ? teamById.get(event.team_id) : null;
                        return (
                          <span data-kind={event.event_kind} key={event.id}>
                            <b>{event.minute !== null ? `${event.minute}'` : "--"}</b>
                            <strong>{publicEventCopy[event.event_kind]}</strong>
                            <small>{eventPlayer?.display_name || eventTeam?.short_name || "Acta"}</small>
                          </span>
                        );
                      })}
                      {events.length > 6 ? <em>+{events.length - 6}</em> : null}
                    </div>
                  ) : null}
                </div>
              );
            }) : <p className="public-empty-line">El fixture todavia no fue publicado.</p>}
          </div>
        </article>

        <article className="public-tournament-section">
          <header>
            <span>Tabla</span>
            <h2>Posiciones</h2>
          </header>
          <div className="public-table">
            {standings.length ? standings.map((team, index) => (
              <div className="public-table-row" key={team.id}>
                <span>{index + 1}</span>
                <strong>{team.name}</strong>
                <small>{team.played ?? 0} PJ / DG {team.goalDiff ?? 0}</small>
                <b>{team.points ?? 0}</b>
              </div>
            )) : <p className="public-empty-line">La tabla se completa cuando haya equipos y resultados.</p>}
          </div>
        </article>

        <article className="public-tournament-section">
          <header>
            <span>Goleadores</span>
            <h2>Tabla de goleo</h2>
          </header>
          <div className="public-scorer-list">
            {scorerRows.length ? scorerRows.map((row, index) => (
              <div className="public-scorer-row" key={row.player.id}>
                <span>{index + 1}</span>
                <div>
                  <strong>{row.player.display_name}</strong>
                  <small>{row.team?.name ?? "Equipo a confirmar"} / {row.assists} asist. / {row.mvp} MVP</small>
                </div>
                <b>{row.goals}</b>
              </div>
            )) : <p className="public-empty-line">Los goleadores aparecen cuando se carguen goles en el acta.</p>}
          </div>
        </article>

        <article className="public-tournament-section">
          <header>
            <span>Fair play</span>
            <h2>Disciplina por equipo</h2>
          </header>
          <div className="public-fairplay-list">
            {fairPlayRows.length ? fairPlayRows.map((row, index) => (
              <div className="public-fairplay-row" key={row.team.id}>
                <span>{index + 1}</span>
                <strong>{row.team.name}</strong>
                <small>{row.yellow} amarillas / {row.red} rojas</small>
                <b>{row.score}</b>
              </div>
            )) : <p className="public-empty-line">La disciplina se calcula con amarillas y rojas cargadas.</p>}
          </div>
        </article>

        <article className="public-tournament-section">
          <header>
            <span>Comunicados</span>
            <h2>Novedades</h2>
          </header>
          {featuredPost ? (
            <div className="public-post">
              <strong>{featuredPost.title}</strong>
              <p>{featuredPost.body}</p>
              <small>{formatDate(featuredPost.published_at || featuredPost.created_at)}</small>
            </div>
          ) : <p className="public-empty-line">Sin comunicados publicados.</p>}
          {documents.length ? (
            <div className="public-doc-list">
              {documents.map((document) => (
                <a href={document.document_url} key={document.id} rel="noreferrer" target="_blank">
                  <strong>{document.title}</strong>
                  <small>{document.document_type}</small>
                </a>
              ))}
            </div>
          ) : null}
        </article>

        <article className="public-tournament-section">
          <header>
            <span>Disciplina</span>
            <h2>Sanciones</h2>
          </header>
          {suspensions.length ? suspensions.map((suspension) => {
            const team = suspension.team_id ? teamById.get(suspension.team_id) : null;
            const player = suspension.player_id ? playerById.get(suspension.player_id) : null;
            return (
              <div className="public-sanction-row" key={suspension.id}>
                <strong>{player?.display_name || "Jugador a confirmar"}</strong>
                <span>{team?.name || "Equipo a confirmar"}</span>
                <small>{suspension.reason} / {suspension.matches_to_serve - suspension.served_matches} fechas pendientes</small>
              </div>
            );
          }) : <p className="public-empty-line">No hay sanciones abiertas.</p>}
        </article>
      </section>

      <section className="public-team-grid">
        <header>
          <span>Equipos</span>
          <h2>Planteles</h2>
        </header>
        <div>
          {teams.length ? teams.map((team) => {
            const roster = playersByTeam.get(team.id) ?? [];
            return (
              <article key={team.id}>
                {team.badge_url ? <img alt="" src={team.badge_url} /> : <span>{team.short_name.slice(0, 3)}</span>}
                <strong>{team.name}</strong>
                <small>{roster.length} jugadores</small>
              </article>
            );
          }) : <p className="public-empty-line">Los equipos se muestran cuando quedan aprobados.</p>}
        </div>
      </section>
    </main>
  );
}
