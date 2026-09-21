"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  overlayBumperDurationMs,
  overlayBumperFirstDelayMs,
  overlayBumperIntervalMs,
  overlayPollMs,
  type LiveOverlaySnapshot,
  type LiveOverlayTeam
} from "@/lib/live-overlay";

/**
 * La grafica de Fulbito TV: el cartel que se superpone al video (abajo a la izquierda).
 *
 * Es lo que se pega en OBS como fuente de navegador. Dos cosas que hace sola, sin que nadie toque OBS:
 * - Relee el marcador cada pocos segundos (`overlayPollMs`) contra el endpoint publico del partido.
 *   Si la red se cae, se queda el ultimo marcador bueno en pantalla: nunca muestra un cero inventado.
 * - Cada 5 minutos entra el bumper de marca (la pelota oficial con el logo) un segundo largo y se va.
 *
 * Ademas hay una pelota que gira sin parar arriba a la derecha: es el "bug" del canal, como el de una
 * transmision grande. Nunca se va (no depende de ningun temporizador) y vive en la esquina opuesta al
 * cartel, asi que no tapa el marcador ni el partido.
 *
 * El fondo es transparente en todo el arbol (ver `app/overlay/[id]/overlay.css`): un fondo opaco taparia
 * la cancha. Aca no se pinta ningun fondo fuera del propio cartel.
 */

function teamLabel(name: string, shortName: string) {
  // Un nombre largo achica el cartel y desalinea el resultado: arriba de 16 letras va el corto.
  return name.length > 16 ? shortName : name;
}

/** El escudo que ya tiene la app para el equipo; si todavia no subio uno, la sigla o las iniciales. */
function TeamCrest({ team }: { team: LiveOverlayTeam }) {
  return (
    <span aria-hidden="true" className="overlay-board__crest">
      {team.badgeUrl ? <img alt="" src={team.badgeUrl} /> : <b>{team.initials}</b>}
    </span>
  );
}

export function LiveOverlayBoard({ apiPath, initial }: { apiPath: string; initial: LiveOverlaySnapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [bumperRun, setBumperRun] = useState(0);
  const [showBumper, setShowBumper] = useState(false);
  const hideTimer = useRef<number | null>(null);

  // El servidor manda el primer estado: la grafica ya aparece con el marcador puesto, sin esperar el
  // primer refresco. Despues solo se actualiza por el endpoint.
  useEffect(() => {
    setSnapshot(initial);
  }, [initial]);

  useEffect(() => {
    let alive = true;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const response = await fetch(apiPath, { cache: "no-store" });
          if (!response.ok) return;
          const data = await response.json() as LiveOverlaySnapshot;
          if (alive && data && data.home && data.away) setSnapshot(data);
        } catch {
          // Sin red queda el ultimo marcador: la grafica no se vacia ni inventa un resultado.
        }
      })();
    }, overlayPollMs);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [apiPath]);

  useEffect(() => {
    function runBumper() {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      // La clave cambia en cada entrada: React vuelve a montar el bloque y la animacion arranca de cero.
      setBumperRun((run) => run + 1);
      setShowBumper(true);
      hideTimer.current = window.setTimeout(() => setShowBumper(false), overlayBumperDurationMs);
    }
    const first = window.setTimeout(runBumper, overlayBumperFirstDelayMs);
    const again = window.setInterval(runBumper, overlayBumperIntervalMs);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(again);
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    };
  }, []);

  return (
    <main aria-label="Grafica de Fulbito TV" className="overlay-board-page">
      {/*
        La pelota del canal, siempre girando. Va afuera del cartel y sin condicional: no depende del
        bumper ni de ningun temporizador, asi que no desaparece nunca. El logo de al lado es la marca
        de agua del canal (el PNG con transparencia real).
      */}
      <div aria-hidden="true" className="overlay-channel-bug">
        <img alt="" className="overlay-channel-bug__logo" src="/assets/logo-fulbito-transparente.png" />
        <img alt="" className="overlay-channel-bug__ball" src="/assets/fulbito-2026-official-ball.webp" />
      </div>

      <section className={`overlay-board${snapshot.live ? " is-live" : ""}`}>
        <header className="overlay-board__brand">
          <img alt="" className="overlay-board__ball" src="/assets/fulbito-2026-official-ball.webp" />
          <strong>Fulbito TV</strong>
          <img alt="" className="overlay-board__mark" src="/assets/icon-512.png" />
        </header>

        <div className="overlay-board__teams">
          <span className="overlay-board__team" style={{ "--team-color": snapshot.home.color } as CSSProperties}>
            <TeamCrest team={snapshot.home} />
            <span className="overlay-board__name">{teamLabel(snapshot.home.name, snapshot.home.shortName)}</span>
          </span>
          <b className="overlay-board__score">
            <span>{snapshot.home.score}</span>
            <i aria-hidden="true">-</i>
            <span>{snapshot.away.score}</span>
          </b>
          <span className="overlay-board__team" style={{ "--team-color": snapshot.away.color } as CSSProperties}>
            <TeamCrest team={snapshot.away} />
            <span className="overlay-board__name">{teamLabel(snapshot.away.name, snapshot.away.shortName)}</span>
          </span>
        </div>

        <p className="overlay-board__meta">
          <span className={snapshot.live ? "is-live" : ""}>
            {snapshot.live ? <i aria-hidden="true" /> : null}
            {snapshot.status}
          </span>
          <small className="overlay-board__stage">{snapshot.stage}</small>
          <small className="overlay-board__competition">{snapshot.competition}</small>
        </p>
      </section>

      {showBumper ? (
        // La duracion sale de la constante: la hoja de estilos solo tiene el mismo numero de respaldo.
        <div aria-hidden="true" className="overlay-bumper" key={bumperRun} style={{ animationDuration: `${overlayBumperDurationMs}ms` }}>
          <div className="overlay-bumper__band">
            <img alt="" className="overlay-bumper__ball" src="/assets/fulbito-2026-official-ball.webp" />
            <strong>Fulbito TV</strong>
            <img alt="" className="overlay-bumper__mark" src="/assets/logo-fulbito-transparente.png" />
          </div>
        </div>
      ) : null}
    </main>
  );
}
