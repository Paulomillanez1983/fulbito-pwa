"use client";

import type { ArenaMatch, ArenaTeam } from "@/lib/types";
import { armarCuadro, totalDeLlaves, type EquipoDeLlave } from "@/lib/cuadro-de-llaves";
import { ganadorDeLlave } from "@/lib/fixtures";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";

/*
  EL CUADRO DE LLAVES, ADENTRO DE LA APP.

  POR QUE EXISTE
  --------------
  Un torneo de eliminacion directa se dibuja como cuadro en el sorteo y en el tablero que sale al aire:
  los dos salen de `lib/cuadro-de-llaves.ts`. La pestaña de torneos, en cambio, mostraba ESE MISMO
  torneo como una tabla de equipos con cero puntos. Era lo mismo diagramado de dos formas distintas.

  NO ES UN MOTOR NUEVO. La forma del arbol la arma `armarCuadro` -el mismo modulo del sorteo- y quien
  pasa de ronda lo decide `ganadorDeLlave`, el mismo que usa la base para avanzar la llave. Aca solo se
  pone en pantalla: una columna por ronda, de octavos a la final, con el cruce y el ganador marcado.

  Cuando el torneo todavia no se jugo, las rondas de adelante no tienen equipos: `armarCuadro` las deja
  como plazas ("Gan. 1"). Es exactamente lo que se ve en el sorteo, y por eso se reusa en vez de
  inventar equipos que no existen.
*/

type Props = {
  torneo: string;
  equipos: ArenaTeam[];
  partidos: ArenaMatch[];
  onAbrirEquipo?: (teamId: string) => void;
};

/** Una ficha de la llave: lo que el cuadro necesita dibujar, mas el id para poder abrir el equipo. */
type Ficha = EquipoDeLlave & { teamId: string | null };

/** La ronda de un partido, con el vocabulario de una copa. Vacio = no es un partido de llave. */
function rondaDeLlave(match: ArenaMatch): string {
  const texto = `${match.phase} ${match.round_name}`.toLowerCase();
  if (texto.includes("16") || texto.includes("dieciseis")) return "16avos";
  if (texto.includes("octav")) return "Octavos";
  if (texto.includes("cuart")) return "Cuartos";
  if (texto.includes("semi")) return "Semis";
  if (texto.includes("final")) return "Final";
  return "";
}

/** De la ronda mas ancha a la final: es el orden en que se lee un cuadro. */
const ORDEN_DE_RONDA = ["16avos", "Octavos", "Cuartos", "Semis", "Final"];

function badgeDe(team?: ArenaTeam | null): string {
  return team?.badge_icon_url || team?.badge_url || team?.badge_card_url || "";
}

function Escudo({ teamId, badgeUrl, shortName, equiposPorId }: { teamId: string | null; badgeUrl: string | null; shortName: string; equiposPorId: Map<string, ArenaTeam> }) {
  const team = teamId ? equiposPorId.get(teamId) ?? null : null;
  return (
    <span
      className="team-crest"
      data-frame-shape={storedImageFrameShape(team?.badge_frame, "shield")}
      style={{ "--crest": team?.primary_color ?? "#eec15c", ...storedImageFrameCssVars(team?.badge_frame, "shield") } as React.CSSProperties}
    >
      {badgeUrl ? <img alt="" src={badgeUrl} /> : <b>{shortName.slice(0, 3)}</b>}
    </span>
  );
}

export function CuadroDeLlavesBoard({ torneo, equipos, partidos, onAbrirEquipo }: Props) {
  const equiposPorId = new Map(equipos.map((equipo) => [equipo.id, equipo]));

  /** Un equipo del cuadro. Sin equipo, es una plaza: NUNCA se inventa un clasificado. */
  function ficha(match: ArenaMatch, esLocal: boolean): Ficha {
    const teamId = (esLocal ? match.home_team_id : match.away_team_id) ?? null;
    const team = (esLocal ? match.homeTeam : match.awayTeam) ?? (teamId ? equiposPorId.get(teamId) ?? null : null);
    if (!team) return { teamId: null, shortName: "POR DEFINIR", badgeUrl: null, plaza: "" };
    return { teamId: team.id, shortName: team.short_name || team.name, badgeUrl: badgeDe(team), plaza: "" };
  }

  // Los partidos de llave, ronda por ronda, en el orden en que se juegan.
  const porRonda = new Map<string, ArenaMatch[]>();
  partidos.forEach((match) => {
    const ronda = rondaDeLlave(match);
    if (!ronda) return;
    porRonda.set(ronda, [...(porRonda.get(ronda) ?? []), match]);
  });
  const rondasReales = ORDEN_DE_RONDA.filter((ronda) => porRonda.has(ronda)).map((ronda) => ({
    partidos: [...(porRonda.get(ronda) ?? [])].sort((left, right) => left.match_order - right.match_order)
  }));

  if (!rondasReales.length) {
    return (
      <section className="tm-vacio">
        <p>Este torneo se juega por eliminacion directa. El cuadro aparece cuando el sorteo reparta los cruces.</p>
      </section>
    );
  }

  /*
    El arbol sale de `armarCuadro`, el motor del sorteo: con los cruces de la primera ronda arma todas
    las rondas hasta la final. Despues se superpone lo REAL: cada partido que ya existe en la base
    reemplaza a su plaza. Asi el cuadro crece solo y no hay una segunda cuenta de la estructura.
  */
  const cuadro = armarCuadro(rondasReales[0].partidos.map((match) => ({ local: ficha(match, true), visitante: ficha(match, false) })));
  const rondas = cuadro.rondas.map((ronda, indice) => ({
    nombre: ronda.nombre,
    partidos: ronda.partidos.map((plaza, posicion) => {
      const match = rondasReales[indice]?.partidos[posicion] ?? null;
      return match
        ? { local: ficha(match, true), visitante: ficha(match, false), match }
        : { local: { ...plaza.local, teamId: null } as Ficha, visitante: { ...plaza.visitante, teamId: null } as Ficha, match: null };
    })
  }));

  const final = rondas[rondas.length - 1];
  const campeonId = final ? final.partidos.map((partido) => (partido.match ? ganadorDeLlave(partido.match)?.teamId ?? null : null)).find(Boolean) ?? null : null;
  const campeon = campeonId ? equiposPorId.get(campeonId) ?? null : null;

  return (
    <section className="tm-cuadro" aria-label={`Cuadro de llaves de ${torneo}`}>
      <header className="tm-cuadro__cabecera">
        <span className="tm-kicker">Eliminacion directa</span>
        <h2>Cuadro de llaves</h2>
        <p className="tm-nota">
          {rondas.length} {rondas.length === 1 ? "ronda" : "rondas"} / {totalDeLlaves(cuadro.rondas)} {totalDeLlaves(cuadro.rondas) === 1 ? "llave" : "llaves"}
          {campeon ? ` / Campeon: ${campeon.short_name || campeon.name}` : ""}
        </p>
      </header>

      <div className="tm-cuadro__grilla">
        {rondas.map((ronda, indice) => (
          <article className="tm-cuadro__ronda" key={`${ronda.nombre}-${indice}`}>
            <h3>
              {ronda.nombre}
              <b>{ronda.partidos.length}</b>
            </h3>
            <ol>
              {ronda.partidos.map((partido, posicion) => {
                const ganadorId = partido.match ? ganadorDeLlave(partido.match)?.teamId ?? null : null;
                const jugado = Boolean(partido.match && partido.match.status === "final");
                return (
                  <li className="tm-llave" data-jugado={jugado ? "si" : undefined} key={`${indice}-${posicion}`}>
                    {([partido.local, partido.visitante] as Ficha[]).map((lado, fila) => {
                      const goles = partido.match ? (fila === 0 ? partido.match.home_score : partido.match.away_score) : null;
                      const penales = partido.match ? (fila === 0 ? partido.match.home_penalties : partido.match.away_penalties) : null;
                      return (
                        <button
                          className="tm-llave__fila"
                          data-gana={ganadorId && ganadorId === lado.teamId ? "si" : undefined}
                          disabled={!lado.teamId || !onAbrirEquipo}
                          key={fila}
                          onClick={() => lado.teamId && onAbrirEquipo?.(lado.teamId)}
                          type="button"
                        >
                          <Escudo badgeUrl={lado.badgeUrl ?? null} equiposPorId={equiposPorId} shortName={lado.shortName} teamId={lado.teamId} />
                          <strong>{lado.shortName}</strong>
                          {goles !== null ? (
                            <b className="tm-llave__goles">
                              {goles}
                              {penales !== null && penales !== undefined ? <small>({penales})</small> : null}
                            </b>
                          ) : (
                            <i className="tm-llave__vs">VS</i>
                          )}
                        </button>
                      );
                    })}
                  </li>
                );
              })}
            </ol>
          </article>
        ))}
      </div>
    </section>
  );
}
