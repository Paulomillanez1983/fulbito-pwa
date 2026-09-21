/**
 * La grafica de transmision de Fulbito TV: el "scoreboard" que se superpone al video en OBS.
 *
 * Vive en un solo lugar porque la usan dos lados: la pantalla publica que se pega en OBS
 * (`app/overlay/[id]`) y el endpoint que relee el marcador cada pocos segundos. Los dos tienen que
 * decir lo mismo, y los tiempos (cada cuanto se refresca y cada cuanto entra el bumper de marca)
 * tienen que estar aca para que no se desincronicen.
 *
 * EL ID DE LA DIRECCION ES EL DEL PARTIDO, Y POR QUE:
 * el resultado vive en las columnas del partido (`matches.home_score` / `friendly_matches.home_score`),
 * que es donde lo escriben el marcador en vivo y el cierre del resultado. Con el id del evento de vivo
 * habria un salto de mas (evento -> partido) y la grafica se rompe si el evento todavia no existe, si
 * se creo un evento nuevo para el mismo partido o si se transmite sin evento cargado. Ademas es el
 * mismo id que ya usa el resto de la app para un partido (`LiveScoreControl`, `/obs/[matchId]`), asi
 * que el que transmite copia una sola direccion por partido y no cambia cuando se recrea el vivo.
 *
 * La lectura es publica a proposito: el navegador de OBS no tiene sesion y lo que se muestra (equipos,
 * marcador y torneo) ya es publico por las politicas de lectura del fixture. Aca no se expone nada que
 * no se vea en el fixture de la app.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/** Cada cuanto se vuelve a leer el marcador. OBS no se toca: la grafica se actualiza sola. */
export const overlayPollMs = 12000;

/** El bumper de marca (la pelota oficial con el logo) entra cada 5 minutos. */
export const overlayBumperIntervalMs = 5 * 60 * 1000;

/** Y se queda un segundo largo antes de irse. */
export const overlayBumperDurationMs = 1800;

/**
 * La primera vez entra a los pocos segundos de abrir la grafica. Es para que el que transmite vea que
 * funciona sin esperar cinco minutos mirando la pantalla; despues sigue cada 5 minutos.
 */
export const overlayBumperFirstDelayMs = 10 * 1000;

export type LiveOverlayTeam = {
  name: string;
  shortName: string;
  /** Iniciales para cuando el equipo todavia no subio escudo, igual que en el resto de la app. */
  initials: string;
  /** Escudo del equipo ya resuelto (puede venir vacio: ahi la grafica muestra las iniciales). */
  badgeUrl: string;
  color: string;
  score: number;
};

export type LiveOverlaySnapshot = {
  matchId: string;
  kind: "tournament" | "friendly";
  live: boolean;
  status: string;
  competition: string;
  stage: string;
  home: LiveOverlayTeam;
  away: LiveOverlayTeam;
};

type MatchRow = {
  id: string;
  tournament_id: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  status: string | null;
  home_score: number | null;
  away_score: number | null;
  round_name?: string | null;
  group_code?: string | null;
};

type FriendlyRow = {
  id: string;
  title: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  status: string | null;
  home_score: number | null;
  away_score: number | null;
};

type TeamRow = {
  id: string;
  name: string | null;
  short_name: string | null;
  primary_color: string | null;
  badge_url: string | null;
  badge_icon_url: string | null;
  badge_card_url: string | null;
};

type TournamentRow = {
  name: string | null;
  edition_label: string | null;
};

const teamColors = { home: "#34c9ff", away: "#f1c75b" };

/** Un marcador de TV nunca muestra un numero raro: entero, nunca negativo y nunca vacio. */
export function overlayScore(value: number | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
}

/** El cartel de estado de la grafica, en mayusculas como se ve en la pantalla. */
export function overlayStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "live":
      return "EN VIVO";
    case "result_pending":
      return "EN JUEGO";
    case "final":
      return "FINAL";
    case "cancelled":
      return "SUSPENDIDO";
    case "testing":
      return "PRUEBA";
    case "scheduled":
    case "accepted":
    case "open":
      return "PROXIMO";
    default:
      return "PARTIDO";
  }
}

/** Se esta jugando ahora: el punto rojo se enciende y el fondo del cartel cambia. */
export function overlayIsLive(status: string | null | undefined) {
  return status === "live" || status === "result_pending";
}

/** Cuando arranca la grafica, cuanto dura el bumper y cuanto tarda en volver. */
export function overlayBumperPlan() {
  return {
    firstDelayMs: overlayBumperFirstDelayMs,
    intervalMs: overlayBumperIntervalMs,
    durationMs: overlayBumperDurationMs
  };
}

/**
 * El escudo del equipo para la grafica, con el MISMO criterio que ya usa la app en la pantalla de
 * equipo (`TeamCrest` en `arena-experience.tsx` -> `teamBadgeImage`): primero el icono, despues el
 * escudo y al final la version de carta.
 *
 * Por que ese orden y no el de `teamBadgeCardImage`: en la grafica el escudo va chico al lado del
 * nombre, que es exactamente el lugar donde `TeamCrest` ya usa el icono. El orden de carta se usa en
 * las cartas que se comparten, donde la imagen va grande y con marco. No se inventa un criterio nuevo.
 */
export function overlayTeamBadge(team?: TeamRow | null) {
  return team?.badge_icon_url?.trim() || team?.badge_url?.trim() || team?.badge_card_url?.trim() || "";
}

/**
 * Lo que se muestra en lugar del escudo cuando el equipo todavia no subio uno.
 *
 * Reutiliza las dos formas que ya usa la app: la sigla del equipo (es lo que pone `TeamCrest` en
 * `arena-experience.tsx`: `team.short_name ?? "FC"`) y, si tampoco hay sigla, las iniciales del
 * nombre con la regla de `storeInitials` (primera letra de hasta dos palabras). Nunca devuelve vacio:
 * en la grafica un hueco se lee como algo roto.
 */
export function overlayTeamInitials(name: string, shortName?: string | null) {
  const sigla = String(shortName || "").trim();
  if (sigla) return sigla.slice(0, 4).toUpperCase();
  const clean = String(name || "").trim();
  if (!clean) return "FC";
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function teamSide(team: TeamRow | undefined, fallback: string, fallbackColor: string, score: number | null): LiveOverlayTeam {
  const name = team?.name?.trim() || fallback;
  return {
    name,
    shortName: team?.short_name?.trim() || name.slice(0, 12).toUpperCase(),
    initials: overlayTeamInitials(name, team?.short_name),
    badgeUrl: overlayTeamBadge(team),
    color: team?.primary_color?.trim() || fallbackColor,
    score: overlayScore(score)
  };
}

async function loadTeams(supabase: SupabaseClient, ids: (string | null)[]) {
  const wanted = ids.filter(Boolean) as string[];
  if (!wanted.length) return [] as TeamRow[];
  // Se traen los tres campos del escudo: el mismo juego que usan las pantallas de equipo y las cartas.
  const { data } = await supabase
    .from("teams")
    .select("id,name,short_name,primary_color,badge_url,badge_icon_url,badge_card_url")
    .in("id", wanted);
  return (data ?? []) as TeamRow[];
}

/**
 * El estado que muestra la grafica, leido del partido (torneo) o del amistoso.
 * Devuelve `null` cuando el id no existe: ahi la pantalla avisa en vez de mostrar un marcador falso.
 */
export async function loadLiveOverlaySnapshot(supabase: SupabaseClient, matchId: string): Promise<LiveOverlaySnapshot | null> {
  const id = String(matchId || "").trim();
  if (!id) return null;

  const { data: matchRow } = await supabase
    .from("matches")
    .select("id,tournament_id,home_team_id,away_team_id,status,home_score,away_score,round_name,group_code")
    .eq("id", id)
    .maybeSingle();
  const match = matchRow as MatchRow | null;

  if (match) {
    const [teams, tournamentResult] = await Promise.all([
      loadTeams(supabase, [match.home_team_id, match.away_team_id]),
      match.tournament_id
        ? supabase.from("tournaments").select("name,edition_label").eq("id", match.tournament_id).maybeSingle()
        : Promise.resolve({ data: null })
    ]);
    const tournament = (tournamentResult.data ?? null) as TournamentRow | null;
    const stage = [match.round_name?.trim(), match.group_code ? `Grupo ${match.group_code}` : ""].filter(Boolean).join(" / ");
    return {
      matchId: match.id,
      kind: "tournament",
      live: overlayIsLive(match.status),
      status: overlayStatusLabel(match.status),
      competition: tournament?.name?.trim() || "Torneo Fulbito",
      stage: stage || tournament?.edition_label?.trim() || "Partido",
      home: teamSide(teams.find((team) => team.id === match.home_team_id), "Local", teamColors.home, match.home_score),
      away: teamSide(teams.find((team) => team.id === match.away_team_id), "Visitante", teamColors.away, match.away_score)
    };
  }

  // Un amistoso no cuelga de un torneo: se busca por su propio id, igual que en el marcador en vivo.
  const { data: friendlyRow } = await supabase
    .from("friendly_matches")
    .select("id,title,home_team_id,away_team_id,status,home_score,away_score")
    .eq("id", id)
    .maybeSingle();
  const friendly = friendlyRow as FriendlyRow | null;
  if (!friendly) return null;

  const teams = await loadTeams(supabase, [friendly.home_team_id, friendly.away_team_id]);
  return {
    matchId: friendly.id,
    kind: "friendly",
    live: overlayIsLive(friendly.status),
    status: overlayStatusLabel(friendly.status),
    competition: friendly.title?.trim() || "Amistoso",
    stage: "Amistoso",
    home: teamSide(teams.find((team) => team.id === friendly.home_team_id), "Local", teamColors.home, friendly.home_score),
    away: teamSide(teams.find((team) => team.id === friendly.away_team_id), "Visitante", teamColors.away, friendly.away_score)
  };
}
