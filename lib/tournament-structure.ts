import type { ArenaMatch, ArenaTeam, ArenaTournament } from "./types.ts";
import { qualifiedFromGroup } from "./standings.ts";
import { zonasDeUnTorneo } from "./draw.ts";

export function nextPowerOfTwo(value: number) {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(2, value))));
}

/**
 * CUANTAS ZONAS TIENE LA COPA.
 *
 * OJO, ACA HABIA UN PROBLEMA GRAVE: esta era una SEGUNDA cuenta de zonas, con la formula vieja escrita
 * a mano (`Math.ceil(equipos / 4)`), mientras el sorteo ya usaba `zonasDeUnTorneo`. Con 8, 16 y 32
 * equipos coincidian por casualidad; con 18 el sorteo armaba 3 zonas y esta cuenta esperaba 5, asi que
 * la llave se armaba sobre un torneo que no existia. Ahora la cuenta es UNA sola, la del sorteo.
 */
export function getWorldCupGroupCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament || tournament.format !== "world_cup") return 0;
  /*
   * LA ESTRUCTURA SALE DEL CAMPO REAL, NO DEL MAXIMO ANUNCIADO.
   *
   * Antes esta cuenta tomaba el MAYOR entre el maximo y los equipos anotados
   * (`Math.max(max_teams, teamCount, 4)`). Consecuencia: una copa anunciada para 16 equipos con 8
   * anotados calculaba 4 zonas... y mostraba 4 zonas de 2 equipos, que no existen. Peor: con 4
   * anotados en una copa de 32 daba 8 zonas y decia que clasificaban 16 equipos, con 4 equipos
   * anotados.
   *
   * Es el caso normal, no el raro: el organizador anuncia 16 y anota de a poco. La pantalla tiene que
   * decir la verdad del campo que hay hoy.
   *
   * Si TODAVIA no hay ningun equipo anotado, se usa el maximo anunciado: es lo unico que se sabe, y
   * es lo que el organizador quiere ver mientras arma la copa.
   */
  const campo = teamCount > 0 ? teamCount : tournament.max_teams ?? 0;
  return zonasDeUnTorneo("world_cup", Math.max(campo, 4));
}

/**
 * CUANTOS MEJORES TERCEROS CLASIFICAN.
 *
 * Con 6 zonas de 4 equipos pasan 12 (los dos primeros de cada zona) y el cuadro es de 16: faltan 4, y
 * esos cuatro son los MEJORES TERCEROS. Es el formato oficial del Mundial de 1986 a 1994.
 * Con 3 zonas de 4 pasan 6 y el cuadro es de 8: clasifican los 2 mejores terceros, que es exactamente
 * el formato de la Copa America de 12 equipos.
 *
 * Nunca pueden ser mas que la cantidad de zonas (de cada zona sale un tercero solo), y si la cuenta no
 * cierra justo, lo que sobra queda como lugar libre, igual que antes.
 */
export function getBestThirdCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament || tournament.format !== "world_cup") return 0;
  const zonas = getWorldCupGroupCount(tournament, teamCount);
  if (zonas < 3) return 0;
  const directos = zonas * 2;
  return Math.min(nextPowerOfTwo(directos) - directos, zonas);
}

export function getQualifiedTeamCount(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament) return nextPowerOfTwo(teamCount);
  if (tournament.format === "world_cup") return nextPowerOfTwo(getWorldCupGroupCount(tournament, teamCount) * 2);
  if (tournament.format === "knockout") return nextPowerOfTwo(tournament.max_teams ?? teamCount);
  return 0;
}

export function getKnockoutBracketSize(tournament?: Pick<ArenaTournament, "max_teams" | "format"> | null, teamCount = 0) {
  if (!tournament) return nextPowerOfTwo(teamCount);
  if (tournament.format === "league") return 0;
  return getQualifiedTeamCount(tournament, teamCount);
}

export function getRoundLabelBySize(size: number) {
  const labels: Record<number, string> = {
    32: "16avos",
    16: "Octavos",
    8: "Cuartos",
    4: "Semis",
    2: "Final"
  };
  return labels[size] ?? `${size} equipos`;
}

export function getKnockoutRoundLabels(bracketSize: number) {
  const labels: string[] = [];
  for (let size = nextPowerOfTwo(bracketSize); size >= 2; size = size / 2) {
    labels.push(getRoundLabelBySize(size));
  }
  return labels;
}

/**
 * SI EL CAMPO ALCANZA PARA SORTEAR.
 *
 * POR QUE EXISTE
 *
 * La ruta del sorteo exigia tener TODOS los equipos del maximo anotados antes de dejar sortear. En un
 * club grande puede andar; en un colegio, no: el profe invita a 16 colegios, consiguen venir 11, y la
 * regla vieja lo dejaba sin torneo por los 5 que no aparecieron. **El requisito que protegia al motor
 * dejaba afuera justo al usuario para el que esta hecha la app.**
 *
 * Lo que si tiene que cumplirse es que el campo alcance para el formato:
 *
 *   - Piso de 4 equipos. Es el piso tecnico del motor: con 3 no hay cuadro posible, y una liga de 3
 *     no dice nada.
 *   - En una copa, que ninguna zona quede con menos de 3 equipos. Una zona de 1 no es una zona: es un
 *     equipo solo esperando. (Hoy `zonasDeUnTorneo` ya garantiza 3 por zona, asi que esto es una red
 *     de seguridad para el dia que esa formula cambie. Se deja a proposito.)
 *
 * La regla vive en UN solo lugar y el motivo trae el NUMERO QUE FALTA, para que el mensaje le diga al
 * organizador que hacer en vez de repetirle un requisito.
 */
export function sePuedeSortearElCampo(
  format: string,
  teamCount: number
): { ok: true } | { ok: false; motivo: string } {
  if (teamCount < 4) {
    return {
      ok: false,
      motivo: `Necesitas al menos 4 equipos para sortear. Hoy hay ${teamCount}.`
    };
  }

  if (format === "world_cup") {
    const zonas = zonasDeUnTorneo("world_cup", teamCount);
    const porZona = Math.floor(teamCount / zonas);
    if (porZona < 3) {
      const faltan = zonas * 3 - teamCount;
      return {
        ok: false,
        motivo:
          `Con ${teamCount} equipos se armarian ${zonas} zonas de ${porZona}, y una zona de menos de ` +
          `3 equipos no es una zona. Agrega ${faltan} equipo${faltan === 1 ? "" : "s"}.`
      };
    }
  }

  return { ok: true };
}

/**
 * Los clasificados de un grupo.
 *
 * El calculo se mudo a `lib/standings.ts`. Aca vivia una de las cuatro copias del mismo codigo, y
 * estas cuatro copias alimentan cosas distintas: esta decide quien avanza en el portal, otra
 * decide quien avanza de verdad en `advanceTournamentBracket`, otra dibuja la tabla publica y
 * otra la del panel de administracion. Teniendo una sola implementacion no pueden divergir.
 *
 * Se mantiene el nombre y la firma para no tocar a quien ya la llama.
 */
export function getQualifiersFromGroup(groupTeams: ArenaTeam[], groupMatches: ArenaMatch[], slots = 2) {
  return qualifiedFromGroup(groupTeams, groupMatches, slots);
}
