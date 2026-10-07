"use client";

import { SorteosRealizados } from "@/components/torneo/sorteos-realizados";

/*
 * DrawLiveTeaser, mudada de components/arena-experience.tsx para bajar el peso de esa pantalla
 * (tope de 270.000 bytes). Se movio VERBATIM, sin retocar una linea: los imports de abajo son los que
 * el bloque ya usaba adentro del archivo grande, repetidos para que compile solo.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Gamepad2,
  LoaderCircle,
  LocateFixed,
  GraduationCap,
  MapPinned,
  Plus,
  RadioTower,
  Repeat2,
  Save,
  Shield,
  ShieldCheck,
  Share2,
  Star,
  Trophy,
  UserCheck,
  UserMinus,
  Users,
  X
} from "lucide-react";
import { DrawBroadcast, type DrawAirEstado } from "@/components/draw-broadcast";
import { DrawShare } from "@/components/draw-share";
import { buildSimulatedDrawTeams, findDrawDestination, resolveDrawDurationSeconds, resolveDrawRoundLabel, type DrawReveal } from "@/components/draw-bolillero";
import { cantarLaBolilla } from "@/lib/relato";
import { reproducirSorteo, reproducirSorteoGuardado } from "@/lib/sorteo-en-vivo";
import { DrawMachineCanvas } from "@/components/draw-machine-canvas";
import { buildTournamentDraw, nombreDeZona, type DrawResult } from "@/lib/draw";
import { panelDelSorteo } from "@/lib/draw-panel";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import { getKnockoutBracketSize, sePuedeSortearElCampo } from "@/lib/tournament-structure";
import type { AccountEntitlement, AppRole, ArenaData, ArenaMatch, ArenaPlayer, ArenaTeam, ArenaTournament, ArenaTournamentDraw, ArenaTournamentTeam, ArenaVenue, BillingPlanCode, FieldMode, FriendlyMatch, LiveStreamEvent, LiveStreamMode, LiveStreamProvider, PaymentRequest } from "@/lib/types";
import { fulbitoKickChannelUrl, fulbitoYouTubeSubscribeUrl as fulbitoLiveChannelUrl, officialChannelsFrom, officialWatchUrl } from "@/lib/live-channels";
import { YouTubeLogo } from "@/components/torneo/canales-de-fulbito";
import { useYouTubeFollowState } from "@/components/torneo/canales-de-fulbito";
import { teamBadgeCardImage } from "@/lib/torneo-etiquetas";
import { compactTournamentName } from "@/lib/torneo-etiquetas";

export function DrawLiveTeaser({
  data,
  tournament,
  onOpenTournaments,
  onOpenMatches
}: {
  data: ArenaData;
  tournament: ArenaTournament | null;
  onOpenTournaments: () => void;
  onOpenMatches: () => void;
}) {
  const [demoDraw, setDemoDraw] = useState<DrawResult | null>(null);
  const [officialDraw, setOfficialDraw] = useState<ArenaTournamentDraw | null>(null);
  const [stage, setStage] = useState("");
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoProgress, setDemoProgress] = useState(0);
  const [currentBall, setCurrentBall] = useState("");
  const [currentReveal, setCurrentReveal] = useState<DrawReveal>(null);
  const [drawEvents, setDrawEvents] = useState<string[]>([]);
  const [revealedTeamIds, setRevealedTeamIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // UN SOLO CUADRO: el de arriba es el que se transmite. El control del aire lo captura por ref.
  const cuadroSorteoRef = useRef<HTMLCanvasElement | null>(null);
  const [aire, setAire] = useState<{ cuenta: number; estado: DrawAirEstado; segundos: number }>({ cuenta: 0, estado: "listo", segundos: 0 });
  const reportarAire = useCallback((estado: DrawAirEstado, cuenta: number, segundos: number) => setAire({ cuenta, estado, segundos }), []);
  // "Al aire" es un HECHO: el boton decia EN VIVO con la transmision apagada (se vio en el telefono).
  const alAire = aire.estado === "al-aire";
  // POR DONDE SALE: lo elige el control del aire y el aviso usa ESE canal (enlace y logo).
  const [canalAire, setCanalAire] = useState<"kick" | "youtube">("kick");
  const canalesSorteo = officialChannelsFrom(data.liveChannels);
  const urlSorteo = canalesSorteo.find((channel) => channel.provider === canalAire)?.watchUrl ?? officialWatchUrl(data.liveChannels);
  // Ya no hay campo de link: el sorteo se transmite por los canales de Fulbito.
  /* EL SHOW QUE ESTA VIVO: se le sube el numero y el viejo se apaga solo al despertar de su espera. */
  const sorteoVivoRef = useRef(0);
  /* LA PLACA DE CIERRE NECESITA QUE EL CUADRO SIGA MONTADO: si no, el cuadro se desmonta al terminar el
     show y la placa -que la dibuja el cuadro- no llega a verse nunca. */
  const [cierreEnPantalla, setCierreEnPantalla] = useState(false);

  // Enciende la placa por lo que dura, y despues suelta el cuadro.
  function mostrarElCierre() {
    setCierreEnPantalla(true);
    window.setTimeout(() => setCierreEnPantalla(false), 26000);
  }
  const { followed: youtubeFollowed, markFollowed: markYouTubeFollowed } = useYouTubeFollowState();

  function cortarElShow() {
    sorteoVivoRef.current += 1;
  }

  useEffect(() => {
    return () => cortarElShow();
  }, []);

  if (!tournament) return null;
  const activeDrawTournament = tournament;
  const tournamentTeamIds = new Set(
    data.tournamentTeams
      .filter((row) => row.tournament_id === activeDrawTournament.id && row.status !== "rejected")
      .map((row) => row.team_id)
  );
  const enrolledTeams = data.teams.filter((team) => tournamentTeamIds.has(team.id));
  const teamCount = enrolledTeams.length;
  const maxTeams = activeDrawTournament.max_teams ?? Math.max(8, teamCount);
  // El sorteo ya no exige el cupo lleno: con 11 de 16 colegios anotados no dejaba arrancar, que es
  // el caso normal de un colegio. Misma regla que la ruta (`sePuedeSortearElCampo`), en un solo lado.
  const campoAlcanza = sePuedeSortearElCampo(activeDrawTournament.format, teamCount);
  const isReady = campoAlcanza.ok;
  const motivoDelCampo = campoAlcanza.ok ? "" : campoAlcanza.motivo;
  const isLeagueDraw = activeDrawTournament.format === "league";
  // Zonas, destinos del relator y si el torneo lleva sorteo: todo sale de lib/draw-panel.ts.
  const panel = panelDelSorteo({ format: activeDrawTournament.format, maxTeams, equipos: enrolledTeams });
  const groupLabels = panel.groupLabels;
  const drawDestinationLabel = activeDrawTournament.format === "knockout" ? "posicion de llave" : isLeagueDraw ? "orden de tabla" : "zona";
  const drawStageLabel = activeDrawTournament.format === "knockout" ? "llave" : panel.zonas > 1 ? "zonas" : "tabla general";
  const drawBoardPlaceholders = panel.columnasVacias;
  const savedDraw = officialDraw ?? data.tournamentDraws.find((draw) => draw.tournament_id === activeDrawTournament.id && draw.mode === "official") ?? null;
  const canManage = Boolean(data.user && data.user.id === activeDrawTournament.organizer_id);
  const revealedTeamSet = new Set(revealedTeamIds);
  const activeDrawSnapshot = savedDraw ?? demoDraw;
  /* EL TABLERO SE LLENA CON LAS BOLILLAS, NO ANTES: el filtro existia pero solo valia para la demo, asi
     que contar un sorteo GUARDADO pintaba las zonas llenas desde el primer cuadro. */
  const snapshotTeams: Array<{ id: string; shortName: string }> = savedDraw ? savedDraw.teams_snapshot : demoDraw?.teams ?? [];
  const revealedShortNameSet = new Set(snapshotTeams.filter((team) => revealedTeamSet.has(team.id)).map((team) => team.shortName));
  const shouldFilterDrawBoard = demoRunning;
  /* El escudo de cada equipo por su nombre corto. Sale de los equipos anotados, que es la lista que
     tiene los escudos y la misma con la que se dibujan las bolillas: el sorteo guardado trae el nombre
     corto y nada mas, y el tablero necesita los dos. */
  const escudosPorNombre = new Map(enrolledTeams.map((team) => [team.short_name, teamBadgeCardImage(team) || null]));
  // Y el nombre largo de cada equipo por su nombre corto, que es lo que dice el relator.
  const nombresPorShort = new Map(enrolledTeams.map((team) => [team.short_name, team.name]));
  const drawBoardItems = activeDrawTournament.format === "knockout"
    ? (activeDrawSnapshot?.bracket ?? []).map((slot, index) => {
      const home = !shouldFilterDrawBoard || slot.home === "Libre" || revealedShortNameSet.has(slot.home) ? slot.home : "Pendiente";
      const away = !shouldFilterDrawBoard || slot.away === "Libre" || revealedShortNameSet.has(slot.away) ? slot.away : "Pendiente";
      return {
        key: `${slot.label}-${index}`,
        title: slot.round || resolveDrawRoundLabel(Math.max(2, maxTeams)),
        detail: slot.label || `Llave ${index + 1}`,
        // Los dos equipos del par, con su escudo: en las llaves el tablero solo trae los nombres.
        equipos: [home, away].map((nombre) => ({ badgeUrl: escudosPorNombre.get(nombre) ?? null, nombre: nombresPorShort.get(nombre), shortName: nombre })),
        value: `${home} vs ${away}`
      };
    })
    : (activeDrawSnapshot?.groups ?? []).map((group) => {
      const teams = shouldFilterDrawBoard ? group.teams.filter((team) => revealedTeamSet.has(team.id)) : group.teams;
      return {
        key: group.code,
        // Con una sola zona (la liga de hasta seis equipos) la columna es la tabla general. Con mas de
    // una, cada columna es su zona: es lo que hace que una liga de ocho muestre ZONA A y ZONA B.
    title: panel.zonas > 1 ? nombreDeZona(group.code) : "Tabla general",
        detail: `${teams.length} equipos`,
        // Los equipos con su escudo, en el orden en que van saliendo del bolillero.
        equipos: teams.map((team) => ({ badgeUrl: escudosPorNombre.get(team.shortName) ?? null, nombre: nombresPorShort.get(team.shortName), shortName: team.shortName })),
        value: teams.map((team) => team.shortName).join(" / ") || "Pendiente"
      };
    });

  const drawDurationSeconds = resolveDrawDurationSeconds(Math.max(maxTeams, teamCount));
  const demoSecondsLeft = Math.max(0, drawDurationSeconds - Math.round(demoProgress * drawDurationSeconds / 100));
  const relojSorteo = `${String(Math.floor(demoSecondsLeft / 60)).padStart(2, "0")}:${String(demoSecondsLeft % 60).padStart(2, "0")}`;
  const drawCompleted = Boolean(savedDraw && !demoRunning);
  const broadcastBalls = (demoDraw?.teams.length ? demoDraw.teams : enrolledTeams.map((team) => ({
    id: team.id,
    name: team.name,
    shortName: team.short_name,
    badgeUrl: teamBadgeCardImage(team)
  }))).slice(0, 10);

  function finishDemoDrawNow() {
    if (!demoDraw) return;
    cortarElShow();
    setDemoProgress(100);
    setDemoRunning(false);
    setCurrentBall("");
    setCurrentReveal(null);
    setRevealedTeamIds(demoDraw.teams.map((team) => team.id));
    setDrawEvents(demoDraw.teams.slice(-6).reverse().map((team) => `${team.shortName} -> ${findDrawDestination(demoDraw, team)}`));
    setStage(`${drawStageLabel[0].toUpperCase()}${drawStageLabel.slice(1)} demo generado`);
    setMessage("Simulacion omitida: el resultado demo quedo completo en pantalla y no se guardo como sorteo oficial.");
  }
  /* El escenario: lo que la animacion toca de esta pantalla. Una sola vez para los dos caminos. */
  function escenarioDelSorteo() {
    const mio = sorteoVivoRef.current;
    return {
      setBolilla: setCurrentBall,
      setExtraccion: setCurrentReveal,
      marcarRevelado: (idEquipo: string) => setRevealedTeamIds((current) => (current.includes(idEquipo) ? current : [...current, idEquipo])),
      registrarEvento: (linea: string) => setDrawEvents((current) => [linea, ...current].slice(0, 6)),
      setEtapa: setStage,
      sigueVivo: () => sorteoVivoRef.current === mio,
      // El relato, pedido y ESPERADO por el show: devuelve cuantos segundos tarda la frase.
      relatar: cantarLaBolilla
    };
  }

  function runDemoDraw() {
    cortarElShow();
    const seed = `demo-${activeDrawTournament.id}-${Date.now()}`;
    const simulatedTeams = buildSimulatedDrawTeams(enrolledTeams, maxTeams);
    const result = buildTournamentDraw({
      teams: simulatedTeams,
      format: activeDrawTournament.format,
      maxTeams,
      seed,
      scope: activeDrawTournament.format === "world_cup" ? "groups" : "full"
    });
    setDemoDraw(result);
    setDemoRunning(true);
    setDemoProgress(0);
    setCurrentBall("");
    setCurrentReveal(null);
    setDrawEvents([]);
    setRevealedTeamIds([]);
    setStage(`Camara uno / ${drawStageLabel} preparado`);
    const durationSeconds = resolveDrawDurationSeconds(result.teams.length);
    setMessage(`Show demo de unos ${durationSeconds} segundos: completa cupos con equipos demo, simula el sorteo de ${drawStageLabel} y no guarda resultado.`);

    /* La animacion es la misma para la demo y para el sorteo oficial: vive en `lib/sorteo-en-vivo`.
       El avance lo informa el show, bolilla por bolilla: antes lo llevaba un reloj aparte, y con el
       show esperando al relator ese reloj ya no marcaba la verdad. */
    reproducirSorteo({
      sorteo: result,
      destinoDe: (equipo) => findDrawDestination(result, equipo),
      escenario: escenarioDelSorteo(),
      etiqueta: drawStageLabel,
      mensajeFinal: `${drawStageLabel[0].toUpperCase()}${drawStageLabel.slice(1)} demo generado`,
      relatar: cantarLaBolilla,
      alAvanzar: setDemoProgress,
      alTerminar: () => {
        setDemoProgress(100);
        setDemoRunning(false);
        setRevealedTeamIds(result.teams.map((team) => team.id));
      }
    });
  }

  async function createOfficialDraw() {
    if (!canManage || savedDraw) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tournaments/${activeDrawTournament.id}/draw`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // El sorteo se transmite por NUESTRO canal: no se le pide el link a nadie. El que entra
        // al resultado cae en el vivo de Fulbito TV, que es donde se mira y se monetiza.
        body: JSON.stringify({ youtubeWatchUrl: officialWatchUrl(data.liveChannels) })
      });
      const result = await response.json() as { draw?: ArenaTournamentDraw; reason?: string; error?: string };
      if (!response.ok || !result.draw) throw new Error(result.error || "No se pudo guardar el sorteo oficial.");
      setOfficialDraw(result.draw);
      setDemoDraw(null);

      /* Y ahora si, el show: la misma animacion de la demo, sobre el resultado guardado. */
      cortarElShow();
      setDemoProgress(0);
      setRevealedTeamIds([]);
      setDrawEvents([]);
      setDemoRunning(true);
      setStage(`Camara uno / ${drawStageLabel} sorteando`);
      setMessage(result.reason || "Sorteo oficial guardado.");

      reproducirSorteoGuardado({
        guardado: result.draw,
        etiqueta: drawStageLabel,
        escenario: escenarioDelSorteo(),
        destinoDe: (equipo, sorteo) => findDrawDestination(sorteo as never, equipo),
        relatar: cantarLaBolilla,
        alAvanzar: setDemoProgress,
        /* La recarga trae el fixture nuevo, y ahora espera a que el show termine DE VERDAD: antes se
           calculaba de antemano cuando iba a terminar, y ese numero dejo de existir -el ritmo lo pone el
           relato, bolilla por bolilla-. Transmitiendo no se recarga nunca. */
        alTerminar: () => {
          setDemoRunning(false);
          mostrarElCierre();
          // La recarga del fixture espera a que la placa termine: recargar antes se la llevaba puesta.
          if (!alAire) window.setTimeout(() => window.location.reload(), 27000);
        }
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo iniciar el sorteo oficial.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * EL SORTEO QUE YA ESTA HECHO, CONTADO AL AIRE.
   *
   * El panel del aire llamaba a `createOfficialDraw`, que arranca con `if (!canManage || savedDraw)
   * return;`: salia al aire, contaba 24...1 y no hacia nada, sin avisar. Esto reproduce el show sobre el
   * sorteo GUARDADO con la misma animacion. No toca la base ni vuelve a sortear -eso lo frena la ruta
   * con un 409-, solo lo cuenta.
   */
  function reproducirElSorteoGuardado() {
    const guardado = savedDraw ?? officialDraw;
    if (!guardado || demoRunning) return;
    cortarElShow();
    setDemoProgress(0);
    setRevealedTeamIds([]);
    setDrawEvents([]);
    setDemoRunning(true);
    setStage(`Camara uno / ${drawStageLabel} sorteando`);
    setMessage("Sorteo oficial en el aire.");
    reproducirSorteoGuardado({
      guardado,
      etiqueta: drawStageLabel,
      escenario: escenarioDelSorteo(),
      destinoDe: (equipo, sorteo) => findDrawDestination(sorteo as never, equipo),
      relatar: cantarLaBolilla,
      alAvanzar: setDemoProgress,
      alTerminar: () => {
        setDemoRunning(false);
        mostrarElCierre();
      }
    });
  }

  /*
    CON EL SORTEO HECHO, ESTE PANEL ES UNA LINEA, EL SHOW Y LOS SORTEOS ANTERIORES.

    LO QUE PIDIO EL DUEÑO, 07/10/2026: "si el sorteo se hizo y no hay ningun sorteo pendiente, ocultamos. Lo
    unico que dejamos es 'ver el show del sorteo'" y un boton para los sorteos anteriores.

    POR QUE UN RETORNO TEMPRANO Y NO UNA COMPUERTA MAS ADENTRO
    El bloque grande NO es una tarjeta entre otras: es TODA la seccion -el encabezado, los tres pasos, el
    escenario del bolillero, el resultado guardado y la lista de llaves-. Envolverlo por dentro pedia tocar
    cada pedazo y dejaba la puerta abierta a que uno se olvidara. Saliendo antes, el caso "hecho" no llega
    nunca a dibujar la maquina, y el caso "falta sortear" sigue intacto, linea por linea, como estaba.

    `!cierreEnPantalla` se respeta: ese es el momento en que el show esta cerrando EN PANTALLA, y ahi la
    maquina tiene algo que mostrar aunque el sorteo ya este hecho.
  */
  if (drawCompleted && !cierreEnPantalla) {
    return (
      <section className="draw-live-teaser is-done">
        <SorteosRealizados
          canales={canalesSorteo.map((channel) => ({ label: channel.label, watchUrl: channel.watchUrl }))}
          draws={data.tournamentDraws}
          nombreDelTorneo={(torneoId) => data.tournaments.find((fila) => fila.id === torneoId)?.name ?? "Torneo"}
          onReproducirAca={canManage ? reproducirElSorteoGuardado : undefined}
          torneoDelPanel={activeDrawTournament.name}
        />
      </section>
    );
  }

  return (
    <section className={`draw-live-teaser ${demoRunning ? "is-running" : ""}`}>
      {/* El encabezado dice que es esto y en que estado esta, en palabras de la app: "Fulbito
          Live Draw" y "cupo completo para sorteo oficial" se entendian solo si ya sabias como
          funcionaba el sorteo. */}
      <header className="draw-panel__head">
        {/* Se dice que se ve en Fulbito TV: el sorteo es un momento para mirar, y antes no habia
            nada que lo dijera. */}
        <span className="draw-panel__kicker"><RadioTower size={14} />Fulbito TV · Sorteo</span>
        <strong title={activeDrawTournament.name}>{compactTournamentName(activeDrawTournament.name)}</strong>
        <p>
          {savedDraw
            ? "El sorteo ya esta hecho y guardado: cada equipo sabe donde juega."
            : isReady
              ? "Ya estan los equipos anotados. El bolillero reparte al azar quien va con quien."
              : `${motivoDelCampo} Mientras tanto podes ver como funciona.`}
        </p>
        <span className={`draw-panel__state ${savedDraw ? "is-done" : isReady ? "is-ready" : "is-waiting"}`}>
          {savedDraw ? <BadgeCheck size={13} /> : isReady ? <Star size={13} /> : <Users size={13} />}
          {savedDraw ? "Sorteo hecho" : isReady ? "Listo para sortear" : `${teamCount} de ${maxTeams} equipos`}
        </span>
      </header>

      {/* Tres pasos, con el que toca resaltado. Sin esto habia que adivinar si faltaba anotar
          equipos, apretar algo o esperar. */}
      <ol className="draw-steps" aria-label="Como funciona el sorteo">
        <li className={savedDraw || isReady ? "is-done" : "is-now"}>
          <span>1</span>
          <b>Anotar los equipos</b>
          <small>{teamCount}/{maxTeams}</small>
        </li>
        <li className={savedDraw ? "is-done" : isReady ? "is-now" : ""}>
          <span>2</span>
          <b>Sortear</b>
          <small>{savedDraw ? "hecho" : isReady ? "te toca" : "falta cupo"}</small>
        </li>
        <li className={savedDraw ? "is-now" : ""}>
          <span>3</span>
          <b>Ver el fixture</b>
          <small>{savedDraw ? "disponible" : "despues del sorteo"}</small>
        </li>
      </ol>

      <div className="draw-broadcast">
        <div className="draw-broadcast__stage">
          <span className="draw-broadcast__beam draw-broadcast__beam--left" />
          <span className="draw-broadcast__beam draw-broadcast__beam--right" />
          {drawCompleted && !cierreEnPantalla ? (
            <div className="draw-completed-card">
              <span>Sorteo finalizado</span>
              <strong title={activeDrawTournament.name}>{compactTournamentName(activeDrawTournament.name)}</strong>
              <p>El bolillero se apaga para este torneo. El resultado queda guardado y auditado; solo vuelve a aparecer cuando haya otro torneo sin sorteo oficial.</p>
              <b>{savedDraw?.bracket.length ? `${savedDraw.bracket.length} llaves generadas` : `${savedDraw?.groups.length ?? 0} grupos generados`}</b>
            </div>
          ) : (
            <>
              <div className="draw-live-teaser__machine">
                <span className="draw-live-teaser__halo" />
                    {/* El MISMO bolillero que sale al aire: lo que se ve aca es lo que se transmite. */}
                    <DrawMachineCanvas
                      aireSegundos={aire.segundos}
                      bolillas={broadcastBalls.length ? broadcastBalls : groupLabels.map((group) => ({ id: group, shortName: group }))}
                      canal={canalAire}
                      cinta={stage}
                      cuenta={aire.cuenta}
                      enVivo={alAire}
                      girando={demoRunning}
                      ref={cuadroSorteoRef}
                      destinos={panel.destinos}
                      equiposDeVoz={panel.equiposDeVoz}
                      revelacion={currentReveal}
                      tablero={drawBoardItems}
                      torneo={activeDrawTournament.name}
                    />
                <span className="draw-live-teaser__tube" />
                <span className="draw-live-teaser__tray">{currentBall || "Sin extraer"}</span>
                <span className="draw-live-teaser__base" />
                {/* ACA ESTABA EL SEGUNDO BOTON DE SORTEO. Habia dos -uno en la aplicacion y otro en el
                    control del aire- y se pidio que exista UNO SOLO. El del aire hace las dos cosas:
                    arranca el show y sale al aire. Aca solo queda el aviso para el que no organiza. */}
                {!canManage && !drawCompleted ? (
                  <p className="draw-official-hint">
                    El sorteo lo hace quien organiza el torneo. Cuando lo haga, acá aparece el fixture.
                  </p>
                ) : null}
              </div>
              <div className="draw-reveal-card">
                {currentReveal?.team.badgeUrl ? <img alt="" className="draw-reveal-card__watermark" src={currentReveal.team.badgeUrl} /> : null}
                <span>{currentReveal ? `Extraccion ${currentReveal.index}/${currentReveal.total}` : "Proxima bolilla"}</span>
                <div
                  className="draw-reveal-card__crest"
                  data-frame-shape={storedImageFrameShape(currentReveal?.team.badgeFrame, "shield")}
                  style={storedImageFrameCssVars(currentReveal?.team.badgeFrame, "shield") as CSSProperties}
                >
                  {currentReveal?.team.badgeUrl ? <img alt="" src={currentReveal.team.badgeUrl} /> : <b>{currentReveal?.team.shortName ?? "FA"}</b>}
                </div>
                <strong>{currentReveal?.team.name ?? "Equipo por revelar"}</strong>
                <p>{currentReveal ? `Destino: ${currentReveal.destination}` : `Cuando empiece el show, cada bolilla revela la ${drawDestinationLabel} del equipo.`}</p>
              </div>
            </>
          )}
          <div className="draw-broadcast__lower-third">
            <span>{stage || "Escenario listo"}</span>
            <b>{demoRunning ? `Tiempo restante ${String(Math.floor(demoSecondsLeft / 60)).padStart(2, "0")}:${String(demoSecondsLeft % 60).padStart(2, "0")}` : `${teamCount}/${maxTeams} equipos reales`}</b>
          </div>
        </div>
      </div>
      <div className="draw-show">
        <div className="draw-show__progress">
          <span style={{ width: `${demoProgress}%` }} />
        </div>
        <div className="draw-show__meta">
          <b>{demoRunning ? `Prueba en curso ${String(Math.floor(demoSecondsLeft / 60)).padStart(2, "0")}:${String(demoSecondsLeft % 60).padStart(2, "0")}` : savedDraw ? "Resultado oficial guardado" : "Todavía no se sorteó"}</b>
          <small>{drawCompleted ? "El bolillero queda apagado para este torneo." : currentBall ? `Salió la bolilla ${currentBall}` : `Cada bolilla revela la ${drawDestinationLabel} del equipo.`}</small>
        </div>
        <div className="draw-show__events">
          {drawEvents.length ? drawEvents.map((event) => <span key={event}>{event}</span>) : <span>Sin extracciones todavía</span>}
        </div>
      </div>
      {/* Con titulo propio: antes era una grilla suelta de recuadros ("Llave 1", "Zona A") sin
          decir que eran, y se leian como si ya hubiera un resultado. */}
      <section className="draw-board-block">
        <h4>Como va quedando el sorteo</h4>
        <div className="draw-live-board">
        {drawBoardItems.length ? drawBoardItems.slice(0, 8).map((item) => (
          <article key={item.key}>
            <strong>{item.title}</strong>
            <small>{item.detail}</small>
            <span>{item.value}</span>
          </article>
        )) : (
          drawBoardPlaceholders.map((label) => (
            <article key={label}>
              <strong>{label}</strong>
              <span>Sin sortear</span>
            </article>
          ))
        )}
        </div>
      </section>
      {/* Ordenado por para que sirve cada cosa: el demo es una prueba del show, no del torneo. */}
      <div className="draw-live-teaser__actions">
        <button onClick={onOpenTournaments} type="button">Ver equipos anotados</button>
        <button onClick={onOpenMatches} type="button">Ver partidos</button>
        {demoRunning ? (
          <button className="draw-skip-demo" onClick={finishDemoDrawNow} type="button">
            Terminar ya
          </button>
        ) : null}
        {!youtubeFollowed ? (
          <a href={fulbitoLiveChannelUrl} onClick={markYouTubeFollowed} rel="noreferrer" target="_blank">
            <YouTubeLogo size={18} />
            Seguir Fulbito TV
          </a>
        ) : null}
      </div>
      {/* Este cuadro de texto era lo que no se entendia: un campo suelto, sin etiqueta, arriba
          del boton, que parecia obligatorio y no decia que poner. Ahora esta plegado, explica
          para que sirve y el sorteo se hace de un toque igual. */}
      {/* Los canales, a la vista para el que ya decidio seguirlos. El boton de transmitir NO vive
          aca: vive en el control del aire, abajo, y hay uno solo. */}
      {canManage && !savedDraw ? (
        <div className="draw-stream">
          <p>
            No hay nada que cargar: la transmisión es de Fulbito. El resultado queda con el enlace
            al vivo, así el que entra después lo puede ver completo.
          </p>
          {/* El aviso, para mandarlo antes: el que participa tiene que enterarse de que hay sorteo, y
              tiene que ir al canal por el que sale. */}
          <DrawShare canal={canalAire} torneo={activeDrawTournament.name} url={urlSorteo} />
          <div className="draw-channels">
            {canalesSorteo.map((channel) => (
              <a href={channel.watchUrl} key={channel.provider} rel="noreferrer" target="_blank">
                <ExternalLink size={14} />
                {channel.label}
              </a>
            ))}
          </div>
        </div>
      ) : null}
      {/* El control del aire: elige canal, sale al aire -arrancando el show- y corta. */}
      {/* La liga no lleva sorteo: es una tabla y el fixture sale por calendario (ver lib/draw-panel.ts). */}
      {/*
        EL PANEL DEL SORTEO NO SE APAGA CUANDO YA HAY SORTEO.

        Antes las dos ramas pedian `!savedDraw`, asi que en cuanto el torneo tenia su sorteo guardado el
        panel desaparecia PARA SIEMPRE: el organizador no podia volver a ver el show ni volver a
        transmitirlo, y "ya esta sorteado" pasaba a significar "no hay nada que hacer aca". El propio
        panel sabe decir "Sorteo hecho" (lo fija una prueba en home-and-draw-ui), o sea que estaba hecho
        para mostrarse igual: el `!savedDraw` del montaje lo contradecia.

        Ahora el panel vive mientras el torneo amerite sorteo y vos seas el organizador. Con sorteo
        hecho muestra su estado y deja transmitirlo; sin sorteo, deja sortearlo. Y sortear de nuevo sigue
        teniendo su freno en la ruta (409 "no se puede repetir sin auditoria").
      */}
      {canManage && !panel.amerita ? (
        <p className="draw-live-teaser__note">
          Este torneo es una liga: se juega todos contra todos en una sola tabla, asi que no lleva
          sorteo. El fixture se arma por calendario.
        </p>
      ) : null}
      {/*
        CONTROLES DEL AIRE. Solo cuando hay algo que hacer: el caso "el sorteo ya esta hecho" sale antes, por
        el retorno temprano de arriba, asi que aca no hace falta mirar `savedDraw`.
      */}
      {canManage && panel.amerita ? (
        <DrawBroadcast
          canal={canalAire}
          cuadroRef={cuadroSorteoRef}
          enMarcha={demoRunning}
          isReady={isReady}
          onAire={reportarAire}
          onArrancarShow={runDemoDraw}
          onCanal={setCanalAire}
          onReproducirGuardado={reproducirElSorteoGuardado}
          onSortearOficial={createOfficialDraw}
          tieneSorteoGuardado={Boolean(savedDraw)}
          tournamentId={activeDrawTournament.id}
          destinos={panel.destinos}
          equiposDeVoz={panel.equiposDeVoz}
        />
      ) : null}
      {savedDraw?.youtube_watch_url ? (
        <a className="draw-youtube-link" href={savedDraw.youtube_watch_url} rel="noreferrer" target="_blank">
          <ExternalLink size={15} />
          Ver el sorteo completo en Fulbito TV
        </a>
      ) : null}
      {message ? <p className="draw-live-teaser__message">{message}</p> : null}
    </section>
  );
}
