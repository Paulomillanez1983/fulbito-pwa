"use client";

import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, Flag, MapPinned, Send, Trophy } from "lucide-react";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import type { ArenaData, ArenaPlayer, ArenaTeam } from "@/lib/types";

type DemoMode = "friendly" | "tournament" | "venue";

function teamBadgeImage(team?: ArenaTeam | null) {
  return team?.badge_icon_url || team?.badge_url || null;
}

function playerAvatarImage(player?: ArenaPlayer | null) {
  return player?.avatar_url || player?.photo_url || null;
}

function getPlayerInitials(player?: ArenaPlayer | null) {
  const name = player?.alias || player?.display_name || "Jugador";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function playerPositionCode(player: ArenaPlayer) {
  const position = (player.position ?? "").toLowerCase();
  if (position.includes("arquero") || position.includes("arq")) return "ARQ";
  if (position.includes("def")) return "DEF";
  if (position.includes("vol") || position.includes("med")) return "MED";
  if (position.includes("del") || position.includes("ata")) return "DEL";
  return "JUG";
}

function getPlayerRating(player: ArenaPlayer, team?: ArenaTeam) {
  const goalBoost = Math.min(14, (player.goals ?? 0) * 2);
  const cardPenalty = Math.min(10, (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 4);
  const teamBoost = Math.min(8, Math.max(0, team?.points ?? 0));
  const jerseyBoost = player.jersey_number ? Math.min(6, player.jersey_number % 7) : 2;
  return Math.max(48, Math.min(96, 61 + goalBoost + teamBoost + jerseyBoost - cardPenalty));
}

function playerGameStats(player: ArenaPlayer, team?: ArenaTeam) {
  const rating = getPlayerRating(player, team);
  const played = team?.played ?? 0;
  const goals = player.goals ?? 0;
  const cards = (player.yellow_cards ?? 0) + (player.red_cards ?? 0) * 2;
  const position = playerPositionCode(player);
  return [
    { label: "VEL", value: Math.max(42, Math.min(99, rating - 4 + Math.min(played, 8))) },
    { label: "GOL", value: Math.max(38, Math.min(99, 58 + Math.min(goals * 7, 35))) },
    { label: "PAS", value: Math.max(44, Math.min(96, rating - 2 + (position === "MED" ? 6 : 0))) },
    { label: "REG", value: Math.max(45, Math.min(97, rating + (position === "DEL" ? 3 : 0))) },
    { label: "DEF", value: Math.max(35, Math.min(96, rating - 14 + (position === "DEF" || position === "ARQ" ? 14 : 0))) },
    { label: "FIS", value: Math.max(45, Math.min(97, rating - cards * 3 + Math.min(played, 6))) }
  ];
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
                  <em>{index < 2 ? "Grupo A" : "Grupo B"}</em>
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
