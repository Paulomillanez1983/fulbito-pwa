"use client";

import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, Flag, MapPinned, Send, Trophy } from "lucide-react";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
/*
 * LA CARA Y LAS INICIALES DE UN JUGADOR VIVEN EN `lib/player-media`, EN UN SOLO LUGAR (16/10/2026).
 *
 * Aca habia una copia INCOMPLETA: la cara se resolvia con dos campos y se olvidaba de `card_photo_url`, asi
 * que un jugador que solo cargo la foto de la carta se veia SIN CARA en el demo. Y las iniciales salian del
 * apodo, mientras que en la app salen del nombre: la misma persona aparecia distinta aca y alla. Es el mismo
 * defecto de fondo que la copia de `share-card-renderers` -dos lugares donde el criterio puede divergir-.
 */
import { getPlayerInitials, playerAvatarImage } from "@/lib/player-media";
/*
 * EL PUESTO, EL OVR Y LAS BARRAS DE LA CARTA TAMBIEN VIVEN EN `lib`, EN UN SOLO LUGAR (16/10/2026).
 *
 * Aca habia tres copias mas, y no eran equivalentes. Medido contra las centrales:
 *
 *   - El PUESTO no contemplaba el Pivot (futbol 5): en el demo daba "JUG" donde la app dice "PIV".
 *   - El OVR tenia OTRA FORMULA. La central es `67 + puesto + min(goles*4, 20) + min(partidos, 10) - tarjetas`;
 *     la del demo era `61 + min(goles*2, 14) + min(puntos, 8) + (dorsal % 7) - tarjetas`. O sea: el MISMO
 *     jugador tenia un OVR distinto en el demo que en la app, y el del demo ademas dependia del DORSAL, que
 *     no es un dato de rendimiento.
 *   - Las BARRAS de la carta se derivaban de ese OVR distinto.
 *
 * `lib/share-card-renderers` ya lo dice con todas las letras: vivir en un solo lugar es lo unico que garantiza
 * que dos pantallas no digan cosas distintas del mismo jugador. El demo no estaba exento de esa regla.
 */
import { getPlayerRating, playerGameStats } from "@/lib/player-card-data";
import { playerPositionCode } from "@/lib/player-position";
import type { ArenaData, ArenaPlayer, ArenaTeam } from "@/lib/types";

type DemoMode = "friendly" | "tournament" | "venue";

function teamBadgeImage(team?: ArenaTeam | null) {
  return team?.badge_icon_url || team?.badge_url || null;
}

function TeamCrestMini({ team, size = "normal" }: { team?: ArenaTeam | null; size?: "normal" | "large" }) {
  const badgeUrl = teamBadgeImage(team);
  return (
    <span
      className={`team-crest ${size === "large" ? "team-crest--large" : ""}`}
      data-frame-shape={storedImageFrameShape(team?.badge_frame, "shield")}
      style={{ "--crest": team?.primary_color ?? "#eec15c", ...storedImageFrameCssVars(team?.badge_frame, "shield") } as CSSProperties}
    >
      {badgeUrl ? <img alt="" src={badgeUrl} /> : <b>{team?.short_name ?? "FC"}</b>}
    </span>
  );
}

function PlayerAvatarMini({ player }: { player?: ArenaPlayer | null }) {
  const avatarUrl = playerAvatarImage(player);
  return <span className="player-disc">{avatarUrl ? <img alt="" src={avatarUrl} /> : getPlayerInitials(player)}</span>;
}

function StepButtons({
  activeStep,
  onSelect,
  steps
}: {
  activeStep: number;
  onSelect: (index: number) => void;
  steps: Array<{ title: string; text: string }>;
}) {
  return (
    <ol className="public-demo-steps">
      {steps.map((step, index) => (
        <li key={step.title}>
          <button className={activeStep === index ? "is-active" : ""} onClick={() => onSelect(index)} type="button">
            <span>{index + 1}</span>
            <b>{step.title}</b>
            <small>{step.text}</small>
          </button>
        </li>
      ))}
    </ol>
  );
}

function MiniNeonPlayerCard({ player, team }: { player: ArenaPlayer; team: ArenaTeam }) {
  const rating = getPlayerRating(player, team);
  const stats = playerGameStats(player, team).slice(0, 4);
  const accent = team.primary_color || "#f1c75b";
  return (
    <div className="mini-neon-player-card" style={{ "--team-color": accent } as CSSProperties}>
      <span>{player.alias || player.display_name}</span>
      <strong>{player.jersey_number ?? "--"}</strong>
      <b>{player.position ?? "Jugador"}</b>
      <em>{rating}</em>
      <dl>
        {stats.map((stat) => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}
      </dl>
    </div>
  );
}

const tabs: Array<{ id: DemoMode; label: string; icon: ReactNode }> = [
  { id: "friendly", label: "Amistoso", icon: <Flag size={16} /> },
  { id: "tournament", label: "Torneo", icon: <Trophy size={16} /> },
  { id: "venue", label: "Cancha", icon: <MapPinned size={16} /> }
];

const demoSteps: Record<DemoMode, Array<{ title: string; text: string }>> = {
  friendly: [
    { title: "Crear partido", text: "Elegis equipo, fecha, hora, cancha y modalidad." },
    { title: "Invitar por WhatsApp", text: "Fulbito arma la invitacion para mandarla al rival." },
    { title: "Confirmar y compartir", text: "Cuando acepta, queda el partido listo para fixture o resultado." }
  ],
  tournament: [
    { title: "Crear torneo", text: "Definis liga por fechas, copa, cupos, modalidad y calendario." },
    { title: "Invitar por WhatsApp", text: "Cada equipo recibe la invitacion con imagen de Fulbito y entra a cargar su club." },
    { title: "Fixture y sorteo", text: "Fulbito organiza grupos, llaves, partidos, tabla y resultados." }
  ],
  venue: [
    { title: "Registrar sede", text: "Cargas nombre, WhatsApp, domicilio, precio y Google Maps." },
    { title: "Activar Cancha Pro", text: "Fulbito valida que sea una cancha o escuela real." },
    { title: "Crear torneos gratis", text: "Con Cancha Pro podes crear torneos incluidos e invitar equipos." }
  ]
};

export function PublicInteractiveDemo({ data, onOpenTeam }: { data: ArenaData; onOpenTeam: (teamId: string) => void }) {
  const [demoMode, setDemoMode] = useState<DemoMode>("friendly");
  const [activeStep, setActiveStep] = useState(0);
  const teams = data.teams.slice(0, 2);
  const homeTeam = teams[0] ?? null;
  const awayTeam = teams[1] ?? null;
  const venue = data.venues[0] ?? null;
  const homePlayers = homeTeam ? data.players.filter((player) => player.team_id === homeTeam.id).slice(0, 5) : [];
  const awayPlayers = awayTeam ? data.players.filter((player) => player.team_id === awayTeam.id).slice(0, 5) : [];
  const featuredPlayer = homePlayers[0] ?? data.players[0] ?? null;
  const currentSteps = demoSteps[demoMode];
  const currentStep = currentSteps[Math.min(activeStep, currentSteps.length - 1)];

  function chooseDemoMode(mode: DemoMode) {
    setDemoMode(mode);
    setActiveStep(0);
  }

  return (
    <section className="public-interactive-demo" aria-label="Demo interactiva de Fulbito">
      <header>
        <span>Mira como funciona</span>
        <div>
          <strong>Probalo visualmente antes de entrar</strong>
          <p>Elegis un modo, Fulbito arma el flujo y despues te pide Google solo cuando queres avanzar.</p>
        </div>
      </header>
      <div className="public-demo-tabs" role="tablist" aria-label="Elegir demo">
        {tabs.map((tab) => (
          <button
            aria-pressed={demoMode === tab.id}
            className={demoMode === tab.id ? "is-active" : ""}
            key={tab.id}
            onClick={() => chooseDemoMode(tab.id)}
            type="button"
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>
      <div className="public-demo-brand-row" aria-label="Flujo de herramientas">
        <span className="is-google">G Google</span>
        <ArrowRight size={14} />
        <span className="is-whatsapp">WhatsApp</span>
        <ArrowRight size={14} />
        <span className="is-fulbito">Fulbito</span>
      </div>
      <div className={`public-demo-stage public-demo-stage--${demoMode}`}>
        {demoMode === "friendly" ? (
          <article className="public-demo-flow public-demo-flow--friendly">
            <div className="public-demo-versus">
              <div>
                <TeamCrestMini team={homeTeam} size="large" />
                <span>Local</span>
                <strong>{homeTeam?.name ?? "Tu equipo"}</strong>
              </div>
              <b>VS</b>
              <div>
                <TeamCrestMini team={awayTeam} size="large" />
                <span>Rival</span>
                <strong>{awayTeam?.name ?? "Rival"}</strong>
              </div>
            </div>
            <StepButtons activeStep={activeStep} steps={currentSteps} onSelect={setActiveStep} />
          </article>
        ) : null}
        {demoMode === "tournament" ? (
          <article className="public-demo-flow public-demo-flow--tournament">
            <div className="public-demo-bracket">
              {[homeTeam, awayTeam, data.teams[2], data.teams[3]].filter(Boolean).map((team, index) => (
                <span key={team?.id ?? index}>
                  <TeamCrestMini team={team ?? null} />
                  <b>{team?.short_name ?? `EQ${index + 1}`}</b>
                  <em>{index < 2 ? "Zona A" : "Zona B"}</em>
                </span>
              ))}
            </div>
            <StepButtons activeStep={activeStep} steps={currentSteps} onSelect={setActiveStep} />
          </article>
        ) : null}
        {demoMode === "venue" ? (
          <article className="public-demo-flow public-demo-flow--venue">
            <div className="public-demo-venue-card">
              <span className="public-demo-venue-card__mark"><MapPinned size={20} /></span>
              <div>
                <small>Cancha Pro</small>
                <strong>{venue?.name ?? "Tu cancha o escuela"}</strong>
                <p>3 meses bonificados, validacion por Google Maps y torneos gratis para invitar equipos.</p>
              </div>
            </div>
            <StepButtons activeStep={activeStep} steps={currentSteps} onSelect={setActiveStep} />
          </article>
        ) : null}
      </div>
      <article className="public-demo-phone-shot">
        <header>
          <span>{demoMode === "friendly" ? "Amistoso" : demoMode === "tournament" ? "Torneo" : "Cancha Pro"}</span>
          <strong>{currentStep.title}</strong>
        </header>
        <p>{currentStep.text}</p>
        <div>
          {demoMode === "friendly" || demoMode === "tournament" ? (
            <button className="public-demo-whatsapp" type="button">
              <Send size={15} />
              Invitar por WhatsApp
            </button>
          ) : (
            <button className="public-demo-whatsapp public-demo-whatsapp--venue" type="button">
              <Trophy size={15} />
              Crear torneo gratis
            </button>
          )}
          <small>Vista demo: al usarlo de verdad, primero entras con Google.</small>
        </div>
      </article>
      <div className="public-demo-roster">
        <div className="public-demo-roster__teams">
          {[homeTeam, awayTeam].filter(Boolean).map((team) => (
            <button key={team?.id} onClick={() => team?.id && onOpenTeam(team.id)} type="button">
              <TeamCrestMini team={team ?? null} />
              <span>{team?.short_name}</span>
            </button>
          ))}
        </div>
        <div className="public-demo-roster__line">
          {[...homePlayers, ...awayPlayers].slice(0, 8).map((player) => (
            <span key={player.id}>
              <PlayerAvatarMini player={player} />
              <b>{player.alias || player.display_name}</b>
            </span>
          ))}
        </div>
        {featuredPlayer && homeTeam ? <MiniNeonPlayerCard player={featuredPlayer} team={homeTeam} /> : null}
      </div>
    </section>
  );
}
