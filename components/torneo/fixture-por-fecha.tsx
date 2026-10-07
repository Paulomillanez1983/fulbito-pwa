"use client";

import { TeamCrest, teamBadgeImage } from "@/components/torneo/piezas-partido";
import { agruparFixturePorFecha, etiquetaDePartido, horaDelPartido } from "@/lib/fixture-por-fecha";
import { getLiveEventWatchUrl } from "@/lib/streaming";
import type { ArenaMatch, LiveStreamEvent } from "@/lib/types";
import { useAhora } from "@/lib/use-ahora";

/**
 * EL FIXTURE EN LINEAS: UNA FECHA POR ENCABEZADO, UN PARTIDO POR LINEA.
 *
 * ---------------------------------------------------------------------------
 * POR QUE UNA LINEA Y NO LA TARJETA COMPLETA
 * ---------------------------------------------------------------------------
 *
 * El dueño lo pidio el 07/10/2026: "despues tenes el fixture del torneo, un partido bajo el otro. Eso
 * tenemos que mejorarlo". Medido en el telefono sobre el deploy anterior, el bloque del fixture media
 * 1.228 px -mas que la ficha entera de un partido-, con cada partido ocupando 175 px.
 *
 * La tarjeta completa gasta 175 px porque trae la ronda, la cancha y la fecha. Y en un fixture ESO ES LO
 * QUE NO CAMBIA: los siete partidos de una fecha se juegan la misma fecha, en la misma cancha, por la
 * misma ronda. Repetir ese dato siete veces es lo que hacia larga la pantalla.
 *
 * Subiendo la fecha al encabezado del grupo, lo que queda por partido es lo que SI cambia: la hora, los
 * dos equipos, el estado y el marcador. Eso entra en una linea, y la fecha deja de estar siete veces
 * para decir una sola cosa. La cuenta esta en `lib/fixture-por-fecha.ts`; aca solo se dibuja.
 *
 * ---------------------------------------------------------------------------
 * LAS TARJETAS COMPLETAS SIGUEN EXISTIENDO
 * ---------------------------------------------------------------------------
 *
 * Esto es SOLO para el fixture. Las listas de "Por jugar" y "Anteriores" siguen usando `MatchTile`, que
 * ahi si tiene sentido: son pocos partidos, de fechas distintas, y de cada uno importa la cancha y la
 * fecha. No se toco ninguna de las dos tarjetas: lo que hacen lo custodian `agenda-separada` y
 * `estado-de-partido`.
 *
 * SIN "use client" NO SE PUEDE: usa `useAhora`, porque el estado de un partido depende de la hora. Antes
 * de montar, `ahora` es null y ningun partido vencido se marca como "sin resultado" -asi el primer
 * dibujado es igual en el servidor y en el navegador, que es el error #418 que este proyecto ya tuvo-.
 */
export function FixturePorFecha({
  partidos,
  liveEventByMatch,
  onOpen
}: {
  partidos: ArenaMatch[];
  /** El vivo de cada partido, buscado por `match_id` (ver `eventosPorPartido`). */
  liveEventByMatch: Map<string, LiveStreamEvent>;
  onOpen: (match: ArenaMatch) => void;
}) {
  const ahora = useAhora();
  const grupos = agruparFixturePorFecha(partidos);
  return (
    <div className="fixture-fechas">
      {grupos.map((grupo) => (
        <section className="fixture-fecha" key={grupo.clave}>
          <header className="fixture-fecha__titulo">
            <span>{grupo.etiqueta}</span>
            <strong>
              {grupo.partidos.length === 1 ? "1 partido" : `${grupo.partidos.length} partidos`}
              {grupo.dia ? ` · ${grupo.dia}` : ""}
            </strong>
          </header>
          <div className="fixture-fecha__lineas">
            {grupo.partidos.map((match) => {
              const liveEvent = liveEventByMatch.get(match.id) ?? null;
              /* Las mismas tres reglas que usan las tarjetas, con la misma precedencia: ver
                 `etiquetaDePartido` en `lib/fixture-por-fecha.ts`. */
              const etiqueta = etiquetaDePartido(match, liveEvent, {
                ahora,
                replayDisponible: liveEvent?.lifecycle_status === "complete" && Boolean(getLiveEventWatchUrl(liveEvent))
              });
              return (
                <button className="fila-fixture" key={match.id} onClick={() => onOpen(match)} type="button">
                  <span className="fila-fixture__hora">{horaDelPartido(match.scheduled_at) ?? "—"}</span>
                  <span className="fila-fixture__equipos">
                    <span className="fila-fixture__lado">
                      {/* El escudo SOLO si hay imagen.
                          Medido en el telefono el 07/10/2026: sin imagen, `TeamCrest` dibuja el nombre
                          corto adentro de un circulo de 22 px, que lo corta a "EQ" -y el nombre ya esta
                          al lado, asi que repetia peor-. Y peor todavia: esos 29 px de escudo mas espacio
                          salian de la columna del nombre, que quedaba en 8 px y se mostraba "EQ..." en vez
                          de "EQ08". Sin escudo cuando no hay escudo, el nombre entra. */}
                      {teamBadgeImage(match.homeTeam) ? <TeamCrest team={match.homeTeam} /> : null}
                      <strong>{match.homeTeam?.short_name ?? "LOC"}</strong>
                    </span>
                    <em>{etiqueta.marcador}</em>
                    <span className="fila-fixture__lado fila-fixture__lado--visita">
                      <strong>{match.awayTeam?.short_name ?? "VIS"}</strong>
                      {teamBadgeImage(match.awayTeam) ? <TeamCrest team={match.awayTeam} /> : null}
                    </span>
                  </span>
                  <b className={`fila-fixture__estado ${etiqueta.clase}`}>{etiqueta.texto}</b>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
