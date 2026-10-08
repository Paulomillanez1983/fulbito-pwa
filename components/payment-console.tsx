"use client";

/*
 * La puerta unica del beneficio de torneos: quien puede crear sin pagar -escuela, federacion, cancha,
 * profes y clubes- y quien no -los equipos-. Vive en `lib/` para que esta pantalla y el formulario de
 * alta NO puedan separarse otra vez: separarse fue exactamente lo que dejo a un organizador bonificado
 * viendo el precio.
 */
import { analizarBeneficiosDeTorneo } from "@/lib/tournament-bonus";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, PlusCircle } from "lucide-react";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { mergePaymentPlans } from "@/lib/payments";
import type { PaymentPlan } from "@/lib/payments";
import type { ArenaData, ArenaVenue, PaymentRequest } from "@/lib/types";

import { PaymentPlanGrid } from "@/components/payment-plan-grid";
import {
  ActiveBenefitsPanel,
  cancelRememberedMercadoPagoCheckout,
  clearRememberedMercadoPagoCheckout,
  isEntitlementActive,
  readRememberedMercadoPagoCheckout
} from "@/components/payment-plan-form-utils";
import { MyTournamentsPanel } from "@/components/payment-tournaments-panel";

export function PaymentConsole({
  data,
  planCodes,
  embeddedVenueRegistration = false,
  tournamentHub = false,
  abrirCreando = false,
  onAltaDeTorneoAbierta,
  onOpenLeague,
  onOpenMatches,
  onOpenTeam
}: {
  data: ArenaData;
  planCodes?: PaymentPlan["code"][];
  embeddedVenueRegistration?: boolean;
  tournamentHub?: boolean;
  /** Se pidio crear un torneo desde afuera de esta pantalla: ver el efecto mas abajo. */
  abrirCreando?: boolean;
  onAltaDeTorneoAbierta?: () => void;
  onOpenLeague?: () => void;
  onOpenMatches?: () => void;
  onOpenTeam?: (teamId: string) => void;
}) {
  const [requests, setRequests] = useState(data.paymentRequests);
  const [showNewTournament, setShowNewTournament] = useState(false);
  const [localVenues, setLocalVenues] = useState<ArenaVenue[]>([]);
  const [benefitsOpenSignal, setBenefitsOpenSignal] = useState(0);
  useEffect(() => {
    let running = false;
    async function cancelAbandonedCheckout() {
      if (running || document.visibilityState !== "visible") return;
      const remembered = readRememberedMercadoPagoCheckout();
      if (!remembered) return;
      if (Date.now() - remembered.createdAt < 3000) return;
      running = true;
      try {
        const result = await cancelRememberedMercadoPagoCheckout(remembered.paymentRequestId);
        if (result.cancelled && result.request) {
          setRequests((current) => current.map((request) => request.id === result.request?.id ? result.request : request));
        }
      } finally {
        clearRememberedMercadoPagoCheckout();
        running = false;
      }
    }

    const onVisible = () => { void cancelAbandonedCheckout(); };
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    window.setTimeout(onVisible, 0);
    return () => {
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    function venueCreated(event: Event) {
      const venue = (event as CustomEvent<ArenaVenue>).detail;
      if (!venue?.id) return;
      setLocalVenues((current) => current.some((item) => item.id === venue.id) ? current : [venue, ...current]);
    }

    window.addEventListener("fulbito:venue-created", venueCreated);
    return () => window.removeEventListener("fulbito:venue-created", venueCreated);
  }, []);

  useEffect(() => {
    function openBenefitsPanel() {
      try {
        window.sessionStorage.removeItem("fulbito:pro-benefits:auto-open");
      } catch {
        // Some browsers can block sessionStorage; the visual action still works.
      }
      setBenefitsOpenSignal((current) => current + 1);
      window.setTimeout(() => {
        document.getElementById("active-pro-benefits")?.scrollIntoView({ block: "start", behavior: "smooth" });
      }, 30);
    }

    window.addEventListener("fulbito:show-active-benefits", openBenefitsPanel);
    try {
      if (window.sessionStorage.getItem("fulbito:pro-benefits:auto-open") === "1") window.setTimeout(openBenefitsPanel, 0);
    } catch {
      // Ignore storage reads in restricted browser modes.
    }
    return () => window.removeEventListener("fulbito:show-active-benefits", openBenefitsPanel);
  }, []);
  const mergedVenues = useMemo(() => {
    const ids = new Set(localVenues.map((venue) => venue.id));
    return [...localVenues, ...data.venues.filter((venue) => !ids.has(venue.id))];
  }, [data.venues, localVenues]);
  const paymentData = useMemo<ArenaData>(() => ({ ...data, paymentRequests: requests, venues: mergedVenues }), [data, mergedVenues, requests]);
  const ownedTeamIds = useMemo(() => {
    if (!data.user) return new Set<string>();
    return new Set(data.teams.filter((team) => team.owner_id === data.user?.id).map((team) => team.id));
  }, [data.teams, data.user]);
  const plans = useMemo(() => {
    const merged = mergePaymentPlans(data.billingPlans, data.billingPromotions);
    if (planCodes?.length) return merged.filter((plan) => planCodes.includes(plan.code));
    return merged.filter((plan) => plan.code !== "featured_venue");
  }, [data.billingPlans, data.billingPromotions, planCodes]);
  const teamOnly = planCodes?.length === 1 && planCodes[0] === "team_pro";
  const tournamentOnly = planCodes?.length === 1 && planCodes[0] === "tournament_pro";
  const venueOnly = planCodes?.length === 1 && planCodes[0] === "featured_venue";
  const mixedPlanScope = Boolean(planCodes?.length && !teamOnly && !tournamentOnly && !venueOnly);
  const showTournamentTools = !teamOnly && !venueOnly && !mixedPlanScope;
  const tournamentHubMode = tournamentHub && tournamentOnly;
  const activeEntitlements = useMemo(() => {
    return data.entitlements.filter((entitlement) => {
      if (!isEntitlementActive(entitlement)) return false;
      if (planCodes?.length) return planCodes.includes(entitlement.plan_code);
      return true;
    });
  }, [data.entitlements, planCodes]);
  const userActiveEntitlements = useMemo(() => {
    return activeEntitlements.filter((entitlement) => {
      if (!data.user) return false;
      if (entitlement.owner_id === data.user.id) return true;
      if (entitlement.plan_code === "team_pro" && entitlement.target_id && ownedTeamIds.has(entitlement.target_id)) return true;
      return false;
    });
  }, [activeEntitlements, data.user, ownedTeamIds]);
  const activePlanCodes = useMemo(() => new Set(userActiveEntitlements.map((entitlement) => entitlement.plan_code)), [userActiveEntitlements]);
  /*
   * EL BENEFICIO DE TORNEO TAMBIEN VIENE CON "PROFESSOR PRO".
   *
   * El plan Professor Pro promete, con estas palabras, "podes crear torneos sin pagar". Y la base ya
   * tiene hasta el origen comercial `professor_pro_included` para marcarlo. Pero aca solo se miraba
   * `tournament_pro`: un profe con el beneficio activo seguia viendo el precio de $29.999, el producto
   * vendia algo y despues no lo entregaba.
   *
   * El beneficio es BONIFICADO, no un derecho adquirido: queda registrado como entitlement con
   * vencimiento. El dia que se quiera cobrar, se deja de bonificar y no hay que rehacer nada.
   *
   * SE BUSCA EN LOS BENEFICIOS CRUDOS, Y ESO ES LO IMPORTANTE.
   *
   * `userActiveEntitlements` NO sirve para esto: se arma filtrando por `planCodes`, y en esta pantalla
   * planCodes es ["tournament_pro"], asi que el `professor_pro` quedaba descartado ANTES de evaluarlo
   * y la bandera daba falso. Por eso el profe seguia viendo el precio aunque el beneficio estuviera
   * vigente y la base lo tuviera registrado: el arreglo estaba, pero la pantalla lo descartaba sola.
   *
   * El filtro por planCodes existe para no mezclar planes en la vitrina. Para decidir PERMISOS hay que
   * mirar todos los beneficios del usuario, no los que la vitrina eligio mostrar.
   */
  const hasActiveProfessorPro = useMemo(() => {
    if (!data.user) return false;
    return data.entitlements.some((entitlement) =>
      entitlement.plan_code === "professor_pro" &&
      entitlement.target_type === "professor" &&
      entitlement.owner_id === data.user?.id &&
      isEntitlementActive(entitlement)
    );
  }, [data.entitlements, data.user]);
  /*
   * Y LA CANCHA TAMBIEN, POR LA PUERTA UNICA.
   *
   * Acá se sumaba solo el profesor. El mismo defecto apareció del otro lado -en el formulario de
   * alta-, y el dueño lo reportó con una captura donde se veían juntas la tarjeta "Beneficiado" y la
   * "MODALIDAD DE PAGO" con el precio. En vez de escribir la regla una tercera vez, se consulta la
   * función compartida, con los beneficios CRUDOS por la razón que está explicada arriba: el filtro
   * por `planCodes` descarta el plan antes de que se lo pueda evaluar.
   *
   * Y los EQUIPOS no entran: `team_pro` no participa de esta decisión en ningún lado. Un club con
   * U13, U14, U15 y U16 se beneficia una vez, no una por categoría.
   */
  const veredictoDeTorneo = useMemo(
    () => analizarBeneficiosDeTorneo(data.entitlements, isEntitlementActive),
    [data.entitlements]
  );
  /* El dueño no tiene beneficios en la base: se suma aparte. Ver `lib/tournament-bonus.ts`. */
  const esAdmin = hasAllowedAdminAccess(data.user?.roles ?? [], data.user?.email);
  const puedeCrearSinPagar = esAdmin || veredictoDeTorneo.puedeCrearSinPagar;
  const hasActiveTournamentPro =
    userActiveEntitlements.some((entitlement) => entitlement.plan_code === "tournament_pro") ||
    puedeCrearSinPagar;
  const ownedTeams = useMemo(() => data.teams.filter((team) => ownedTeamIds.has(team.id)), [data.teams, ownedTeamIds]);
  const ownedVenueIds = useMemo(() => {
    if (!data.user) return new Set<string>();
    return new Set(mergedVenues.filter((venue) => venue.owner_id === data.user?.id).map((venue) => venue.id));
  }, [data.user, mergedVenues]);
  const ownedVenues = useMemo(() => mergedVenues.filter((venue) => ownedVenueIds.has(venue.id)), [mergedVenues, ownedVenueIds]);
  const activeTeamProTargetIds = useMemo(() => {
    return new Set(userActiveEntitlements
      .filter((entitlement) => entitlement.plan_code === "team_pro" && entitlement.target_type === "team" && entitlement.target_id)
      .map((entitlement) => entitlement.target_id as string));
  }, [userActiveEntitlements]);
  const activeVenueProTargetIds = useMemo(() => {
    return new Set(userActiveEntitlements
      .filter((entitlement) => entitlement.plan_code === "featured_venue" && entitlement.target_type === "venue" && entitlement.target_id)
      .map((entitlement) => entitlement.target_id as string));
  }, [userActiveEntitlements]);
  const hasTeamNeedingPro = ownedTeams.length === 0 || ownedTeams.some((team) => !activeTeamProTargetIds.has(team.id));
  const hasVenueNeedingPro = ownedVenues.length === 0 || ownedVenues.some((venue) => !activeVenueProTargetIds.has(venue.id));

  const pendingRequestByPlan = useMemo(() => {
    return requests.reduce<Partial<Record<PaymentPlan["code"], PaymentRequest>>>((groups, request) => {
      if (request.status !== "pending_review" && request.status !== "checkout_pending") return groups;
      groups[request.plan_code] = groups[request.plan_code] ?? request;
      return groups;
    }, {});
  }, [requests]);
  const visiblePlans = useMemo(() => {
    return plans.filter((plan) => {
      /*
       * OJO CON ESTA CONDICION: la tarjeta del plan NO es solo un cartel de pago, ES el formulario de
       * creacion. Ocultarla dejaria al organizador sin forma de crear el torneo.
       *
       * Por eso a un profesor con el beneficio vigente NO se le esconde la tarjeta: se le muestra como
       * BONIFICADA (ver `bonified` mas abajo), sin precio y sin comprobante. Y `showNewTournament` --que
       * es lo que se prende al tocar "Crear nuevo torneo"-- tiene que dejarla pasar, porque es el unico
       * boton que existe para llegar al formulario.
       */
      if (plan.code === "tournament_pro") return !hasActiveTournamentPro || showNewTournament;
      if (plan.code === "team_pro") return hasTeamNeedingPro || Boolean(pendingRequestByPlan.team_pro);
      if (plan.code === "featured_venue") return hasVenueNeedingPro || Boolean(pendingRequestByPlan.featured_venue);
      if (activePlanCodes.has(plan.code)) return false;
      if (pendingRequestByPlan[plan.code]) return true;
      return !activePlanCodes.has(plan.code);
    });
  }, [activePlanCodes, hasActiveTournamentPro, hasTeamNeedingPro, hasVenueNeedingPro, pendingRequestByPlan, plans, showNewTournament]);
  const tournamentPlan = plans.find((plan) => plan.code === "tournament_pro");
  const visiblePlansForRender = tournamentHubMode && !showNewTournament ? [] : visiblePlans;
  const paymentHeadKicker = tournamentHubMode
    ? showNewTournament ? "Crear torneo" : "Panel de torneos"
    : teamOnly ? "Equipo Pro" : venueOnly ? "Cancha Pro" : tournamentOnly ? "Crear torneo Pro" : planCodes?.length ? "Beneficios disponibles" : "Crear torneo Pro";
  const paymentHeadTitle = tournamentHubMode
    ? showNewTournament ? puedeCrearSinPagar ? "Nuevo torneo bonificado" : "Nuevo torneo Pro" : "Torneos"
    : teamOnly ? "Activa identidad premium" : venueOnly ? embeddedVenueRegistration ? "Activa la sede Pro" : "Destaca tu cancha" : tournamentOnly ? "Crea tu torneo barrial" : planCodes?.length ? "Activa lo que todavia no tenes" : "Crea tu torneo barrial";
  const paymentHeadCopy = tournamentHubMode
    ? showNewTournament
      ? puedeCrearSinPagar
        ? esAdmin
          ? "Completa los datos de la copa. Esta cuenta administra Fulbito, asi que el torneo queda bonificado: no se cobra ni se pide comprobante."
          : "Completa los datos de la copa. Tu beneficio esta vigente, asi que este torneo queda bonificado: no se cobra ni se pide comprobante."
        : "Completa los datos de la copa y adjunta el comprobante. Si sos Cancha PRO, podes usar el beneficio incluido sin transferir por el torneo."
      : "Primero ves los torneos donde participa tu equipo y los que organizas. El pago aparece solo si elegis crear un torneo nuevo."
    : teamOnly
      ? "El equipo gratis puede inscribirse con nombre, sigla y plantel. Equipo Pro habilita escudo, fotos de jugadores, cartas estilo juego y estadisticas premium."
      : venueOnly
        ? embeddedVenueRegistration
          ? "Cancha PRO suma foto/logo, precios por formato, horarios, promo y validacion de Fulbito."
          : "Cancha gratis muestra ubicacion, nombre y WhatsApp. Cancha Pro habilita foto, precio, promo y visibilidad en mapa y carteleria LED."
        : planCodes?.length && !tournamentOnly
          ? "Fulbito oculta los beneficios que ya tenes activos. Aca solo aparecen planes disponibles o pagos pendientes."
          : "Arma la copa, elegi formato, envia invitaciones por WhatsApp y deja que cada club cargue su plantel. El equipo basico es gratis; lo premium activa fotos, cartas y estadisticas.";

  function onCreated(request: PaymentRequest) {
    setRequests((current) => [request, ...current]);
    window.dispatchEvent(new CustomEvent<PaymentRequest>("fulbito:payment-request-created", { detail: request }));
    if (request.plan_code === "tournament_pro") setShowNewTournament(false);
  }

  function onCancelled(request: PaymentRequest) {
    setRequests((current) => current.map((item) => item.id === request.id ? request : item));
  }

  /* UN TOQUE, NO TRES: el formulario se abre solo. Se baja a la TARJETA y no a `#pro` -entre los dos
     estan los beneficios- con una espera corta: se monta cuando `showNewTournament` es verdadero. */
  function abrirAltaDeTorneo() {
    setShowNewTournament(true);
    window.setTimeout(() => {
      /* El alta es ahora un asistente `.alta-pasos`; la tarjeta queda como respaldo. */
      const alta = document.querySelector(".alta-pasos, .payment-plan-card--tournament-pro");
      (alta ?? document.getElementById("pro"))?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 60);
  }

  /*
   * "CREAR UN TORNEO" EN LA HOJA ENTRA POR ACA. Con un evento y un retardo NO alcanzaba: medido el
   * 08/10/2026, el panel abria y el formulario no, porque el aviso salia antes de que esta consola
   * estuviera montada. Un temporizador no arregla una carrera, la esconde. El pedido viaja como DATO.
   */
  useEffect(() => {
    if (!abrirCreando) return;
    abrirAltaDeTorneo();
    onAltaDeTorneoAbierta?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirCreando]);

  /*
   * EL ALTA VA ARRIBA Y LA LISTA SE APARTA MIENTRAS SE CREA. Medido el 08/10/2026: el formulario abria,
   * pero 1.694 px mas abajo, porque la lista entera quedaba entre el encabezado y la planilla. El usuario
   * tocaba "Crear nuevo torneo" y veia la lista. No era el desplazamiento: era el orden.
   */
  const altaDeTorneoPrimero = tournamentHubMode && showNewTournament;
  const bloqueDePlanes = visiblePlansForRender.length ? (
    <PaymentPlanGrid
      bonificado={puedeCrearSinPagar}
      data={paymentData}
      embeddedVenueRegistration={embeddedVenueRegistration}
      onCancelled={onCancelled}
      onCreated={onCreated}
      openByDefault={showNewTournament}
      pendingRequestByPlan={pendingRequestByPlan}
      planes={visiblePlansForRender}
    />
  ) : !tournamentHubMode || showNewTournament ? (
    <div className="pro-active-banner pro-active-banner--quiet">
      <CheckCircle2 size={20} />
      <span>No hay pagos pendientes para esta pantalla. Tus beneficios activos quedan visibles arriba.</span>
    </div>
  ) : null;

  if (!data.user) return null;

  return (
    <section className={`console-panel payment-console ${embeddedVenueRegistration ? "payment-console--embedded-venue" : ""}`} id="pro">
      {/*
        UN SOLO ENCABEZADO. Medido el 07/10/2026: en el modo torneo se veian DOS bloques titulados
        "TORNEOS" uno debajo del otro, con dos parrafos de presentacion, antes de la primera fila. La
        tarjeta de modo de arriba ya introduce la pantalla y trae la salida ("Volver"), asi que MIRANDO el
        panel este encabezado se calla. CREANDO si habla: ahi el titulo y la copia son del formulario.
      */}
      {tournamentHubMode && !showNewTournament ? null : (
        <div className="payment-console__head">
          <span>{paymentHeadKicker}</span>
          <h2>{paymentHeadTitle}</h2>
          <p>{paymentHeadCopy}</p>
        </div>
      )}

      <ActiveBenefitsPanel autoOpenKey={benefitsOpenSignal} data={paymentData} entitlements={userActiveEntitlements} showEmpty={mixedPlanScope} />

      {/* Lo unico util que tenia el cartel borrado: su "Cancelar". */}
      {altaDeTorneoPrimero ? (
        <button className="create-another-tournament" onClick={() => setShowNewTournament(false)} type="button">
          <ChevronLeft size={17} /> Volver a mis torneos
        </button>
      ) : null}

      {altaDeTorneoPrimero ? bloqueDePlanes : null}

      {showTournamentTools && !altaDeTorneoPrimero ? (
        <MyTournamentsPanel
          data={paymentData}
          defaultOpen={tournamentHubMode}
          hubMode={tournamentHubMode}
          onCreateTournament={abrirAltaDeTorneo}
          onOpenLeague={onOpenLeague}
          onOpenMatches={onOpenMatches}
          onOpenTeam={onOpenTeam}
        />
      ) : null}

      {!tournamentHubMode && hasActiveTournamentPro && tournamentPlan && showTournamentTools ? (
        <button className="create-another-tournament" onClick={() => setShowNewTournament((current) => !current)} type="button">
          <PlusCircle size={17} />
          {showNewTournament ? "Cerrar nueva copa" : "Crear otra copa"}
        </button>
      ) : null}

      {altaDeTorneoPrimero ? null : bloqueDePlanes}
    </section>
  );
}


