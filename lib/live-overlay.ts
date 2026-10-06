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

// Relativo y con extension a proposito: este archivo lo importan las pruebas con node, que no entiende
// el alias `@/` ni resuelve un import sin extension.
import { playerAvatarImage, playerCardImage } from "./player-media.ts";
import { playerPositionCode } from "./player-position.ts";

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

/**
 * Un jugador del plantel, con lo justo para el banner del gol: el numero de camiseta, el nombre y la
 * cara que ya tiene cargada en su equipo.
 *
 * La foto es la MISMA que la app muestra para ese jugador (`playerAvatarImage`, que prefiere el recorte
 * de la cara porque se ve chico) y viene apuntando a nuestro almacenamiento. No se trae nada mas (ni
 * documento, ni contacto): lo que no se trae no se puede filtrar.
 */
export type LiveOverlayPlayer = {
  /** El numero de camiseta, o null si todavia no lo cargaron. */
  number: number | null;
  /** El nombre que sale en el banner del gol. */
  name: string;
  /** El apodo. En la carta es el nombre grande ("PUPI"), y el nombre queda como segunda linea. */
  alias: string;
  /** El puesto como esta cargado ("Delantero"), para la linea "DEL · DELANTERO" de la carta. */
  positionLong: string;
  /** La foto del jugador, o vacio si no tiene: ahi van sus iniciales. */
  photoUrl: string;
  /**
   * El puesto, ya en tres letras ("ARQ", "DEF", "MED", "DEL", "PIV", "JUG").
   *
   * Se traduce aca, una sola vez, con la MISMA funcion que usa la ficha del jugador de la app
   * (`lib/player-position`): el puesto se guarda como texto libre, no como una lista cerrada.
   */
  position: string;
  /**
   * La foto de la CARTA (la de cuerpo entero), que es la que va en la tarjeta del gol.
   *
   * No es la misma que `photoUrl` a proposito: la cara recortada se ve bien en un circulo chico, pero en
   * una carta vertical -con la foto ocupando la mitad de arriba- lo que manda es la foto completa. Es el
   * MISMO criterio que usa la carta que se comparte desde Equipo (`playerCardImage`), para que el aire y
   * la app muestren la misma imagen del mismo jugador.
   */
  cardPhotoUrl: string;
  /**
   * Sus goles y sus tarjetas en el equipo.
   *
   * Viajan crudos, sin calcular, porque son la ENTRADA del OVR y de las seis barras de la carta: el
   * calculo vive en `lib/player-card-data` y lo hacen los dos, la carta de la app y la del vivo. Si aca
   * mandaramos los numeros ya hechos, cualquier ajuste de la formula tendria que viajar dos veces.
   */
  goals: number;
  yellowCards: number;
  redCards: number;
};

export type LiveOverlayTeam = {
  name: string;
  shortName: string;
  /** Iniciales para cuando el equipo todavia no subio escudo, igual que en el resto de la app. */
  initials: string;
  /** Escudo del equipo ya resuelto (puede venir vacio: ahi la grafica muestra las iniciales). */
  badgeUrl: string;
  color: string;
  score: number;
  /** El id del equipo: es con lo que se busca su plantel. */
  teamId: string;
  /**
   * El plantel cargado en el equipo. Es de aca que sale el nombre de quien hizo el gol: el que
   * transmite pone el numero y la grafica ya sabe como se llama.
   */
  players: LiveOverlayPlayer[];
  /**
   * Los partidos TERMINADOS del equipo, con la misma regla que la tabla de posiciones (`status = final`
   * y con marcador). Entra en el OVR -hasta 10 puntos por experiencia- y en las barras de VEL y FIS, asi
   * que tiene que ser el mismo numero que muestra la ficha del jugador en la app: si aca fuera 0, la
   * carta del aire diria un OVR mas bajo que la carta del telefono, para el mismo jugador.
   */
  played: number;
};

export type LiveOverlaySnapshot = {
  matchId: string;
  kind: "tournament" | "friendly";
  live: boolean;
  status: string;
  competition: string;
  stage: string;
  /**
   * El horario del partido, tal como quedo cargado (vacio si no tiene).
   *
   * Lo usa la grafica para dos cosas de la placa final: poner la fecha y la hora, y calcular el minuto
   * de cada gol. El minuto se cuenta desde el horario del partido -que es como se cuenta siempre- y no
   * desde que arranco la transmision: si la transmision empieza en el minuto 20, el primer gol no es
   * "minuto 1".
   */
  scheduledAt: string;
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
  scheduled_at?: string | null;
};

type FriendlyRow = {
  id: string;
  title: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  status: string | null;
  home_score: number | null;
  away_score: number | null;
  scheduled_at?: string | null;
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

/*
 * EL CARTEL DE LOS CLUBES: CHICO CASI TODO EL PARTIDO, Y SE ABRE CADA TANTO.
 *
 * Lo pidio el dueno del canal despues de ver un partido entero: los nombres de los clubes ocupaban
 * lugar en el video de principio a fin, y en un partido el video es lo que importa. Ahora arriba a la
 * izquierda queda lo minimo -los dos escudos y el resultado- y cada tanto el cartel se estira, muestra
 * los nombres un rato corto y se vuelve a encoger.
 *
 * Los tiempos viven aca, con las mismas constantes que usa la pantalla que transmite, para que se
 * puedan probar y para que no se desincronicen.
 */
export const overlayAperturaCadaMinMs = 5 * 60 * 1000;
export const overlayAperturaCadaMaxMs = 7 * 60 * 1000;
export const overlayAperturaDuraMinMs = 15 * 1000;
export const overlayAperturaDuraMaxMs = 17 * 1000;
/** La primera apertura no espera cinco minutos: a los pocos segundos ya se ve que funciona. */
export const overlayAperturaPrimeraMs = 12 * 1000;
/** No se estira de golpe: entra y sale en menos de un segundo, como el bumper. */
export const overlayAperturaRampaMs = 700;
/** Y el banner del gol se queda unos segundos: hay que llegar a leer el nombre. */
export const overlayGolDurationMs = 9000;

/**
 * Cuando le toca abrirse al cartel y cuanto se queda abierto.
 *
 * El rato entre una apertura y la siguiente, y lo que dura abierto, salen al azar dentro de su rango:
 * si fueran fijos, el video se sentiria como un reloj. Se le pasa el azar por parametro para poder
 * probarlo sin depender de la suerte.
 */
export function overlayAperturaPlan(alAzar: () => number = Math.random) {
  const cada = overlayAperturaCadaMinMs + alAzar() * (overlayAperturaCadaMaxMs - overlayAperturaCadaMinMs);
  const dura = overlayAperturaDuraMinMs + alAzar() * (overlayAperturaDuraMaxMs - overlayAperturaDuraMinMs);
  return { cadaMs: Math.round(cada), duraMs: Math.round(dura) };
}

/**
 * Cuanto esta abierto el cartel ahora mismo: 0 es chico (escudos y resultado) y 1 es abierto (con los
 * nombres). Fuera de su rato vale 0, asi que el cartel siempre vuelve a su lugar solo.
 */
export function overlayAperturaFactor(
  desdeMs: number,
  apertura: { inicio: number; duracion: number } | null | undefined,
  rampaMs: number = overlayAperturaRampaMs
) {
  if (!apertura) return 0;
  const transcurrido = desdeMs - apertura.inicio;
  if (!Number.isFinite(transcurrido) || transcurrido < 0 || transcurrido > apertura.duracion) return 0;
  const entra = Math.min(1, transcurrido / rampaMs);
  const sale = Math.min(1, (apertura.duracion - transcurrido) / rampaMs);
  return Math.max(0, Math.min(1, Math.min(entra, sale)));
}

/*
 * EL RELOJ DEL PARTIDO.
 *
 * Lo maneja el que filma: aprieta "Inicio" cuando el arbitro pita y el tiempo corre en pantalla. Se para
 * en el entretiempo y sigue en el segundo tiempo.
 *
 * Se guarda como "cuanto acumulo" + "desde cuando corre AHORA", y no sumando milisegundos: asi el reloj no
 * se atrasa si el telefono se traba dibujando, y si la pantalla se recarga sigue donde estaba (se guarda
 * tambien en el telefono, igual que los goles).
 */
export type LiveOverlayClock = {
  /** Lo que ya corrio, en milisegundos (los ratos en los que estuvo corriendo y se paro). */
  carriedMs: number;
  /** Que se esta jugando: primer tiempo (1) o segundo (2). */
  half: 1 | 2;
  /** Desde cuando corre ahora, o null si esta parado. */
  runningSinceMs: number | null;
};

export const overlayRelojInicial: LiveOverlayClock = { carriedMs: 0, half: 1, runningSinceMs: null };

/** Cuanto marca el reloj en este momento. */
export function overlayRelojLectura(reloj: LiveOverlayClock, ahoraMs: number = Date.now()) {
  const corriendo = reloj.runningSinceMs === null ? 0 : Math.max(0, ahoraMs - reloj.runningSinceMs);
  return Math.max(0, Math.round(reloj.carriedMs + corriendo));
}

/**
 * El tiempo como se lee en una transmision: "MM:SS".
 * Si alguna vez pasa de la hora sigue con "H:MM:SS": no deberia pasar en un partido, pero no se rompe.
 */
export function overlayRelojTexto(milisegundos: number) {
  const total = Math.max(0, Math.round(milisegundos / 1000));
  const segundos = total % 60;
  const minutos = Math.floor(total / 60) % 60;
  const horas = Math.floor(total / 3600);
  const dos = (valor: number) => String(valor).padStart(2, "0");
  return horas > 0 ? `${horas}:${dos(minutos)}:${dos(segundos)}` : `${dos(minutos)}:${dos(segundos)}`;
}

/** El rotulo del tiempo que se juega, para pegarle al reloj en el cartel. */
export function overlayRelojMedio(half: 1 | 2) {
  return half === 1 ? "1T" : "2T";
}

/**
 * El jugador de un plantel por su numero de camiseta, o null si ese numero no esta cargado.
 * El numero se compara como numero (el "09" del teclado es el 9 de la camiseta), y nunca adivina: si
 * no esta, no esta.
 */
export function overlayJugadorPorNumero(plantel: LiveOverlayPlayer[] | undefined, numero: string | number | null) {
  const limpio = String(numero ?? "").trim();
  if (!limpio) return null;
  const buscado = Number(limpio);
  if (!Number.isFinite(buscado)) return null;
  return (plantel ?? []).find((jugador) => jugador.number === buscado) ?? null;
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
    score: overlayScore(score),
    teamId: team?.id?.trim() || "",
    players: [],
    // Se completa con `loadPlayedCounts` cuando se arma el equipo del partido.
    played: 0
  };
}

/**
 * CUANTOS PARTIDOS TERMINADOS LLEVA CADA EQUIPO.
 *
 * `played` no es una columna: se cuenta. Y se cuenta con la MISMA regla que la tabla de posiciones
 * (`lib/standings.ts`): un partido cuenta solo si termino (`status = 'final'`) y tiene marcador.
 *
 * POR QUE LA REGLA TIENE QUE COINCIDIR. El OVR de la carta suma hasta 10 puntos por experiencia, y las
 * barras de VEL y FIS tambien miran los partidos jugados. Si aca se contara distinto, la carta del aire
 * y la ficha del jugador en la app dirian numeros distintos para el MISMO jugador -y el que lo vea no
 * va a saber cual creer-.
 *
 * POR QUE SE CUENTA Y NO SE TRAE LA TABLA. El overlay se pide cada pocos segundos (lo piden la pantalla
 * que se pega en OBS y el telefono que transmite), asi que no se puede bajar el torneo entero para
 * contar cinco filas: con torneo se pide UNA vez la lista de partidos terminados de ese torneo (dos
 * columnas por fila) y se cuenta aca; sin torneo -un amistoso- se piden dos conteos exactos, que no
 * bajan ninguna fila.
 */
async function loadPlayedCounts(
  supabase: SupabaseClient,
  ids: (string | null)[],
  tournamentId: string | null
): Promise<Map<string, number>> {
  const wanted = ids.filter(Boolean) as string[];
  const cuenta = new Map<string, number>();
  if (!wanted.length) return cuenta;

  if (tournamentId) {
    const { data } = await supabase
      .from("matches")
      .select("home_team_id,away_team_id")
      .eq("tournament_id", tournamentId)
      .eq("status", "final")
      .not("home_score", "is", null)
      .not("away_score", "is", null)
      .limit(1000);
    for (const fila of (data ?? []) as { home_team_id: string | null; away_team_id: string | null }[]) {
      for (const id of [fila.home_team_id, fila.away_team_id]) {
        if (id && wanted.includes(id)) cuenta.set(id, (cuenta.get(id) ?? 0) + 1);
      }
    }
    return cuenta;
  }

  await Promise.all(
    wanted.map(async (id) => {
      const { count } = await supabase
        .from("matches")
        .select("id", { count: "exact", head: true })
        .or(`home_team_id.eq.${id},away_team_id.eq.${id}`)
        .eq("status", "final")
        .not("home_score", "is", null)
        .not("away_score", "is", null);
      cuenta.set(id, count ?? 0);
    })
  );
  return cuenta;
}

type MemberRow = {
  team_id: string | null;
  display_name: string | null;
  alias: string | null;
  jersey_number: number | null;
  role: string | null;
  /** El puesto cargado en el plantel ("Arquero", "Defensor"...). Se lee, no se inventa. */
  position: string | null;
  photo_url: string | null;
  avatar_url: string | null;
  card_photo_url: string | null;
  /** Los goles y las tarjetas del jugador: la entrada del OVR y de las barras de la carta. */
  goals: number | null;
  yellow_cards: number | null;
  red_cards: number | null;
};

/**
 * El plantel de los dos equipos del partido: es de donde sale quien hizo el gol, con su nombre y su cara.
 *
 * Se lee lo mismo que ya se ve en la pantalla del equipo dentro de la app (la politica de lectura de
 * `team_members` es publica), y se trae solo el numero, el nombre y los tres campos de la foto: nada mas
 * viaja.
 *
 * Los cuerpos tecnicos quedan afuera: el que hace un gol es un jugador.
 */
async function loadRosters(supabase: SupabaseClient, ids: (string | null)[]): Promise<MemberRow[]> {
  const wanted = ids.filter(Boolean) as string[];
  if (!wanted.length) return [];
  const { data } = await supabase
    .from("team_members")
    .select(
      "team_id,display_name,alias,jersey_number,role,position,photo_url,avatar_url,card_photo_url,goals,yellow_cards,red_cards"
    )
    .in("team_id", wanted)
    .neq("role", "coach")
    .order("jersey_number", { ascending: true })
    .limit(120);
  return (data ?? []) as MemberRow[];
}

/** El plantel de un equipo, ya listo para el banner del gol: numero, nombre y cara. */
function rosterOf(members: MemberRow[], teamId: string | null | undefined): LiveOverlayPlayer[] {
  if (!teamId) return [];
  return members
    .filter((member) => member.team_id === teamId && member.role !== "coach")
    .map((member) => ({
      number: member.jersey_number === null || member.jersey_number === undefined ? null : Number(member.jersey_number),
      name: (member.display_name ?? "").trim() || (member.alias ?? "").trim(),
      // La foto con el MISMO criterio que la app (`lib/player-media`): la cara, no la carta entera.
      photoUrl: playerAvatarImage(member),
      /*
       * El puesto, traducido con la MISMA funcion que usa la ficha del jugador de la app.
       *
       * Se guardaba desde siempre en el plantel (`team_members.position`), pero no viajaba al vivo: el
       * plantel que llegaba a la grafica eran numero, nombre y foto, y nada mas. Por eso la placa del gol
       * no podia decir en que juega el que lo hizo.
       */
      position: playerPositionCode(member),
      // El apodo y el puesto completo: la carta muestra el apodo en grande y el puesto en dos formatos.
      alias: (member.alias ?? "").trim(),
      positionLong: (member.position ?? "").trim(),
      // La foto de la carta, con el MISMO criterio que la carta de la app (`lib/player-media`).
      cardPhotoUrl: playerCardImage(member),
      /*
       * Sus goles y sus tarjetas, que es lo que la carta necesita para calcular el OVR y las barras.
       * Van crudos: la cuenta la hace `lib/player-card-data`, la misma que usa la carta de la app.
       */
      goals: Number(member.goals ?? 0),
      yellowCards: Number(member.yellow_cards ?? 0),
      redCards: Number(member.red_cards ?? 0)
    }))
    .filter((jugador) => jugador.name.length > 0 || jugador.number !== null);
}

/**
 * El equipo con su plantel puesto.
 * Si la fila del equipo no vino (un club borrado, por ejemplo), el id igual sale del partido: es lo
 * unico que hace falta para encontrar a los jugadores.
 */
function conPlantel(
  equipo: LiveOverlayTeam,
  members: MemberRow[],
  teamId: string | null,
  played: number
): LiveOverlayTeam {
  const id = equipo.teamId || (teamId ?? "");
  return { ...equipo, teamId: id, players: rosterOf(members, id), played };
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
    .select("id,tournament_id,home_team_id,away_team_id,status,home_score,away_score,round_name,group_code,scheduled_at")
    .eq("id", id)
    .maybeSingle();
  const match = matchRow as MatchRow | null;

  if (match) {
    const [teams, members, tournamentResult, jugadosPorEquipo] = await Promise.all([
      loadTeams(supabase, [match.home_team_id, match.away_team_id]),
      loadRosters(supabase, [match.home_team_id, match.away_team_id]),
      match.tournament_id
        ? supabase.from("tournaments").select("name,edition_label").eq("id", match.tournament_id).maybeSingle()
        : Promise.resolve({ data: null }),
      // Los partidos jugados entran en el OVR de la carta: se cuentan con la regla de la tabla.
      loadPlayedCounts(supabase, [match.home_team_id, match.away_team_id], match.tournament_id)
    ]);
    const jugados = (teamId: string | null) => (teamId ? jugadosPorEquipo.get(teamId) ?? 0 : 0);
    const tournament = (tournamentResult.data ?? null) as TournamentRow | null;
    const stage = [match.round_name?.trim(), match.group_code ? `Zona ${match.group_code}` : ""].filter(Boolean).join(" / ");
    return {
      matchId: match.id,
      kind: "tournament",
      live: overlayIsLive(match.status),
      status: overlayStatusLabel(match.status),
      competition: tournament?.name?.trim() || "Torneo Fulbito",
      stage: stage || tournament?.edition_label?.trim() || "Partido",

      scheduledAt: match.scheduled_at ?? "",
      home: conPlantel(
        teamSide(teams.find((team) => team.id === match.home_team_id), "Local", teamColors.home, match.home_score),
        members,
        match.home_team_id,
        jugados(match.home_team_id)
      ),
      away: conPlantel(
        teamSide(teams.find((team) => team.id === match.away_team_id), "Visitante", teamColors.away, match.away_score),
        members,
        match.away_team_id,
        jugados(match.away_team_id)
      )
    };
  }

  // Un amistoso no cuelga de un torneo: se busca por su propio id, igual que en el marcador en vivo.
  const { data: friendlyRow } = await supabase
    .from("friendly_matches")
    .select("id,title,home_team_id,away_team_id,status,home_score,away_score,scheduled_at")
    .eq("id", id)
    .maybeSingle();
  const friendly = friendlyRow as FriendlyRow | null;
  if (!friendly) return null;

  const [teams, members, jugadosPorEquipo] = await Promise.all([
    loadTeams(supabase, [friendly.home_team_id, friendly.away_team_id]),
    loadRosters(supabase, [friendly.home_team_id, friendly.away_team_id]),
    // Un amistoso no cuelga de un torneo: cada equipo trae su propio conteo de partidos terminados.
    loadPlayedCounts(supabase, [friendly.home_team_id, friendly.away_team_id], null)
  ]);
  const jugados = (teamId: string | null) => (teamId ? jugadosPorEquipo.get(teamId) ?? 0 : 0);
  return {
    matchId: friendly.id,
    kind: "friendly",
    live: overlayIsLive(friendly.status),
    status: overlayStatusLabel(friendly.status),
    competition: friendly.title?.trim() || "Amistoso",
    stage: "Amistoso",

    scheduledAt: friendly.scheduled_at ?? "",
    home: conPlantel(
      teamSide(teams.find((team) => team.id === friendly.home_team_id), "Local", teamColors.home, friendly.home_score),
      members,
      friendly.home_team_id,
      jugados(friendly.home_team_id)
    ),
    away: conPlantel(
      teamSide(teams.find((team) => team.id === friendly.away_team_id), "Visitante", teamColors.away, friendly.away_score),
      members,
      friendly.away_team_id,
      jugados(friendly.away_team_id)
    )
  };
}
