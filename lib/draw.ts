import type { ArenaTeam, TournamentFormat } from "@/lib/types";

export type DrawTeam = {
  id: string;
  name: string;
  shortName: string;
  badgeUrl: string | null;
  badgeFrame?: Record<string, unknown> | null;
};

export type DrawGroup = {
  code: string;
  teams: DrawTeam[];
};

export type DrawMatchSlot = {
  round: string;
  label: string;
  home: string;
  away: string;
};

export type DrawResult = {
  seed: string;
  algorithm: "bolillero_v1";
  teams: DrawTeam[];
  groups: DrawGroup[];
  bracket: DrawMatchSlot[];
};

type DrawScope = "full" | "groups";

const groupCodes = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

function hashSeed(seed: string) {
  let hash = 1779033703 ^ seed.length;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  return () => {
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    return (hash ^= hash >>> 16) >>> 0;
  };
}

function seededRandom(seed: string) {
  let state = hashSeed(seed)();
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], seed: string) {
  const random = seededRandom(seed);
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [next[index], next[target]] = [next[target], next[index]];
  }
  return next;
}

function nextPowerOfTwo(value: number) {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(2, value))));
}

function teamToDrawTeam(team: ArenaTeam): DrawTeam {
  return {
    id: team.id,
    name: team.name,
    shortName: team.short_name,
    badgeUrl: team.badge_card_url || team.badge_icon_url || team.badge_url,
    badgeFrame: team.badge_frame ?? null
  };
}

function buildBolilleroGroupIndex(index: number, groupCount: number) {
  if (groupCount <= 1) return 0;
  const row = Math.floor(index / groupCount);
  const column = index % groupCount;
  return row % 2 === 0 ? column : groupCount - 1 - column;
}

function buildBolilleroBracketOrder(bracketSize: number) {
  const matchCount = bracketSize / 2;
  const homeSlots = Array.from({ length: matchCount }, (_, index) => index);
  const awaySlots = Array.from({ length: matchCount }, (_, index) => bracketSize - 1 - index);
  return [...homeSlots, ...awaySlots];
}

function buildGroups(teams: DrawTeam[], format: TournamentFormat, maxTeams?: number | null, scope: DrawScope = "full") {
  if (format === "knockout") return [];
  const plannedTeams = Math.max(teams.length, maxTeams ?? 0, 4);
  const groupCount = format === "league" && scope === "full" ? 1 : Math.max(1, Math.ceil(plannedTeams / 4));
  const groups: DrawGroup[] = Array.from({ length: groupCount }, (_, index) => ({
    code: groupCodes[index] ?? String(index + 1),
    teams: []
  }));
  teams.forEach((team, index) => {
    groups[buildBolilleroGroupIndex(index, groups.length)].teams.push(team);
  });
  return groups;
}

function buildBracket(teams: DrawTeam[], format: TournamentFormat, groups: DrawGroup[], scope: DrawScope = "full") {
  if (scope === "groups") return [];
  if (format === "league") return [];

  if (format === "world_cup" && groups.length > 1) {
    const qualifiedSlots = groups.flatMap((group) => [`1${group.code}`, `2${group.code}`]);
    const bracketSize = nextPowerOfTwo(qualifiedSlots.length);
    const padded = [...qualifiedSlots, ...Array.from({ length: bracketSize - qualifiedSlots.length }, () => "Libre")];
    return Array.from({ length: bracketSize / 2 }, (_, index) => ({
      round: bracketSize === 16 ? "Octavos" : bracketSize === 8 ? "Cuartos" : `${bracketSize} clasificados`,
      label: `Llave ${index + 1}`,
      home: padded[index],
      away: padded[padded.length - 1 - index]
    }));
  }

  const bracketSize = nextPowerOfTwo(teams.length);
  const padded = Array.from({ length: bracketSize }, () => "Libre");
  const slotOrder = buildBolilleroBracketOrder(bracketSize);
  teams.forEach((team, index) => {
    padded[slotOrder[index] ?? index] = team.shortName;
  });
  return Array.from({ length: bracketSize / 2 }, (_, index) => ({
    round: bracketSize === 16 ? "Octavos" : bracketSize === 8 ? "Cuartos" : bracketSize === 4 ? "Semis" : "Final",
    label: `Llave ${index + 1}`,
    home: padded[index],
    away: padded[padded.length - 1 - index]
  }));
}

/**
 * LOS DESTINOS POSIBLES DE UN TORNEO, EN PALABRAS.
 *
 * Son los lugares que el sorteo puede llegar a anunciar: "Grupo A", "Llave 3", "local". Se usan para
 * preparar las PIEZAS DE VOZ antes del sorteo (no se puede generar voz al aire), asi que la lista
 * tiene que ser EXACTAMENTE la del torneo que se va a sortear: si falta un destino, esa bolilla se
 * queda sin voz propia; si sobran, se gasta tiempo y bateria del telefono generando audio que nadie
 * va a escuchar.
 *
 * POR QUE NO ES UNA LISTA ESCRITA A MANO (esto se hizo mal una vez): los torneos no son todos iguales.
 * La aplicacion admite ligas de 4 a 32 equipos, copas de 8, 16 o 32 y eliminatorias de 4, 8, 16 o 32,
 * y las reglas de como se reparten son las de esta misma funcion de al lado:
 *   - liga: una sola tabla general (el grupo se guarda VACIO: ver fixtures.ts, `group_code: null`).
 *   - copa: grupos de 4 (8 -> 2 grupos, 16 -> 4, 32 -> 8).
 *   - eliminatoria: cruces de a dos (4 -> 2 llaves, 8 -> 4, 16 -> 8, 32 -> 16).
 * Escribir esa cuenta a mano significa que el dia que cambie el tope de equipos hay que acordarse de
 * tocar este archivo tambien. En cambio aca se arma un torneo de mentira con la misma cantidad de
 * equipos y se le pregunta a `buildGroups` y a `buildBracket` -las funciones que arman el sorteo de
 * verdad- que destinos salieron. Si mañana cambian las reglas, esto las sigue solo.
 */
export function destinosPosibles({
  format,
  maxTeams,
  teamCount
}: {
  format: TournamentFormat;
  maxTeams?: number | null;
  teamCount: number;
}): string[] {
  const planificados = Math.max(teamCount, maxTeams ?? 0, 4);
  const deMentira: DrawTeam[] = Array.from({ length: planificados }, (_, index) => ({
    id: `destino-${index}`,
    name: `Equipo ${index + 1}`,
    shortName: `E${index + 1}`,
    badgeUrl: null
  }));
  // La copa sortea primero los grupos; la eliminatoria y la liga van al cuadro completo.
  const scope: DrawScope = format === "world_cup" ? "groups" : "full";
  const grupos = buildGroups(deMentira, format, maxTeams, scope);
  const bracket = buildBracket(deMentira, format, grupos, scope);

  const destinos = grupos.map((grupo) => `Grupo ${grupo.code}`);
  destinos.push(...bracket.map((slot) => slot.label));
  // El lado de la llave se canta aparte ("Llave 6" + "local").
  if (bracket.length) destinos.push("local", "visitante");
  // Y esto es lo que devuelve el sorteo si un equipo no entro en ninguna parte.
  destinos.push("Sin asignar");
  return [...new Set(destinos)];
}

export function buildTournamentDraw({
  teams,
  format,
  maxTeams,
  seed,
  scope = "full"
}: {
  teams: ArenaTeam[];
  format: TournamentFormat;
  maxTeams?: number | null;
  seed: string;
  scope?: DrawScope;
}): DrawResult {
  const drawTeams = shuffle(teams.map(teamToDrawTeam), seed);
  const groups = buildGroups(drawTeams, format, maxTeams, scope);
  const bracket = buildBracket(drawTeams, format, groups, scope);
  return {
    seed,
    algorithm: "bolillero_v1",
    teams: drawTeams,
    groups,
    bracket
  };
}
