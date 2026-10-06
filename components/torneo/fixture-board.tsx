import type { ReactNode } from "react";
import type { ArenaMatch } from "@/lib/types";
import { estadoVisibleDe, etiquetaDeEstado, type EstadoVisible } from "@/lib/estado-de-partido";

/**
 * EL FIXTURE DEL TORNEO, AGRUPADO POR FECHA
 *
 * POR QUE AGRUPADO Y NO UNA LISTA
 *
 * La version anterior imprimia todos los partidos en una lista larga y plana. En un torneo de liga
 * de 12 equipos eso son 66 partidos seguidos: para saber como salio la fecha pasada habia que
 * scrollear y leer la etiqueta chica de cada renglon. Agrupado por fecha, la fecha es una unidad y
 * se puede saltar a ella desde la tira de arriba.
 *
 * POR QUE EL ESTADO DEL PARTIDO SE DEDUCE Y NO SE LEE
 *
 * `match_status` tiene ocho valores y no todos significan lo mismo para quien mira el portal. Aca
 * alcanza con tres: termino, se esta jugando, o todavia no empezo. Y "se esta jugando" no es un
 * estado guardado: es que hay marcador y el partido no cerro. Deducirlo asi hace que un partido en
 * curso se vea en vivo aunque nadie haya tocado el estado, que es lo que pasa de verdad cuando el
 * operador carga un gol desde la cancha.
 */

/** Lo minimo que necesita esta pantalla, declarado aca para no arrastrar tipos mas grandes. */
export type PartidoDelPortal = Pick<
  ArenaMatch,
  | "id"
  | "round_name"
  | "group_code"
  | "phase"
  | "status"
  | "home_team_id"
  | "away_team_id"
  | "home_score"
  | "away_score"
  | "scheduled_at"
  | "match_order"
>;

export type EventoDelPortal = {
  id: string;
  match_id: string;
  team_id: string | null;
  player_id: string | null;
  event_kind: string;
  minute: number | null;
  created_at: string;
};

export type EquipoDelPortal = { id: string; name: string; short_name: string | null };
export type JugadorDelPortal = { id: string; display_name: string | null };

type Props = {
  partidos: PartidoDelPortal[];
  equipos: Map<string, EquipoDelPortal>;
  eventos: EventoDelPortal[];
  jugadores: Map<string, JugadorDelPortal>;
  /** Los nombres legibles de cada tipo de evento, que ya vienen del servidor. */
  etiquetas: Record<string, string>;
  /**
   * Un hueco en el encabezado para el indicador de "en vivo".
   *
   * Entra como children y no como componente adentro para que este archivo siga siendo de servidor:
   * lo unico que necesita cliente es el indicador, y asi el fixture entero se renderiza una vez en
   * el servidor y no viaja como JavaScript.
   */
  vivo?: ReactNode;
};

/*
  El estado ya no se deduce aca: lo resuelve `lib/estado-de-partido.ts`, que ademas mira la fecha.
  Antes eran tres estados y el tercero — "programado" — se usaba tambien para los partidos cuya fecha
  ya habia pasado sin resultado: un partido del 29 de septiembre seguia diciendo "programado" el 6 de
  octubre. Ahora ese caso es "sin-resultado", y los dos estados que el modelo ya declaraba y nadie
  usaba — aplazado y suspendido — tambien se muestran.

  ESTE ARCHIVO ES DE SERVIDOR, Y ESO IMPORTA. El estado depende de la hora actual, y el servidor y el
  navegador tienen horas distintas: si este componente tambien se dibujara en el cliente, un partido
  cerca del limite de los dos dias saldria "programado" de un lado y "sin resultado" del otro, y React
  tiraria la hidratacion (el mismo error #418 que ya nos costo caro). Como el estado se calcula UNA vez,
  en el servidor, el HTML sale ya correcto y nadie lo vuelve a calcular.
*/
type EstadoPartido = EstadoVisible;

const formatoFecha = new Intl.DateTimeFormat("es-AR", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  // Se fija la zona a proposito: el servidor puede estar en UTC y el navegador en Buenos Aires, y
  // una hora distinta entre los dos rompe la hidratacion de React.
  timeZone: "America/Argentina/Buenos_Aires"
});

function estadoDe(partido: PartidoDelPortal): EstadoPartido {
  return estadoVisibleDe(partido);
}

function marcadorDe(partido: PartidoDelPortal): string {
  const estado = estadoDe(partido);
  if (estado === "programado") return "vs";
  // Un partido que no se jugo no tiene 0 a 0: no hubo resultado que mostrar. Mostrar ceros seria
  // inventar un empate.
  if (estado === "final" || estado === "en-juego") return `${partido.home_score ?? 0} - ${partido.away_score ?? 0}`;
  return "s/r";
}

function tituloDeRonda(partido: PartidoDelPortal): string {
  if (partido.round_name) {
    return partido.group_code ? `${partido.round_name} / Grupo ${partido.group_code}` : partido.round_name;
  }
  return partido.group_code ? `Grupo ${partido.group_code}` : partido.phase;
}

/** El id del ancla, para poder saltar desde la tira de fechas. */
function anclaDeRonda(partido: PartidoDelPortal, indice: number): string {
  const base = (partido.round_name || partido.group_code || partido.phase || "fecha")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `fecha-${base || "sin-nombre"}-${indice}`;
}

/** Agrupa por ronda conservando el orden en que se juegan. */
function agruparPorRonda(partidos: PartidoDelPortal[]) {
  const ordenados = [...partidos].sort((izquierda, derecha) => izquierda.match_order - derecha.match_order);
  const rondas: Array<{ clave: string; titulo: string; ancla: string; partidos: PartidoDelPortal[] }> = [];

  ordenados.forEach((partido) => {
    const titulo = tituloDeRonda(partido);
    const ultima = rondas[rondas.length - 1];
    if (ultima && ultima.titulo === titulo) {
      ultima.partidos.push(partido);
      return;
    }
    rondas.push({ clave: `${titulo}-${rondas.length}`, titulo, ancla: anclaDeRonda(partido, rondas.length), partidos: [partido] });
  });

  return rondas;
}

export function FixtureBoard({ partidos, equipos, eventos, jugadores, etiquetas, vivo }: Props) {
  if (!partidos.length) {
    return (
      <article className="tv-seccion">
        <header>
          <span className="tv-kicker">Fixture</span>
          <h2>Partidos</h2>
        </header>
        <p className="tv-nota">El fixture todavia no fue publicado.</p>
      </article>
    );
  }

  const rondas = agruparPorRonda(partidos);
  const enJuego = partidos.filter((partido) => estadoDe(partido) === "en-juego").length;

  return (
    <article className="tv-seccion" aria-labelledby="tv-fixture-titulo">
      <header>
        <span className="tv-kicker">Fixture</span>
        <h2 id="tv-fixture-titulo">Partidos</h2>
        {enJuego > 0 ? (
          <span className="tv-nota">
            <span aria-hidden="true" className="tv-vivo-punto" /> {enJuego === 1 ? "Un partido en juego" : `${enJuego} partidos en juego`}
          </span>
        ) : (
          <span className="tv-nota">{partidos.length} partidos</span>
        )}
        {vivo}
      </header>

      {/* La tira de fechas es un atajo, no la unica forma de navegar: cada ronda tiene su titulo
          abajo y se llega igual con el scroll o con el teclado. */}
      <nav className="tv-fechas-tira" aria-label="Ir a una fecha">
        {rondas.map((ronda) => (
          <a href={`#${ronda.ancla}`} key={ronda.clave}>
            {ronda.partidos.some((partido) => estadoDe(partido) === "en-juego") ? (
              <span aria-hidden="true" className="tv-vivo-punto" />
            ) : null}{" "}
            {ronda.titulo}
          </a>
        ))}
      </nav>

      {rondas.map((ronda) => (
        <section className="tv-ronda" id={ronda.ancla} key={ronda.clave}>
          <h3 className="tv-ronda-titulo">{ronda.titulo}</h3>
          <ol className="tv-partidos">
            {ronda.partidos.map((partido) => {
              const local = partido.home_team_id ? equipos.get(partido.home_team_id) ?? null : null;
              const visita = partido.away_team_id ? equipos.get(partido.away_team_id) ?? null : null;
              const estado = estadoDe(partido);
              const delPartido = eventos
                .filter((evento) => evento.match_id === partido.id)
                .sort(
                  (izquierda, derecha) =>
                    (izquierda.minute ?? 999) - (derecha.minute ?? 999) ||
                    new Date(izquierda.created_at).getTime() - new Date(derecha.created_at).getTime()
                );

              return (
                <li className="tv-partido" data-estado={estado} key={partido.id}>
                  <span className="tv-equipo">
                    <strong>{local?.short_name || local?.name || "Local"}</strong>
                    {estado === "en-juego" ? <small>Jugando</small> : null}
                    {/* Que el estado se VEA, no solo que se lea con un lector de pantalla: un partido
                        que no se jugo tiene que distinguirse de uno que todavia no empezo. */}
                    {estado === "sin-resultado" || estado === "aplazado" || estado === "suspendido" ? (
                      <small>{etiquetaDeEstado(estado)}</small>
                    ) : null}
                  </span>

                  <span className="tv-marcador">
                    {marcadorDe(partido)}
                    <span className="tv-solo-lectores">
                      {estado === "programado"
                        ? `Partido programado para el ${formatoFecha.format(new Date(partido.scheduled_at ?? Date.now()))}`
                        : estado === "final" || estado === "en-juego"
                          ? `Resultado: ${partido.home_score ?? 0} a ${partido.away_score ?? 0}`
                          : `${etiquetaDeEstado(estado)}: estaba para el ${formatoFecha.format(new Date(partido.scheduled_at ?? Date.now()))}`}
                    </span>
                  </span>

                  <span className="tv-equipo tv-equipo--visita">
                    <strong>{visita?.short_name || visita?.name || "Visitante"}</strong>
                    <small>{formatoFecha.format(new Date(partido.scheduled_at ?? Date.now()))}</small>
                  </span>

                  {delPartido.length ? (
                    <ul className="tv-eventos">
                      {delPartido.slice(0, 6).map((evento) => {
                        const jugador = evento.player_id ? jugadores.get(evento.player_id) ?? null : null;
                        const equipo = evento.team_id ? equipos.get(evento.team_id) ?? null : null;
                        return (
                          <li data-kind={evento.event_kind} key={evento.id}>
                            <b>{evento.minute !== null ? `${evento.minute}'` : "--"}</b>
                            <span>{etiquetas[evento.event_kind] ?? evento.event_kind}</span>
                            <span>{jugador?.display_name || equipo?.short_name || "Acta"}</span>
                          </li>
                        );
                      })}
                      {delPartido.length > 6 ? <li>+{delPartido.length - 6}</li> : null}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </article>
  );
}
