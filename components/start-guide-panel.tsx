"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowRight, BadgeCheck, Flag, GraduationCap, LoaderCircle, MapPinned, Shield, Trophy, UserCheck } from "lucide-react";
import { venueFounderPromoCopy } from "@/lib/venue-promotions";
import type { ArenaData, ArenaTeam } from "@/lib/types";

type StartJourneyId = "organizer" | "friendly" | "captain" | "player" | "venue" | "professor";
type PressedMode = "friendly" | "tournament" | "venues" | "professors";

type StartGuidePanelProps = {
  data: ArenaData;
  ownedTeam?: ArenaTeam | null;
  memberTeam?: ArenaTeam | null;
  myTeam?: ArenaTeam | null;
  hasCreatedTournament: boolean;
  onCreateTournament: () => void;
  onCreateFriendly: () => void;
  onOpenTeam: (teamId: string) => void;
  onOpenVenues: () => void;
  onOpenProfessors?: () => void;
  children?: ReactNode;
};

export function StartGuidePanel({
  data,
  ownedTeam,
  memberTeam,
  myTeam,
  hasCreatedTournament,
  onCreateTournament,
  onCreateFriendly,
  onOpenTeam,
  onOpenVenues,
  onOpenProfessors,
  children
}: StartGuidePanelProps) {
  // El directorio de profesores es publico, asi que el acceso funciona igual sin
  // sesion. Es el mismo mecanismo que usa Canchas (?start=venues).
  const openProfessors = onOpenProfessors ?? (() => window.location.assign("/app?start=professors"));
  const signedIn = Boolean(data.user);
  const playerProfile = data.user ? data.players.find((player) => player.profile_id === data.user?.id) : null;
  const ownedVenue = data.user ? data.venues.find((venue) => venue.owner_id === data.user?.id) : null;
  const ownedTournaments = signedIn ? data.tournaments.filter((tournament) => tournament.organizer_id === data.user?.id) : [];
  const ownedTeamIds = new Set(data.teams.filter((team) => team.owner_id === data.user?.id).map((team) => team.id));
  const playerTeamIds = new Set(data.players.filter((player) => player.profile_id === data.user?.id).map((player) => player.team_id));
  const managedTeamIds = new Set([...ownedTeamIds, ...playerTeamIds]);
  const participatingTournamentIds = new Set(data.tournamentTeams.filter((row) => managedTeamIds.has(row.team_id)).map((row) => row.tournament_id));
  const relatedTournamentCount = signedIn ? data.tournaments.filter((tournament) => tournament.organizer_id === data.user?.id || participatingTournamentIds.has(tournament.id)).length : 0;
  const pendingTournamentPayments = signedIn ? data.paymentRequests.filter((request) => request.plan_code === "tournament_pro" && (request.status === "pending_review" || request.status === "checkout_pending")).length : 0;
  const ownFriendlyMatches = data.friendlyMatches.filter((match) => ownedTeamIds.has(match.home_team_id) || Boolean(match.away_team_id && ownedTeamIds.has(match.away_team_id)));
  const confirmedFriendlyCount = ownFriendlyMatches.filter((match) => match.status === "accepted" || match.status === "scheduled" || match.status === "result_pending").length;
  const openFriendlyCount = ownFriendlyMatches.filter((match) => match.status === "open").length;
  const ownedFriendlyCount = ownFriendlyMatches.length;
  const userTeam = memberTeam ?? ownedTeam ?? null;
  const userTeamMatchCount = userTeam
    ? data.matches.filter((match) => match.home_team_id === userTeam.id || match.away_team_id === userTeam.id).length
    : 0;
  const tournamentProActive = data.entitlements.some((entitlement) => {
    if (entitlement.plan_code !== "tournament_pro") return false;
    return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now();
  });
  const venueProActive = data.entitlements.some((entitlement) => {
    if (entitlement.plan_code !== "featured_venue") return false;
    return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now();
  });
  const ownedTeamEnrolled = Boolean(
    ownedTeam &&
    data.activeTournament &&
    data.tournamentTeams.some((row) => row.tournament_id === data.activeTournament?.id && row.team_id === ownedTeam.id)
  );
  const ownedTeamPlayers = ownedTeam ? data.players.filter((player) => player.team_id === ownedTeam.id) : [];
  const accountStepLabel = signedIn ? "Cuenta activa" : "Entrar con Google";
  const stepsByJourney: Record<StartJourneyId, Array<{ label: string; done: boolean }>> = {
    organizer: [
      { label: accountStepLabel, done: signedIn },
      { label: "Ver torneos", done: signedIn && relatedTournamentCount > 0 },
      { label: "Equipo inscrito", done: signedIn && participatingTournamentIds.size > 0 },
      { label: pendingTournamentPayments > 0 ? "Pago en revision" : "Crear torneo opcional", done: signedIn && (ownedTournaments.length > 0 || tournamentProActive) }
    ],
    friendly: [
      { label: accountStepLabel, done: signedIn },
      { label: "Elegir club", done: signedIn && Boolean(ownedTeam) },
      { label: "Crear desafio", done: signedIn && ownedFriendlyCount > 0 },
      { label: "Invitar rival", done: signedIn && data.friendlyMatches.some((match) => ownedTeamIds.has(match.home_team_id) && match.status === "open") }
    ],
    captain: [
      { label: accountStepLabel, done: signedIn },
      { label: "Crear o elegir club", done: signedIn && Boolean(ownedTeam) },
      { label: "Inscribir en copa", done: signedIn && ownedTeamEnrolled },
      { label: "Invitar jugadores", done: signedIn && ownedTeamPlayers.length > 0 }
    ],
    player: [
      { label: accountStepLabel, done: signedIn },
      { label: "Equipo asignado", done: signedIn && Boolean(userTeam) },
      { label: "Ficha cargada", done: signedIn && Boolean(playerProfile) },
      { label: "Ver partidos", done: signedIn && userTeamMatchCount > 0 }
    ],
    venue: [
      { label: accountStepLabel, done: signedIn },
      { label: "Marcar ubicacion", done: signedIn && Boolean(ownedVenue?.latitude && ownedVenue?.longitude) },
      { label: "WhatsApp visible", done: signedIn && Boolean(ownedVenue?.phone) },
      { label: "Destacar Pro", done: signedIn && venueProActive }
    ],
    professor: [
      { label: accountStepLabel, done: signedIn },
      { label: "Anotar tu perfil", done: false },
      { label: "Sumar disciplinas", done: false },
      { label: "Armar tu torneo", done: signedIn && ownedTournaments.length > 0 }
    ]
  };
  const [pressedMode, setPressedMode] = useState<PressedMode | null>(null);
  const routeNavigationRef = useRef(0);
  const venuePromo = venueFounderPromoCopy(data);

  useEffect(() => {
    if (!pressedMode) return;
    const timer = window.setTimeout(() => setPressedMode(null), signedIn ? 900 : 7000);
    const releaseLoading = () => setPressedMode(null);
    window.addEventListener("pageshow", releaseLoading);
    document.addEventListener("visibilitychange", releaseLoading);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", releaseLoading);
      document.removeEventListener("visibilitychange", releaseLoading);
    };
  }, [pressedMode, signedIn]);

  function pressMode(mode: PressedMode, action: () => void) {
    action();
    setPressedMode(mode);
  }

  function openModeRoute(mode: Extract<PressedMode, "friendly" | "tournament">, href: string) {
    const now = Date.now();
    if (now - routeNavigationRef.current < 600) return;
    routeNavigationRef.current = now;
    setPressedMode(mode);
    window.location.assign(href);
  }

  if (signedIn) {
    return (
      <section className="start-quick-switch" aria-label="Elegir modo">
        <a
          aria-busy={pressedMode === "friendly"}
          className={`start-quick-switch__button start-quick-switch__button--friendly ${pressedMode === "friendly" ? "is-loading" : ""}`}
          href="/app?start=friendly#friendly"
          onClick={(event) => {
            event.preventDefault();
            openModeRoute("friendly", "/app?start=friendly#friendly");
          }}
          onPointerUp={(event) => {
            if (event.pointerType !== "touch") return;
            event.preventDefault();
            openModeRoute("friendly", "/app?start=friendly#friendly");
          }}
        >
          <span><Flag size={20} /></span>
          <strong>Amistoso</strong>
          <small>{confirmedFriendlyCount ? `${confirmedFriendlyCount} confirmado${confirmedFriendlyCount === 1 ? "" : "s"}` : openFriendlyCount ? `${openFriendlyCount} invitacion${openFriendlyCount === 1 ? "" : "es"} pendiente${openFriendlyCount === 1 ? "" : "s"}` : "Crear o ver amistosos"}</small>
          {pressedMode === "friendly" ? <LoaderCircle className="button-spinner" size={16} /> : <ArrowRight size={16} />}
        </a>
        <a
          aria-busy={pressedMode === "tournament"}
          className={`start-quick-switch__button start-quick-switch__button--tournament ${pressedMode === "tournament" ? "is-loading" : ""}`}
          href="/app?start=tournament#pro"
          onClick={(event) => {
            event.preventDefault();
            openModeRoute("tournament", "/app?start=tournament#pro");
          }}
          onPointerUp={(event) => {
            if (event.pointerType !== "touch") return;
            event.preventDefault();
            openModeRoute("tournament", "/app?start=tournament#pro");
          }}
        >
          <span><Trophy size={20} /></span>
          <strong>Torneos</strong>
          <small>{relatedTournamentCount ? `${relatedTournamentCount} torneo${relatedTournamentCount === 1 ? "" : "s"} vinculado${relatedTournamentCount === 1 ? "" : "s"}` : pendingTournamentPayments ? `${pendingTournamentPayments} pago en revision` : "Ver o crear torneo"}</small>
          {pressedMode === "tournament" ? <LoaderCircle className="button-spinner" size={16} /> : <ArrowRight size={16} />}
        </a>
      </section>
    );
  }

  return (
    <section className="start-guide-panel start-guide-panel--split" aria-labelledby="start-guide-title">
      <header>
        <span>Elegir modo</span>
        <div>
          <h2 id="start-guide-title">Que queres hacer?</h2>
          <p>Elegi tu camino y Fulbito te lleva directo: jugar un amistoso, entrar a torneos o registrar una cancha/escuela.</p>
        </div>
      </header>
      <div className="start-mobile-priority" aria-label="Accesos rapidos">
        <button className={pressedMode === "friendly" ? "is-loading" : ""} disabled={pressedMode === "friendly"} onClick={() => pressMode("friendly", onCreateFriendly)} type="button">
          <Flag size={17} />
          <span>Jugar</span>
        </button>
        <button className={pressedMode === "tournament" ? "is-loading" : ""} disabled={pressedMode === "tournament"} onClick={() => pressMode("tournament", onCreateTournament)} type="button">
          <Trophy size={17} />
          <span>Torneos</span>
        </button>
        <button className={pressedMode === "venues" ? "is-loading" : ""} disabled={pressedMode === "venues"} onClick={() => pressMode("venues", onOpenVenues)} type="button">
          <MapPinned size={17} />
          <span>Canchas</span>
        </button>
        <button className={pressedMode === "professors" ? "is-loading" : ""} disabled={pressedMode === "professors"} onClick={() => pressMode("professors", openProfessors)} type="button">
          <GraduationCap size={17} />
          <span>Profes</span>
        </button>
      </div>
      <div className="start-mode-grid" aria-label="Elegir modo principal">
        <button className={`start-mode-card start-mode-card--friendly ${pressedMode === "friendly" ? "is-loading" : ""}`} disabled={pressedMode === "friendly"} onClick={() => pressMode("friendly", onCreateFriendly)} type="button">
          <span className="start-mode-card__icon"><Flag size={22} /></span>
          <span className="start-mode-card__eyebrow">Modo amistoso</span>
          <strong>Quiero jugar un amistoso</strong>
          <small>Entra, carga tu equipo si hace falta, pone fecha y hora, y manda el desafio por WhatsApp.</small>
          <ol>
            {stepsByJourney.friendly.map((step, index) => (
              <li className={step.done ? "is-done" : ""} key={step.label}>
                <span>{step.done ? <BadgeCheck size={13} /> : index + 1}</span>
                <b>{step.label}</b>
              </li>
            ))}
          </ol>
          <span className="start-mode-card__cta">{pressedMode === "friendly" ? <LoaderCircle className="button-spinner" size={16} /> : <ArrowRight size={16} />} {pressedMode === "friendly" ? "Entrando" : "Jugar amistoso"}</span>
        </button>
        <button className={`start-mode-card start-mode-card--tournament ${pressedMode === "tournament" ? "is-loading" : ""}`} disabled={pressedMode === "tournament"} onClick={() => pressMode("tournament", onCreateTournament)} type="button">
          <span className="start-mode-card__icon"><Trophy size={22} /></span>
          <span className="start-mode-card__eyebrow">Modo torneo</span>
          <strong>Quiero ver o crear torneos</strong>
          <small>Entra a tus torneos, revisa si participas en alguno o crea una liga por fechas para invitar equipos.</small>
          <ol>
            {stepsByJourney.organizer.map((step, index) => (
              <li className={step.done ? "is-done" : ""} key={step.label}>
                <span>{step.done ? <BadgeCheck size={13} /> : index + 1}</span>
                <b>{step.label}</b>
              </li>
            ))}
          </ol>
          <span className="start-mode-card__cta">{pressedMode === "tournament" ? <LoaderCircle className="button-spinner" size={16} /> : <ArrowRight size={16} />} {pressedMode === "tournament" ? "Entrando" : "Ver torneos"}</span>
        </button>
        <button className={`start-mode-card start-mode-card--venues ${pressedMode === "venues" ? "is-loading" : ""}`} disabled={pressedMode === "venues"} onClick={() => pressMode("venues", onOpenVenues)} type="button">
          <span className="start-mode-card__icon"><MapPinned size={22} /></span>
          <span className="start-mode-card__eyebrow">Canchas y escuelas</span>
          <strong>Tengo una cancha o escuela</strong>
          <small>Registra tu sede, carga WhatsApp y Google Maps, y aparece para que equipos te encuentren.</small>
          <span className="start-mode-card__promo">
            <b>{venuePromo.badge}</b>
            <em>{venuePromo.title}</em>
            <small>{venuePromo.renewal}</small>
          </span>
          <ol>
            {stepsByJourney.venue.slice(0, 3).map((step, index) => (
              <li className={step.done ? "is-done" : ""} key={step.label}>
                <span>{step.done ? <BadgeCheck size={13} /> : index + 1}</span>
                <b>{step.label}</b>
              </li>
            ))}
          </ol>
          <span className="start-mode-card__cta">{pressedMode === "venues" ? <LoaderCircle className="button-spinner" size={16} /> : <ArrowRight size={16} />} {pressedMode === "venues" ? "Abriendo" : "Registrar cancha"}</span>
        </button>
        <button className={`start-mode-card start-mode-card--professors ${pressedMode === "professors" ? "is-loading" : ""}`} disabled={pressedMode === "professors"} onClick={() => pressMode("professors", openProfessors)} type="button">
          <span className="start-mode-card__icon"><GraduationCap size={22} /></span>
          <span className="start-mode-card__eyebrow">Profesores</span>
          <strong>Doy clases o armo torneos</strong>
          <small>Anota tu perfil, publica tus disciplinas y arma torneos con tus alumnos sin pagar.</small>
          <ol>
            {stepsByJourney.professor.slice(0, 3).map((step, index) => (
              <li className={step.done ? "is-done" : ""} key={step.label}>
                <span>{step.done ? <BadgeCheck size={13} /> : index + 1}</span>
                <b>{step.label}</b>
              </li>
            ))}
          </ol>
          <span className="start-mode-card__cta">{pressedMode === "professors" ? <LoaderCircle className="button-spinner" size={16} /> : <ArrowRight size={16} />} {pressedMode === "professors" ? "Abriendo" : "Anotarme como profesor"}</span>
        </button>
      </div>
      <article className="start-guide-panel__secondary-action" aria-label="Continuidad de usuario">
        <span><Shield size={16} /></span>
        <strong>{hasCreatedTournament ? "Ya tenes torneos vinculados" : myTeam ? "Tu equipo queda listo" : "Todo empieza con Google"}</strong>
        <small>{hasCreatedTournament ? "Entra por Torneos para operar fixture, tabla y equipos." : myTeam ? `Tu club ${myTeam.name} puede jugar amistosos o entrar a una copa.` : "No creamos nada definitivo hasta que el usuario confirme cada accion."}</small>
        {myTeam ? <button onClick={() => onOpenTeam(myTeam.id)} type="button">Ver equipo</button> : null}
      </article>
      {children}
    </section>
  );
}
