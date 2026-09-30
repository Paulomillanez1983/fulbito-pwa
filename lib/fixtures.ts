import type { ArenaMatch, ArenaTeam, ArenaTournament, FieldMode } from "./types.ts";
import { getKnockoutRoundLabels, getQualifiedTeamCount } from "./tournament-structure.ts";
import { qualifiedFromGroup } from "./standings.ts";

type FixtureTeam = Pick<ArenaTeam, "id" | "name" | "short_name"> & {
  group_code?: string | null;
  seed?: number | null;
};

type MatchInsert = {
  tournament_id: string;
  venue_id: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  phase: string;
  round_name: string;
  group_code: string | null;
  match_order: number;
  scheduled_at: string | null;
  status: "scheduled";
};

type SupabaseLike = {
  from: (table: string) => any;
};

function fieldSlotMinutes(mode: FieldMode) {
  if (mode === "5v5") return 70;
  if (mode === "7v7") return 90;
  return 120;
}

function timeToMinutes(value?: string | null) {
  const [hours, minutes] = String(value || "18:00").slice(0, 5).split(":").map(Number);
  return (Number.isFinite(hours) ? hours : 18) * 60 + (Number.isFinite(minutes) ? minutes : 0);
}

function minutesToTime(total: number) {
  const hours = Math.floor(total / 60).toString().padStart(2, "0");
  const minutes = (total % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

function normalizeDateOnly(value?: string | null) {
  if (!value) return new Date().toISOString().slice(0, 10);
  return value.slice(0, 10);
}

function addDays(dateOnly: string, days: number) {
  const date = new Date(`${dateOnly}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(dateOnly: string) {
  return new Date(`${dateOnly}T12:00:00Z`).getUTCDay();
}

function buildScheduleSlots(tournament: ArenaTournament, count: number) {
  const slots: Array<string | null> = [];
  if (count <= 0) return slots;

  const allowedDays = tournament.playable_weekdays?.length ? new Set(tournament.playable_weekdays) : new Set([0, 1, 2, 3, 4, 5, 6]);
  const startTime = timeToMinutes(tournament.playable_start_time);
  const endTime = timeToMinutes(tournament.playable_end_time || "23:00");
  const slotMinutes = fieldSlotMinutes(tournament.field_mode);
  const times: number[] = [];
  if (endTime <= startTime) {
    times.push(startTime);
  } else {
    for (let current = startTime; current + Math.min(45, slotMinutes) <= endTime; current += slotMinutes) {
      times.push(current);
    }
    if (!times.length) times.push(startTime);
  }

  let cursor = normalizeDateOnly(tournament.starts_on);
  const hardStop = tournament.ends_on ? normalizeDateOnly(tournament.ends_on) : null;
  let guard = 0;

  while (slots.length < count && guard < 730) {
    const insidePreferredRange = !hardStop || cursor <= hardStop;
    if (allowedDays.has(weekday(cursor)) || !insidePreferredRange) {
      for (const time of times) {
        slots.push(`${cursor}T${minutesToTime(time)}:00-03:00`);
        if (slots.length >= count) break;
      }
    }
    cursor = addDays(cursor, 1);
    guard += 1;
  }

  while (slots.length < count) slots.push(null);
  return slots;
}

function roundRobinPairs(teams: FixtureTeam[]) {
  const entries: Array<FixtureTeam | null> = teams.length % 2 === 0 ? [...teams] : [...teams, null];
  const rounds: Array<Array<[FixtureTeam, FixtureTeam]>> = [];
  const roundsCount = Math.max(0, entries.length - 1);

  for (let round = 0; round < roundsCount; round += 1) {
    const pairs: Array<[FixtureTeam, FixtureTeam]> = [];
    for (let index = 0; index < entries.length / 2; index += 1) {
      const left = entries[index];
      const right = entries[entries.length - 1 - index];
      if (left && right) {
        pairs.push(round % 2 === 0 ? [left, right] : [right, left]);
      }
    }
    rounds.push(pairs);
    const fixed = entries[0];
    const rotated = [fixed, entries[entries.length - 1], ...entries.slice(1, entries.length - 1)];
    entries.splice(0, entries.length, ...rotated);
  }

  return rounds;
}

/*
 * LAS FECHAS DE UN TODOS CONTRA TODOS, A PARTIR DE NOMBRES SUELTOS.
 *
 * Es la misma regla que arma el fixture de verdad —por dentro llama a `roundRobinPairs`, la unica
 * implementacion que hay— pero con una entrada que cualquiera puede tener a mano: una lista de
 * nombres. La necesita el cierre del sorteo, que tiene que mostrar el fixture en el aire y no tiene
 * los ids de los equipos: tiene el tablero, que es lo que se acaba de dibujar.
 *
 * Una segunda copia de la rotacion seria la peor clase de copia: la que se ve. El fixture que sale al
 * aire y el que se guarda en la base tienen que ser el mismo, y esto es lo que lo garantiza.
 */
export function fechasTodosContraTodos(nombres: string[]): Array<Array<[string, string]>> {
  const fichas = nombres.map((nombre, indice) => ({
    id: `n-${indice}`,
    name: nombre,
    short_name: nombre
  }));
  return roundRobinPairs(fichas).map((fecha) =>
    fecha.map(([local, visitante]) => [local.name, visitante.name] as [string, string])
  );
}

function groupedTeams(teams: FixtureTeam[]) {
  const groups = new Map<string, FixtureTeam[]>();
  teams.forEach((team) => {
    const groupCode = team.group_code || "A";
    groups.set(groupCode, [...(groups.get(groupCode) ?? []), team]);
  });
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([code, groupTeams]) => ({
      code,
      teams: groupTeams.sort((left, right) => (left.seed ?? 99) - (right.seed ?? 99) || left.name.localeCompare(right.name))
    }));
}

function seededTeams(teams: FixtureTeam[]) {
  return [...teams].sort((left, right) => (left.seed ?? 999) - (right.seed ?? 999) || left.name.localeCompare(right.name));
}

function buildKnockoutPlaceholders(tournament: ArenaTournament, matchOrderStart: number, scheduleOffset: number, slots: Array<string | null>, firstRoundTeams: FixtureTeam[] = []) {
  const bracketSize = getQualifiedTeamCount(tournament, firstRoundTeams.length);
  const roundLabels = getKnockoutRoundLabels(bracketSize);
  const rows: MatchInsert[] = [];
  let matchOrder = matchOrderStart;
  let slotIndex = scheduleOffset;

  roundLabels.forEach((roundLabel, roundIndex) => {
    const size = bracketSize / Math.pow(2, roundIndex);
    const matchCount = Math.max(1, size / 2);
    const firstRoundSeeded = roundIndex === 0 && firstRoundTeams.length > 0;
    const padded = firstRoundSeeded
      ? [...firstRoundTeams, ...Array.from({ length: Math.max(0, size - firstRoundTeams.length) }, () => null)]
      : [];

    for (let index = 0; index < matchCount; index += 1) {
      const home = firstRoundSeeded ? padded[index] ?? null : null;
      const away = firstRoundSeeded ? padded[padded.length - 1 - index] ?? null : null;
      rows.push({
        tournament_id: tournament.id,
        venue_id: tournament.venue_id ?? null,
        home_team_id: home?.id ?? null,
        away_team_id: away?.id ?? null,
        phase: "knockout",
        round_name: `${roundLabel} ${index + 1}`,
        group_code: null,
        match_order: matchOrder,
        scheduled_at: slots[slotIndex] ?? null,
        status: "scheduled"
      });
      matchOrder += 1;
      slotIndex += 1;
    }
  });

  return rows;
}

export function buildTournamentFixtureRows(tournament: ArenaTournament, teams: FixtureTeam[]) {
  const cleanTeams = teams.filter((team) => team.id);
  const groupMatches: MatchInsert[] = [];
  let matchOrder = 1;

  if (tournament.format === "world_cup" || tournament.format === "league") {
    const groups = tournament.format === "league"
      ? [{ code: "Liga", teams: seededTeams(cleanTeams) }]
      : groupedTeams(cleanTeams);

    groups.forEach((group) => {
      const rounds = roundRobinPairs(group.teams);
      rounds.forEach((pairs, roundIndex) => {
        pairs.forEach(([home, away], pairIndex) => {
          groupMatches.push({
            tournament_id: tournament.id,
            venue_id: tournament.venue_id ?? null,
            home_team_id: home.id,
            away_team_id: away.id,
            phase: tournament.format === "league" ? "league" : "groups",
            round_name: `Fecha ${roundIndex + 1}`,
            /*
             * La zona se guarda siempre que el torneo tenga mas de una. En una liga de una sola tabla
             * (hasta 6 equipos) no hay zona que guardar y queda vacio, como estaba. Antes se guardaba
             * vacio en TODA liga, y por eso una liga de ocho equipos no podia tener zonas: el fixture
             * se armaba igual, pero la tabla no las mostraba.
             */
            group_code: tournament.format === "league" && groups.length === 1 ? null : group.code,
            match_order: matchOrder,
            scheduled_at: null,
            status: "scheduled"
          });
          matchOrder += 1;
        });
      });
    });
  }

  const knockoutRows = tournament.format === "league"
    ? []
    : buildKnockoutPlaceholders(
        tournament,
        matchOrder,
        groupMatches.length,
        [],
        tournament.format === "knockout" ? seededTeams(cleanTeams) : []
      );

  const allRows = [...groupMatches, ...knockoutRows];
  const slots = buildScheduleSlots(tournament, allRows.length);
  return allRows.map((row, index) => ({ ...row, scheduled_at: slots[index] ?? row.scheduled_at }));
}

/*
 * QUIEN GANA UN PARTIDO DE ELIMINACION DIRECTA.
 *
 * Aca habia un pozo sin fondo. Un partido empatado devolvia `null`, la ronda siguiente no se
 * llenaba, y el torneo quedaba TRABADO EN SILENCIO: el organizador veia un cuadro a medio pintar,
 * sin un error, sin un cartel y sin un aviso. Y como la definicion por penales no existia en
 * ningun lado del sistema, tampoco habia forma de destrabarlo desde la app.
 *
 * Ahora un partido definido desde los doce pasos TIENE ganador. Y cuando sigue sin poder
 * resolverse, no se devuelve `null` a secas: se dice POR QUE (`motivoDeEspera`), para que la
 * pantalla lo pueda mostrar en vez de dejar la llave vacia sin explicacion.
 */
export type MotivoDeEspera = "sin_equipos" | "sin_jugar" | "falta_definir";

export type GanadorDeLlave = { teamId: string; definidoPor: "marcador" | "penales" };

export function ganadorDeLlave(match: ArenaMatch): GanadorDeLlave | null {
  if (match.status !== "final" || match.home_score === null || match.away_score === null) return null;
  // Un lugar del cuadro sin equipo no puede ganar nada.
  if (!match.home_team_id || !match.away_team_id) return null;

  if (match.home_score !== match.away_score) {
    return {
      teamId: match.home_score > match.away_score ? match.home_team_id : match.away_team_id,
      definidoPor: "marcador"
    };
  }

  // Empatado en los 90: manda la definicion por penales, si esta cargada.
  const local = match.home_penalties ?? null;
  const visitante = match.away_penalties ?? null;
  if (local === null || visitante === null || local === visitante) return null;

  return {
    teamId: local > visitante ? match.home_team_id : match.away_team_id,
    definidoPor: "penales"
  };
}

/** Por que un partido de llave todavia no tiene ganador. `null` = ya lo tiene. */
export function motivoDeEspera(match: ArenaMatch): MotivoDeEspera | null {
  if (!match.home_team_id || !match.away_team_id) return "sin_equipos";
  if (match.status !== "final" || match.home_score === null || match.away_score === null) return "sin_jugar";
  return ganadorDeLlave(match) ? null : "falta_definir";
}

/** El acta tal como llega a revision: el marcador y, si hubo, la definicion por penales. */
export type ActaPresentada = {
  phase: string;
  home_score: number | null;
  away_score: number | null;
  home_penalties?: number | null;
  away_penalties?: number | null;
};

/**
 * SI EL ACTA SE PUEDE CERRAR.
 *
 * La revision del acta ya rechazaba un empate en eliminatorias, pero el mensaje decia "pedi
 * cargar desempate o penales" y no existia ninguna pantalla para cargarlos: prometia una salida
 * que no estaba. Esta funcion es la regla, escrita una sola vez, y el mensaje que devuelve es lo
 * que ve el organizador.
 *
 * Un empate en zonas o en liga es un RESULTADO valido: no hace falta ganador. En eliminatorias
 * hace falta, y puede venir del marcador o de los doce pasos.
 *
 * De paso ataja dos datos que no pueden existir y que dejarian el cuadro otra vez trabado:
 * penales cargados en un partido que se definio en los 90, y una definicion por penales empatada.
 */
export function sePuedeCerrarElActa(acta: ActaPresentada): { ok: true } | { ok: false; motivo: string } {
  if (acta.home_score === null || acta.away_score === null) {
    return { ok: false, motivo: "El acta no tiene marcador." };
  }

  // Zonas y liga: el empate es un resultado, no un problema.
  if (acta.phase === "groups" || acta.phase === "league") return { ok: true };

  const local = acta.home_penalties ?? null;
  const visitante = acta.away_penalties ?? null;
  const hayPenales = local !== null && visitante !== null;

  // Eliminacion directa: tiene que haber un ganador, y uno solo.
  if (acta.home_score !== acta.away_score) {
    if (hayPenales) {
      return { ok: false, motivo: "El partido se definio en los 90 minutos: no puede llevar definicion por penales." };
    }
    return { ok: true };
  }

  if (!hayPenales) {
    return { ok: false, motivo: "En eliminatorias necesitas un ganador: carga la definicion por penales." };
  }
  if (local === visitante) {
    return { ok: false, motivo: "Una definicion por penales no puede quedar empatada: falta corregir el acta." };
  }
  return { ok: true };
}

function roundKey(match: ArenaMatch) {
  const value = `${match.phase} ${match.round_name}`.toLowerCase();
  if (value.includes("16") || value.includes("dieciseis")) return "16avos";
  if (value.includes("octav")) return "Octavos";
  if (value.includes("cuart")) return "Cuartos";
  if (value.includes("semi")) return "Semis";
  if (value.includes("final")) return "Final";
  return "";
}

export type PlanDeCuadro = {
  /** Las llaves que hay que llenar, ya resueltas. */
  updates: Array<{ matchId: string; home_team_id: string | null; away_team_id: string | null }>;
  /**
   * Las llaves YA JUGADAS que no tienen ganador: la ronda siguiente no se puede armar hasta que
   * se carguen los penales. Es la lista de lo que hay que resolver a mano.
   *
   * Solo entran los partidos empatados sin definicion. Un partido que todavia no se jugo, o una
   * llave que todavia no tiene equipos, NO es una traba: es un torneo en curso. Mezclar las dos
   * cosas convertiria este diagnostico en ruido permanente, y un aviso que siempre esta encendido
   * no avisa nada.
   */
  sinDefinir: Array<{ matchId: string; round: string }>;
};

/*
 * EL PLAN DE AVANCE DEL CUADRO, SIN BASE DE DATOS.
 *
 * Es funcion pura a proposito: recibe el torneo y los partidos, y devuelve que llaves habria que
 * llenar y cuales estan trabadas. No escribe nada. Toda la decision de "quien pasa" vive aca, y
 * por eso se puede probar de verdad.
 *
 * `sinDefinir` es la parte nueva e importante: antes, cuando una ronda no estaba cerrada, la
 * funcion hacia un `return` mudo. Ese silencio es lo que hacia que un torneo trabado pareciera un
 * torneo normal. Ahora la pantalla puede decir "Cuartos 3: falta definir por penales".
 */
export function planearAvanceDeCuadro(
  tournament: ArenaTournament,
  matches: ArenaMatch[],
  teamCount: number
): PlanDeCuadro {
  const updates: PlanDeCuadro["updates"] = [];
  const sinDefinir: PlanDeCuadro["sinDefinir"] = [];
  const labels = getKnockoutRoundLabels(getQualifiedTeamCount(tournament, teamCount));

  labels.forEach((label, index) => {
    const nextLabel = labels[index + 1];
    if (!nextLabel) return;

    const currentRound = matches
      .filter((match) => roundKey(match) === label)
      .sort((a, b) => a.match_order - b.match_order);
    const nextRound = matches
      .filter((match) => roundKey(match) === nextLabel)
      .sort((a, b) => a.match_order - b.match_order);
    if (!currentRound.length) return;

    // Basta con que falte UN ganador para que la ronda siguiente no se pueda armar.
    const pendientes = currentRound
      .map((match) => ({ match, motivo: motivoDeEspera(match) }))
      .filter((item): item is { match: ArenaMatch; motivo: MotivoDeEspera } => item.motivo !== null);

    if (pendientes.length) {
      // La ronda siguiente no se puede armar. Pero solo se REPORTA lo que hay que resolver a
      // mano: un partido sin jugar es un torneo en curso, no un problema.
      pendientes
        .filter((item) => item.motivo === "falta_definir")
        .forEach((item) => sinDefinir.push({ matchId: item.match.id, round: label }));
      return;
    }

    nextRound.forEach((match, matchIndex) => {
      // Si ya tiene equipos, es porque una corrida anterior los puso. No se pisa.
      if (match.home_team_id || match.away_team_id) return;
      const local = currentRound[matchIndex * 2];
      const visitante = currentRound[matchIndex * 2 + 1];
      updates.push({
        matchId: match.id,
        home_team_id: local ? ganadorDeLlave(local)?.teamId ?? null : null,
        away_team_id: visitante ? ganadorDeLlave(visitante)?.teamId ?? null : null
      });
    });
  });

  return { updates, sinDefinir };
}

export async function ensureTournamentFixtures({
  supabase,
  tournament,
  teams
}: {
  supabase: SupabaseLike;
  tournament: ArenaTournament;
  teams: FixtureTeam[];
}) {
  const existing = await supabase.from("matches").select("id").eq("tournament_id", tournament.id).limit(1);
  if (existing.error) throw new Error(existing.error.message);
  if (existing.data?.length) return { created: 0, skipped: true };

  const rows = buildTournamentFixtureRows(tournament, teams);
  if (!rows.length) return { created: 0, skipped: false };

  const inserted = await supabase.from("matches").insert(rows).select("id");
  if (inserted.error) throw new Error(inserted.error.message);

  await supabase.from("tournaments").update({ status: "active" }).eq("id", tournament.id);
  return { created: inserted.data?.length ?? rows.length, skipped: false };
}

export async function advanceTournamentBracket({ supabase, tournamentId }: { supabase: SupabaseLike; tournamentId: string }) {
  const [tournamentResult, teamsResult, tournamentTeamsResult, matchesResult] = await Promise.all([
    supabase.from("tournaments").select("*").eq("id", tournamentId).maybeSingle(),
    supabase.from("teams").select("*"),
    supabase.from("tournament_teams").select("tournament_id,team_id,group_code,seed,status").eq("tournament_id", tournamentId),
    supabase.from("matches").select("*").eq("tournament_id", tournamentId).order("match_order", { ascending: true })
  ]);
  if (tournamentResult.error) throw new Error(tournamentResult.error.message);
  if (teamsResult.error) throw new Error(teamsResult.error.message);
  if (tournamentTeamsResult.error) throw new Error(tournamentTeamsResult.error.message);
  if (matchesResult.error) throw new Error(matchesResult.error.message);

  const tournament = tournamentResult.data as ArenaTournament | null;
  if (!tournament || tournament.format === "league") return { updated: 0 };

  const teamsById = new Map((teamsResult.data as ArenaTeam[]).map((team) => [team.id, team]));
  const tournamentTeams = tournamentTeamsResult.data as Array<{ team_id: string; group_code: string | null; seed: number | null }>;
  const matches = matchesResult.data as ArenaMatch[];
  const updates: Array<Promise<unknown>> = [];

  if (tournament.format === "world_cup") {
    const groupCodes = Array.from(new Set(tournamentTeams.map((team) => team.group_code).filter(Boolean) as string[])).sort();
    const qualifiers: ArenaTeam[] = [];
    groupCodes.forEach((code) => {
      const groupTeamIds = tournamentTeams.filter((team) => team.group_code === code).map((team) => team.team_id);
      const groupTeams = groupTeamIds.map((teamId) => teamsById.get(teamId)).filter((team): team is ArenaTeam => Boolean(team));
      const groupMatches = matches.filter((match) => match.phase === "groups" && match.group_code === code);

      /*
        Aca vivia la segunda copia del calculo de la tabla, y es la mas delicada de las cuatro:
        este `advanceTournamentBracket` no MUESTRA posiciones, las USA para decidir que equipo pasa
        de ronda. Si su copia y la del portal se separaban, el organizador veia una tabla y el
        sistema clasificaba por otra.

        Ahora sale del motor unico. `qualifiedFromGroup` ya devuelve vacio si el grupo no termino,
        asi que no hace falta el chequeo previo que habia aca.
      */
      qualifiers.push(...qualifiedFromGroup(groupTeams, groupMatches, 2));
    });

    const bracketSize = getQualifiedTeamCount(tournament, tournamentTeams.length);

    /*
     * LOS MEJORES TERCEROS.
     *
     * Con 6 zonas de 4 equipos pasan 12 (los dos primeros de cada zona) y el cuadro es de 16: los otros
     * cuatro son los MEJORES TERCEROS, el formato del Mundial de 1986 a 1994. Con 3 zonas de 4 pasan 6
     * y el cuadro es de 8: los 2 mejores terceros, como en la Copa America de 12 equipos.
     *
     * Se comparan entre zonas distintas, asi que se usan los criterios que si se pueden comparar:
     * puntos, diferencia de gol y goles a favor. El enfrentamiento directo no existe entre equipos de
     * zonas diferentes, y por eso no se usa aca.
     */
    const faltanTerceros = Math.min(bracketSize - qualifiers.length, groupCodes.length);
    if (faltanTerceros > 0) {
      const terceros: ArenaTeam[] = [];
      groupCodes.forEach((code) => {
        const groupTeamIds = tournamentTeams.filter((team) => team.group_code === code).map((team) => team.team_id);
        const groupTeams = groupTeamIds.map((teamId) => teamsById.get(teamId)).filter((team): team is ArenaTeam => Boolean(team));
        const groupMatches = matches.filter((match) => match.phase === "groups" && match.group_code === code);
        // La tabla entera de esa zona; el tercero es el de la tercera fila.
        const tercero = qualifiedFromGroup(groupTeams, groupMatches, 0)[2];
        if (tercero) terceros.push(tercero);
      });
      // Los contadores son opcionales en el tipo: sin jugar, valen cero.
      terceros.sort(
        (a, b) =>
          (b.points ?? 0) - (a.points ?? 0) ||
          (b.goalDiff ?? 0) - (a.goalDiff ?? 0) ||
          (b.goalsFor ?? 0) - (a.goalsFor ?? 0) ||
          a.name.localeCompare(b.name)
      );
      qualifiers.push(...terceros.slice(0, faltanTerceros));
    }

    if (qualifiers.length >= bracketSize) {
      const firstRound = getKnockoutRoundLabels(bracketSize)[0];
      const firstRoundMatches = matches.filter((match) => roundKey(match) === firstRound).sort((a, b) => a.match_order - b.match_order);
      const padded = [...qualifiers.slice(0, bracketSize)];
      firstRoundMatches.forEach((match, index) => {
        if (match.home_team_id || match.away_team_id) return;
        updates.push(supabase.from("matches").update({
          home_team_id: padded[index]?.id ?? null,
          away_team_id: padded[padded.length - 1 - index]?.id ?? null
        }).eq("id", match.id));
      });
    }
  }

  /*
   * El avance se PLANEA afuera, en `planearAvanceDeCuadro` (funcion pura), y aca solo se aplica.
   * Antes la decision vivia aca adentro, mezclada con las escrituras, y por eso no tenia ninguna
   * prueba: era imposible de probar sin una base de datos. Separada, la decision se prueba sola y
   * esta funcion queda como lo que es: escribir el plan.
   *
   * Las `trabas` se devuelven en vez de tragarse. Un torneo que no puede avanzar NO es un torneo
   * normal, y hasta ahora era indistinguible de uno.
   */
  const plan = planearAvanceDeCuadro(tournament, matches, tournamentTeams.length);
  plan.updates.forEach((update) => {
    updates.push(supabase.from("matches").update({
      home_team_id: update.home_team_id,
      away_team_id: update.away_team_id
    }).eq("id", update.matchId));
  });

  await Promise.all(updates);
  return { updated: updates.length, sinDefinir: plan.sinDefinir };
}
