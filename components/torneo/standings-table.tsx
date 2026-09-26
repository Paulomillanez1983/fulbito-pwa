import type { StandingsRow } from "@/lib/standings";

/**
 * LA TABLA DE POSICIONES DEL PORTAL
 *
 * POR QUE ES UN <table> Y NO UNA LISTA DE DIVS
 *
 * Antes cada fila era un `div` con cuatro `span` adentro. Visualmente se entiende; para un lector de
 * pantalla es una tira de numeros sin relacion: no hay forma de anunciar "Puntos: 12" porque no hay
 * columnas, solo texto suelto. Con <table>, <thead>, <th scope="col"> y <caption>, el lector dice
 * el encabezado de cada celda y el usuario puede saltar de columna en columna.
 *
 * POR QUE NO HAY UNA VERSION PROPIA DEL CALCULO
 *
 * Las filas llegan ya calculadas desde `lib/standings.ts`, que es el mismo motor que decide que
 * equipo pasa de ronda. Esta pantalla no suma nada por su cuenta: si lo hiciera, el portal podria
 * mostrar una tabla y el sistema clasificar por otra.
 */

type Props = {
  filas: StandingsRow[];
  /** Cuantos puestos clasifican. Cero significa que el torneo no tiene clasificacion definida. */
  clasifican?: number;
  titulo?: string;
};

const NOMBRE_RESULTADO: Record<string, string> = { W: "ganado", D: "empatado", L: "perdido" };

function textoDeForma(forma: StandingsRow["form"]): string {
  if (!forma.length) return "sin partidos jugados";
  return `Ultimos ${forma.length} partidos: ${forma.map((resultado) => NOMBRE_RESULTADO[resultado] ?? resultado).join(", ")}`;
}

export function StandingsTable({ filas, clasifican = 0, titulo }: Props) {
  if (!filas.length) {
    return (
      <article className="tv-seccion">
        <header>
          <span className="tv-kicker">Tabla</span>
          <h2>Posiciones</h2>
        </header>
        <p className="tv-nota">La tabla se completa cuando haya equipos y resultados.</p>
      </article>
    );
  }

  const sinResolver = filas.filter((fila) => fila.tieUnresolved).length;

  return (
    <article className="tv-seccion" aria-labelledby="tv-tabla-titulo">
      <header>
        <span className="tv-kicker">Tabla</span>
        <h2 id="tv-tabla-titulo">Posiciones</h2>
        {clasifican > 0 ? <span className="tv-nota">Clasifican {clasifican === 1 ? "el primero" : `los primeros ${clasifican}`}</span> : null}
      </header>

      <table className="tv-tabla">
        <caption className="tv-solo-lectores">
          {titulo ? `Tabla de posiciones de ${titulo}. ` : "Tabla de posiciones. "}
          Partidos jugados, diferencia de gol, goles a favor, puntos y los ultimos resultados.
        </caption>
        <colgroup>
          <col className="tv-col-dato" />
          <col className="tv-col-equipo" />
          <col className="tv-col-dato" />
          <col className="tv-col-dato" />
          <col className="tv-col-dato" />
          <col className="tv-col-dato" />
          <col className="tv-col-forma" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" title="Posicion">
              <span aria-hidden="true">#</span>
              <span className="tv-solo-lectores">Posicion</span>
            </th>
            <th scope="col">Equipo</th>
            <th scope="col" title="Partidos jugados">
              <span aria-hidden="true">PJ</span>
              <span className="tv-solo-lectores">Partidos jugados</span>
            </th>
            <th scope="col" title="Diferencia de gol">
              <span aria-hidden="true">DG</span>
              <span className="tv-solo-lectores">Diferencia de gol</span>
            </th>
            <th scope="col" title="Goles a favor">
              <span aria-hidden="true">GF</span>
              <span className="tv-solo-lectores">Goles a favor</span>
            </th>
            <th scope="col" title="Puntos">
              <span aria-hidden="true">Pts</span>
              <span className="tv-solo-lectores">Puntos</span>
            </th>
            <th scope="col" title="Ultimos resultados">
              <span aria-hidden="true">Ult.</span>
              <span className="tv-solo-lectores">Ultimos resultados</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((fila) => (
            <tr data-clasifica={clasifican > 0 && fila.position <= clasifican ? "si" : undefined} key={fila.id}>
              <td>{fila.position}</td>
              <td>{fila.name}</td>
              <td>{fila.played}</td>
              <td>{fila.goalDiff > 0 ? `+${fila.goalDiff}` : fila.goalDiff}</td>
              <td>{fila.goalsFor}</td>
              <td className="tv-puntos">{fila.points}</td>
              <td>
                {fila.form.length ? (
                  <span className="tv-forma" role="img" aria-label={textoDeForma(fila.form)}>
                    {fila.form.map((resultado, indice) => (
                      <i aria-hidden="true" data-r={resultado} key={`${fila.id}-${indice}`} />
                    ))}
                  </span>
                ) : (
                  <span className="tv-solo-lectores">sin partidos jugados</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/*
        El aviso de empate sin resolver. No es decoracion: si aparece, la posicion la tiene que
        definir el organizador, porque la tabla no tiene con que desempatar. Antes esto no existia y
        el orden lo ponia el nombre en silencio.
      */}
      {sinResolver >= 2 ? (
        <p className="tv-aviso-empate">
          <span aria-hidden="true">!</span>
          <span>
            Hay {sinResolver} equipos igualados en todos los criterios deportivos. El orden que se ve es alfabetico:
            lo tiene que definir el organizador del torneo.
          </span>
        </p>
      ) : null}

      <div className="tv-leyenda">
        {clasifican > 0 ? (
          <span>
            <i aria-hidden="true" style={{ background: "var(--tv-clasifica)" }} /> Clasifica
          </span>
        ) : null}
        <span>
          <i aria-hidden="true" style={{ background: "var(--tv-vivo)" }} /> Ganado
        </span>
        <span>
          <i aria-hidden="true" style={{ background: "var(--tv-oro)" }} /> Empatado
        </span>
        <span>
          <i aria-hidden="true" style={{ background: "oklch(0.58 0.18 25)" }} /> Perdido
        </span>
      </div>
    </article>
  );
}
