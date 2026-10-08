"use client";

import { filtrosConContenido, partirPorVigencia, resumenDeTorneos } from "@/lib/panel-de-torneos";
/*
 * La puerta unica del beneficio de torneos. Este panel la consulta en vez de repetir las tres
 * comparaciones de `commercial_origin` que tenia adentro: fueron justamente esas dos copias separadas
 * -la de aca y la del formulario de alta- las que hicieron que un organizador bonificado viera el
 * cartel "BENEFICIADO" y el precio de $29.999 en la misma pantalla.
 */
import { esTorneoBonificado } from "@/lib/tournament-bonus";
import { useAhora } from "@/lib/use-ahora";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Clipboard, PlusCircle, Trophy, Users } from "lucide-react";
import { getRosterRule } from "@/lib/roster";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { ArenaData, ArenaTeam, ArenaTournament } from "@/lib/types";
import { TournamentInviteLink, WeekdayPicker, daysLeft, formatBenefitDate, isEntitlementActive, shortTime } from "@/components/payment-plan-form-utils";
import { ZonaDelicadaDelTorneo } from "@/components/torneo/zona-delicada-del-torneo";

function TournamentScheduleForm({ tournament, canEdit }: { tournament: ArenaTournament; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const defaultWeekdays = tournament.playable_weekdays?.length ? tournament.playable_weekdays : [6];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit) return;
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("tournaments")
        .update({
          starts_on: String(form.get("startsOn") || "") || null,
          ends_on: String(form.get("endsOn") || "") || null,
          playable_weekdays: form.getAll("playableWeekdays").map((value) => Number(value)).filter((value) => Number.isFinite(value)),
          playable_start_time: String(form.get("playableStartTime") || "") || null,
          playable_end_time: String(form.get("playableEndTime") || "") || null,
          schedule_notes: String(form.get("scheduleNotes") || "").trim() || null
        })
        .eq("id", tournament.id);
      if (error) throw error;
      setMessage("Agenda actualizada. El fixture futuro puede usar estos parametros.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar la agenda.");
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="tournament-schedule-form" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Agenda y horarios</summary>
      <form onSubmit={submit}>
        <div className="creator-inline">
          <label>
            <span>Empieza</span>
            <input defaultValue={tournament.starts_on ?? ""} disabled={!canEdit || pending} name="startsOn" type="date" />
          </label>
          <label>
            <span>Finaliza</span>
            <input defaultValue={tournament.ends_on ?? ""} disabled={!canEdit || pending} name="endsOn" type="date" />
          </label>
        </div>
        <WeekdayPicker defaultValues={defaultWeekdays} disabled={!canEdit || pending} />
        <div className="creator-inline">
          <label>
            <span>Desde</span>
            <input defaultValue={shortTime(tournament.playable_start_time) || "18:00"} disabled={!canEdit || pending} name="playableStartTime" type="time" />
          </label>
          <label>
            <span>Hasta</span>
            <input defaultValue={shortTime(tournament.playable_end_time) || "23:00"} disabled={!canEdit || pending} name="playableEndTime" type="time" />
          </label>
        </div>
        <input defaultValue={tournament.schedule_notes ?? ""} disabled={!canEdit || pending} name="scheduleNotes" placeholder="Notas: lluvia, feriados, cancha, excepciones" />
        {canEdit ? <button disabled={pending} type="submit">{pending ? "Guardando" : "Guardar agenda"}</button> : <small>Solo el organizador puede editar esta agenda.</small>}
        {message ? <small>{message}</small> : null}
      </form>
    </details>
  );
}

type TournamentHubFilter = "all" | "participant" | "organizer" | "pending";

function tournamentStatusLabel(status: string) {
  if (status === "registration") return "Inscripcion abierta";
  if (status === "active") return "En juego";
  if (status === "completed") return "Finalizado";
  if (status === "draft") return "Borrador";
  return status || "Torneo";
}

export function MyTournamentsPanel({
  data,
  defaultOpen = false,
  hubMode = false,
  onCreateTournament,
  onOpenLeague,
  onOpenMatches,
  onOpenTeam
}: {
  data: ArenaData;
  defaultOpen?: boolean;
  hubMode?: boolean;
  onCreateTournament: () => void;
  onOpenLeague?: () => void;
  onOpenMatches?: () => void;
  onOpenTeam?: (teamId: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [filter, setFilter] = useState<TournamentHubFilter>("all");
  const router = useRouter();
  const activeTournamentId = data.activeTournament?.id ?? null;

  /*
    Abrir un torneo del menu.

    El problema que resuelve: "Ver torneo" llamaba siempre al mismo camino, sin decir cual, y la
    pestaña de torneos dibuja UN torneo -el activo-. Con dos torneos vinculados, tocar el boton de
    una tarjeta abria el otro. Ahora, si la tarjeta es la del torneo que ya se muestra se usa el
    camino de siempre -no hace falta ir al servidor por lo mismo-, y si no, se pide ese torneo por
    la direccion: la pantalla lo lee y recalcula todo para el.
  */
  function abrirTorneo(tournamentId: string, tab: "league" | "matches", atajo?: () => void) {
    if (tournamentId === activeTournamentId) {
      atajo?.();
      return;
    }
    router.push(`/app?tab=${tab}&torneo=${tournamentId}`);
  }
  const userId = data.user?.id ?? "";
  const ownedTeamIds = new Set(data.teams.filter((team) => team.owner_id === userId).map((team) => team.id));
  const playerTeamIds = new Set(data.players.filter((player) => player.profile_id === userId).map((player) => player.team_id));
  const managedTeamIds = new Set([...ownedTeamIds, ...playerTeamIds]);
  const allActiveEntitlements = data.entitlements.filter(isEntitlementActive);
  const tournamentEntitlements = allActiveEntitlements.filter((entitlement) => entitlement.plan_code === "tournament_pro" && entitlement.target_id);
  /*
    POR FECHA, LO MAS NUEVO PRIMERO. Pedido por el dueño junto con los arreglos de esta pantalla
    ("ordenados por fecha"). El orden se aplica aca, sobre la lista de torneos, y no sobre las filas ya
    armadas: `map` y `filter` conservan el orden, asi que ordenando una vez la lista de origen la pantalla
    entera queda en fecha sin repetir el criterio en dos lugares.
  */
  const tournamentRows = data.tournaments
    .map((tournament) => {
      const tournamentTeamRows = data.tournamentTeams.filter((row) => row.tournament_id === tournament.id);
      const userTournamentTeamRows = tournamentTeamRows.filter((row) => managedTeamIds.has(row.team_id));
      const entitlement = tournamentEntitlements.find((item) => item.target_id === tournament.id);
      /*
       * UNA SOLA LECTURA DEL ORIGEN, LA DE `lib/tournament-bonus.ts`.
       *
       * Aca estaban escritas las tres comparaciones sueltas -`venue_pro_included`, `professor_pro_included`
       * y `admin_grant`, cada una con su `commercial_status === "active"`-, y eran las MISMAS tres que el
       * formulario de alta ignoraba: por eso el panel decia "BENEFICIADO" sobre un torneo mientras el
       * formulario, en la misma pantalla, pedia el pago de $29.999. El dueño lo reporto con una captura.
       *
       * Ahora la pregunta "¿este torneo quedo bonificado?" tiene un solo dueño, y este panel pregunta en
       * vez de repetir. Si mañana se agrega un cuarto origen, se agrega en un archivo y este panel ya lo
       * reconoce: lo unico que hay que tocar aca es la etiqueta que lo nombra, que es texto, no regla.
       */
      const origenBonificado = esTorneoBonificado(tournament);
      const includedByVenuePro = origenBonificado && tournament.commercial_origin === "venue_pro_included";
      // El torneo bonificado por un profesor tambien cuenta como incluido. Si no se reconoce aca, el
      // panel lo trata como torneo sin pagar y le muestra al profe un aviso de pago pendiente por un
      // torneo que la base ya dio por activo.
      const includedByProfessorPro = origenBonificado && tournament.commercial_origin === "professor_pro_included";
      const adminGranted = origenBonificado && tournament.commercial_origin === "admin_grant";
      const isOrganizer = tournament.organizer_id === userId;
      const isParticipant = userTournamentTeamRows.length > 0;
      const hasCommercialAccess = Boolean(entitlement) || origenBonificado;
      const pendingRequest = data.paymentRequests.find((request) =>
        request.target_type === "tournament" &&
        request.target_id === tournament.id &&
        (request.status === "pending_review" || request.status === "checkout_pending")
      );
      const rosterRule = getRosterRule(tournament.field_mode);
      const enrolledTeams = tournamentTeamRows
        .map((row) => data.teams.find((team) => team.id === row.team_id))
        .filter((team): team is ArenaTeam => Boolean(team))
        .map((team) => {
          const playerCount = data.players.filter((player) => player.team_id === team.id).length;
          const teamPro = allActiveEntitlements.some((item) => item.plan_code === "team_pro" && item.target_type === "team" && item.target_id === team.id);
          return { team, playerCount, teamPro, mine: managedTeamIds.has(team.id) };
        });
      const userTeams = enrolledTeams.filter((row) => row.mine);
      const teamCount = enrolledTeams.length;
      const playerCount = enrolledTeams.reduce((total, row) => total + row.playerCount, 0);
      const matchCount = data.matches.filter((match) => match.tournament_id === tournament.id).length;
      const relation: "organizer" | "participant" | "related" = isOrganizer ? "organizer" : isParticipant ? "participant" : "related";
      return { tournament, entitlement, includedByVenuePro, includedByProfessorPro, adminGranted, origenBonificado, hasCommercialAccess, pendingRequest, teamCount, playerCount, enrolledTeams, userTeams, rosterRule, matchCount, relation, isOrganizer, isParticipant };
    })
    .filter((row) => row.isOrganizer || row.isParticipant || !hubMode)
    .sort((left, right) => {
      const relationWeight = (row: typeof left) => row.isParticipant ? 0 : row.isOrganizer ? 1 : 2;
      const byRelation = relationWeight(left) - relationWeight(right);
      if (byRelation) return byRelation;
      const leftTime = left.tournament.starts_on ? new Date(left.tournament.starts_on).getTime() : 0;
      const rightTime = right.tournament.starts_on ? new Date(right.tournament.starts_on).getTime() : 0;
      return rightTime - leftTime;
    });

  /*
    LOS TORNEOS VENCIDOS SE HUNDEN: NI SE BORRAN NI SE ARCHIVAN SOLOS.

    El dueno delego la decision ("o se borran automaticamente o se archivan o lo que corresponda... o lo que
    consideres mejor") y la decision esta escrita en `lib/panel-de-torneos.ts`. Aca solo se aplica, y DESPUES
    del orden por fecha: asi cada mitad conserva el orden que ya tenia y hundir no desordena.

    Antes de montar no se sabe la hora -`useAhora` devuelve null, ver el por que en ese archivo-, y entonces
    no se toca nada: el primer dibujado tiene que ser igual en el servidor y en el navegador.
  */
  const ahora = useAhora();
  // La fecha de cierre vive adentro del torneo de la fila: de ahi el tercer parametro. El por que, en la
  // funcion.
  const vigencia = ahora === null ? null : partirPorVigencia(tournamentRows, ahora, (fila) => fila.tournament.ends_on);
  const torneosEnOrden = vigencia ? [...vigencia.vivos, ...vigencia.terminados] : tournamentRows;
  const counts = {
    all: tournamentRows.length,
    participant: tournamentRows.filter((row) => row.isParticipant).length,
    organizer: tournamentRows.filter((row) => row.isOrganizer).length,
    pending: tournamentRows.filter((row) => row.pendingRequest).length
  };
  const visibleRows = torneosEnOrden.filter((row) => {
    if (filter === "participant") return row.isParticipant;
    if (filter === "organizer") return row.isOrganizer;
    if (filter === "pending") return Boolean(row.pendingRequest);
    return true;
  });

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  useEffect(() => {
    function openPanel() {
      setOpen(true);
    }

    window.addEventListener("fulbito:open-my-tournaments", openPanel);
    return () => window.removeEventListener("fulbito:open-my-tournaments", openPanel);
  }, []);

  if (!tournamentRows.length) {
    if (!hubMode) return null;
    return (
      <section className="my-tournaments-panel my-tournaments-panel--hub my-tournaments-panel--empty is-open" id="my-tournaments">
        <div className="my-tournaments-empty-state">
          <Trophy size={22} />
          <div>
            <strong>No tenes torneos vinculados todavia</strong>
            <span>Cuando inscribas un equipo o crees una copa, va a aparecer aca antes que cualquier pago.</span>
          </div>
          <button onClick={onCreateTournament} type="button">
            <PlusCircle size={17} />
            Crear nuevo torneo
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={`my-tournaments-panel ${hubMode ? "my-tournaments-panel--hub" : ""} ${open ? "is-open" : ""}`} id="my-tournaments">
      <button className="my-tournaments-panel__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <Trophy size={18} />
        <div>
          <strong>{hubMode ? "Tus torneos" : "Mis torneos"}</strong>
          {/*
            LA LINEA YA NO REPITE LOS NUMEROS. Medido en el telefono el 07/10/2026: el 8 aparecia TRES veces
            en media pantalla -"8 organizando" aca, y "Todos 8" / "Organizo 8" en los filtros de abajo-.
            Los conteos viven en los filtros, que son lo que se toca; aca solo se habla cuando la cuenta
            esta vacia, que es el unico caso en que hace falta una frase. Ver `lib/panel-de-torneos.ts`.
          */}
          {resumenDeTorneos(counts) ? <span>{resumenDeTorneos(counts)}</span> : null}
        </div>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <div className="my-tournaments-list">
          {hubMode ? (
            <div className="tournament-hub-filters" aria-label="Filtrar torneos">
              {/*
                LOS FILTROS EN CERO NO SE MUESTRAN. Antes se dibujaban apagados -"Participo 0", "Pendientes
                0"- y ocupaban la mitad de la barra sin llevar a ninguna fila: un filtro que no filtra nada es
                una puerta cerrada con un cartel. "Todos" queda siempre, porque es la vista por defecto.
              */}
              {filtrosConContenido(
                ([
                  ["all", "Todos", counts.all],
                  ["participant", "Participo", counts.participant],
                  ["organizer", "Organizo", counts.organizer],
                  ["pending", "Pendientes", counts.pending]
                ] as Array<[TournamentHubFilter, string, number]>).map(([value, label, cuantos]) => ({ cuantos, id: value, label }))
              ).map(({ id, label, cuantos }) => (
                <button className={filter === id ? "is-active" : ""} key={id} onClick={() => setFilter(id)} type="button">
                  <span>{label}</span>
                  <b>{cuantos}</b>
                </button>
              ))}
            </div>
          ) : null}
          {visibleRows.length ? visibleRows.map(({ tournament, entitlement, includedByVenuePro, includedByProfessorPro, adminGranted, origenBonificado, hasCommercialAccess, pendingRequest, teamCount, playerCount, enrolledTeams, userTeams, rosterRule, matchCount, relation, isOrganizer }) => (
            <article className={`my-tournament-card my-tournament-card--${relation}`} key={tournament.id}>
              <details className="my-tournament-card__acordeon" name="torneo-abierto"><summary className="my-tournament-card__main">
                <span className={`my-tournament-relation my-tournament-relation--${relation}`}>{relation === "organizer" ? "Organizo" : relation === "participant" ? "Participo" : "Relacionado"}</span>
                <strong>{tournament.name}</strong>
                {/*
                  DOS RENGLONES DE DATOS SE VUELVEN UNO. Medido en el telefono el 07/10/2026: cada tarjeta
                  pedia cuatro lineas de lectura antes de llegar a la accion -"11v11 / En juego / 16 equipos
                  max." y despues "Inicio 28 sep / 31 partidos cargados"-, y eso multiplicado por ocho
                  torneos es lo que el dueño llamo "estan todos juntos, no se entiende nada".

                  Se fue "equipos max.": la linea de abajo ya dice "16 equipos" con su icono. Y se fue
                  "Fixture pendiente", que era un cero disfrazado de dato -decir que falta algo no informa
                  cuando todavia no empezo-. Queda lo que se lee de un vistazo: formato, estado y cuando
                  arranca.
                */}
                {/*
                  EL COLOR ES LA SEÑAL, NO EL TEXTO (tecnica de marketing visual).

                  Con ocho torneos, leer el estado de cada uno es leer ocho frases. El color es un atributo
                  PRE-ATENTIVO: el ojo lo procesa antes de leer, asi que en un barrido se ve cual esta en
                  juego, cual archivado y cual sin publicar sin leer una sola palabra. El texto sigue
                  estando -hay quien no distingue colores-, pero deja de ser lo unico que lo dice.

                  Verde = pasa ahora. Ambar = todavia no arranco o esta sin publicar. Gris = archivado, no
                  espera nada de nadie. La misma escala que usa el resto de la app.
                */}
                <span>{tournament.field_mode} / <b className={`my-tournament-card__estado is-${tournament.status === "archived" ? "archivado" : tournament.status === "draft" ? "sin-publicar" : "en-juego"}`}>{tournamentStatusLabel(tournament.status)}</b> / {tournament.starts_on ? `Inicio ${formatBenefitDate(tournament.starts_on)}` : "Fecha a confirmar"}{matchCount ? ` / ${matchCount} partidos` : ""}</span>
              </summary>
              <div className="my-tournament-stats">
                <small><Users size={14} />{teamCount} equipos</small>
                {/* Un cero no es un dato: "0 jugadores" ocupaba el mismo lugar que un numero que importa, y
                    se repetia en las ocho tarjetas. Se muestra el dia que haya jugadores. */}
                {playerCount > 0 ? <small><CalendarDays size={14} />{playerCount} jugadores</small> : null}
                <b className={hasCommercialAccess ? "is-active" : pendingRequest ? "is-pending" : ""}>
                  {entitlement
                    ? `Pro ${daysLeft(entitlement.expires_at)}`
                    : includedByVenuePro
                      ? "Incluido Cancha PRO"
                      : includedByProfessorPro
                        ? "Bonificado Profesor"
                         : adminGranted
                           ? "Activado por admin"
                           /*
                             Y si es bonificado por un origen que este texto todavia no nombra, igual se
                             dice "Beneficio": el permiso ya esta reconocido -sale de la puerta unica-, asi
                             que lo unico que puede faltar es la etiqueta. Antes de mostrarle a un
                             organizador "Sin Pro activo" sobre un torneo que la base ya dio por activo, se
                             dice lo que se sabe.
                           */
                           : origenBonificado
                             ? "Beneficio"
                         : pendingRequest
                          ? "Pago en revision"
                          : isOrganizer
                            ? "Sin Pro activo"
                            : "Participante"}
                </b>
              </div>
              {userTeams.length ? (
                <div className="my-tournament-user-team">
                  <span>Tu equipo en esta copa</span>
                  {userTeams.map(({ team, playerCount: teamPlayers, teamPro }) => (
                    <button key={team.id} onClick={() => onOpenTeam?.(team.id)} type="button">
                      <strong>{team.name}</strong>
                      <small>{teamPlayers}/{rosterRule.maxPlayers} jugadores / {teamPro ? "Equipo Pro" : "Equipo gratis"}</small>
                    </button>
                  ))}
                </div>
              ) : null}
              {hasCommercialAccess && isOrganizer ? <TournamentInviteLink tournament={tournament} /> : null}
              {enrolledTeams.length ? (
                <div className="my-tournament-teams">
                  {enrolledTeams.map(({ team, playerCount: teamPlayers, teamPro, mine }) => (
                    <div className={mine ? "is-mine" : ""} key={team.id}>
                      <span>{team.short_name}</span>
                      <strong>{team.name}</strong>
                      <small>{teamPlayers}/{rosterRule.maxPlayers} jugadores</small>
                      <b className={teamPro ? "is-active" : ""}>{teamPro ? "Equipo Pro" : "Gratis"}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <small className="my-tournament-empty">Todavia no hay equipos inscriptos. Cuando un DT use tu link, aparece aca al instante.</small>
              )}
              <div className="my-tournament-actions">
                {onOpenLeague ? <button onClick={() => abrirTorneo(tournament.id, "league", onOpenLeague)} type="button">Ver torneo</button> : null}
                {onOpenMatches ? <button onClick={() => abrirTorneo(tournament.id, "matches", onOpenMatches)} type="button">Fixture</button> : null}
                {userTeams[0] && onOpenTeam ? <button onClick={() => onOpenTeam(userTeams[0].team.id)} type="button">Ver mi equipo</button> : null}
              </div>
              <TournamentScheduleForm canEdit={data.user?.id === tournament.organizer_id} tournament={tournament} />
              {/*
                LO QUE NO SE DESHACE VA AL FINAL. Es la ultima pieza de la lista del 07/10/2026: adentro de la
                tarjeta abierta, despues de los datos y de las acciones de todos los dias. Archivar y eliminar
                son lo ultimo que alguien viene a hacer; ponerlo arriba es ofrecer el error.

                Los numeros que recibe son LOS MISMOS que mira el servidor para decidir si deja borrar
                (`teamCount` son las filas de `tournament_teams` y `matchCount` los partidos de ese torneo).
              */}
              <ZonaDelicadaDelTorneo
                equiposAnotados={teamCount}
                esOrganizador={isOrganizer}
                onCambio={() => router.refresh()}
                partidosCargados={matchCount}
                tournament={tournament}
              />
              </details>
            </article>
          )) : (
            <div className="my-tournaments-empty-state my-tournaments-empty-state--filter">
              <Clipboard size={20} />
              <div>
                <strong>No hay torneos en este filtro</strong>
                <span>Cambia el filtro o crea un torneo nuevo si queres organizar.</span>
              </div>
            </div>
          )}
          <button className="my-tournaments-new" onClick={onCreateTournament} type="button">
            <PlusCircle size={17} />
            Crear nuevo torneo
          </button>
        </div>
      ) : null}
    </section>
  );
}

