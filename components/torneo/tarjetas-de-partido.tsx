"use client";

import type { ReactNode } from "react";
import { Share2 } from "lucide-react";

import { TeamCrest, formatDate, matchRoundLabel } from "@/components/torneo/piezas-partido";
import { estadoVisibleDe } from "@/lib/estado-de-partido";
import { getLiveEventWatchUrl } from "@/lib/streaming";
import type { ArenaMatch, FriendlyMatch, LiveStreamEvent } from "@/lib/types";
import { useAhora } from "@/lib/use-ahora";

/**
 * LAS DOS TARJETAS QUE MUESTRAN UN PARTIDO EN UNA LISTA.
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * `components/arena-experience.tsx` tiene un tope de 270.000 bytes que ocho pruebas vigilan, porque es
 * lo que aguanta el navegador del telefono. Y el propio mensaje de esas pruebas dice que el archivo
 * "tiene que seguir bajando". Estas dos tarjetas vivian adentro y no son la pantalla: son una pieza que
 * cualquier lista de partidos usa. Sacarlas deja lugar para lo que si hay que cambiar.
 *
 * LA DEPENDENCIA VA EN UNA SOLA DIRECCION
 *
 * Este archivo NO importa nada de `arena-experience`: si lo hiciera, los dos modulos se importarian
 * mutuamente. Por eso la tarjeta del amistoso recibe hechas las dos cosas que sabe la pantalla —el
 * texto para compartir y el estado ya resuelto— en vez de calcularlas por su cuenta. Asi la regla del
 * estado y el texto del enlace siguen viviendo en UN solo lugar (la pantalla), y aca solo se dibuja.
 */

/**
 * LA TARJETA DEL AMISTOSO, CON SU VIVO Y SU REPLAY COMO LA DE TORNEO.
 *
 * POR QUE AHORA RECIBE EL EVENTO. Medido el 06/10/2026, con el dueño del canal reclamando que el replay de
 * su amistoso no aparecia en ningun lado: el amistoso se habia transmitido, el vivo estaba, y esta tarjeta
 * NO tenia forma de mostrarlo -era la unica de las dos que no recibia `liveEvent`-. La de torneo muestra
 * EN VIVO, REPLAY o PROGRAMADO desde siempre; la del amistoso solo mostraba "Final" o "Confirmado", asi que
 * un amistoso transmitido se veia igual que uno que nunca tuvo camara.
 *
 * Se le da el MISMO trato y con las MISMAS reglas que a la de torneo -los tres estados y el texto del
 * enlace salen de las mismas lineas, no de una copia-, porque son dos formas de lo mismo: un partido que
 * puede estar al aire o tener video guardado.
 */
export function FriendlyMatchTile({
  match,
  liveEvent,
  onOpen,
  shareHref,
  status
}: {
  match: FriendlyMatch;
  /** El vivo de ESE amistoso: se busca por `friendly_match_id` (ver `eventosPorPartido`). */
  liveEvent?: LiveStreamEvent | null;
  onOpen: () => void;
  /** El enlace de WhatsApp ya armado por la pantalla: el texto vive en un solo lugar. */
  shareHref: string;
  /** El estado ya resuelto: un amistoso sin rival vuelve a "open" (ver `friendlyResolvedStatus`). */
  status: FriendlyMatch["status"];
}) {
  const isFinal = status === "final";
  const isOpen = status === "open";
  const isLive = liveEvent?.lifecycle_status === "live" || liveEvent?.lifecycle_status === "testing";
  const hasReplay = liveEvent?.lifecycle_status === "complete" && Boolean(getLiveEventWatchUrl(liveEvent));
  const isScheduledLive = liveEvent?.lifecycle_status === "scheduled" || liveEvent?.lifecycle_status === "ready";
  return (
    <article className="match-tile match-tile--friendly">
      <button className="match-tile__main" onClick={onOpen} type="button">
        <div className="match-tile__meta">
          <span className="match-tile__kind match-tile__kind--friendly">Amistoso</span>
          <b className={isLive ? "is-live" : hasReplay ? "has-replay" : isScheduledLive ? "is-scheduled" : ""}>
            {isLive ? "En vivo" : hasReplay ? "Replay" : isScheduledLive ? "Programado" : isOpen ? "Esperando rival" : isFinal ? "Final" : "Confirmado"}
          </b>
        </div>
        <div className="match-tile__teams">
          <div><TeamCrest team={match.homeTeam} /><strong>{match.homeTeam?.short_name ?? "LOC"}</strong></div>
          {/*
          El marcador con los dos lados SIEMPRE con un numero.

          Medido el 06/10/2026 en el telefono del dueño: el amistoso que acababa de transmitir decia
          "3 - null". El segundo lado viene vacio en la base cuando el resultado se guardo a medias, y
          el null se dibujaba tal cual. Donde no hay numero, va un cero: es lo que dice el marcador en
          vivo del mismo partido (3 - 0), asi que ademas deja de verse roto, deja de contradecirlo.
        */}
        <em>{isFinal ? `${match.home_score ?? 0} - ${match.away_score ?? 0}` : "VS"}</em>
          <div><TeamCrest team={match.awayTeam} /><strong>{match.awayTeam?.short_name ?? (isOpen ? "RIVAL" : "VIS")}</strong></div>
        </div>
        <footer>
          <span>{match.venue?.name ?? "Cancha a confirmar"}</span>
          <span>{formatDate(match.scheduled_at)}</span>
        </footer>
      </button>
      <div className="match-tile__actions">
        <a href={shareHref} rel="noreferrer" target="_blank">
          <Share2 size={14} />
          {isOpen ? "Compartir invitacion" : isFinal ? "Compartir resultado" : "Compartir partido"}
        </a>
      </div>
    </article>
  );
}

/**
 * LA LISTA DE PARTIDOS DE UNA SECCION, CON CADA CLASE ROTULADA.
 *
 * Lo pidio el dueño del canal al recorrer la pantalla: "tendrias que diferenciar entre partidos de torneo
 * y partidos amistosos... hacer una division". Las tarjetas ya decian su tipo, pero iban mezcladas en la
 * misma pila y habia que leerlas una por una para saber cual era cual.
 *
 * VIVE ACA Y NO EN LA PANTALLA por el tope de peso de `arena-experience.tsx` que ocho pruebas vigilan: es
 * una pieza de lista, como las tarjetas, no la pantalla. La pantalla le pasa los dos dibujos ya armados
 * -cada lista con SU tarjeta, que saben cosas distintas-, asi que la dependencia sigue en una sola
 * direccion y el archivo grande no crece.
 *
 * El rotulo sale siempre que ese grupo tenga partidos, aunque sea el unico tipo de la lista: es la unica
 * forma de que la division se vea tambien cuando solo hay amistosos, que es el caso mas comun.
 */
export function ListaDePartidos({
  amistosos,
  deTorneo,
  tarjetaAmistosa,
  tarjetaDeTorneo
}: {
  amistosos: FriendlyMatch[];
  deTorneo: ArenaMatch[];
  tarjetaAmistosa: (match: FriendlyMatch) => ReactNode;
  tarjetaDeTorneo: (match: ArenaMatch) => ReactNode;
}) {
  return (
    <>
      {deTorneo.length ? (
        <header className="fixture-subhead">
          <span>Partidos de torneo</span>
          <strong>{deTorneo.length === 1 ? "1 partido" : `${deTorneo.length} partidos`}</strong>
        </header>
      ) : null}
      <div className="match-stack">{deTorneo.map((match) => tarjetaDeTorneo(match))}</div>
      {amistosos.length ? (
        <header className="fixture-subhead">
          <span>Amistosos</span>
          <strong>{amistosos.length === 1 ? "1 amistoso" : `${amistosos.length} amistosos`}</strong>
        </header>
      ) : null}
      <div className="match-stack">{amistosos.map((match) => tarjetaAmistosa(match))}</div>
    </>
  );
}

export function MatchTile({
  match,
  liveEvent,
  featured = false,
  onOpen
}: {
  match: ArenaMatch;
  liveEvent?: LiveStreamEvent | null;
  featured?: boolean;
  onOpen: () => void;
}) {
  const isFinal = match.status === "final";
  const isLive = liveEvent?.lifecycle_status === "live" || liveEvent?.lifecycle_status === "testing";
  const hasReplay = liveEvent?.lifecycle_status === "complete" && Boolean(getLiveEventWatchUrl(liveEvent));
  const isScheduledLive = liveEvent?.lifecycle_status === "scheduled" || liveEvent?.lifecycle_status === "ready";
  // La fecha decide si TODAVIA SE VA A JUGAR: ver `lib/estado-de-partido.ts`.
  const ahora = useAhora();
  const sinResultado = ahora !== null && estadoVisibleDe(match, ahora) === "sin-resultado";
  const statusLabel = isLive ? "En vivo" : hasReplay ? "Replay" : isFinal ? "Final" : isScheduledLive ? "Programado" : sinResultado ? "Sin resultado" : "Por jugar";
  const statusClass = isLive ? "is-live" : hasReplay ? "has-replay" : isScheduledLive ? "is-scheduled" : sinResultado ? "is-overdue" : "";
  return (
    <button className={featured ? "match-tile match-tile--featured match-tile--tournament match-tile--button" : "match-tile match-tile--tournament match-tile--button"} onClick={onOpen} type="button">
      <div className="match-tile__meta">
        <span className="match-tile__kind-wrap">
          <span className="match-tile__kind match-tile__kind--tournament">Torneo</span>
          <small className="match-tile__round">{matchRoundLabel(match)}</small>
        </span>
        <b className={statusClass}>{statusLabel}</b>
      </div>
      <div className="match-tile__teams">
        <div><TeamCrest team={match.homeTeam} /><strong>{match.homeTeam?.short_name ?? "LOC"}</strong></div>
        <em>{isFinal ? `${match.home_score ?? 0} - ${match.away_score ?? 0}` : sinResultado ? "S/R" : "VS"}</em>
        <div><TeamCrest team={match.awayTeam} /><strong>{match.awayTeam?.short_name ?? "VIS"}</strong></div>
      </div>
      <footer>
        <span>{match.venue?.name ?? "Cancha a confirmar"}</span>
        <span>{formatDate(match.scheduled_at)}</span>
      </footer>
    </button>
  );
}
