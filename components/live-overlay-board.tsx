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
 * El cartel es traslucido y lleva solo los dos equipos con su escudo y el resultado al medio: la
 * cancha se sigue viendo por detras. No lleva barra de marca ni renglon de estado.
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

/** Arriba de esta cantidad de letras ni achicando entra: ahi si va la sigla que ya tiene el equipo. */
const teamNameMaxChars = 26;

function teamLabel(name: string, shortName: string) {
  const completo = name.trim();
  const corto = shortName.trim();
  // El nombre se muestra entero (achicado si hace falta): la sigla queda como ultimo recurso.
  if (completo.length > teamNameMaxChars && corto) return corto;
  return completo || corto;
}

/**
 * Cuanto hay que achicar la letra del nombre. Con 14 letras o menos va al tamaño lleno del cartel y
 * de ahi para arriba se achica, con un piso del 60%: asi el nombre entra en un solo renglon.
 *
 * Es lo que evita el problema de verdad: cuando el nombre no entra, el navegador lo parte en dos o
 * tres lineas, el cartel crece hacia arriba y el resultado queda desalineado con los escudos.
 */
function teamNameFactor(...labels: string[]) {
  // El mas largo de los dos manda: los dos nombres quedan del mismo tamaño y el cartel se ve parejo.
  const masLargo = Math.max(...labels.map((label) => label.length), 1);
  return String(Math.max(0.6, Math.min(1, 14 / masLargo)));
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

  // Los dos nombres ya resueltos (con su achique) se calculan una vez por refresco, no en cada renglon.
  const homeLabel = teamLabel(snapshot.home.name, snapshot.home.shortName);
  const awayLabel = teamLabel(snapshot.away.name, snapshot.away.shortName);
  const nameFactor = teamNameFactor(homeLabel, awayLabel);

  return (
    <main aria-label="Grafica de Fulbito TV" className="overlay-board-page">
      {/*
        La pelota del canal, siempre girando, en el margen de arriba a la derecha. Va afuera del cartel
        y sin condicional: no depende del bumper ni de ningun temporizador, asi que no desaparece nunca.
        Es la unica marca de agua de esa esquina: el logo con el escudo se saco de aca.
      */}
      <div aria-hidden="true" className="overlay-channel-bug">
        <img alt="" className="overlay-channel-bug__ball" src="/assets/fulbito-2026-official-ball.webp" />
      </div>

      <section className={`overlay-board${snapshot.live ? " is-live" : ""}`}>
        <div className="overlay-board__teams">
          <span
            className="overlay-board__team"
            style={{ "--team-color": snapshot.home.color, "--team-name-factor": nameFactor } as CSSProperties}
          >
            <TeamCrest team={snapshot.home} />
            <span className="overlay-board__name">{homeLabel}</span>
          </span>
          <b className="overlay-board__score">
            <span>{snapshot.home.score}</span>
            <i aria-hidden="true">-</i>
            <span>{snapshot.away.score}</span>
          </b>
          <span
            className="overlay-board__team"
            style={{ "--team-color": snapshot.away.color, "--team-name-factor": nameFactor } as CSSProperties}
          >
            <TeamCrest team={snapshot.away} />
            <span className="overlay-board__name">{awayLabel}</span>
          </span>
        </div>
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
