import type { ArenaMatch, ArenaTeam } from "@/lib/types";

/**
 * LA TABLA DE POSICIONES, EN UN SOLO LUGAR
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * El calculo de la tabla estaba escrito cuatro veces, y las cuatro copias eran el mismo codigo
 * copiado: `lib/tournament-structure.ts` (getQualifiersFromGroup), `lib/fixtures.ts`
 * (advanceTournamentBracket), `app/t/[slug]/page.tsx` (buildStandings) y
 * `components/admin-tournaments-panel.tsx` (computeTournamentRanking).
 *
 * Eso no es solo repeticion: es una promesa que se rompe sola. El dia que se cambie un criterio
 * de desempate hay que acordarse de los cuatro lugares, y si uno queda viejo, el organizador ve
 * una tabla en el panel y otra distinta en el portal publico, con los mismos partidos. Y la peor
 * de las cuatro es la de `advanceTournamentBracket`: ahi la tabla decide QUE EQUIPO AVANZA. Un
 * criterio desincronizado no muestra un numero distinto, clasifica a otro equipo.
 *
 * QUE AGREGA ADEMAS DE UNIFICAR
 *
 * 1. Desempate por enfrentamiento directo, que antes no existia.
 * 2. Fair play (amarillas y rojas) como criterio, que el portal ya muestra pero no usaba para
 *    nada, y que en el futbol amateur argentino se usa para desempatar de verdad.
 * 3. Racha y forma (los ultimos resultados), para que la tabla pueda contarlo.
 * 4. Un aviso explicito de empate NO resuelto. Si dos equipos quedan iguales en todos los
 *    criterios, la tabla lo marca en vez de ordenarlos en silencio por nombre, que era lo que
 *    hacia antes: ordenar por nombre parece un orden, y un orden arbitrario presentado como
 *    tabla es informacion falsa.
 *
 * NADA DE ESTO TOCA LA BASE NI SUPABASE: son funciones puras. Se pueden probar sin levantar nada.
 */

/** Gana, empata o pierde. Se usa para la racha y la forma. */
export type MatchOutcome = "W" | "D" | "L";

/**
 * Los contadores que agrega la tabla, ademas de lo que ya trae un equipo.
 *
 * Se declaran a mano y no derivandolos de `ArenaTeam` (por ejemplo con
 * `Omit<StandingsRow, keyof ArenaTeam>`). `ArenaTeam` ya trae `points`, `played` y los demas como
 * OPCIONALES, asi que ese camino borraba justamente los campos que hacia falta agregar y dejaba un
 * tipo que se contradecia consigo mismo. Explicito se lee mejor y no se rompe si algun dia
 * `ArenaTeam` cambia.
 */
export type StandingsCounters = {
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  /** Puntos por partido. Sirve para comparar equipos con distinta cantidad jugada. */
  pointsPerGame: number;
  /** Los ultimos resultados, del mas viejo al mas nuevo. */
  form: MatchOutcome[];
  /** Positivo: partidos sin perder. Negativo: partidos sin ganar. Cero: sin partidos. */
  streak: number;
  fairPlay: number;
  yellowCards: number;
  redCards: number;
  /**
   * Verdadero cuando todos los criterios dieron igual y el orden final salio del nombre.
   * No es un detalle cosmetico: quiere decir que el desempate lo tiene que resolver el
   * organizador, no la tabla.
   */
  tieUnresolved: boolean;
};

/**
 * Una fila de la tabla. Extiende `ArenaTeam` para no romper a quien ya lo consume: un
 * `StandingsRow` se puede pasar donde se espera un `ArenaTeam`.
 */
export type StandingsRow = ArenaTeam & StandingsCounters;

/** Los criterios, en orden. El primero que decide, decide. */
export type TieBreaker = "points" | "goalDiff" | "goalsFor" | "wins" | "headToHead" | "fairPlay" | "name";

/**
 * El orden que usa el futbol amateur argentino, y el que ya usaba Fulbito a medias: puntos,
 * diferencia de gol, goles a favor. Se le agregan los dos que faltaban —el enfrentamiento
 * directo y el fair play— antes de caer al nombre, que no es un criterio deportivo.
 */
export const DESEMPATES_POR_DEFECTO: TieBreaker[] = [
  "points",
  "goalDiff",
  "goalsFor",
  "headToHead",
  "fairPlay",
  "name"
];

/** Tarjetas de un equipo, sacadas de `match_events`. */
export type CardSummary = { teamId: string; yellow: number; red: number };

export type StandingsOptions = {
  /** Tarjetas por equipo. Si no viene, el fair play queda en cero para todos y no desempata. */
  cards?: CardSummary[];
  tieBreakers?: TieBreaker[];
  /** Cuantos resultados se muestran en la forma. */
  formLength?: number;
};

/** Cuantos puntos vale cada cosa. Estaba escrito a mano en cada copia. */
const PUNTOS_GANADO = 3;
const PUNTOS_EMPATE = 1;

/** Cuanto resta cada tarjeta. Es la convencion que el portal ya usa para mostrar el fair play. */
const PESO_AMARILLA = 1;
const PESO_ROJA = 3;

/**
 * Los contadores en cero. Es una FUNCION y no un objeto constante a proposito.
 *
 * Con un objeto constante, `form: []` seria EL MISMO arreglo para todas las filas y para todas las
 * llamadas: cada resultado empujado a la forma de un equipo apareceria tambien en la de los demas,
 * y ademas quedaria pegado entre llamadas. La forma de un equipo terminaba mostrando los
 * resultados de todo el torneo acumulados. Lo detecto la prueba de la forma; en pantalla habria
 * sido una racha inventada.
 */
function valoresEnCero(): StandingsCounters {
  return {
    position: 0,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDiff: 0,
    points: 0,
    pointsPerGame: 0,
    form: [],
    streak: 0,
    fairPlay: 0,
    yellowCards: 0,
    redCards: 0,
    tieUnresolved: false
  };
}

/** Un partido cuenta solo si termino y tiene marcador. Es la misma condicion de antes. */
function esResultadoValido(match: ArenaMatch): boolean {
  return (
    match.status === "final" &&
    match.home_score !== null &&
    match.away_score !== null &&
    Boolean(match.home_team_id) &&
    Boolean(match.away_team_id)
  );
}

function ordenarPorFecha(left: ArenaMatch, right: ArenaMatch) {
  const izquierda = left.scheduled_at ?? "";
  const derecha = right.scheduled_at ?? "";
  if (izquierda && derecha && izquierda !== derecha) return izquierda.localeCompare(derecha);
  return left.match_order - right.match_order;
}

function crearFila(team: ArenaTeam, cards: Map<string, CardSummary>): StandingsRow {
  const tarjetas = cards.get(team.id);
  const yellowCards = tarjetas?.yellow ?? 0;
  const redCards = tarjetas?.red ?? 0;
  const descuento = yellowCards * PESO_AMARILLA + redCards * PESO_ROJA;
  return {
    ...team,
    ...valoresEnCero(),
    yellowCards,
    redCards,
    // Mas alto es mejor conducta: se parte de cero y cada tarjeta resta. El cero explicito evita
    // que sin tarjetas quede `-0`, que en un JSON o en pantalla se lee como "-0".
    fairPlay: descuento === 0 ? 0 : -descuento
  };
}

/** Aplica un resultado a la fila del local y a la del visitante. */
function aplicarResultado(home: StandingsRow, away: StandingsRow, match: ArenaMatch) {
  const homeScore = match.home_score as number;
  const awayScore = match.away_score as number;

  home.played += 1;
  away.played += 1;
  home.goalsFor += homeScore;
  home.goalsAgainst += awayScore;
  away.goalsFor += awayScore;
  away.goalsAgainst += homeScore;

  if (homeScore > awayScore) {
    home.won += 1;
    away.lost += 1;
    home.points += PUNTOS_GANADO;
    home.form.push("W");
    away.form.push("L");
  } else if (homeScore < awayScore) {
    away.won += 1;
    home.lost += 1;
    away.points += PUNTOS_GANADO;
    away.form.push("W");
    home.form.push("L");
  } else {
    home.drawn += 1;
    away.drawn += 1;
    home.points += PUNTOS_EMPATE;
    away.points += PUNTOS_EMPATE;
    home.form.push("D");
    away.form.push("D");
  }

  home.goalDiff = home.goalsFor - home.goalsAgainst;
  away.goalDiff = away.goalsFor - away.goalsAgainst;
}

/** Cuantos partidos consecutivos gano (positivo) o perdio (negativo), desde el final. */
function calcularRacha(form: MatchOutcome[]): number {
  if (!form.length) return 0;
  const ultimo = form[form.length - 1];
  let cuenta = 0;
  for (let i = form.length - 1; i >= 0; i -= 1) {
    if (form[i] !== ultimo) break;
    cuenta += 1;
  }
  if (ultimo === "W") return cuenta;
  if (ultimo === "L") return -cuenta;
  return 0;
}

/** El valor de un criterio, para comparar dos filas. */
function valorDelCriterio(row: StandingsRow, criterio: TieBreaker): number {
  switch (criterio) {
    case "points":
      return row.points;
    case "goalDiff":
      return row.goalDiff;
    case "goalsFor":
      return row.goalsFor;
    case "wins":
      return row.won;
    case "fairPlay":
      return row.fairPlay;
    default:
      return 0;
  }
}

/** Cuantos goles y puntos saco cada equipo SOLO en los partidos entre los empatados. */
function miniTabla(equipos: StandingsRow[], matches: ArenaMatch[]) {
  const ids = new Set(equipos.map((equipo) => equipo.id));
  const mini = new Map<string, { points: number; goalDiff: number; goalsFor: number }>();
  equipos.forEach((equipo) => mini.set(equipo.id, { points: 0, goalDiff: 0, goalsFor: 0 }));

  matches.forEach((match) => {
    if (!esResultadoValido(match)) return;
    const homeId = match.home_team_id as string;
    const awayId = match.away_team_id as string;
    if (!ids.has(homeId) || !ids.has(awayId)) return;
    const homeScore = match.home_score as number;
    const awayScore = match.away_score as number;
    const filaHome = mini.get(homeId);
    const filaAway = mini.get(awayId);
    if (!filaHome || !filaAway) return;

    filaHome.goalsFor += homeScore;
    filaAway.goalsFor += awayScore;
    filaHome.goalDiff += homeScore - awayScore;
    filaAway.goalDiff += awayScore - homeScore;

    if (homeScore > awayScore) filaHome.points += PUNTOS_GANADO;
    else if (homeScore < awayScore) filaAway.points += PUNTOS_GANADO;
    else {
      filaHome.points += PUNTOS_EMPATE;
      filaAway.points += PUNTOS_EMPATE;
    }
  });

  return mini;
}

/**
 * Ordena un grupo de equipos empatados.
 *
 * Se resuelve por partes y no con un comparador suelto, porque el enfrentamiento directo no es
 * una propiedad de un equipo: es una propiedad del CONJUNTO de equipos que estan empatados. Dos
 * equipos pueden haber jugado entre si, o no, y el resultado solo importa contra los otros
 * empatados.
 */
function resolverEmpate(equipos: StandingsRow[], matches: ArenaMatch[], criterios: TieBreaker[]): StandingsRow[] {
  if (equipos.length < 2 || !criterios.length) return equipos;

  const [criterio, ...resto] = criterios;

  if (criterio === "name") {
    // Se llego al final: el orden lo pone el nombre, y eso hay que decirlo, no esconderlo.
    return [...equipos]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((equipo) => ({ ...equipo, tieUnresolved: true }));
  }

  if (criterio === "headToHead") {
    const mini = miniTabla(equipos, matches);
    return agruparYOrdenar(equipos, (equipo) => {
      const fila = mini.get(equipo.id) ?? { points: 0, goalDiff: 0, goalsFor: 0 };
      return [fila.points, fila.goalDiff, fila.goalsFor];
    }, () => resolverEmpate(equipos, matches, resto));
  }

  return agruparYOrdenar(
    equipos,
    (equipo) => [valorDelCriterio(equipo, criterio)],
    (grupo) => resolverEmpate(grupo, matches, resto)
  );
}

/**
 * Parte la lista en grupos con el mismo valor y ordena cada grupo con lo que sigue.
 * `desempate` recibe el grupo empatado y devuelve ese grupo ya resuelto.
 */
function agruparYOrdenar(
  equipos: StandingsRow[],
  valor: (equipo: StandingsRow) => number[],
  desempate: (grupo: StandingsRow[]) => StandingsRow[]
): StandingsRow[] {
  const ordenados = [...equipos].sort((a, b) => compararValores(valor(b), valor(a)));
  const salida: StandingsRow[] = [];
  let inicio = 0;

  while (inicio < ordenados.length) {
    let fin = inicio + 1;
    while (fin < ordenados.length && compararValores(valor(ordenados[inicio]), valor(ordenados[fin])) === 0) {
      fin += 1;
    }
    const grupo = ordenados.slice(inicio, fin);
    salida.push(...(grupo.length > 1 ? desempate(grupo) : grupo));
    inicio = fin;
  }

  return salida;
}

function compararValores(izquierda: number[], derecha: number[]): number {
  for (let i = 0; i < Math.max(izquierda.length, derecha.length); i += 1) {
    const diferencia = (izquierda[i] ?? 0) - (derecha[i] ?? 0);
    if (diferencia !== 0) return diferencia;
  }
  return 0;
}

/** Las tarjetas por equipo, a partir de los eventos de los partidos del torneo. */
export function resumirTarjetas(eventos: Array<{ team_id: string | null; event_kind: string }>): CardSummary[] {
  const porEquipo = new Map<string, CardSummary>();
  eventos.forEach((evento) => {
    if (!evento.team_id) return;
    const esAmarilla = evento.event_kind === "yellow_card";
    const esRoja = evento.event_kind === "red_card" || evento.event_kind === "second_yellow";
    if (!esAmarilla && !esRoja) return;
    const fila = porEquipo.get(evento.team_id) ?? { teamId: evento.team_id, yellow: 0, red: 0 };
    if (esAmarilla) fila.yellow += 1;
    else fila.red += 1;
    porEquipo.set(evento.team_id, fila);
  });
  return [...porEquipo.values()];
}

/**
 * LA TABLA. Toma equipos y partidos, devuelve las posiciones.
 *
 * Solo cuenta partidos `final` con marcador: un partido en juego no mueve la tabla, y un partido
 * suspendido tampoco. Los partidos de equipos que no esten en `teams` se ignoran, para que la
 * tabla de un grupo no se contamine con los partidos de otro.
 */
export function computeStandings({
  teams,
  matches,
  cards,
  tieBreakers = DESEMPATES_POR_DEFECTO,
  formLength = 5
}: {
  teams: ArenaTeam[];
  matches: ArenaMatch[];
} & StandingsOptions): StandingsRow[] {
  if (!teams.length) return [];

  const tarjetas = new Map((cards ?? []).map((fila) => [fila.teamId, fila]));
  const filas = new Map(teams.map((team) => [team.id, crearFila(team, tarjetas)]));

  // El orden cronologico importa para la racha y la forma: hay que aplicarlos en orden.
  [...matches].sort(ordenarPorFecha).forEach((match) => {
    if (!esResultadoValido(match)) return;
    const home = filas.get(match.home_team_id as string);
    const away = filas.get(match.away_team_id as string);
    if (!home || !away) return;
    aplicarResultado(home, away, match);
  });

  const ordenadas = resolverEmpate([...filas.values()], matches, tieBreakers).map((fila, indice) => ({
    ...fila,
    position: indice + 1,
    pointsPerGame: fila.played ? Number((fila.points / fila.played).toFixed(3)) : 0,
    form: fila.form.slice(-formLength),
    streak: calcularRacha(fila.form)
  }));

  return ordenadas;
}

/** Cuantos partidos del grupo todavia no terminaron. */
export function pendingMatches(matches: ArenaMatch[]): number {
  return matches.filter((match) => !esResultadoValido(match)).length;
}

/** Verdadero cuando el grupo ya se puede cerrar: hay partidos y todos terminaron. */
export function groupIsComplete(matches: ArenaMatch[]): boolean {
  return matches.length > 0 && pendingMatches(matches) === 0;
}

/**
 * Los clasificados de un grupo.
 *
 * Si el grupo no termino, devuelve VACIO. Es la regla que ya existia y es la correcta: avanzar a
 * un equipo con partidos pendientes lo clasificaria por una tabla que todavia puede cambiar.
 *
 * Con `slots` devuelve solo los primeros. Sin `slots`, devuelve la tabla entera.
 */
export function qualifiedFromGroup(
  groupTeams: ArenaTeam[],
  groupMatches: ArenaMatch[],
  slots = 2,
  options?: StandingsOptions
): StandingsRow[] {
  if (!groupTeams.length) return [];
  if (!groupIsComplete(groupMatches)) return [];
  const tabla = computeStandings({ teams: groupTeams, matches: groupMatches, ...options });
  return slots > 0 ? tabla.slice(0, slots) : tabla;
}

/** Cada grupo con su tabla. `complete` avisa si ya se puede leer como definitiva. */
export function groupStandings(
  teams: Array<ArenaTeam & { group_code?: string | null }>,
  matches: ArenaMatch[],
  options?: StandingsOptions
): Array<{ code: string; rows: StandingsRow[]; complete: boolean }> {
  const grupos = new Map<string, ArenaTeam[]>();
  teams.forEach((team) => {
    const code = team.group_code || "A";
    grupos.set(code, [...(grupos.get(code) ?? []), team]);
  });

  return [...grupos.entries()]
    .sort(([izquierda], [derecha]) => izquierda.localeCompare(derecha))
    .map(([code, delGrupo]) => {
      const partidosDelGrupo = matches.filter((match) => match.group_code === code);
      return {
        code,
        rows: computeStandings({ teams: delGrupo, matches: partidosDelGrupo, ...options }),
        complete: groupIsComplete(partidosDelGrupo)
      };
    });
}

/** Goleadores del torneo, a partir de los eventos. */
export function topScorers(
  eventos: Array<{ player_id: string | null; event_kind: string; minute?: number | null }>,
  limite = 10
) {
  const goles = new Map<string, number>();
  eventos.forEach((evento) => {
    if (!evento.player_id) return;
    if (evento.event_kind !== "goal" && evento.event_kind !== "own_goal") return;
    goles.set(evento.player_id, (goles.get(evento.player_id) ?? 0) + 1);
  });
  return [...goles.entries()]
    .map(([playerId, goals]) => ({ playerId, goals }))
    .sort((a, b) => b.goals - a.goals)
    .slice(0, limite);
}
