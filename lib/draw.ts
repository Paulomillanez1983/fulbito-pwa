import type { ArenaTeam, TournamentFormat } from "@/lib/types";

export type DrawTeam = {
  id: string;
  name: string;
  shortName: string;
  badgeUrl: string | null;
  /**
   * El color del equipo, ya resuelto: el propio si lo tiene y, si no, uno derivado del nombre.
   * Va aca porque el sorteo se guarda como una foto del momento, y esa foto tiene que llevar la
   * identidad de cada equipo: si no, al volver a leerla se pierde y todos quedan del mismo color.
   */
  color?: string | null;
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
    // El color del equipo, tal como esta cargado. La regla de cual se usa -el propio o uno derivado
    // del nombre- la aplica quien guarda (la ruta del sorteo), para que este archivo no dependa de
    // nada: lo cargan las pruebas de logica con `node --test`, que no resuelve los alias `@/`.
    color: team.primary_color ?? null,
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

/**
 * CUANTAS ZONAS (GRUPOS) LE TOCAN A UN TORNEO, SEGUN COMO SE JUEGA DE VERDAD.
 *
 * Esto ya estuvo mal: era `Math.ceil(equipos / 4)`, escrito a mano. Con 8, 16 y 32 equipos -los unicos
 * que ofrecia la aplicacion- daba bien por casualidad, pero con cualquier otra cantidad repartia mal:
 * 18 equipos se partian en 5 zonas de 4 y 3, cuando en el futbol de verdad se arman 3 zonas de 6.
 *
 * COMO SE JUEGA (revisado en las competencias de la region, no inventado):
 *   - Copa Libertadores: 32 equipos en 8 grupos de 4.
 *   - Eliminatorias CONCACAF: 18 selecciones en 3 grupos de 6.
 *   - Torneo Regional Federal Amateur (el torneo amateur mas grande de la Argentina, 332 clubes): la
 *     primera ronda se juega en zonas de 4 y de 3.
 *   - Las copas del mundo: 4 por grupo, y la excepcion mas grande que se acepta son 6 (CONCACAF).
 * De ahi la franja: **nunca menos de 3, nunca mas de 6** por zona.
 *
 * Se elige el tamaño que deja las zonas MAS PAREJAS (que no quede una de 6 y otra de 2, que no se
 * juega), y entre las opciones igual de parejas gana la de 4, que es la medida de las copas.
 * Los tamaños de 8 o 15 que existen en los torneos largos no entran aca: esta funcion es para la fase
 * de zonas que desemboca en eliminatorias, y una zona de 15 no desemboca en nada, es una liga.
 */
const ZONAS_MINIMO_POR_GRUPO = 3;
const ZONAS_MAXIMO_POR_GRUPO = 6;
const ZONAS_MEDIDA_DE_COPA = 4;

/**
 * COMO SE LLAMA UNA ZONA EN PANTALLA.
 *
 * En la Argentina se dice ZONA (Zona A, Zona B): asi lo nombra la Primera Division en su fase de
 * zonas y asi lo nombra el Federal A. "Grupo" quedaba corto para la region y ademas chocaba con la
 * liga, donde la app ya decia "Tabla general". Sale de aca y de ningun otro lado: el tablero, el
 * relator y las piezas de la voz usan esta misma funcion, asi que no se pueden desincronizar.
 */
export const ETIQUETA_DE_ZONA = "Zona";

export function nombreDeZona(codigo: string): string {
  return `${ETIQUETA_DE_ZONA} ${codigo}`;
}

/**
 * CUANTAS ZONAS TIENE UN TORNEO CONCRETO.
 *
 * `zonasDelTorneo` responde por la cantidad de equipos; esto responde por el torneo, porque la LIGA
 * tiene una excepcion que las copas no tienen:
 *
 *   - LIGA de hasta 6 equipos: **una sola tabla general**, sin zonas. Es una liga corta: todos contra
 *     todos en una tabla y listo.
 *   - LIGA de mas de 6: **se juega en zonas**. Nadie arma una liga de ocho equipos en una tabla sola:
 *     en la Argentina la Primera juega en dos zonas y el Federal A en zonas de 4 y de 3. Con 8 equipos
 *     salen 2 zonas de 4, y como hay que repartir los equipos entre las zonas, **esta liga SI lleva
 *     sorteo**.
 *   - COPA y ELIMINATORIA: la cuenta de siempre, segun la cantidad de equipos.
 */
export function zonasDeUnTorneo(format: TournamentFormat, totalEquipos: number): number {
  const planificados = Math.max(totalEquipos, 4);
  const ligaChica = format === "league" && planificados <= ZONAS_MAXIMO_POR_GRUPO;
  return ligaChica ? 1 : zonasDelTorneo(planificados);
}

export function zonasDelTorneo(totalEquipos: number): number {
  const total = Math.max(ZONAS_MINIMO_POR_GRUPO, Math.floor(totalEquipos) || 0);
  let elegido = { zonas: 1, desparejo: Number.POSITIVE_INFINITY };
  for (let medida = ZONAS_MEDIDA_DE_COPA; medida <= ZONAS_MAXIMO_POR_GRUPO; medida += 1) {
    const zonas = Math.max(1, Math.ceil(total / medida));
    const llena = Math.ceil(total / zonas);
    const vacia = Math.floor(total / zonas);
    // Una zona por debajo del minimo no se juega: esa cantidad no sirve.
    if (vacia < ZONAS_MINIMO_POR_GRUPO && zonas > 1) continue;
    const desparejo = llena - vacia;
    const mejor = desparejo < elegido.desparejo;
    // A igual de parejo gana la medida de copa (4); despues, la zona mas chica.
    const empateConCopa = desparejo === elegido.desparejo && medida === ZONAS_MEDIDA_DE_COPA;
    if (mejor || empateConCopa) elegido = { zonas, desparejo };
  }
  return elegido.zonas;
}

/**
 * ¿ESTE TORNEO AMERITA UN SORTEO?
 *
 * Un sorteo sirve para repartir por suerte algo que NO tiene un orden natural: a que zona va cada
 * equipo, o en que lugar de la llave cae. Cuando el orden no lo decide la suerte, el sorteo no existe.
 *
 *   - COPA (zonas + eliminatorias): **si**. Es el caso de manual: en la Libertadores y en los Mundiales
 *     los equipos entran en bombos y se sacan del bolillero para armar las zonas.
 *   - ELIMINATORIA: **si**. Hay que decidir quien cruza con quien y de que lado; eso es suerte.
 *     La excepcion: con 2 equipos hay un solo partido posible, no hay nada que sortear.
 *   - LIGA: **no**. Y esto es lo que estaba mal: la aplicacion corria el bolillero para una liga y todos
 *     los equipos caian en la misma zona, que no quiere decir nada. Una liga no se sortea, se CALENDARIZA:
 *     el fixture de todos contra todos sale de un algoritmo (ida y vuelta, fechas, localia), igual que
 *     en el futbol argentino, donde el fixture de Primera lo arma la AFA, no un bolillero. La tabla es
 *     una sola y no hay lugares que repartir.
 *
 * De ahi sale la regla de producto, con una excepcion que importa:
 *   - LIGA de hasta 6 equipos: NO lleva sorteo. Es una tabla y no hay lugares que repartir.
 *   - LIGA de mas de 6: SI lleva, porque se juega en zonas y hay que repartir los equipos entre ellas
 *     (una liga de ocho equipos son 2 zonas de 4, no una tabla de ocho).
 */
export function ameritaSorteo(format: TournamentFormat, teamCount: number): boolean {
  if (format === "league") return teamCount > ZONAS_MAXIMO_POR_GRUPO;
  if (format === "knockout" && teamCount <= 2) return false;
  return true;
}

/**
 * CUANTAS LLAVES ARMA UN ELIMINATORIO. Los equipos se acomodan en un cuadro de 2, 4, 8, 16 o 32
 * (el proximo tamaño que los contenga) y cada llave lleva dos: 4 equipos -> 2 llaves, 8 -> 4, 16 -> 8,
 * 32 -> 16. Se exporta para que el tablero muestre la misma cantidad de columnas que va a sortear la
 * maquina: si el tablero muestra 8 y el sorteo reparte 16, media pantalla queda sin lugar.
 */
export function llavesDelTorneo(totalEquipos: number): number {
  return Math.max(1, nextPowerOfTwo(Math.max(2, totalEquipos)) / 2);
}

function buildGroups(teams: DrawTeam[], format: TournamentFormat, maxTeams?: number | null, scope: DrawScope = "full") {
  if (format === "knockout") return [];
  const plannedTeams = Math.max(teams.length, maxTeams ?? 0, 4);
  const groupCount = zonasDeUnTorneo(format, plannedTeams);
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
    /*
     * LOS MEJORES TERCEROS ENTRAN AL CUADRO.
     *
     * Con 6 zonas de 4 equipos pasan 12 (los dos primeros de cada zona) y el cuadro es de 16: esos
     * cuatro lugares que faltan NO son libres, son de los mejores terceros, como en el Mundial de 1986
     * a 1994. Con 3 zonas de 4 pasan 6 y el cuadro es de 8: entran los 2 mejores terceros, como en la
     * Copa America de 12 equipos.
     *
     * Se marcan "3-1", "3-2"... (el primero, el segundo mejor tercero) porque en el sorteo todavia no
     * se jugo nada: quien sea ese equipo se sabe recien cuando terminen las zonas, y de eso se ocupa
     * `advanceTournamentBracket` en lib/fixtures.ts.
     */
    const faltan = bracketSize - qualifiedSlots.length;
    const terceros = Math.min(faltan, groups.length);
    const padded = [
      ...qualifiedSlots,
      ...Array.from({ length: terceros }, (_, index) => `3-${index + 1}`),
      ...Array.from({ length: faltan - terceros }, () => "Libre")
    ];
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
 * Son los lugares que el sorteo puede llegar a anunciar: "Zona A", "Llave 3", "local". Se usan para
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

  const destinos = grupos.map((grupo) => nombreDeZona(grupo.code));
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
