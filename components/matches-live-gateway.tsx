"use client";

import type { CSSProperties } from "react";
import { ChevronRight, RadioTower } from "lucide-react";

function YouTubeLogo({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden="true" className="youtube-logo" height={size} viewBox="0 0 28 20" width={Math.round(size * 1.4)}>
      <path d="M27.4 3.1A3.5 3.5 0 0 0 25 .6C22.8 0 14 0 14 0S5.2 0 3 .6A3.5 3.5 0 0 0 .6 3.1 36.5 36.5 0 0 0 0 10a36.5 36.5 0 0 0 .6 6.9A3.5 3.5 0 0 0 3 19.4c2.2.6 11 .6 11 .6s8.8 0 11-.6a3.5 3.5 0 0 0 2.4-2.5A36.5 36.5 0 0 0 28 10a36.5 36.5 0 0 0-.6-6.9Z" fill="#ff0033" />
      <path d="M11.2 14.3V5.7L18.5 10l-7.3 4.3Z" fill="#fff" />
    </svg>
  );
}

function KickLogo({ size = 18 }: { size?: number }) {
  return (
    <span aria-hidden="true" className="kick-logo" style={{ "--kick-logo-size": `${size}px` } as CSSProperties}>
      K
    </span>
  );
}

export function MatchesLiveGateway({
  awayLabel,
  homeLabel,
  kind,
  onOpen
}: {
  awayLabel: string;
  homeLabel: string;
  kind: "Amistoso" | "Torneo";
  onOpen: () => void;
}) {
  return (
    <section aria-label="Acceso a Fulbito Live" className="matches-live-gateway">
      <div className="matches-live-gateway__identity">
        <span aria-hidden="true" className="matches-live-gateway__signal">
          <RadioTower size={20} />
        </span>
        <div>
          <span>Fulbito Live</span>
          <strong>{homeLabel} vs {awayLabel}</strong>
          <small>{kind} - YouTube o Kick, sin subir video a Fulbito</small>
        </div>
      </div>
      <div className="matches-live-gateway__actions">
        <span aria-label="Canales disponibles" className="matches-live-gateway__channels">
          <YouTubeLogo />
          <KickLogo />
        </span>
        <button onClick={onOpen} type="button">
          Abrir partido
          <ChevronRight size={17} />
        </button>
      </div>
    </section>
  );
}
