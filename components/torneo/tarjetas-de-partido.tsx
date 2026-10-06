"use client";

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

export function FriendlyMatchTile({
  match,
  onOpen,
  shareHref,
  status
}: {
  match: FriendlyMatch;
  onOpen: () => void;
  /** El enlace de WhatsApp ya armado por la pantalla: el texto vive en un solo lugar. */
  shareHref: string;
  /** El estado ya resuelto: un amistoso sin rival vuelve a "open" (ver `friendlyResolvedStatus`). */
  status: FriendlyMatch["status"];
}) {
  const isFinal = status === "final";
  const isOpen = status === "open";
  return (
    <article className="match-tile match-tile--friendly">
      <button className="match-tile__main" onClick={onOpen} type="button">
        <div className="match-tile__meta">
          <span className="match-tile__kind match-tile__kind--friendly">Amistoso</span>
          <b>{isOpen ? "Esperando rival" : isFinal ? "Final" : "Confirmado"}</b>
        </div>
        <div className="match-tile__teams">
          <div><TeamCrest team={match.homeTeam} /><strong>{match.homeTeam?.short_name ?? "LOC"}</strong></div>
          <em>{isFinal ? `${match.home_score} - ${match.away_score}` : "VS"}</em>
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
        <em>{isFinal ? `${match.home_score} - ${match.away_score}` : sinResultado ? "S/R" : "VS"}</em>
        <div><TeamCrest team={match.awayTeam} /><strong>{match.awayTeam?.short_name ?? "VIS"}</strong></div>
      </div>
      <footer>
        <span>{match.venue?.name ?? "Cancha a confirmar"}</span>
        <span>{formatDate(match.scheduled_at)}</span>
      </footer>
    </button>
  );
}
