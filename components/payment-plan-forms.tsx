"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { MapPinned } from "lucide-react";
import { SubmitButton } from "@/components/mercadopago-payment-ui";
import { PaymentPlanCardShell } from "@/components/payment-plan-card-shell";
import { readImageFrameOptions } from "@/lib/image-optimizer";
import { formatPaymentMoney } from "@/lib/payments";
/*
 * La puerta unica del beneficio de torneos: quien puede crear sin pagar y quien no. Vive en
 * `lib/tournament-bonus.ts` para que esta pantalla y el panel de pagos NO puedan separarse otra vez
 * -que es exactamente lo que produjo el defecto que reporto el dueño-.
 */
import { hasAllowedAdminAccess } from "@/lib/admin-access";
/*
 * El alta paso a paso vive en `components/torneo/alta-de-torneo.tsx`: la cabecera con el paso, las
 * opciones de juego, el pie con los botones y la pantalla de "torneo creado" con la invitacion. Este
 * archivo ya es largo de por si y esas cuatro piezas se leen solas.
 */
import { OpcionesDeJuego, PasosDelAlta, PieDePasos, TorneoCreado } from "@/components/torneo/alta-de-torneo";
import { bonificaCrearTorneo } from "@/lib/tournament-bonus";
import { disciplineLabel } from "@/lib/professors";
import type { PaymentPlan } from "@/lib/payments";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { ArenaData, ArenaTournament, FieldMode, PaymentMessage, PaymentRequest, TournamentFormat } from "@/lib/types";
import {
  composeInternationalPhone,
  getPhoneCountry,
  normalizeVenuePhoneForCountry,
  normalizeVenueSurfaces,
  primaryVenuePrice,
  readVenueFormatPrices,
  southAmericanPhoneCountries,
  venueSurfaceSummary,
  venueSurfacesFromStored,
  venueSurfaceOptions
} from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso, VenueSurfaceValue } from "@/lib/venue-options";

import {
  CheckoutPendingReset,
  FlagCountrySelect,
  InlinePaymentAccount,
  PaymentMethodChoice,
  ProofField,
  TournamentCoverFrameField,
  VenueCoverFrameField,
  WeekdayPicker,
  annualPaymentPlan,
  annualVenuePlan,
  canUseMercadoPagoCheckout,
  createMercadoPagoCheckoutRequest,
  createPaymentRequest,
  getCantidadesDeModelo,
  getDefaultMaxTeams,
  getLeagueRoundCount,
  getModeloPorId,
  getTournamentTeamCountOptions,
  iniciarCheckoutEquipoPro,
  isEntitlementActive,
  isRequestPending,
  modelosDeTorneo,
  pendingRequestMessage,
  rememberMercadoPagoCheckout,
  slugify,
  tournamentFormatLabels,
  tournamentFormatOptions,
  uploadTournamentCover,
  uploadVenueMediaSet,
  venueHadProBefore,
  venueRenewalPlan,
  formatPromoDate,
  type PaymentMethod
} from "@/components/payment-plan-form-utils";
import { consecuenciaDelModelo, tamanoInicial } from "@/lib/tournament-models";
import { borrarArchivos } from "@/lib/almacenamiento";
/* La unica funcion que escribe lo que se dice de las canchas bonificadas. Ver `lib/venue-promotions.ts`. */
import { venueFounderPromoCopy } from "@/lib/venue-promotions";

function TeamProForm({
  plan,
  data,
  existingRequest,
  onCreated,
  presetTeamName = "",
  equipoFijo = null,
  metodoFijo = null
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
  /** El nombre que el usuario ya escribio en el alta gratuita, para no pedirlo dos veces. */
  presetTeamName?: string;
  /**
   * EL EQUIPO YA ELEGIDO, Y EL PAGO SIN CAMPOS DEL EQUIPO (08/10/2026).
   *
   * Cuando el cobro se abre desde la aceptacion de una invitacion, el equipo YA lo eligio el usuario en
   * su paso del wizard (ver `components/invitacion/wizard-de-aceptacion.tsx`). Este formulario no puede
   * volver a preguntar el nombre, la sigla ni el barrio: pedir dos veces lo mismo es exactamente lo que el
   * dueno describio como "como que lo vas enganando".
   *
   * Con `equipoFijo` el formulario se queda SOLO con el cobro -metodo, alias o Mercado Pago, comprobante-
   * y el equipo destinatario viaja resuelto. El derecho que se compra queda atado a ese equipo
   * (`account_entitlements` con `target_type = team` y `target_id`), asi que no hace falta ningun campo
   * mas para que el equipo nazca Pro.
   */
  equipoFijo?: { id: string; nombre: string } | null;
  /**
   * EL METODO QUE EL USUARIO YA ELIGIO EN EL WIZARD (09/10/2026).
   *
   * El wizard de aceptacion paso de UN boton con pantalla intermedia de metodo a DOS botones ("Mercado
   * Pago" y "Transferencia"): el metodo viaja con el pedido de pago y llega hasta aca. Con `metodoFijo`
   * el formulario NO dibuja el selector (`PaymentMethodChoice`) y va derecho al camino elegido:
   *
   *   "mercadopago"    -> inicia el checkout solo, una vez que el equipo fijo llego (un toque en el
   *                       wizard crea la preferencia y redirige).
   *   "transferencia"  -> muestra SOLO los datos para transferir (alias/CVU) y el campo del comprobante.
   *   null             -> no viene del wizard (consola de pago, otros planes): comportamiento de siempre,
   *                       con selector. Esto es lo que mantiene vivos los otros flujos.
   */
  metodoFijo?: "mercadopago" | "transferencia" | null;
}) {
  const ownedTeams = data.user ? data.teams.filter((team) => team.owner_id === data.user?.id) : [];
  const availableOwnedTeams = ownedTeams.filter((team) => {
    return !data.entitlements.some((entitlement) => {
      if (entitlement.plan_code !== "team_pro" || entitlement.target_type !== "team") return false;
      if (entitlement.target_id !== team.id) return false;
      return isEntitlementActive(entitlement);
    });
  });
  const [mode, setMode] = useState(availableOwnedTeams.length ? "existing" : "new");
  /*
   * EL NOMBRE QUE YA ESCRIBIO, PARA NO PEDIRLO DOS VECES.
   *
   * El alta de un equipo ES la compra de Equipo Pro: el formulario gratuito captura el nombre y
   * despues manda a pagar. Sin arrastrarlo, el usuario tenia que volver a escribir el mismo nombre en
   * la pantalla siguiente — un paso que no agrega nada y que ademas hace dudar de si el primero se
   * guardo.
   *
   * Se usa como valor INICIAL y ademas se sincroniza: si el evento llega con el nombre despues de que
   * el formulario ya estaba montado, un `defaultValue` lo ignoraria en silencio.
   */
  const [teamName, setTeamName] = useState(presetTeamName);
  useEffect(() => {
    if (presetTeamName) setTeamName(presetTeamName);
  }, [presetTeamName]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(pendingRequestMessage(existingRequest));
  const [proofReady, setProofReady] = useState(false);
  const [sent, setSent] = useState(isRequestPending(existingRequest));
  /*
   * SOLO MENSUAL, Y POR ESO EL PERIODO ES UNA CONSTANTE (08/10/2026).
   *
   * El dueno saco el anual del producto con estas palabras: "La suscripcion anual la vamos a sacar
   * momentaneamente. Solamente va a ser mensual, porque asi la hacemos anual, perdimos plata por el tema
   * de la inflacion". Esta pantalla tenia el selector Mensual/Anual con "12 meses, pagas 11. Ahorras
   * $ 17.999" y ademas el precio anual de $ 197.989 en la tarjeta del plan. Se fueron los dos.
   *
   * No se toca la BASE ni `billing_plan_settings`: ahi solo vive el valor MENSUAL (`amount`, "Valores
   * mensuales" en el panel admin) y el precio anual nunca estuvo guardado, se calculaba aca con
   * `annualPaymentPlan` (11 x el mensual). Por eso sacarlo de la vista no rompe ninguna configuracion:
   * no hay ningun dato anual que quede huerfano. La funcion `annualPaymentPlan` se queda en `lib` porque
   * los otros planes todavia no se mudaron a mensual (ver el informe de este cambio).
   */
  const billingPeriod = "monthly" as const;
  /*
   * El pago arranca SIN metodo elegido: es lo que hace que exista el paso "¿Como queres pagar?".
   * EXCEPCION (09/10/2026): cuando el metodo ya vino del wizard (`metodoFijo`), el pago arranca derecho
   * en ese camino, porque el selector NO existe en el flujo de la invitacion.
   */
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    metodoFijo === "mercadopago" ? "mercadopago_checkout" : metodoFijo === "transferencia" ? "manual" : ""
  );
  const formRef = useRef<HTMLFormElement | null>(null);
  const [formReady, setFormReady] = useState(false);
  const submitLockedRef = useRef(false);
  const selectedBillingPlan = plan;
  const manualPayment = paymentMethod === "manual";

  function refreshFormReady() {
    setFormReady(Boolean(formRef.current?.checkValidity()));
  }

  /*
   * EL METODO QUE ELIGIO EL WIZARD MANDA, TAMBIEN SI EL FORMULARIO YA ESTABA MONTADO.
   *
   * El usuario puede tocar "Mercado Pago" y despues "Transferencia" (o al reves) sin recargar: el evento
   * que trae el metodo vuelve a entrar por aca y el camino cambia. Va ANTES del efecto que fuerza
   * transferencia cuando Mercado Pago no esta disponible, para que ese guardia siga ganando.
   */
  useEffect(() => {
    if (!metodoFijo) return;
    setPaymentMethod(metodoFijo === "mercadopago" ? "mercadopago_checkout" : "manual");
  }, [metodoFijo]);

  useEffect(() => {
    if (!canUseMercadoPagoCheckout(billingPeriod, data.user) && paymentMethod !== "manual") setPaymentMethod("manual");
  }, [billingPeriod, paymentMethod]);

  /*
   * ---------------------------------------------------------------------------
   * MERCADO PAGO, EN UN SOLO TOQUE (09/10/2026)
   * ---------------------------------------------------------------------------
   *
   * El dueño lo pidio textual: "Mercado Pago directamente lleva a hacer el pago en Mercado Pago". Con los
   * dos botones del wizard, el usuario toca "Mercado Pago" y NO tiene que tocar nada mas: cuando el pago
   * llega resuelto a ese camino (`metodoFijo === "mercadopago"`) y el equipo fijo ya esta (`equipoFijo`,
   * que llega en el evento del wizard), este efecto dispara el MISMO envio del formulario que dispararia
   * el boton. Adentro del `submit` sigue todo igual: crea la preferencia por `createMercadoPagoCheckoutRequest`,
   * recuerda el checkout y redirige. No se duplica una linea de la integracion.
   *
   * SE DISPARA UNA SOLA VEZ (`autoCheckoutRef`) y solo cuando no hay ya un envio en vuelo ni uno enviado:
   * es el mismo guardia de doble envio, aplicado al arranque automatico.
   */
  const autoCheckoutRef = useRef(false);
  useEffect(() => {
    if (!equipoFijo || autoCheckoutRef.current) return;
    if (paymentMethod !== "mercadopago_checkout") return;
    if (pending || sent) return;
    if (!formRef.current) return;
    autoCheckoutRef.current = true;
    formRef.current.requestSubmit();
  }, [equipoFijo, paymentMethod, pending, sent]);

  useEffect(() => {
    const timer = window.setTimeout(refreshFormReady, 0);
    return () => window.clearTimeout(timer);
  }, [availableOwnedTeams.length, billingPeriod, mode, paymentMethod]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (sent || submitLockedRef.current) return setMessage("Comprobante ya enviado. Espera la revision del admin.");
    if (!data.user) return setMessage("Entra con Google para continuar.");
    if (paymentMethod === "mercadopago_checkout" && !canUseMercadoPagoCheckout(billingPeriod, data.user)) {
      setPaymentMethod("manual");
      return setMessage("Mercado Pago estara disponible proximamente. Por ahora adjunta el comprobante de transferencia.");
    }
    /* SIN METODO ELEGIDO NO HAY COBRO: el camino de pago es un paso, no un valor por defecto. */
    if (!paymentMethod) return setMessage("Elegí cómo querés pagar.");
    /*
     * EL COMPROBANTE ES DEL CAMINO MANUAL, Y SI FALTA, EL BOTON AVISA (09/10/2026).
     *
     * Antes el boton principal quedaba GRIS con la razon adentro ("Adjunta comprobante"), porque `disabled`
     * lo apagaba. Ahora el boton se ve y se toca -guia, no queda muerto-, asi que la misma regla del
     * formulario se aplica en el envio: sin comprobante no se manda, y se dice por que en una linea.
     */
    if (manualPayment && !proofReady) return setMessage("Adjuntá el comprobante para enviar.");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    submitLockedRef.current = true;
    setPending(true);
    let createdTeamId: string | null = null;
    let createdTournamentEnrollmentId: string | null = null;
    let paymentFlowStarted = false;
    try {
      if (paymentMethod === "mercadopago_checkout") {
        /* El equipo ya elegido gana sobre cualquier campo del formulario: ver `equipoFijo`. */
        let checkoutTeamId = equipoFijo?.id ?? String(form.get("teamId") || "");
        let checkoutTeamName = equipoFijo?.nombre ?? availableOwnedTeams.find((team) => team.id === checkoutTeamId)?.name ?? "";
        let fulfillmentDraft: Record<string, unknown> | null = null;

        if (!equipoFijo && (mode === "new" || !checkoutTeamId)) {
          const teamName = String(form.get("teamName") || "").trim();
          if (!teamName) throw new Error("El equipo necesita nombre.");
          const normalizedName = slugify(teamName);
          const existingOwnedTeam = ownedTeams.find((team) => slugify(team.name) === normalizedName);
          if (existingOwnedTeam) {
            checkoutTeamId = existingOwnedTeam.id;
            checkoutTeamName = existingOwnedTeam.name;
          } else {
            checkoutTeamName = teamName;
            fulfillmentDraft = {
              kind: "team",
              name: teamName,
              shortName: String(form.get("shortName") || teamName.slice(0, 3)).trim().slice(0, 4).toUpperCase(),
              neighborhood: String(form.get("neighborhood") || "").trim() || null,
              primaryColor: "#eec15c",
              tournamentId: data.activeTournament?.id ?? null
            };
          }
        }

        if (!checkoutTeamName) throw new Error("Elegi o carga el equipo para activar Equipo Pro.");
        paymentFlowStarted = true;
        /*
         * EL ARMADO DEL PAGO ES EL MISMO QUE EL BOTON DIRECTO DEL WIZARD (10/10/2026).
         *
         * Vive en `iniciarCheckoutEquipoPro`, una sola vez, para que el formulario y el boton del wizard no
         * puedan separarse: crea la preferencia, recuerda el checkout y redirige. Antes esta rama armaba la
         * nota y el metadata a mano; ahora se los pide a la funcion compartida con los MISMOS valores.
         */
        await iniciarCheckoutEquipoPro({
          plan: selectedBillingPlan,
          targetId: checkoutTeamId || null,
          teamName: checkoutTeamName,
          payerNote: String(form.get("payerNote") || ""),
          tournamentId: data.activeTournament?.id ?? null,
          tournamentName: data.activeTournament?.name ?? null,
          fulfillmentDraft,
          onCreated
        });
        return;
      }

      const supabase = createSupabaseBrowserClient();
      /* El equipo ya elegido en el wizard gana sobre los campos del formulario: ver `equipoFijo`. */
      let teamId = equipoFijo?.id ?? String(form.get("teamId") || "");
      let teamName = equipoFijo?.nombre ?? availableOwnedTeams.find((team) => team.id === teamId)?.name ?? "";

      if (!equipoFijo && (mode === "new" || !teamId)) {
        teamName = String(form.get("teamName") || "").trim();
        if (!teamName) throw new Error("El equipo necesita nombre.");
        const shortName = String(form.get("shortName") || teamName.slice(0, 3)).trim().slice(0, 4).toUpperCase();
        const normalizedName = slugify(teamName);
        const existingOwnedTeam = ownedTeams.find((team) => slugify(team.name) === normalizedName);
        if (existingOwnedTeam) {
          teamId = existingOwnedTeam.id;
          teamName = existingOwnedTeam.name;
        } else {
          const { data: team, error } = await supabase
            .from("teams")
            .insert({
              owner_id: data.user.id,
              name: teamName,
              slug: `${normalizedName}-${Date.now().toString(36)}`,
              short_name: shortName,
              neighborhood: String(form.get("neighborhood") || "").trim() || null,
              primary_color: "#eec15c"
            })
            .select("id,name")
            .single();
          if (error) throw error;
          teamId = team.id;
          teamName = team.name;
          createdTeamId = team.id;
        }
      }

      /*
       * LA INSCRIPCION ESPERA LA APROBACION CUANDO EL PAGO VINO DEL WIZARD (08/10/2026).
       *
       * Aca se inscribia el equipo con la sesion del usuario, y la politica de `tournament_teams` deja
       * insertar al DUENO del equipo: la fila entraba ANTES de que el pago estuviera aprobado. Ese era el
       * agujero por el que un equipo podia competir sin Equipo Pro vigente, que es justo la regla que
       * custodia `/api/tournament-teams` (lineas 104-139) y `no-free-teams.test.mjs`.
       *
       * Con `equipoFijo` -el cobro que abre el wizard de aceptacion, donde el equipo ya se eligio- la
       * inscripcion NO la escribe esta pantalla: viaja en `mercadopago_post_approval_team_enrollment` y la
       * escribe `applyPostApprovalActions` cuando el pago se aprueba, que es el momento en que el derecho
       * existe de verdad. No se pierde nada: la solicitud queda atada al equipo y a la copa.
       */
      if (!equipoFijo && data.activeTournament?.id) {
        const { error: enrollError } = await supabase
          .from("tournament_teams")
          .upsert(
            { tournament_id: data.activeTournament.id, team_id: teamId, status: "approved" },
            { onConflict: "tournament_id,team_id" }
          );
        if (enrollError) throw new Error(`Equipo creado, pero no se pudo inscribir en ${data.activeTournament.name}: ${enrollError.message}`);
        if (createdTeamId) createdTournamentEnrollmentId = data.activeTournament.id;
      }

      const billingNote = `Pago mensual: ${formatPaymentMoney(selectedBillingPlan.amount)}`;
      const note = [String(form.get("payerNote") || "").trim() || `Equipo: ${teamName}${data.activeTournament ? ` / Copa: ${data.activeTournament.name}` : ""}`, billingNote].filter(Boolean).join(" / ");
      const metadata = {
        billing_period: billingPeriod,
        coverage_months: 0,
        paid_months: 1,
        monthly_amount: plan.amount,
        annual_savings: 0,
        payment_method: paymentMethod,
        created_team_during_checkout: Boolean(createdTeamId),
        reused_existing_team: !createdTeamId && Boolean(teamId),
        mercadopago_post_approval_team_enrollment: equipoFijo && data.activeTournament?.id ? { tournamentId: data.activeTournament.id } : null
      };
      paymentFlowStarted = true;
      const created = await createPaymentRequest({
        userId: data.user.id,
        plan: selectedBillingPlan,
        targetType: "team",
        targetId: teamId,
        title: `Equipo Pro - ${teamName}`,
        note,
        proofFile: form.get("proofFile"),
        metadata
      });
      onCreated(created.request, created.message);
      formElement.reset();
      setProofReady(false);
      setSent(true);
      setMessage("Solicitud de Equipo Pro enviada. Fulbito activa lo premium cuando se valide el pago.");
    } catch (error) {
      if (createdTeamId && !paymentFlowStarted) {
        try {
          if (createdTournamentEnrollmentId) {
            await createSupabaseBrowserClient()
              .from("tournament_teams")
              .delete()
              .eq("tournament_id", createdTournamentEnrollmentId)
              .eq("team_id", createdTeamId);
          }
          await createSupabaseBrowserClient().from("teams").delete().eq("id", createdTeamId);
        } catch {
          // El admin puede limpiar el equipo si ya quedo vinculado por alguna carrera de red.
        }
      }
      submitLockedRef.current = false;
      setMessage(error instanceof Error ? error.message : "No se pudo crear el equipo Pro.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="creator-form" onChange={refreshFormReady} onInput={refreshFormReady} onSubmit={submit} ref={formRef}>
      {/*
        LOS CAMPOS DEL EQUIPO SON DE OTRO PASO (08/10/2026).
        Con `equipoFijo` -el cobro que abre la aceptacion de una invitacion- aca no se pregunta nada del
        equipo: ni el modo, ni el nombre, ni la sigla, ni el barrio. El equipo ya lo eligio el usuario en su
        paso del wizard, y pedirlo de nuevo es lo que el dueno describio como enganar al usuario.
      */}
      {equipoFijo ? (
        <p className="creator-form__destino">Activando <strong>{equipoFijo.nombre}</strong></p>
      ) : (
        <>
          {availableOwnedTeams.length ? (
            <div className="creator-toggle">
              <button className={mode === "existing" ? "is-active" : ""} onClick={() => setMode("existing")} type="button">Elegir equipo</button>
              <button className={mode === "new" ? "is-active" : ""} onClick={() => setMode("new")} type="button">Crear equipo</button>
            </div>
          ) : null}
          {mode === "existing" && availableOwnedTeams.length ? (
            <select name="teamId" defaultValue={availableOwnedTeams[0]?.id}>
              {availableOwnedTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          ) : (
            <>
              <input name="teamName" onInput={(event) => setTeamName(event.currentTarget.value)} placeholder="Nombre del equipo" required value={teamName} />
              <input name="shortName" maxLength={4} placeholder="Sigla" />
              <input name="neighborhood" placeholder="Barrio" />
            </>
          )}
        </>
      )}
      {/*
        EL SELECTOR DE METODO NO VA EN LA INVITACION (09/10/2026).
        Cuando el cobro viene del wizard (`equipoFijo`), el metodo YA lo eligio el usuario con los DOS
        botones del paso de Equipo Pro. Dibujar aca "¿Como queres pagar?" seria volver a preguntar lo que
        el dueño pidio sacar de este flujo. El selector se conserva para los OTROS flujos -la consola de
        pago, Torneo Pro, Sponsor, Cancha Pro y Profesor Pro-, que lo siguen usando sin `equipoFijo`.
      */}
      {equipoFijo ? null : (
        <PaymentMethodChoice
          amount={selectedBillingPlan.amount}
          billingPeriod={billingPeriod}
          disabled={pending || sent}
          onChange={(method) => {
            setPaymentMethod(method);
          }}
          user={data.user}
          value={paymentMethod}
        />
      )}
      {/* LA NOTA ES DE LA TRANSFERENCIA, Y SOLO APARECE AHI (09/10/2026).
          El campo "Nota: alias desde donde pagaste" pide el alias con el que se hizo la transferencia.
          Estaba ARRIBA de la eleccion del metodo, asi que aparecia ANTES de que el usuario eligiera nada y
          seguia ahi en el camino de Mercado Pago, donde no hay alias que anotar. Con la eleccion como paso,
          la nota viaja con su camino: se dibuja solo con transferencia elegida. */}
      {manualPayment ? (
        <>
          <input name="payerNote" placeholder="Nota: alias desde donde pagaste" />
          <InlinePaymentAccount amount={selectedBillingPlan.amount} periodLabel="mes" />
          <ProofField disabled={pending || sent} onReady={setProofReady} ready={proofReady} sent={sent} />
        </>
      ) : null}
      {/* SIN METODO ELEGIDO NO HAY BOTON PRINCIPAL (09/10/2026).
          Antes habia un boton SIEMPRE y, con la eleccion pendiente, quedaba gris y decia "Elegí cómo pagar":
          un boton muerto con la instruccion adentro. Como elegir el metodo ES la accion de esta pantalla
          -una decision, no un formulario-, el boton no se dibuja hasta que hay camino elegido; recien ahi
          aparece, con la etiqueta de la accion y sin rotar. Ver `SubmitButton`. */}
      {paymentMethod ? (
        <SubmitButton
          idle={paymentMethod === "mercadopago_checkout" ? "Pagar con Mercado Pago" : "Transferir y activar Equipo Pro"}
          mercadoPago={paymentMethod === "mercadopago_checkout"}
          pending={pending}
          sent={sent}
        />
      ) : null}
      {paymentMethod && !sent && !formReady ? <small>Completá los datos que faltan.</small> : null}
      {paymentMethod && manualPayment && formReady && !proofReady && !sent ? <small>Adjuntá el comprobante para enviar.</small> : null}
      {message ? <small>{message}</small> : null}
    </form>
  );
}

/** Lo que la API devuelve del torneo recien creado: lo justo para nombrarlo y armar el enlace de invitacion. */
type TorneoNuevo = Pick<ArenaTournament, "id" | "name" | "slug">;

/*
 * LOS CUATRO PASOS, Y POR QUE ESTAN EN ESTE ORDEN.
 *
 * 1. El nombre es lo unico obligatorio y es lo que va en la invitacion.
 * 2. La imagen es opcional: el que no tiene foto tiene que poder seguir. Va segundo y no ultimo porque
 *    es lo que la app le va a pedir para mostrar la copa, y es mas facil resolverlo con el nombre fresco.
 * 3. Como se juega es la decision que cambia TODO lo de despues: el modelo define que cantidades de
 *    equipos existen y cuantas fechas tiene la liga. Por eso va antes de equipos y fechas, y no despues.
 * 4. Equipos, cancha y fechas: lo que se ajusta una vez elegido el modelo, y el boton que crea.
 */
const PASOS_DEL_ALTA = [
  { titulo: "Ponele el nombre", ayuda: "Es el nombre que van a ver los equipos en la invitacion." },
  { titulo: "Subi la imagen de la copa", ayuda: "Si no tenes una ahora, segui: despues la podes cambiar." },
  { titulo: "Como queres que se juegue", ayuda: "Elegi el modelo. De aca salen los equipos y las fechas." },
  { titulo: "Equipos, cancha y fechas", ayuda: "Lo ultimo. Despues ya podes invitar a los equipos." }
] as const;

function TournamentProForm({
  plan,
  data,
  existingRequest,
  onCreated
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(pendingRequestMessage(existingRequest));
  const [proofReady, setProofReady] = useState(false);
  const [sent, setSent] = useState(isRequestPending(existingRequest));
  /*
   * EL ALTA GUIADA: CUATRO PASOS, UNO POR VEZ.
   *
   * `paso` es 0-based. Los cuatro pasos se dibujan SIEMPRE y se muestra uno -el CSS apaga los otros-, y
   * eso no es un detalle de implementacion: los campos de este formulario no tienen `value` de React, asi
   * que si el navegador los saca del arbol pierden lo escrito. Esconder es guardar; desmontar es perder.
   * El porque de los cuatro pasos, y de que este en este orden, esta en
   * `components/torneo/alta-de-torneo.tsx`.
   */
  const [paso, setPaso] = useState(0);
  /* El nombre se lee en el paso 1 y se muestra en el paso final: ver `nombreDelTorneo`. */
  const [nombreDelTorneo, setNombreDelTorneo] = useState("");
  /*
   * EL TORNEO QUE ACABA DE NACER, PARA PODER INVITAR SIN SALIR DE ACA.
   *
   * Antes, cuando el alta no pedia pago, la app recargaba la pantalla sola a los 900 ms: el usuario nunca
   * veia que su torneo existia ni llegaba al enlace de invitacion, que es justamente lo que quiere hacer
   * despues de crear. Recargar sola es robarle el unico momento en que quiere usar lo que creo.
   */
  const [torneoCreado, setTorneoCreado] = useState<TorneoNuevo | null>(null);
  /*
   * QUE PASO CON LA PORTADA, DICHO CON NUMEROS REALES.
   *
   * Sale de la propia subida (`uploadTournamentCover` devuelve su `aviso`) y se muestra junto al torneo
   * recien creado. Dos casos, los dos con una respuesta: entro -y se ve su peso final en WebP, que es el
   * trabajo que hicimos nosotros y hasta ahora el usuario no veia-, o no entro -y se dice por que, aclarando
   * que el torneo existe igual-. Lo que no puede haber es silencio.
   */
  const [avisoDePortada, setAvisoDePortada] = useState<string | null>(null);
  /*
   * EL ORGANIZADOR ELIGE UN MODELO CON NOMBRE, NO UN FORMATO TECNICO.
   *
   * El formato deja de ser estado propio: sale del modelo elegido. Asi no pueden quedar
   * desincronizados (un modelo llamado "Copa de un dia" con formato de liga), y las cantidades de
   * equipos se recortan solas a las que tienen sentido para ese modelo. Ese recorte es lo que evita
   * que alguien arme sin querer una liga de 30 equipos cuando tenia 6 colegios: el error que hace
   * que una liga de barrio no se pueda jugar.
   */
  const [selectedModelId, setSelectedModelId] = useState("liga_corta");
  const modeloActivo = getModeloPorId(selectedModelId) ?? modelosDeTorneo[0];
  const tournamentFormat: TournamentFormat = modeloActivo.formato;
  const [selectedMaxTeams, setSelectedMaxTeams] = useState(tamanoInicial(modeloActivo));
  const [selectedFieldMode, setSelectedFieldMode] = useState<FieldMode>("7v7");
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">("monthly");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("manual");
  const formRef = useRef<HTMLFormElement | null>(null);
  const [formReady, setFormReady] = useState(false);
  const submitLockedRef = useRef(false);
  const activeVenueProVenues = useMemo(() => {
    if (!data.user) return [];
    return data.venues.filter((venue) => {
      if (venue.owner_id !== data.user?.id) return false;
      return data.entitlements.some((entitlement) => {
        if (entitlement.plan_code !== "featured_venue" || entitlement.target_type !== "venue") return false;
        if (entitlement.target_id !== venue.id) return false;
        return isEntitlementActive(entitlement);
      });
    });
  }, [data.entitlements, data.user, data.venues]);
  /*
   * UN PROFESOR VERIFICADO CREA TORNEOS BONIFICADOS, IGUAL QUE UNA CANCHA PRO.
   *
   * El plan Professor Pro promete, con estas palabras, "podes crear torneos sin pagar". La API ya lo
   * soporta entero -- valida el beneficio, marca el torneo como activo y lo atribuye al profesor -- y
   * la base tiene la politica de INSERT para el origen `professor_pro_included`.
   *
   * Lo que faltaba era este lado. El formulario solo ofrecia dos caminos: pagar, o incluirlo por una
   * cancha PRO. Un profe con el beneficio activo no tenia ningun boton que dijera "crear sin pagar",
   * asi que la unica salida visible era pagar por algo que ya tenia.
   */
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [ownProfessorProfiles, setOwnProfessorProfiles] = useState<Array<{ id: string; name: string; neighborhood: string | null }>>([]);
  useEffect(() => {
    if (!data.user) return;
    let active = true;
    supabase
      .from("professors")
      .select("id,name,neighborhood")
      .eq("owner_id", data.user.id)
      .order("created_at", { ascending: false })
      .then(({ data: rows, error }) => {
        if (!active || error || !rows) return;
        setOwnProfessorProfiles(rows as Array<{ id: string; name: string; neighborhood: string | null }>);
      });
    return () => {
      active = false;
    };
  }, [data.user, supabase]);
  // Cuenta solo el beneficio VIGENTE: el dia que venza, el profe vuelve solo al camino pago, sin que
  // nadie tenga que acordarse de sacarle el boton.
  const activeProfessorProfiles = useMemo(() => {
    if (!data.user) return [];
    return ownProfessorProfiles.filter((professor) => data.entitlements.some((entitlement) => {
      if (entitlement.plan_code !== "professor_pro" || entitlement.target_type !== "professor") return false;
      if (entitlement.target_id !== professor.id) return false;
      return isEntitlementActive(entitlement);
    }));
  }, [data.entitlements, data.user, ownProfessorProfiles]);
  const [commercialMode, setCommercialMode] = useState<"paid_tournament_pro" | "venue_pro_included" | "professor_pro_included">("paid_tournament_pro");
  /*
   * LOS PERFILES DEL PROFE LLEGAN POR CONSULTA, Y ESO DEJA UNA VENTANA.
   *
   * Hay un instante en que todavia no se sabe si tiene el beneficio, y en ese instante
   * `commercialMode` vale "paid" y el formulario mostraria el precio. Derivar `requiresPayment` del
   * BENEFICIO y no del estado cierra esa ventana: con el beneficio vigente un profesor no paga nunca,
   * ni siquiera en el primer render ni si la consulta tarda.
   */
  const bonificadoPorProfesor = activeProfessorProfiles.length > 0;
  /*
   * Y TAMBIEN BONIFICA UNA CANCHA PRO, QUE ES EL CASO QUE FALTABA.
   *
   * Defecto reportado por el dueño el 08/10/2026 con su captura: en el mismo formulario aparecian la
   * tarjeta "Beneficiado - Queda habilitado en tu beneficio" Y la "MODALIDAD DE PAGO" con el precio, y
   * el pago. Su frase: "si el usuario tiene bonificado la creacion de nuevo torneo, no tiene por que
   * aparecer la modalidad de pago".
   *
   * LA CAUSA, exacta: `requiresPayment` derivaba el beneficio SOLO de `bonificadoPorProfesor`. Una
   * cancha PRO tambien incluye crear torneos -existe el origen comercial `venue_pro_included` y
   * `activeVenueProVenues` mas arriba lo detecta-, pero nadie lo sumaba a la condicion. Entonces
   * `commercialMode` arrancaba en "paid_tournament_pro", `requiresPayment` daba verdadero, y al
   * organizador bonificado por cancha le aparecia el precio de algo que ya tenia.
   *
   * Es el mismo error que ya se habia corregido para el profesor, y por el mismo motivo: el permiso
   * hay que derivarlo del BENEFICIO y no del estado del formulario, porque el estado arranca en "pago"
   * y siempre llega tarde.
   */
  /*
   * LA REGLA VIVE EN `lib/tournament-bonus.ts`, Y ACA SOLO SE LA CONSULTA.
   *
   * Ese archivo es el unico lugar donde esta escrito quien bonifica -escuela, federacion, cancha,
   * profes y clubes- y quien no -los equipos-. El defecto que vio el dueño nacio justamente de tenerla
   * escrita dos veces: esta pantalla y el panel de pagos se separaron, las dos miraban solo al profesor,
   * y un organizador bonificado por su cancha termino viendo el precio al lado de "Beneficiado".
   */
  /*
   * Y EL ADMINISTRADOR TAMPOCO, QUE ES EL CASO QUE REPORTÓ EL DUEÑO CON SU PROPIA CUENTA.
   *
   * La cuenta con la que se prueba la app es la del dueño y administrador. Esa cuenta no tiene cancha
   * PRO ni ficha de profe, asi que el formulario solo veia "sin beneficios" y le mostraba la MODALIDAD
   * DE PAGO con el precio: la app le estaba cobrando al dueño por usar su propio producto.
   *
   * Se usa la MISMA regla que las pantallas de admin -`hasAllowedAdminAccess`: fila de rol `admin` Y
   * correo autorizado-, no una lista nueva. El servidor hace la misma pregunta con
   * `esAdministradorPrincipal` antes de escribir el torneo, y esa parte es la que de verdad importa:
   * esconder el precio aca y mandar igual `paid_tournament_pro` dejaria el torneo marcado como impago.
   */
  const esAdmin = hasAllowedAdminAccess(data.user?.roles ?? [], data.user?.email);
  const bonificado = bonificaCrearTorneo({
    esAdmin,
    tieneCanchaPro: activeVenueProVenues.length > 0,
    tieneInstitucionPro: activeProfessorProfiles.length > 0
  });
  /*
   * CREAR UN TORNEO NO SE COBRA, TAMPOCO EN ESTA PANTALLA (26/10/2026).
   *
   * Esto decia `commercialMode === "paid_tournament_pro" && !bonificado`, y como `commercialMode`
   * arranca en "paid_tournament_pro" (linea 632), un organizador sin profesor PRO ni cancha PRO veia la
   * "MODALIDAD DE PAGO" con el precio ANTES de enviar el formulario. El servidor ya no cobra -desde
   * 5f0a1f7 la copa nace `active` y con origen que no paga-, pero el formulario seguia pidiendo plata:
   * la regla estaba escrita en dos lados y se habia corregido uno solo.
   *
   * Verificado con `git show cba3470:components/payment-plan-forms.tsx`: la linea ya existia ahi, o sea
   * que NO es un retroceso de los cambios de hoy. Es el defecto original, del lado del cliente.
   *
   * Los equipos siguen pagando `team_pro` al inscribirse: eso vive en app/api/tournament-teams y en la
   * pantalla de inscripcion, no aca.
   */
  const requiresPayment = false;
  /*
   * CUAL DE LOS BENEFICIADOS LO CUBRE, EN EL MISMO ORDEN EN QUE SE FIJA EL MODO COMERCIAL unos renglones
   * mas abajo -institucion antes que cancha-, para que el texto de la pantalla y el origen que viaja al
   * servidor no puedan contar dos historias distintas. `admin` queda para quien no tiene ningun otro
   * beneficio: es el dueño, y tambien sera la escuela, la federacion o el club al que se le otorgue.
   */
  const motivoDelBeneficio: "admin" | "cancha" | "institucion" | null = activeProfessorProfiles.length > 0
    ? "institucion"
    : activeVenueProVenues.length > 0
      ? "cancha"
      : bonificado
        ? "admin"
        : null;
  // El modo se fija igual, porque es lo que viaja a la API como origen comercial del torneo.
  useEffect(() => {
    /*
     * El modo se fija desde el BENEFICIO, y el profesor tiene prioridad sobre la cancha: si alguien
     * tiene las dos cosas, el torneo queda atribuido a su perfil de profesor. Cualquiera de los dos
     * apaga el cobro.
     */
    if (activeProfessorProfiles.length) {
      setCommercialMode("professor_pro_included");
      return;
    }
    if (activeVenueProVenues.length) setCommercialMode("venue_pro_included");
  }, [activeProfessorProfiles.length, activeVenueProVenues.length]);
  const selectedBillingPlan = billingPeriod === "annual" ? annualPaymentPlan(plan) : plan;
  const manualPayment = paymentMethod === "manual";
  const teamCountOptions = useMemo(() => getCantidadesDeModelo(selectedModelId), [selectedModelId]);
  const selectedTeamCountOption = teamCountOptions.find((option) => option.value === selectedMaxTeams) ?? teamCountOptions[0];
  const leagueTeamCountSelected = tournamentFormat === "league";

  /**
   * EL CONTADOR QUE HACE FALTA PARA QUE MARCAR UN DIA SE NOTE.
   *
   * Medido en el telefono el 08/10/2026, con el bundle nuevo: con la fecha de inicio puesta y UN SOLO dia
   * marcado -Miercoles-, el boton seguia apagado y el aviso seguia diciendo "falta los dias". El DOM decia
   * que el dia estaba marcado; la pantalla, que no.
   *
   * La causa no era la regla -que ya estaba bien- sino QUE NADIE PIDIO REDIBUJAR. Los dias dejaron de ser
   * `required`, asi que marcar uno no cambia el resultado de `checkValidity()`: `setFormReady(true)` con el
   * valor que ya tenia, y React corta el redibujado cuando el estado no cambia. `faltantesParaCrear` lee el
   * formulario en cada render, pero ese render no ocurria.
   *
   * Un contador que sube en cada tecla y en cada casilla es lo que garantiza que el recalculo pase: no es
   * un adorno, es la unica senal que cambia siempre. Y no se toca el valor
   * -`useState` con el setter solo- porque lo unico que se necesita es el redibujado.
   */
  const [, setRevisionDeDatos] = useState(0);

  /*
   * UN TORNEO DE UN DIA SE COMPORTA COMO UN TORNEO DE UN DIA.
   *
   * Pedido del dueño el 08/10/2026: "suponte que es un torneo que es en un solo dia, un torneo rapido: no
   * puede haber seleccion de varios dias, solamente tiene que poder seleccionar un solo dia".
   *
   * QUIEN DECIDE ES EL MODELO, NO LA PANTALLA. La pregunta no se contesta con una lista de formatos
   * escrita dos veces: se le pregunta a `consecuenciaDelModelo`, que ya sabe cuantas jornadas dura cada
   * modelo porque lo calcula de su formato. `fechas === 1` es la eliminacion directa -la "Copa de un dia",
   * la que se juega y termina el mismo sabado-. El dia que se agregue otro modelo de una jornada, esto lo
   * toma solo.
   *
   * Y con eso caen TRES cosas de una, sin que nadie las apague a mano: el selector pasa a un solo dia, la
   * fecha de fin deja de preguntarse -una copa de un dia termina el dia que empieza-, y la nota de agenda
   * deja de tener sentido pedir "varios sabados".
   */
  const modeloElegido = modelosDeTorneo.find((modelo) => modelo.id === selectedModelId) ?? modelosDeTorneo[0];
  const unSoloDia = consecuenciaDelModelo(modeloElegido, tamanoInicial(modeloElegido)).fechas === 1;

  function refreshFormReady() {
    setFormReady(Boolean(formRef.current?.checkValidity()));
    setRevisionDeDatos((actual) => actual + 1);
    /*
     * Y LA FECHA DE FIN SIGUE A LA DE INICIO. No se esconde solamente: se completa. Una copa de un dia
     * nace con `ends_on` igual a `starts_on`, que es lo que el torneo de verdad hace -empieza y termina el
     * mismo dia-, y evita que el organizador tenga que escribir dos veces el mismo dato. Si el campo no
     * esta en el DOM -porque no se dibuja- el `namedItem` lo ignora y no pasa nada.
     */
    if (unSoloDia) {
      const inicio = formRef.current?.elements.namedItem("startsOn") as HTMLInputElement | null;
      const fin = formRef.current?.elements.namedItem("endsOn") as HTMLInputElement | null;
      if (inicio && fin && fin.value !== inicio.value) fin.value = inicio.value;
    }
  }

  useEffect(() => {
    if (teamCountOptions.some((option) => option.value === selectedMaxTeams)) return;
    setSelectedMaxTeams(teamCountOptions[0]?.value ?? tamanoInicial(modeloActivo));
  }, [selectedMaxTeams, teamCountOptions, modeloActivo]);

  useEffect(() => {
    // Si el beneficio dejo de estar disponible, el modo no puede quedar seleccionado: la API lo
    // rechazaria con 403 y el usuario veria un error en vez de una salida. Vuelve al camino pago solo.
    if (commercialMode === "venue_pro_included" && !activeVenueProVenues.length) {
      setCommercialMode("paid_tournament_pro");
    }
    if (commercialMode === "professor_pro_included" && !activeProfessorProfiles.length) {
      setCommercialMode("paid_tournament_pro");
    }
  }, [activeProfessorProfiles.length, activeVenueProVenues.length, commercialMode]);

  useEffect(() => {
    if ((!requiresPayment || !canUseMercadoPagoCheckout(billingPeriod, data.user)) && paymentMethod !== "manual") setPaymentMethod("manual");
  }, [billingPeriod, paymentMethod, requiresPayment]);

  useEffect(() => {
    const timer = window.setTimeout(refreshFormReady, 0);
    return () => window.clearTimeout(timer);
  }, [activeProfessorProfiles.length, activeVenueProVenues.length, billingPeriod, commercialMode, paymentMethod, requiresPayment, selectedFieldMode, selectedMaxTeams, tournamentFormat]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (sent || submitLockedRef.current) {
      return setMessage(requiresPayment ? "Comprobante ya enviado. Espera la revision del admin." : "Torneo creado. Actualiza la pantalla para crear otro.");
    }
    if (!data.user) return setMessage("Entra con Google para continuar.");
    if (paymentMethod === "mercadopago_checkout" && !canUseMercadoPagoCheckout(billingPeriod, data.user)) {
      setPaymentMethod("manual");
      return setMessage("Mercado Pago estara disponible proximamente. Por ahora adjunta el comprobante de transferencia.");
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("tournamentName") || "").replace(/\s+/g, " ").trim().slice(0, 42);
    if (!name) return setMessage("El torneo necesita nombre.");
    submitLockedRef.current = true;
    setPending(true);
    let uploadedTournamentMediaPath: string | null = null;
    let tournamentCreated = false;
    try {
      const fieldMode = String(form.get("fieldMode") || selectedFieldMode) as FieldMode;
      const tournamentFormat = String(form.get("tournamentFormat") || "league") as TournamentFormat;
  // La validacion usa las cantidades DEL MODELO, no todas las del formato: si no, un tamano valido
  // para el formato pero que el modelo no ofrece pasaria el control y se crearia un torneo con una
  // cantidad que el organizador nunca eligio.
  const opcionesDelModelo = getCantidadesDeModelo(selectedModelId);
  const maxTeams = Number(form.get("maxTeams") || tamanoInicial(modeloActivo));
  const validTeamCount = opcionesDelModelo.some((option) => option.value === maxTeams);
  const teamCountDetail = opcionesDelModelo.find((option) => option.value === maxTeams)?.detail ?? "";
      const venueProId = String(form.get("venueProId") || "").trim();
      const professorProId = String(form.get("professorProId") || "").trim();
      if (commercialMode === "venue_pro_included" && !venueProId) throw new Error("Elegi la cancha PRO que incluye este torneo.");
      if (commercialMode === "professor_pro_included" && !professorProId) throw new Error("Elegi el perfil de profesor que incluye este torneo.");
      if (requiresPayment && paymentMethod === "mercadopago_checkout") {
        const billingNote = billingPeriod === "annual"
          ? `Pago anual: 12 meses de Torneo Pro pagando 11 (${formatPaymentMoney(selectedBillingPlan.amount)})`
          : `Pago mensual: ${formatPaymentMoney(selectedBillingPlan.amount)}`;
        const note = [String(form.get("payerNote") || "").trim() || `Torneo: ${name}. Equipos: ${maxTeams}. Futbol: ${fieldMode}. Formato: ${tournamentFormatLabels[tournamentFormat]}.`, billingNote].filter(Boolean).join(" / ");
        const metadata = {
          billing_period: billingPeriod,
          billing_model: "one_time",
          coverage_months: billingPeriod === "annual" ? 12 : 0,
          paid_months: billingPeriod === "annual" ? 11 : 1,
          monthly_amount: plan.amount,
          annual_savings: billingPeriod === "annual" ? plan.amount : 0,
          payment_method: paymentMethod,
          auto_debit_requested: false,
          mercadopago_fulfillment_draft: {
            kind: "tournament",
            name,
            format: tournamentFormat,
            fieldMode,
            maxTeams,
            startsOn: String(form.get("startsOn") || "") || null,
            endsOn: String(form.get("endsOn") || "") || null,
            playableWeekdays: form.getAll("playableWeekdays").map((value) => Number(value)).filter((value) => Number.isFinite(value)),
            playableStartTime: String(form.get("playableStartTime") || "") || null,
            playableEndTime: String(form.get("playableEndTime") || "") || null,
            scheduleNotes: String(form.get("scheduleNotes") || "").trim() || null,
            teamCountDetail
          }
        };
        const created = await createMercadoPagoCheckoutRequest({
          plan: selectedBillingPlan,
          targetType: "tournament",
          targetId: null,
          title: `Torneo barrial${billingPeriod === "annual" ? " anual" : ""} - ${name}`,
          note,
          metadata
        });
        onCreated(created.request);
        rememberMercadoPagoCheckout(created.request.id);
        window.location.href = created.checkoutUrl;
        return;
      }
      const tournamentMedia = await uploadTournamentCover(data.user.id, form.get("tournamentCoverFile"), readImageFrameOptions(form, "tournamentCoverFile", { shape: "none" }));
      uploadedTournamentMediaPath = tournamentMedia?.path ?? null;
      /*
       * La portada ya no puede cortar el alta -es opcional desde el paso 2-, y ahora tampoco desaparece sin
       * decir nada: su resultado viaja hasta la pantalla del torneo creado.
       */
      const avisoDeEstaPortada = tournamentMedia?.aviso ?? null;
      const response = await fetch("/api/tournaments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          commercialMode,
          venueId: commercialMode === "venue_pro_included" ? venueProId : null,
          professorId: commercialMode === "professor_pro_included" ? professorProId : null,
          name,
          format: tournamentFormat,
          fieldMode,
          maxTeams,
          startsOn: String(form.get("startsOn") || "") || null,
          endsOn: String(form.get("endsOn") || "") || null,
          playableWeekdays: form.getAll("playableWeekdays").map((value) => Number(value)).filter((value) => Number.isFinite(value)),
          playableStartTime: String(form.get("playableStartTime") || "") || null,
          playableEndTime: String(form.get("playableEndTime") || "") || null,
          scheduleNotes: String(form.get("scheduleNotes") || "").trim() || null,
          heroUrl: tournamentMedia?.url ?? null,
          teamCountDetail,
          rules: `Torneo creado en Fulbito Arena. Formato: ${tournamentFormatLabels[tournamentFormat]}. Cupo: ${maxTeams} equipos. ${teamCountDetail} Los equipos pueden sumarse gratis o activar identidad premium.`
        })
      });
      const result = (await response.json()) as {
        tournament?: TorneoNuevo;
        requiresPayment?: boolean;
        includedByVenuePro?: boolean;
        includedByProfessorPro?: boolean;
        /* El servidor sella `admin_grant` cuando quien crea es el administrador: ver `lib/tournament-bonus.ts`. */
        bonificadoPorAdmin?: boolean;
        error?: string;
      };
      if (!response.ok || !result.tournament) throw new Error(result.error || "No se pudo crear el torneo.");
      tournamentCreated = true;

      const billingNote = billingPeriod === "annual"
        ? `Pago anual: 12 meses de Torneo Pro pagando 11 (${formatPaymentMoney(selectedBillingPlan.amount)})`
        : `Pago mensual: ${formatPaymentMoney(selectedBillingPlan.amount)}`;
      const note = [String(form.get("payerNote") || "").trim() || `Torneo: ${name}. Equipos: ${maxTeams}. Futbol: ${fieldMode}. Formato: ${tournamentFormatLabels[tournamentFormat]}.`, billingNote].filter(Boolean).join(" / ");
      if (result.requiresPayment) {
        const metadata = {
          billing_period: billingPeriod,
          coverage_months: billingPeriod === "annual" ? 12 : 0,
          paid_months: billingPeriod === "annual" ? 11 : 1,
          monthly_amount: plan.amount,
          annual_savings: billingPeriod === "annual" ? plan.amount : 0,
          payment_method: paymentMethod
        };
        const created = await createPaymentRequest({
          userId: data.user.id,
          plan: selectedBillingPlan,
          targetType: "tournament",
          targetId: result.tournament.id,
          title: `Torneo barrial${billingPeriod === "annual" ? " anual" : ""} - ${result.tournament.name}`,
          note,
          proofFile: form.get("proofFile"),
          metadata
        });
        onCreated(created.request, created.message);
      }

      formElement.reset();
      setProofReady(false);
      setSent(true);
      /*
       * EL TORNEO ACTIVO SE MUESTRA CON SU INVITACION; EL QUE ESPERA COMPROBANTE, CON SU AVISO.
       *
       * La distincion NO se hace por origen -`includedByVenuePro` / `includedByProfessorPro`- sino por
       * `requiresPayment`, que es la pregunta que de verdad importa: ¿este torneo ya esta activo o espera
       * que alguien revise un pago? Con la lista de origenes, el torneo del ADMINISTRADOR -que ahora se
       * sella `admin_grant`- no entraba en ninguna rama y caia en el mensaje de "Fulbito revisa el
       * comprobante": le estaba pidiendo un comprobante por un torneo que su propia cuenta bonifico. Un
       * origen nuevo no puede volver a romper este texto.
       *
       * Y SE VA EL RECARGO AUTOMATICO. Antes, a los 900 ms la app recargaba la pantalla sola: el usuario
       * no alcanzaba a ver que su torneo existia ni llegaba al enlace de invitacion -que es lo que quiere
       * hacer justo despues de crear-. La pantalla de "Torneo creado" se queda hasta que el usuario la
       * cierre, que es cuando el torneo pasa a vivir en "Mis torneos", que es donde tiene que estar.
       */
      if (!result.requiresPayment && result.tournament) {
        setTorneoCreado(result.tournament);
        setAvisoDePortada(avisoDeEstaPortada);
      } else {
        // El camino con pago lleva su propio aviso de portada: si se subio y se midio, tambien se dice aca.
        setMessage(
          [
            "Torneo creado. Fulbito revisa el comprobante. Cuando quede aprobado se habilita la invitacion por WhatsApp.",
            avisoDeEstaPortada
          ]
            .filter(Boolean)
            .join(" ")
        );
      }
    } catch (error) {
      if (uploadedTournamentMediaPath && !tournamentCreated) {
        /* La baja de la portada tambien pasa por la puerta unica: ver `lib/almacenamiento.ts`. */
        await borrarArchivos(createSupabaseBrowserClient(), "tournament-media", [uploadedTournamentMediaPath]).catch(() => null);
      }
      submitLockedRef.current = false;
      setMessage(error instanceof Error ? error.message : "No se pudo crear el torneo.");
    } finally {
      setPending(false);
    }
  }

  const esUltimoPaso = paso === PASOS_DEL_ALTA.length - 1;

  /**
   * QUE FALTA PARA PODER CREAR, DICHO CON NOMBRE Y APELLIDO.
   *
   * Cuando la fecha de inicio y el horario pasaron a ser obligatorios, el boton "Crear torneo" podia
   * quedar apagado sin explicar nada -o, si se dejaba encendido, el navegador marcaba el primer campo
   * invalido y el usuario tenia que adivinar cual-. Ninguna de las dos es una respuesta: el usuario sabe
   * que quiere crear el torneo, lo que no sabe es que le falta UN dato, y cual.
   *
   * Se lee del formulario y no del estado de React a proposito: los campos de esta pantalla no son
   * controlados -los valores viven en el DOM-, asi que preguntarle al DOM es preguntarle a la unica
   * fuente que tiene la verdad.
   */
  function faltantesParaCrear(): string[] {
    const form = formRef.current;
    if (!form) return [];
    const faltan: string[] = [];
    const nombre = form.elements.namedItem("tournamentName") as HTMLInputElement | null;
    if (!nombre?.value.trim()) faltan.push("el nombre");
    const inicio = form.elements.namedItem("startsOn") as HTMLInputElement | null;
    if (!inicio?.value) faltan.push("la fecha de inicio");
    /*
     * "AL MENOS UN DIA", Y LA PREGUNTA ES `:checked` -no `:required`-.
     *
     * El error que esto arregla: al hacer obligatorios la fecha y el horario le puse `required` a cada
     * casilla de dia, y `required` en una casilla significa "ESTA tiene que estar marcada" -la regla de
     * "alcanza una del grupo" es la de los botones de radio, no la de las casillas-. Con siete casillas
     * obligatorias, el navegador exigio las siete y el torneo no se podia crear: el dueño lo reporto como
     * "no me da la opcion de que el boton cree el torneo si no marco de lunes a domingo".
     *
     * La regla correcta es la que el pidio -el usuario ELIGE que dias-, y HTML no la sabe expresar en un
     * grupo de casillas, asi que la pregunta la hace la aplicacion: hay al menos una marcada.
     */
    if (!form.querySelector('input[name="playableWeekdays"]:checked')) faltan.push("los dias");
    const desde = form.elements.namedItem("playableStartTime") as HTMLInputElement | null;
    const hasta = form.elements.namedItem("playableEndTime") as HTMLInputElement | null;
    if (!desde?.value || !hasta?.value) faltan.push("el horario");
    return faltan;
  }

  /**
   * LA UNICA PREGUNTA QUE HABILITA CREAR: ¿ESTA TODO LO QUE HACE FALTA?
   *
   * Se calcula una vez y la usan los dos botones que pueden crear -el del camino sin pago y el del camino
   * pago con comprobante-. Antes cada uno miraba cosas distintas: `formReady` venia de `checkValidity()`,
   * que ya NO ve los dias -dejaron de ser `required`-, asi que el camino pago habria dejado crear un
   * torneo sin dia. Dos puertas, una sola regla.
   */
  const faltantes = esUltimoPaso ? faltantesParaCrear() : [];
  const listoParaCrear = faltantes.length === 0;

  return (
    <form className="creator-form alta-pasos" onChange={refreshFormReady} onInput={refreshFormReady} onSubmit={submit} ref={formRef}>
      {/*
        * EL TORNEO YA EXISTE: SE MUESTRA ESO, Y LA INVITACION.
        *
        * A partir de aca el formulario no tiene nada que hacer -el torneo esta creado y activo-, y el
        * trabajo que sigue es invitar equipos. Por eso la pantalla cambia entera y no se limita a un
        * cartelito abajo del boton, que es lo que habia antes y competia con doce campos llenos.
      */}
      {torneoCreado ? (
        <TorneoCreado
          avisoDePortada={avisoDePortada}
          bonificado={!requiresPayment}
          nombre={torneoCreado.name}
          onCerrar={() => window.location.reload()}
          tournament={torneoCreado}
        />
      ) : (
        <>
          <PasosDelAlta paso={paso} pasos={PASOS_DEL_ALTA} />

          {/* PASO 1: EL NOMBRE. Es lo unico obligatorio y es lo que va en la invitacion. */}
          <div className={paso === 0 ? "alta-paso is-activo" : "alta-paso"}>
            <input
              autoComplete="off"
              maxLength={42}
              name="tournamentName"
              onChange={(event) => setNombreDelTorneo(event.currentTarget.value)}
              placeholder="Torneo de los sabados"
              required
              value={nombreDelTorneo}
            />
            <small className="alta-paso__pista">Podés cambiarlo después. Cuenta también para la invitación.</small>
          </div>

          {/* PASO 2: LA IMAGEN. Opcional: el que no tiene foto tiene que poder seguir. */}
          <div className={paso === 1 ? "alta-paso is-activo" : "alta-paso"}>
            <TournamentCoverFrameField disabled={pending || sent} />
          </div>

          {/* PASO 3: COMO SE JUEGA. El modelo define los equipos y las fechas, asi que va antes que los dos. */}
          <div className={paso === 2 ? "alta-paso is-activo" : "alta-paso"}>
            <OpcionesDeJuego
              deshabilitado={pending || sent}
              /*
                Los numeros de cada opcion salen del tamano con el que ARRANCA ese modelo -el ancla de 8
                que define `tamanoInicial`-, y no del tamano que el usuario ya eligio: en este paso todavia
                no eligio, y comparar cuatro modelos con tamaños distintos seria comparar peras con
                manzanas. Es el "con cuantos equipos viene" de cada uno, que es lo que se esta eligiendo.
              */
              equiposSugeridos={tamanoInicial}
              modelos={modelosDeTorneo}
              onElegir={(id) => {
                const modelo = getModeloPorId(id) ?? modelosDeTorneo[0];
                setSelectedModelId(id);
                setSelectedMaxTeams(tamanoInicial(modelo));
              }}
              seleccionado={selectedModelId}
            />
          </div>

          <div className={paso === 3 ? "alta-paso is-activo" : "alta-paso"}>
            <input name="tournamentFormat" readOnly type="hidden" value={tournamentFormat} />
            {/*
              * UN PROFESOR CON EL BENEFICIO VIGENTE NO ELIGE: YA ESTA BONIFICADO.
              *
              * Si tuviera el boton de pagar al lado, tendria que esquivar un precio que no le corresponde
              * para llegar a algo que ya tiene, y si se equivoca paga sin querer por lo que su beneficio le
              * promete incluido. Cuando no hay una cancha PRO de por medio no hay nada que elegir: no se
              * muestra ningun selector, solo el aviso.
              *
              * El boton de pagar aparece unicamente cuando no existe otro camino.
              */}
      {bonificadoPorProfesor && !activeVenueProVenues.length ? (
        <>
          {activeProfessorProfiles.length > 1 ? (
            <select disabled={pending || sent} name="professorProId" defaultValue={activeProfessorProfiles[0]?.id}>
              {activeProfessorProfiles.map((professor) => <option key={professor.id} value={professor.id}>{professor.name}</option>)}
            </select>
          ) : (
            <input name="professorProId" type="hidden" value={activeProfessorProfiles[0]?.id} />
          )}
          <p className="venue-pro-included-note">Tu beneficio cubre el alta de este torneo.</p>
        </>
      ) : activeVenueProVenues.length || activeProfessorProfiles.length ? (
        <>
          <div className="creator-toggle">
            <button className={commercialMode === "paid_tournament_pro" ? "is-active" : ""} disabled={pending || sent} onClick={() => setCommercialMode("paid_tournament_pro")} type="button">
              Pagar Torneo Pro
            </button>
            {activeVenueProVenues.length ? (
              <button className={commercialMode === "venue_pro_included" ? "is-active" : ""} disabled={pending || sent} onClick={() => setCommercialMode("venue_pro_included")} type="button">
                Incluido Cancha PRO
              </button>
            ) : null}
            {/*
              * El beneficio se ofrece como BONIFICADO, no como gratis: viene con vencimiento, y
              * llamarlo gratis prometeria algo perpetuo que despues no se podria empezar a cobrar sin
              * romper la confianza de los primeros profes.
              */}
            {activeProfessorProfiles.length ? (
              <button className={commercialMode === "professor_pro_included" ? "is-active" : ""} disabled={pending || sent} onClick={() => setCommercialMode("professor_pro_included")} type="button">
                Bonificado Professor PRO
              </button>
            ) : null}
          </div>
          {commercialMode === "venue_pro_included" ? (
            <select disabled={pending || sent} name="venueProId" defaultValue={activeVenueProVenues[0]?.id}>
              {activeVenueProVenues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
            </select>
          ) : null}
          {commercialMode === "professor_pro_included" ? (
            <select disabled={pending || sent} name="professorProId" defaultValue={activeProfessorProfiles[0]?.id}>
              {activeProfessorProfiles.map((professor) => <option key={professor.id} value={professor.id}>{professor.name}</option>)}
            </select>
          ) : null}
          {commercialMode === "professor_pro_included" ? (
            <p className="venue-pro-included-note">Tu beneficio cubre el alta de este torneo.</p>
          ) : null}
        </>
      ) : null}
      {/*
        ACA ESTABA EL SELECTOR DE MODELO, Y SE FUE: su lugar es el PASO 3.

        Este bloque elegia el modelo con cuatro botones de nombre y `paraQuien` -"Un colegio o un profe que
        junta a varios cursos o colegios"-, y era tambien el que el dueño miro para decir "es muy
        generica". Ahora el modelo se elige en el paso 3, con su forma dibujada y sus numeros, y el valor
        viaja en el mismo campo oculto `tournamentFormat`. Dejar los dos era pedir la misma decision dos
        veces en la misma pantalla, en dos idiomas distintos.
      */}
      <div className={leagueTeamCountSelected ? "team-count-picker league-team-count-picker" : "team-count-picker"}>
        <span>Cantidad de equipos</span>
        {leagueTeamCountSelected ? (
          <label className="league-team-count-select">
            <select
              disabled={pending || sent}
              name="maxTeams"
              onChange={(event) => setSelectedMaxTeams(Number(event.target.value))}
              value={selectedMaxTeams}
            >
              {teamCountOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} equipos - {getLeagueRoundCount(option.value)} fechas
                </option>
              ))}
            </select>
            <span>{selectedMaxTeams} equipos</span>
          </label>
        ) : (
          <>
            <input name="maxTeams" readOnly type="hidden" value={selectedMaxTeams} />
            <div className="team-count-picker__grid">
              {teamCountOptions.map((option) => (
                <button
                  className={selectedMaxTeams === option.value ? "is-active" : ""}
                  disabled={pending || sent}
                  key={option.value}
                  onClick={() => setSelectedMaxTeams(option.value)}
                  type="button"
                >
                  <b>{option.label}</b>
                  <small>equipos</small>
                </button>
              ))}
            </div>
          </>
        )}
        <small>{selectedTeamCountOption?.detail}</small>
      </div>
      <div className="team-count-picker field-mode-picker">
        <span>Formato de cancha</span>
        <input name="fieldMode" readOnly type="hidden" value={selectedFieldMode} />
        <div className="team-count-picker__grid">
          {(["5v5", "7v7", "11v11"] as FieldMode[]).map((mode) => (
            <button
              className={selectedFieldMode === mode ? "is-active" : ""}
              disabled={pending || sent}
              key={mode}
              onClick={() => setSelectedFieldMode(mode)}
              type="button"
            >
              <b>{mode.replace("v", " vs ")}</b>
              <small>{mode === "5v5" ? "cancha chica" : mode === "7v7" ? "cancha media" : "cancha grande"}</small>
            </button>
          ))}
        </div>
      </div>
      {/*
        LO QUE ES OBLIGATORIO, Y LO QUE NO.
        Pedido del dueño el 08/10/2026: "deberian ser obligatorios todos los datos: fecha de inicio,
        horario. La fecha de finalizacion no, ir corriendo. Se puede editar antes de comenzar el torneo."

        Un torneo sin dia de arranque o sin horario no se puede agendar ni programar, y de ahi para
        adelante la app no tiene con que armarlo; en cambio el final es una consecuencia -termina cuando se
        juega el ultimo partido-, y ponerlo obligatorio obliga a inventar una fecha que despues hay que
        corregir. Por eso `required` va en la fecha de inicio y en el horario, y NO en "Finaliza": ese
        campo queda, editable, para cuando el organizador ya sabe hasta cuando va.
      */}
      <div className="creator-inline">
        <label>
          <span>Empieza</span>
          <input name="startsOn" required type="date" />
        </label>
        {/*
          UNA COPA DE UN DIA NO PREGUNTA CUANDO TERMINA: TERMINA ESE DIA.
          Se sigue dibujando el campo -oculto- porque el valor tiene que viajar igual en el formulario:
          `refreshFormReady` lo mantiene igual a la fecha de inicio. Esconder el campo sin mas dejaria
          `ends_on` vacio y el torneo sin fecha de cierre.
        */}
        {unSoloDia ? (
          <>
            <input name="endsOn" type="hidden" />
            <p className="creator-inline__nota">Termina el mismo dia</p>
          </>
        ) : (
          <label>
            <span>Finaliza</span>
            <input name="endsOn" type="date" />
          </label>
        )}
      </div>
      {/*
        `requerido` NO pone `required` en las casillas -eso exigiria las siete, que fue el defecto-: le dice
        al alta que este grupo participa de la validacion. La regla "al menos un dia" la aplica
        `faltantesParaCrear`, que es la que apaga el boton y explica que falta. Y `unSoloDia` lo vuelve un
        boton de radio, porque una copa de un dia se juega un dia.
      */}
      <WeekdayPicker requerido unSoloDia={unSoloDia} />
      <div className="creator-inline">
        <label>
          <span>Desde</span>
          <input defaultValue="18:00" name="playableStartTime" required type="time" />
        </label>
        <label>
          <span>Hasta</span>
          <input defaultValue="23:00" name="playableEndTime" required type="time" />
        </label>
      </div>
      <input name="scheduleNotes" placeholder="Nota de agenda: solo sabados, lluvia, feriados, sede" />
      {requiresPayment ? (
        <>
          <section className="venue-billing-choice" aria-label="Modalidad de pago Torneo Pro">
            <header>
              <strong>Modalidad de pago</strong>
              <span>El mensual sale del panel admin. El anual bonifica 1 mes.</span>
            </header>
            <div>
              <button className={billingPeriod === "monthly" ? "is-active" : ""} disabled={pending || sent} onClick={() => setBillingPeriod("monthly")} type="button">
                <span>Mensual</span>
                <strong>{formatPaymentMoney(plan.amount)}</strong>
                <small>Renovacion cada 30 dias</small>
              </button>
              <button className={billingPeriod === "annual" ? "is-active" : ""} disabled={pending || sent} onClick={() => setBillingPeriod("annual")} type="button">
                <span>Anual</span>
                <strong>{formatPaymentMoney(annualPaymentPlan(plan).amount)}</strong>
                <small>12 meses, pagas 11. Ahorras {formatPaymentMoney(plan.amount)}</small>
              </button>
            </div>
          </section>
          <PaymentMethodChoice
            amount={selectedBillingPlan.amount}
            billingPeriod={billingPeriod}
            disabled={pending || sent}
            onChange={(method) => {
              setPaymentMethod(method);
            }}
            user={data.user}
            value={paymentMethod}
          />
          {/* La nota describe la transferencia: se dibuja solo con ese camino elegido (09/10/2026). */}
          {manualPayment ? (
            <>
              <input name="payerNote" placeholder="Alias o comentario de la transferencia" />
              <InlinePaymentAccount amount={selectedBillingPlan.amount} periodLabel={billingPeriod === "annual" ? "12 meses" : "mes"} />
              <ProofField disabled={pending || sent} onReady={setProofReady} ready={proofReady} sent={sent} />
            </>
          ) : null}
        </>
      ) : motivoDelBeneficio ? (
        /*
         * SE BONIFICA LA CREACION, NO EL TORNEO, Y EL TEXTO TIENE QUE DECIR ESO.
         *
         * Lo que pedia antes era: "Este torneo queda activo sin transferencia porque esta cuenta es la del
         * administrador de Fulbito. Los equipos no entran en este beneficio: si un equipo quiere escudo y
         * fotos, activa Equipo PRO." El dueño lo leyo y lo corrigio: "la parte que dice que el torneo esta
         * activo sin transferencia no deberia estar; a lo sumo deberia decir 'torneo bonificado' o
         * 'creacion del torneo bonificado', porque la CREACION del torneo es bonificada, no todo el torneo".
         *
         * Tenia razon y la correccion es de fondo, no de estilo. Lo que el beneficio cubre es EL ALTA -el
         * precio de organizar-, no la vida del torneo: adentro de la copa hay cosas que el beneficio no
         * toca -las identidades premium de los equipos, por ejemplo-, y prometer "el torneo" entero hace
         * que despues el organizador se sienta estafado cuando encuentre una que si se paga.
         *
         * UN RENGLON, Y HABLA DE LO QUE PASA. Nada de transferencias -que son el mecanismo interno del
         * cobro y al organizador no le dicen nada-, y nada de explicar lo que NO cubre: eso es una nota de
         * venta de Equipo PRO, y su lugar no es el alta de un torneo. Que la creacion no se cobre se dice
         * una vez, corto, y se sigue.
         */
        <p className="alta-bonificada">Creacion del torneo bonificada</p>
      ) : null}
            {/*
              * EL BOTON DE VERDAD, EN LUGAR DE LA CANCHITA CON LA PELOTA.
              *
              * El dueño lo pidio con estas palabras: "una canchita con una pelota, sacalo; necesitamos un
              * boton convencional, un boton como los que tenemos en toda la aplicacion". Ese boton era
              * `SlideSubmitButton`, que hay que DESLIZAR para confirmar: una pieza de la pantalla de pago,
              * donde deslizar tiene sentido porque detras hay una transferencia que no se puede deshacer
              * de un toque. En un alta, deslizar es un gesto que hay que aprender para algo que en el
              * resto de la aplicacion se hace tocando.
              *
              * El boton de Mercado Pago se conserva: ahi deslizar no es lo que se pide, es una marca, y
              * solo aparece cuando hay algo que pagar -que no es el caso de quien tiene el beneficio-.
              */}
            {requiresPayment && manualPayment && formReady && !proofReady && !sent ? <small>Adjunta el comprobante para crear la copa.</small> : null}
            {/*
              SE DICE QUE FALTA, EN VEZ DE DEJAR UN BOTON QUE NO RESPONDE.
              Los obligatorios son la fecha de inicio, los dias y el horario -el final no, que va corriendo
              y se edita-. Con esto, el usuario que llega al ultimo paso y no puede crear sabe exactamente
              cual de los tres datos le falta, sin adivinar ni leer un mensaje del navegador.
            */}
            {esUltimoPaso && !sent && !listoParaCrear && !message ? (
              <small className="alta-paso__pista">
                Para crear el torneo falta {faltantes.join(", ")}.
              </small>
            ) : null}
            {message ? <small>{message}</small> : null}
          </div>

          {/*
            * UN PIE SOLO PARA LOS CUATRO PASOS.
            *
            * "Atras" y adelante son el MISMO control en los cuatro pasos: en el ultimo, el boton de
            * adelante ES el que crea el torneo (`esUltimo` lo vuelve un `submit`). Tener dos pies
            * distintos -uno para navegar y otro para crear- era lo que hacia que el ultimo paso tuviera
            * dos botones compitiendo, que es de donde salia la mitad del ruido.
            *
            * CUANDO HAY ALGO QUE PAGAR, EL ULTIMO PASO CONSERVA SU BOTON DE PAGO: Mercado Pago con su
            * marca, o el comprobante. Esa pantalla no se toca -ya funciona y ya se cobra por ella-, y en
            * ese caso el pie solo ofrece "Atras".
            */}
          {esUltimoPaso && requiresPayment ? (
            <SubmitButton
              /* La misma pregunta que el otro camino, mas el comprobante. Una regla, dos botones. */
              disabled={!listoParaCrear || (manualPayment && !proofReady) || sent}
              idle={paymentMethod === "mercadopago_checkout"
                ? billingPeriod === "annual" ? "Pagar anual con Mercado Pago" : "Pagar con Mercado Pago"
                : billingPeriod === "annual" ? "Crear torneo anual" : "Crear torneo"}
              mercadoPago={paymentMethod === "mercadopago_checkout"}
              pending={pending}
              sent={sent}
            />
          ) : null}
          <PieDePasos
            deshabilitado={sent}
            esUltimo={esUltimoPaso && !requiresPayment}
            onSeguir={() => setPaso((actual) => Math.min(actual + 1, PASOS_DEL_ALTA.length - 1))}
            onVolver={paso === 0 ? undefined : () => setPaso((actual) => Math.max(actual - 1, 0))}
            pendiente={pending}
            /*
             * En el paso 1 alcanza con el nombre; en los del medio se puede pasar siempre -el modelo ya
             * viene elegido-; y en el ultimo, el boton se apaga hasta que no falte nada. Apagado Y
             * explicado: el renglon de arriba dice el nombre de cada dato que falta, y el paso 1 no se
             * puede saltear, asi que llegar aca sin nombre no es un caso posible.
             */
            puedeSeguir={paso === 0 ? nombreDelTorneo.trim().length > 1 : esUltimoPaso ? listoParaCrear : true}
            sinAdelante={esUltimoPaso && requiresPayment}
            textoFinal="Crear torneo"
          />
        </>
      )}
    </form>
  );
}

function SponsorForm({
  plan,
  data,
  existingRequest,
  onCreated
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(pendingRequestMessage(existingRequest));
  const [proofReady, setProofReady] = useState(false);
  const [sent, setSent] = useState(isRequestPending(existingRequest));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("manual");
  const submitLockedRef = useRef(false);
  const manualPayment = paymentMethod === "manual";

  useEffect(() => {
    if (!canUseMercadoPagoCheckout("monthly", data.user) && paymentMethod !== "manual") setPaymentMethod("manual");
  }, [data.user, paymentMethod]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (sent || submitLockedRef.current) return setMessage("Comprobante ya enviado. Espera la revision del admin.");
    if (!data.user) return setMessage("Entra con Google para continuar.");
    if (paymentMethod === "mercadopago_checkout" && !canUseMercadoPagoCheckout("monthly", data.user)) {
      setPaymentMethod("manual");
      return setMessage("Mercado Pago estara disponible proximamente. Por ahora adjunta el comprobante de transferencia.");
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const sponsorName = String(form.get("sponsorName") || "").trim();
    if (!sponsorName) return setMessage("Carga el nombre del sponsor.");
    submitLockedRef.current = true;
    setPending(true);
    try {
      const note = [
        `Sponsor: ${sponsorName}`,
        `Alcance: ${String(form.get("scope") || "local")}`,
        `Zona: ${String(form.get("zone") || "").trim() || "A coordinar"}`,
        `Link: ${String(form.get("targetUrl") || "").trim() || "Sin link"}`,
        `Mensaje: ${String(form.get("payerNote") || "").trim() || "Sin comentario"}`
      ].join(" / ");
      if (paymentMethod === "mercadopago_checkout") {
        const created = await createMercadoPagoCheckoutRequest({
          plan,
          targetType: "sponsor",
          targetId: null,
          title: `Sponsor local - ${sponsorName}`,
          note,
          metadata: {
            billing_period: "monthly",
            billing_model: "one_time",
            payment_method: paymentMethod,
            auto_debit_requested: false
          }
        });
        onCreated(created.request);
        rememberMercadoPagoCheckout(created.request.id);
        window.location.href = created.checkoutUrl;
        return;
      }
      const created = await createPaymentRequest({
        userId: data.user.id,
        plan,
        targetType: "sponsor",
        targetId: null,
        title: `Sponsor local - ${sponsorName}`,
        note,
        proofFile: form.get("proofFile")
      });
      onCreated(created.request, created.message);
      formElement.reset();
      setProofReady(false);
      setSent(true);
      setMessage("Sponsor enviado para aprobacion.");
    } catch (error) {
      submitLockedRef.current = false;
      setMessage(error instanceof Error ? error.message : "No se pudo enviar el sponsor.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="creator-form" onSubmit={submit}>
      <input name="sponsorName" placeholder="Nombre del sponsor" required />
      <select name="scope" defaultValue="local">
        <option value="local">Local / radio barrial</option>
        <option value="national">Nacional / tienda online</option>
      </select>
      <input name="zone" placeholder="Barrio, ciudad o zona donde quiere aparecer" />
      <input name="targetUrl" placeholder="Instagram, web o WhatsApp del comercio" />
      <input name="payerNote" placeholder="Promo, rubro o mensaje para Fulbito" />
      <PaymentMethodChoice
        amount={plan.amount}
        billingPeriod="monthly"
        disabled={pending || sent}
        onChange={setPaymentMethod}
        user={data.user}
        value={paymentMethod}
      />
      {manualPayment ? <InlinePaymentAccount amount={plan.amount} /> : null}
      {manualPayment ? <ProofField disabled={pending || sent} onReady={setProofReady} ready={proofReady} sent={sent} /> : null}
      <SubmitButton disabled={(manualPayment && !proofReady) || sent} idle={paymentMethod === "mercadopago_checkout" ? "Pagar sponsor con Mercado Pago" : "Crear sponsor"} mercadoPago={paymentMethod === "mercadopago_checkout"} pending={pending} sent={sent} />
      {manualPayment && !proofReady && !sent ? <small>El boton se habilita cuando adjuntas el comprobante.</small> : null}
      {message ? <small>{message}</small> : null}
    </form>
  );
}

function FeaturedVenueForm({
  plan,
  data,
  existingRequest,
  onCreated,
  embeddedVenueRegistration = false
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
  embeddedVenueRegistration?: boolean;
}) {
  const ownedVenues = useMemo(() => data.user ? data.venues.filter((venue) => venue.owner_id === data.user?.id) : [], [data.user, data.venues]);
  const availableOwnedVenues = useMemo(() => ownedVenues.filter((venue) => {
    return !data.entitlements.some((entitlement) => {
      if (entitlement.plan_code !== "featured_venue" || entitlement.target_type !== "venue") return false;
      if (entitlement.target_id !== venue.id) return false;
      return isEntitlementActive(entitlement);
    });
  }), [data.entitlements, ownedVenues]);
  const [mode, setMode] = useState<"existing" | "new">(embeddedVenueRegistration ? "existing" : availableOwnedVenues.length ? "existing" : "new");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(pendingRequestMessage(existingRequest));
  const [proofReady, setProofReady] = useState(false);
  const [sent, setSent] = useState(isRequestPending(existingRequest));
  const [surfaces, setSurfaces] = useState<VenueSurfaceValue[]>([venueSurfaceOptions[0].value]);
  const [selectedVenueId, setSelectedVenueId] = useState(availableOwnedVenues[0]?.id ?? "");
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">("monthly");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("manual");
  const [phoneCountryIso, setPhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const formRef = useRef<HTMLFormElement | null>(null);
  const [formReady, setFormReady] = useState(false);
  const submitLockedRef = useRef(false);
  const selectedPhoneCountry = getPhoneCountry(phoneCountryIso);
  const selectedVenue = availableOwnedVenues.find((venue) => venue.id === selectedVenueId) ?? null;
  const selectedVenueModes = selectedVenue ? venueSurfacesFromStored(selectedVenue.field_modes, selectedVenue.surface) : surfaces;
  const effectivePlan = mode === "existing" && selectedVenue && venueHadProBefore(data, selectedVenue.id) ? venueRenewalPlan(plan) : plan;
  const venueFounderPromotion = effectivePlan.code === "featured_venue" && effectivePlan.amount === 0 ? effectivePlan.promotion : null;
  /* Lo que se DICE de la promo sale de `venueFounderPromoCopy`, no de los campos crudos de la fila. */
  const venuePromo = venueFounderPromoCopy(data);
  const selectedBillingPlan = billingPeriod === "annual" && effectivePlan.amount > 0 ? annualVenuePlan(effectivePlan) : effectivePlan;
  const proofRequired = selectedBillingPlan.amount > 0;
  const manualPayment = paymentMethod === "manual";
  const annualSavings = effectivePlan.amount > 0 ? effectivePlan.amount : 0;
  const selectedVenueFormatPrices = selectedVenue?.format_prices ?? {};

  function refreshFormReady() {
    setFormReady(Boolean(formRef.current?.checkValidity()));
  }

  useEffect(() => {
    if (!availableOwnedVenues.length) {
      setSelectedVenueId("");
      setMode(embeddedVenueRegistration ? "existing" : "new");
      return;
    }
    if (embeddedVenueRegistration) setMode("existing");
    setSelectedVenueId((current) => availableOwnedVenues.some((venue) => venue.id === current) ? current : availableOwnedVenues[0].id);
  }, [availableOwnedVenues, embeddedVenueRegistration]);

  useEffect(() => {
    function focusVenue(event: Event) {
      const venueId = String((event as CustomEvent<string>).detail || "");
      if (!venueId) return;
      setMode("existing");
      setSelectedVenueId(venueId);
      setMessage("Cancha seleccionada. Adjunta el comprobante para activar Cancha Pro.");
    }

    window.addEventListener("fulbito:focus-featured-venue", focusVenue);
    return () => window.removeEventListener("fulbito:focus-featured-venue", focusVenue);
  }, []);

  useEffect(() => {
    if (effectivePlan.amount <= 0 && billingPeriod !== "monthly") setBillingPeriod("monthly");
  }, [billingPeriod, effectivePlan.amount]);

  useEffect(() => {
    if ((selectedBillingPlan.amount <= 0 || !canUseMercadoPagoCheckout(billingPeriod, data.user)) && paymentMethod !== "manual") setPaymentMethod("manual");
  }, [billingPeriod, paymentMethod, selectedBillingPlan.amount]);

  useEffect(() => {
    const timer = window.setTimeout(refreshFormReady, 0);
    return () => window.clearTimeout(timer);
  }, [availableOwnedVenues.length, billingPeriod, effectivePlan.amount, embeddedVenueRegistration, mode, paymentMethod, phoneCountryIso, selectedBillingPlan.amount, selectedVenueId, surfaces.length]);

  function toggleSurface(value: VenueSurfaceValue) {
    setSurfaces((current) => {
      if (current.includes(value)) return current.length === 1 ? current : current.filter((item) => item !== value);
      return [...current, value];
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (sent || submitLockedRef.current) return setMessage("Comprobante ya enviado. Espera la revision del admin.");
    if (!data.user) return setMessage("Entra con Google para continuar.");
    if (paymentMethod === "mercadopago_checkout" && !canUseMercadoPagoCheckout(billingPeriod, data.user)) {
      setPaymentMethod("manual");
      return setMessage("Mercado Pago estara disponible proximamente. Por ahora adjunta el comprobante de transferencia.");
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    submitLockedRef.current = true;
    setPending(true);
    try {
      if (paymentMethod === "mercadopago_checkout") {
        let venueId = String(form.get("venueId") || selectedVenueId || "");
        let venueName = availableOwnedVenues.find((venue) => venue.id === venueId)?.name ?? "";
        let fulfillmentDraft: Record<string, unknown> | null = null;
        let postApprovalVenueUpdate: Record<string, unknown> | null = null;

        if (mode === "existing") {
          if (!venueId) throw new Error("Elegi una cancha para activar Cancha Pro.");
          const venueModesForPro = selectedVenue ? venueSurfacesFromStored(selectedVenue.field_modes, selectedVenue.surface) : selectedVenueModes;
          const submittedFormatPrices = readVenueFormatPrices(form, venueModesForPro);
          const venueFormatPrices = venueModesForPro.reduce<Partial<Record<VenueSurfaceValue, number>>>((prices, surface) => {
            const submittedPrice = Number(submittedFormatPrices[surface] || 0);
            const currentPrice = Number(selectedVenue?.format_prices?.[surface] || 0);
            prices[surface] = submittedPrice > 0 ? submittedPrice : currentPrice;
            return prices;
          }, {});
          postApprovalVenueUpdate = {
            fieldModes: venueModesForPro,
            surface: venueModesForPro.join(","),
            formatPrices: venueFormatPrices,
            pricePerHour: primaryVenuePrice(venueFormatPrices, venueModesForPro),
            inscriptionFee: String(form.get("reserveFee") || "").trim() ? Number(form.get("reserveFee") || 0) : selectedVenue?.inscription_fee ?? 0,
            openHours: String(form.get("openHours") || "").trim() || selectedVenue?.open_hours || null,
            googleMapsUrl: String(form.get("googleMapsUrl") || "").trim() || null
          };
        } else {
          venueName = String(form.get("venueName") || "").trim();
          if (!venueName) throw new Error("La cancha necesita nombre.");
          const selectedModes = normalizeVenueSurfaces(form.getAll("surface"));
          const formatPrices = readVenueFormatPrices(form, selectedModes);
          const phoneCountry = getPhoneCountry(String(form.get("phoneCountryIso") || "AR"));
          const phoneNational = normalizeVenuePhoneForCountry(phoneCountry.iso, String(form.get("phoneNational") || ""));
          if (!phoneNational) throw new Error("Carga un WhatsApp de contacto para la cancha.");
          const address = String(form.get("address") || "").trim();
          if (!address) throw new Error("Carga el domicilio de la cancha.");
          const googleMapsUrl = String(form.get("googleMapsUrl") || "").trim();
          // El enlace de Google Maps NO se exige: muchisimas canchas de barrio no estan cargadas en Maps, y
// pedirlo como requisito dejaba el registro de sedes trabado. Si el dueño lo pega, se valida el formato abajo.
          if (googleMapsUrl && !/^https?:\/\/(www\.)?(google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(googleMapsUrl)) throw new Error("El enlace de Google Maps no parece valido.");
          fulfillmentDraft = {
            kind: "venue",
            name: venueName,
            neighborhood: String(form.get("neighborhood") || "").trim() || "Barrio a confirmar",
            address,
            phone: composeInternationalPhone(phoneCountry.iso, phoneNational),
            phoneCountryIso: phoneCountry.iso,
            phoneCountryCode: phoneCountry.dialCode,
            phoneNational: phoneNational || null,
            surface: selectedModes.join(","),
            fieldModes: selectedModes,
            formatPrices,
            pricePerHour: primaryVenuePrice(formatPrices, selectedModes),
            inscriptionFee: Number(form.get("reserveFee") || 0),
            openHours: String(form.get("openHours") || "").trim() || null,
            googleMapsUrl: googleMapsUrl || null
          };
          venueId = "";
        }

        if (!venueName) throw new Error("Elegi o carga la cancha para activar Cancha Pro.");
        const billingNote = billingPeriod === "annual"
          ? `Pago anual: 12 meses de Cancha Pro pagando 11 (${formatPaymentMoney(selectedBillingPlan.amount)})`
          : `Pago mensual: ${formatPaymentMoney(selectedBillingPlan.amount)}`;
        const note = [String(form.get("payerNote") || "").trim() || `Cancha: ${venueName}`, billingNote].filter(Boolean).join(" / ");
        const metadata = {
          billing_period: billingPeriod,
          billing_model: "one_time",
          coverage_months: billingPeriod === "annual" ? 12 : 0,
          paid_months: billingPeriod === "annual" ? 11 : 1,
          monthly_amount: effectivePlan.amount,
          annual_savings: billingPeriod === "annual" ? annualSavings : 0,
          promotion_id: venueFounderPromotion?.id ?? null,
          promotion_badge: venueFounderPromotion?.badge ?? null,
          payment_method: paymentMethod,
          auto_debit_requested: false,
          mercadopago_fulfillment_draft: fulfillmentDraft,
          mercadopago_post_approval_venue_update: postApprovalVenueUpdate
        };
        const created = await createMercadoPagoCheckoutRequest({
          plan: selectedBillingPlan,
          targetType: "venue",
          targetId: venueId || null,
          title: `Cancha destacada${billingPeriod === "annual" ? " anual" : ""} - ${venueName}`,
          note,
          metadata
        });
        onCreated(created.request);
        rememberMercadoPagoCheckout(created.request.id);
        window.location.href = created.checkoutUrl;
        return;
      }

      const supabase = createSupabaseBrowserClient();
      let venueId = String(form.get("venueId") || selectedVenueId || "");
      let venueName = availableOwnedVenues.find((venue) => venue.id === venueId)?.name ?? "";

      if (mode === "existing" && !venueId) throw new Error("Elegi una cancha para activar Cancha Pro.");

      if (mode === "new" || !venueId) {
        venueName = String(form.get("venueName") || "").trim();
        if (!venueName) throw new Error("La cancha necesita nombre.");
        const selectedModes = normalizeVenueSurfaces(form.getAll("surface"));
        const formatPrices = readVenueFormatPrices(form, selectedModes);
        const phoneCountry = getPhoneCountry(String(form.get("phoneCountryIso") || "AR"));
        const phoneNational = normalizeVenuePhoneForCountry(phoneCountry.iso, String(form.get("phoneNational") || ""));
        if (!phoneNational) throw new Error("Carga un WhatsApp de contacto para la cancha.");
        const address = String(form.get("address") || "").trim();
        if (!address) throw new Error("Carga el domicilio de la cancha.");
        const { data: venue, error } = await supabase
          .from("venues")
          .insert({
            owner_id: data.user.id,
            name: venueName,
            slug: `${slugify(venueName)}-${Date.now().toString(36)}`,
            neighborhood: String(form.get("neighborhood") || "").trim() || "Barrio a confirmar",
            address,
            phone: composeInternationalPhone(phoneCountry.iso, phoneNational),
            phone_country_iso: phoneCountry.iso,
            phone_country_code: phoneCountry.dialCode,
            phone_national: phoneNational || null,
            surface: selectedModes.join(","),
            field_modes: selectedModes,
            format_prices: formatPrices,
            price_per_hour: primaryVenuePrice(formatPrices, selectedModes),
            inscription_fee: Number(form.get("reserveFee") || 0),
            status: "pending_pro"
          })
          .select("id,name")
          .single();
        if (error) throw error;
        venueId = venue.id;
        venueName = venue.name;
      }

      const venueModesForPro = mode === "existing" && selectedVenue
        ? venueSurfacesFromStored(selectedVenue.field_modes, selectedVenue.surface)
        : normalizeVenueSurfaces(form.getAll("surface"));
      const submittedFormatPrices = readVenueFormatPrices(form, venueModesForPro);
      const venueFormatPrices = venueModesForPro.reduce<Partial<Record<VenueSurfaceValue, number>>>((prices, surface) => {
        const submittedPrice = Number(submittedFormatPrices[surface] || 0);
        const currentPrice = Number(selectedVenue?.format_prices?.[surface] || 0);
        prices[surface] = submittedPrice > 0 ? submittedPrice : currentPrice;
        return prices;
      }, {});
      const mediaSet = await uploadVenueMediaSet(data.user.id, venueId, form.get("coverFile"), readImageFrameOptions(form, "coverFile", { shape: "rounded" }));
      const reserveFeeValue = String(form.get("reserveFee") || "").trim();
      const openHoursValue = String(form.get("openHours") || "").trim();
      const updatePayload: Record<string, unknown> = {
        field_modes: venueModesForPro,
        format_prices: venueFormatPrices,
        price_per_hour: primaryVenuePrice(venueFormatPrices, venueModesForPro),
        inscription_fee: reserveFeeValue ? Number(reserveFeeValue) : selectedVenue?.inscription_fee ?? 0,
        open_hours: openHoursValue || selectedVenue?.open_hours || null
      };
      if (mediaSet?.heroUrl) updatePayload.cover_url = mediaSet.heroUrl;
      if (mediaSet?.logoUrl) updatePayload.logo_url = mediaSet.logoUrl;
      if (mediaSet?.markerUrl) updatePayload.marker_url = mediaSet.markerUrl;
      if (mediaSet?.cardUrl) updatePayload.card_url = mediaSet.cardUrl;
      if (mediaSet?.heroUrl) updatePayload.hero_url = mediaSet.heroUrl;
      if (mediaSet) updatePayload.media_frame = mediaSet.frame;
      const { error: venueUpdateError } = await supabase
        .from("venues")
        .update(updatePayload)
        .eq("id", venueId)
        .eq("owner_id", data.user.id);
      if (venueUpdateError) throw venueUpdateError;

      const googleMapsUrl = String(form.get("googleMapsUrl") || "").trim();
      // El enlace de Google Maps NO se exige: muchisimas canchas de barrio no estan cargadas en Maps, y
// pedirlo como requisito dejaba el registro de sedes trabado. Si el dueño lo pega, se valida el formato abajo.
      if (googleMapsUrl && !/^https?:\/\/(www\.)?(google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(googleMapsUrl)) throw new Error("El enlace de Google Maps no parece valido.");
      if (googleMapsUrl) {
        const { error: mapsError } = await supabase
          .from("venues")
          .update({ google_maps_url: googleMapsUrl, verification_note: "Enlace Google Maps enviado para validacion Cancha Pro." })
          .eq("id", venueId)
          .eq("owner_id", data.user.id);
        if (mapsError) throw mapsError;
      }

      const billingNote = billingPeriod === "annual" && selectedBillingPlan.amount > 0
        ? `Pago anual: 12 meses de Cancha Pro pagando 11 (${formatPaymentMoney(selectedBillingPlan.amount)})`
        : selectedBillingPlan.amount > 0
          ? `Pago mensual: ${formatPaymentMoney(selectedBillingPlan.amount)}`
          : "";
      /* La nota que lee el admin sale del mismo texto que la pantalla: una sola version del beneficio. */
      const promoNote = venueFounderPromotion ? `${venuePromo.badge}. ${venuePromo.renewal}` : "";
      const note = [String(form.get("payerNote") || "").trim() || `Cancha: ${venueName}`, googleMapsUrl ? `Google Maps: ${googleMapsUrl}` : "", billingNote, promoNote].filter(Boolean).join(" / ");
      const metadata = {
        billing_period: selectedBillingPlan.amount > 0 ? billingPeriod : "founder_free",
        coverage_months: billingPeriod === "annual" && selectedBillingPlan.amount > 0 ? 12 : 0,
        paid_months: billingPeriod === "annual" && selectedBillingPlan.amount > 0 ? 11 : selectedBillingPlan.amount > 0 ? 1 : 0,
        monthly_amount: effectivePlan.amount,
        annual_savings: billingPeriod === "annual" && selectedBillingPlan.amount > 0 ? annualSavings : 0,
        promotion_id: venueFounderPromotion?.id ?? null,
        promotion_badge: venueFounderPromotion?.badge ?? null,
        free_months: venueFounderPromotion?.freeMonths ?? 0,
        renewal_discount_percent: venueFounderPromotion?.renewalDiscountPercent ?? null,
        renewal_discount_ends_at: venueFounderPromotion?.renewalDiscountEndsAt ?? null,
        google_maps_url: googleMapsUrl || null,
        requires_google_maps: venueFounderPromotion?.requiresGoogleMaps ?? false,
        founder_venue_promo: Boolean(venueFounderPromotion),
        payment_method: paymentMethod
      };
      const created = await createPaymentRequest({
        userId: data.user.id,
        plan: selectedBillingPlan,
        targetType: "venue",
        targetId: venueId,
        title: `Cancha destacada${billingPeriod === "annual" && selectedBillingPlan.amount > 0 ? " anual" : ""} - ${venueName}`,
        note,
        proofFile: form.get("proofFile"),
        metadata
      });
      onCreated(created.request, created.message);
      formElement.reset();
      setProofReady(false);
      setSent(true);
      setMessage(selectedBillingPlan.amount === 0 ? "Cancha enviada para validar bonificacion fundacional." : "Cancha enviada para destacar. Fulbito valida el comprobante.");
    } catch (error) {
      submitLockedRef.current = false;
      setMessage(error instanceof Error ? error.message : "No se pudo enviar la cancha.");
    } finally {
      setPending(false);
    }
  }

  if (embeddedVenueRegistration && !availableOwnedVenues.length) {
    return (
      <div className="venue-pro-waiting">
        <MapPinned size={18} />
        <div>
          <strong>Primero guarda la sede</strong>
          <span>Completa ubicacion, nombre, domicilio y WhatsApp. Al deslizar, aparece aca el comprobante para activar Cancha PRO.</span>
        </div>
      </div>
    );
  }

  return (
    <form className="creator-form" onChange={refreshFormReady} onInput={refreshFormReady} onSubmit={submit} ref={formRef}>
      {availableOwnedVenues.length && !embeddedVenueRegistration ? (
        <div className="creator-toggle">
          <button className={mode === "existing" ? "is-active" : ""} onClick={() => setMode("existing")} type="button">Elegir cancha</button>
          <button className={mode === "new" ? "is-active" : ""} onClick={() => setMode("new")} type="button">Crear cancha</button>
        </div>
      ) : null}
      {mode === "existing" && availableOwnedVenues.length ? (
        <>
          <select name="venueId" value={selectedVenueId} onChange={(event) => setSelectedVenueId(event.target.value)}>
            {availableOwnedVenues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
          </select>
          {selectedVenue ? (
            <section className="venue-pro-panel">
              <div className="venue-pro-panel__header">
                <div>
                  <span>Cancha seleccionada</span>
                  <strong>{selectedVenue.name}</strong>
                  <small>{selectedVenue.address || selectedVenue.neighborhood} / {venueSurfaceSummary(selectedVenue.field_modes, selectedVenue.surface)}</small>
                </div>
                {selectedVenue.logo_url || selectedVenue.marker_url || selectedVenue.cover_url ? <img alt="" src={selectedVenue.logo_url || selectedVenue.marker_url || selectedVenue.cover_url || ""} /> : <MapPinned size={28} />}
              </div>
              <VenueCoverFrameField currentUrl={selectedVenue.logo_url || selectedVenue.hero_url || selectedVenue.cover_url} />
              <section className="venue-format-price-list">
                <span>Precio por formato</span>
                {selectedVenueModes.map((surface) => {
                  const option = venueSurfaceOptions.find((item) => item.value === surface);
                  return (
                    <label key={surface}>
                      <small>{option?.label ?? surface}</small>
                      <input defaultValue={selectedVenueFormatPrices?.[surface] ? String(selectedVenueFormatPrices[surface]) : ""} inputMode="numeric" name={`price_${surface}`} placeholder={`Precio ${option?.label ?? surface}`} />
                    </label>
                  );
                })}
              </section>
              <input defaultValue={selectedVenue.google_maps_url ?? ""} name="googleMapsUrl" placeholder="Link de Google Maps de la cancha" required={Boolean(venueFounderPromotion?.requiresGoogleMaps)} />
              <div className="creator-inline">
                <input defaultValue={selectedVenue.inscription_fee ? String(selectedVenue.inscription_fee) : ""} inputMode="numeric" name="reserveFee" placeholder="Sena para reservar (opcional)" />
                <input defaultValue={selectedVenue.open_hours || ""} name="openHours" placeholder="Horarios visibles, ej. Lun a Dom 17 a 01" />
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <>
          <input name="venueName" placeholder="Nombre de la cancha" required />
          <input name="neighborhood" placeholder="Barrio" />
          <input name="address" placeholder="Domicilio de la cancha" required />
          <div className="venue-phone-input">
            <FlagCountrySelect name="phoneCountryIso" value={phoneCountryIso} onChange={setPhoneCountryIso} />
            <input name="phoneNational" inputMode="tel" placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`} required />
            <small>Fulbito guarda {selectedPhoneCountry.dialCode} automaticamente.</small>
          </div>
          <section className="venue-surface-panel venue-surface-panel--compact" aria-label="Formato de cancha">
            {surfaces.map((surface) => <input key={surface} name="surface" type="hidden" value={surface} />)}
            <span>Formato de cancha</span>
            <div className="venue-surface-options">
              {venueSurfaceOptions.map((option) => (
                <button
                  aria-pressed={surfaces.includes(option.value)}
                  className={surfaces.includes(option.value) ? "is-active" : ""}
                  key={option.value}
                  onClick={() => toggleSurface(option.value)}
                  type="button"
                >
                  <strong>{option.label}</strong>
                  <small>{option.detail}</small>
                </button>
              ))}
            </div>
          </section>
          <section className="venue-format-price-list">
            <span>Precio por formato</span>
            {surfaces.map((surface) => {
              const option = venueSurfaceOptions.find((item) => item.value === surface);
              return (
                <label key={surface}>
                  <small>{option?.label ?? surface}</small>
                  <input inputMode="numeric" name={`price_${surface}`} placeholder={`Precio ${option?.label ?? surface}`} />
                </label>
              );
            })}
          </section>
          <input name="googleMapsUrl" placeholder="Link de Google Maps de la cancha" required={Boolean(venueFounderPromotion?.requiresGoogleMaps)} />
          <input name="openHours" placeholder="Horarios visibles, ej. Lun a Dom 17 a 01" />
          <VenueCoverFrameField />
          <input name="reserveFee" inputMode="numeric" placeholder="Sena para reservar (opcional)" />
        </>
      )}
      <input name="payerNote" placeholder="Nota: horarios, telefono o zona" />
      {/* LA PROMO SE DICE UNA VEZ Y SIN CUPO (26/10/2026). Ver `lib/venue-promotions.ts`: el cupo
          ("las primeras 1000 canchas") y el vencimiento son urgencia de una oferta, y esto es un alta. */}
      {venueFounderPromotion ? <section className="venue-founder-promo"><strong>{venuePromo.badge}</strong><span>{venuePromo.detail}</span><small>{venuePromo.renewal}</small></section> : null}
      {effectivePlan.amount > 0 ? (
        <section className="venue-billing-choice" aria-label="Modalidad de pago Cancha Pro">
          <header>
            <strong>Modalidad de pago</strong>
            <span>El precio mensual sale del panel admin. El anual bonifica 1 mes.</span>
          </header>
          <div>
            <button className={billingPeriod === "monthly" ? "is-active" : ""} onClick={() => setBillingPeriod("monthly")} type="button">
              <span>Mensual</span>
              <strong>{formatPaymentMoney(effectivePlan.amount)}</strong>
              <small>Renovacion cada 30 dias</small>
            </button>
            <button className={billingPeriod === "annual" ? "is-active" : ""} onClick={() => setBillingPeriod("annual")} type="button">
              <span>Anual</span>
              <strong>{formatPaymentMoney(annualVenuePlan(effectivePlan).amount)}</strong>
              <small>12 meses, pagas 11. Ahorras {formatPaymentMoney(annualSavings)}</small>
            </button>
          </div>
          {effectivePlan.promotion?.renewalDiscountPercent ? <small>Incluye la promo vigente de {effectivePlan.promotion.renewalDiscountPercent}% OFF hasta {effectivePlan.promotion.renewalDiscountEndsAt ? formatPromoDate(effectivePlan.promotion.renewalDiscountEndsAt) : "2027"}.</small> : null}
        </section>
      ) : (
        <section className="venue-billing-choice venue-billing-choice--free">
          <strong>Alta bonificada</strong>
          <span>No se pide transferencia inicial. Al renovar, vas a poder elegir mensual o anual con 1 mes gratis.</span>
        </section>
      )}
      <PaymentMethodChoice
        amount={selectedBillingPlan.amount}
        billingPeriod={billingPeriod}
        disabled={pending || sent}
        onChange={(method) => {
          setPaymentMethod(method);
        }}
        user={data.user}
        value={paymentMethod}
      />
      {manualPayment ? <InlinePaymentAccount amount={selectedBillingPlan.amount} periodLabel={billingPeriod === "annual" && selectedBillingPlan.amount > 0 ? "12 meses" : "mes"} /> : null}
      {proofRequired && manualPayment ? <ProofField disabled={pending || sent} onReady={setProofReady} ready={proofReady} sent={sent} /> : null}
      <SubmitButton disabled={!formReady || (proofRequired && manualPayment && !proofReady) || sent} idle={selectedBillingPlan.amount === 0 ? "Solicitar bonificacion Cancha Pro" : paymentMethod === "mercadopago_checkout" ? billingPeriod === "annual" ? "Pagar anual con Mercado Pago" : "Pagar con Mercado Pago" : billingPeriod === "annual" ? "Enviar Cancha Pro anual" : "Crear cancha destacada"} mercadoPago={selectedBillingPlan.amount > 0 && paymentMethod === "mercadopago_checkout"} pending={pending} sent={sent} />
      {!formReady && !sent ? <small>Completa nombre, domicilio, WhatsApp y Google Maps si la promo lo pide.</small> : null}
      {formReady && proofRequired && manualPayment && !proofReady && !sent ? <small>El boton se habilita cuando adjuntas el comprobante.</small> : null}
      {message ? <small>{message}</small> : null}
    </form>
  );
}

/**
 * Lo que el plan de profesor deja elegir, con su detalle.
 *
 * LA PALABRA SALE DE `lib/professors.ts` Y NO DE ACA. Estaba escrita de nuevo en este archivo, y
 * ya se habia desincronizado una vez: la disciplina de chicos se llama "Infantil" en el directorio
 * y aca seguia diciendo "Escuelita". Con `disciplineLabel` los seis nombres viven en un solo
 * lugar; lo unico propio de este archivo es el detalle, que es texto de venta.
 */
const professorDisciplineOptions = [
  { value: "futbol", label: disciplineLabel("futbol"), detail: "Entrenamiento y partidos" },
  { value: "futsal", label: disciplineLabel("futsal"), detail: "Cancha cubierta" },
  { value: "arqueros", label: disciplineLabel("arqueros"), detail: "Trabajo especifico de arco" },
  { value: "preparacion-fisica", label: disciplineLabel("preparacion-fisica"), detail: "Rutinas y movilidad" },
  { value: "femenino", label: disciplineLabel("femenino"), detail: "Planteles y futbol de chicas" },
  { value: "infantil", label: disciplineLabel("infantil"), detail: "Ninas y ninos" }
];

function ProfessorProForm({
  plan,
  data,
  existingRequest,
  onCreated
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [ownProfessors, setOwnProfessors] = useState<Array<{ id: string; name: string; neighborhood: string }>>([]);
  const [selectedProfessorId, setSelectedProfessorId] = useState("");
  const [disciplines, setDisciplines] = useState<string[]>(["futbol"]);
  const [phoneCountryIso, setPhoneCountryIso] = useState<SouthAmericanPhoneCountryIso>(southAmericanPhoneCountries[0].iso);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">("monthly");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("mercadopago_checkout");
  const [formReady, setFormReady] = useState(false);
  const [proofReady, setProofReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState("");
  const formRef = useRef<HTMLFormElement | null>(null);

  // Los profesores propios se leen del cliente para que el consolador de pagos no
  // dependa de que ArenaData ya los traiga.
  useEffect(() => {
    if (!data.user) return;
    let active = true;
    supabase
      .from("professors")
      .select("id,name,neighborhood")
      .eq("owner_id", data.user.id)
      .order("created_at", { ascending: false })
      .then(({ data: rows, error }) => {
        if (!active || error || !rows) return;
        setOwnProfessors(rows as Array<{ id: string; name: string; neighborhood: string }>);
      });
    return () => {
      active = false;
    };
  }, [data.user, supabase]);

  useEffect(() => {
    if (!ownProfessors.length) setMode("new");
  }, [ownProfessors.length]);

  const selectedBillingPlan = useMemo(() => billingPeriod === "annual" ? annualPaymentPlan(plan) : plan, [billingPeriod, plan]);
  const annualSavings = useMemo(() => annualPaymentPlan(plan).amount - plan.amount, [plan]);
  const selectedProfessor = useMemo(
    () => ownProfessors.find((professor) => professor.id === selectedProfessorId) ?? null,
    [ownProfessors, selectedProfessorId]
  );
  const selectedPhoneCountry = getPhoneCountry(phoneCountryIso);
  const manualPayment = paymentMethod === "manual";
  const alreadySent = sent || isRequestPending(existingRequest);
  const proofRequired = selectedBillingPlan.amount > 0 && manualPayment;

  function toggleDiscipline(value: string) {
    setDisciplines((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
  }

  function refreshFormReady() {
    const form = formRef.current;
    if (!form) return;
    const formData = new FormData(form);
    if (mode === "existing") {
      setFormReady(Boolean(selectedProfessorId));
      return;
    }
    const name = String(formData.get("name") || "").trim();
    const neighborhood = String(formData.get("neighborhood") || "").trim();
    const phoneNational = String(formData.get("phoneNational") || "").trim();
    setFormReady(Boolean(name && neighborhood && phoneNational && disciplines.length));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!data.user) {
      setMessage("Entra con tu cuenta para activar Professor Pro.");
      return;
    }
    if (alreadySent) {
      setMessage("Ya tenes un envio para este plan. Espera la revision de Fulbito.");
      return;
    }
    const form = event.currentTarget;
    formRef.current = form;
    const formData = new FormData(form);
    const isExisting = mode === "existing";
    const name = String(formData.get("name") || "").trim();
    const neighborhood = String(formData.get("neighborhood") || "").trim();
    const phoneNational = String(formData.get("phoneNational") || "").trim();
    if (!isExisting && (!name || !neighborhood || !phoneNational)) {
      setMessage("Completa nombre, barrio y WhatsApp del profesor.");
      return;
    }
    if (!isExisting && !disciplines.length) {
      setMessage("Elegi al menos una disciplina.");
      return;
    }

    setPending(true);
    try {
      const professorName = isExisting ? selectedProfessor?.name ?? "profesor" : name;
      const title = `Professor Pro mensual - ${professorName}`;
      const note = String(formData.get("payerNote") || "").trim() || `Profesor: ${professorName}`;
      const metadata: Record<string, unknown> = {
        billing_period: billingPeriod,
        coverage_months: billingPeriod === "annual" ? 12 : 0,
        paid_months: billingPeriod === "annual" ? 11 : 1,
        monthly_amount: plan.amount,
        annual_savings: billingPeriod === "annual" ? annualSavings : 0,
        payment_method: paymentMethod
      };
      if (!isExisting) {
        metadata.mercadopago_fulfillment_draft = {
          kind: "professor",
          name,
          neighborhood,
          disciplines,
          bio: String(formData.get("bio") || "").trim() || null,
          phone: `${selectedPhoneCountry.dialCode} ${phoneNational}`.trim(),
          phoneCountryIso,
          phoneCountryCode: selectedPhoneCountry.dialCode,
          phoneNational,
          instagramUrl: String(formData.get("instagramUrl") || "").trim() || null
        };
      }
      const targetId = isExisting ? selectedProfessorId : null;

      if (selectedBillingPlan.amount > 0 && paymentMethod === "mercadopago_checkout") {
        const { checkoutUrl } = await createMercadoPagoCheckoutRequest({
          plan: selectedBillingPlan,
          targetType: "professor",
          targetId,
          title,
          note,
          metadata
        });
        window.location.href = checkoutUrl;
        return;
      }

      const created = await createPaymentRequest({
        userId: data.user.id,
        plan: selectedBillingPlan,
        targetType: "professor",
        targetId,
        title,
        note,
        proofFile: formData.get("proofFile"),
        metadata
      });
      setSent(true);
      onCreated(created.request, created.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo enviar la solicitud de Professor Pro.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="creator-form" onChange={refreshFormReady} onInput={refreshFormReady} onSubmit={submit} ref={formRef}>
      {ownProfessors.length ? (
        <div className="creator-toggle">
          <button className={mode === "new" ? "is-active" : ""} onClick={() => setMode("new")} type="button">Anotar profesor</button>
          <button className={mode === "existing" ? "is-active" : ""} onClick={() => setMode("existing")} type="button">Elegir profesor</button>
        </div>
      ) : null}
      {mode === "existing" && ownProfessors.length ? (
        <select name="professorId" value={selectedProfessorId} onChange={(event) => setSelectedProfessorId(event.target.value)}>
          <option value="">Elegi un profesor</option>
          {ownProfessors.map((professor) => (
            <option key={professor.id} value={professor.id}>{professor.name}</option>
          ))}
        </select>
      ) : (
        <>
          <input name="name" placeholder="Nombre y apellido del profesor" required />
          <input name="neighborhood" placeholder="Barrio donde das las clases" required />
          <div className="venue-phone-input">
            <FlagCountrySelect name="phoneCountryIso" value={phoneCountryIso} onChange={setPhoneCountryIso} />
            <input name="phoneNational" inputMode="tel" placeholder={`WhatsApp ${selectedPhoneCountry.placeholder}`} required />
            <small>Fulbito guarda {selectedPhoneCountry.dialCode} automaticamente.</small>
          </div>
          <section className="venue-surface-panel venue-surface-panel--compact" aria-label="Disciplinas del profesor">
            {disciplines.map((discipline) => <input key={discipline} name="discipline" type="hidden" value={discipline} />)}
            <span>Disciplinas que ensenas</span>
            <div className="venue-surface-options">
              {professorDisciplineOptions.map((option) => (
                <button
                  aria-pressed={disciplines.includes(option.value)}
                  className={disciplines.includes(option.value) ? "is-active" : ""}
                  key={option.value}
                  onClick={() => toggleDiscipline(option.value)}
                  type="button"
                >
                  <strong>{option.label}</strong>
                  <small>{option.detail}</small>
                </button>
              ))}
            </div>
          </section>
          <input name="instagramUrl" placeholder="Instagram del profesor (opcional)" />
          <input name="bio" placeholder="Que ensenas, para quien y donde (opcional)" />
        </>
      )}
      <section className="venue-billing-choice" aria-label="Modalidad de pago Professor Pro">
        <header>
          <strong>Modalidad de pago</strong>
          <span>El precio mensual sale del panel admin. El anual bonifica 1 mes.</span>
        </header>
        <div>
          <button className={billingPeriod === "monthly" ? "is-active" : ""} onClick={() => setBillingPeriod("monthly")} type="button">
            <span>Mensual</span>
            <strong>{formatPaymentMoney(plan.amount)}</strong>
            <small>Renovacion cada 30 dias</small>
          </button>
          <button className={billingPeriod === "annual" ? "is-active" : ""} onClick={() => setBillingPeriod("annual")} type="button">
            <span>Anual</span>
            <strong>{formatPaymentMoney(annualPaymentPlan(plan).amount)}</strong>
            <small>12 meses, pagas 11. Ahorras {formatPaymentMoney(annualSavings)}</small>
          </button>
        </div>
      </section>
      <input name="payerNote" placeholder="Nota: disciplinas, zona o clases" />
      <p className="venue-pro-included-note">Con Professor Pro activo, este profesor crea torneos sin pagar, igual que una cancha PRO.</p>
      <PaymentMethodChoice
        amount={selectedBillingPlan.amount}
        billingPeriod={billingPeriod}
        disabled={pending || alreadySent}
        onChange={(method) => setPaymentMethod(method)}
        user={data.user}
        value={paymentMethod}
      />
      {manualPayment ? <InlinePaymentAccount amount={selectedBillingPlan.amount} periodLabel={billingPeriod === "annual" && selectedBillingPlan.amount > 0 ? "12 meses" : "mes"} /> : null}
      {proofRequired ? <ProofField disabled={pending || alreadySent} onReady={setProofReady} ready={proofReady} sent={alreadySent} /> : null}
      <SubmitButton
        disabled={!formReady || (proofRequired && !proofReady) || alreadySent}
        disabledLabel={!formReady ? "Completa los datos" : "Adjunta comprobante"}
        idle={paymentMethod === "mercadopago_checkout"
          ? billingPeriod === "annual" ? "Pagar anual con Mercado Pago" : "Pagar con Mercado Pago"
          : billingPeriod === "annual" ? "Enviar Professor Pro anual" : "Activar Professor Pro"}
        mercadoPago={selectedBillingPlan.amount > 0 && paymentMethod === "mercadopago_checkout"}
        pending={pending}
        sent={alreadySent}
      />
      {!formReady && !alreadySent ? <small>Completa nombre, barrio, WhatsApp y al menos una disciplina.</small> : null}
      {formReady && proofRequired && !proofReady && !alreadySent ? <small>El boton se habilita cuando adjuntas el comprobante.</small> : null}
      {message ? <small>{message}</small> : null}
    </form>
  );
}

function PaymentPlanFormRouter({
  data,
  embeddedVenueRegistration,
  existingRequest,
  onCreated,
  plan,
  presetTeamName = "",
  equipoFijo = null,
  metodoFijo = null
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
  embeddedVenueRegistration?: boolean;
  presetTeamName?: string;
  /** El equipo ya elegido en el wizard de aceptacion: el cobro no vuelve a preguntarlo. */
  equipoFijo?: { id: string; nombre: string } | null;
  /** El metodo ya elegido en el wizard ("Mercado Pago" o "Transferencia"): ver `TeamProForm`. */
  metodoFijo?: "mercadopago" | "transferencia" | null;
}) {
  if (plan.code === "team_pro") return <TeamProForm data={data} equipoFijo={equipoFijo} existingRequest={existingRequest} metodoFijo={metodoFijo} onCreated={onCreated} plan={plan} presetTeamName={presetTeamName} />;
  if (plan.code === "tournament_pro") return <TournamentProForm data={data} existingRequest={existingRequest} onCreated={onCreated} plan={plan} />;
  if (plan.code === "sponsor") return <SponsorForm data={data} existingRequest={existingRequest} onCreated={onCreated} plan={plan} />;
  if (plan.code === "featured_venue") return <FeaturedVenueForm data={data} embeddedVenueRegistration={embeddedVenueRegistration} existingRequest={existingRequest} onCreated={onCreated} plan={plan} />;
  if (plan.code === "professor_pro") return <ProfessorProForm data={data} existingRequest={existingRequest} onCreated={onCreated} plan={plan} />;
  return null;
}

export function CreatorPaymentCard({
  plan,
  data,
  existingRequest,
  onCreated,
  onCancelled,
  embeddedVenueRegistration = false,
  bonified = false,
  openByDefault = false,
  soloElAlta = false
}: {
  plan: PaymentPlan;
  data: ArenaData;
  existingRequest?: PaymentRequest;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
  onCancelled: (request: PaymentRequest) => void;
  embeddedVenueRegistration?: boolean;
  bonified?: boolean;
  /** El alta paso a paso: se dibuja el formulario sin la tarjeta del plan. Ver el comentario del final. */
  soloElAlta?: boolean;
  /**
   * La tarjeta nace con el formulario a la vista.
   *
   * Existe por un motivo concreto: al tocar "Crear nuevo torneo" el usuario ya pidio crear, y la
   * tarjeta le mostraba un resumen -"Bonificado / incluido en tu beneficio"- que habia que tocar para
   * que apareciera el formulario de adentro. Este prop es lo que elimina ese paso de mas.
   *
   * Es un valor INICIAL, no un candado: una vez abierta, `onToggle` la puede cerrar y no vuelve a
   * abrirse sola, porque el efecto solo responde a un cambio del prop.
   */
  openByDefault?: boolean;
}) {
  const [open, setOpen] = useState(embeddedVenueRegistration && plan.code === "featured_venue" || openByDefault);
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (openByDefault) setOpen(true);
  }, [openByDefault]);

  /* El nombre ya escrito en el alta, que viaja en el evento para no pedirlo dos veces. */
  const [presetTeamName, setPresetTeamName] = useState("");
  /*
   * EL EQUIPO QUE VIAJA EN EL PEDIDO DE PAGO (08/10/2026).
   *
   * El wizard de aceptacion abre este cobro DESPUES de que el usuario eligio con que equipo juega, y lo
   * avisa en el mismo evento que ya usaba para el nombre (`fulbito:open-payment-plan`). Con el id el
   * formulario de Equipo Pro se queda solo con el cobro: no hay campos del equipo en la pantalla de pago,
   * que es lo que pidio el dueno ("los campos van en su propio paso").
   */
  const [equipoFijo, setEquipoFijo] = useState<{ id: string; nombre: string } | null>(null);
  /*
   * EL METODO QUE ELIGIO EL WIZARD (09/10/2026). Con los dos botones ("Mercado Pago" / "Transferencia")
   * ya no hay pantalla intermedia: el metodo viaja en el MISMO evento `fulbito:open-payment-plan` que el
   * equipo, y el formulario de Equipo Pro lo usa para ir derecho a ese camino (ver `TeamProForm`).
   */
  const [metodoFijo, setMetodoFijo] = useState<"mercadopago" | "transferencia" | null>(null);

  useEffect(() => {
    if (embeddedVenueRegistration && plan.code === "featured_venue") setOpen(true);
  }, [embeddedVenueRegistration, plan.code]);

  useEffect(() => {
    function openRequested(event: Event) {
      const detail = (event as CustomEvent<
        | PaymentPlan["code"]
        | { planCode?: PaymentPlan["code"]; targetId?: string; teamName?: string; metodo?: "mercadopago" | "transferencia" }
      >).detail;
      const requestedPlan = typeof detail === "string" ? detail : detail?.planCode;
      const targetId = typeof detail === "string" ? "" : detail?.targetId ?? "";
      const teamName = typeof detail === "string" ? "" : detail?.teamName ?? "";
      /* El metodo que eligio el wizard: "mercadopago" o "transferencia". Sin el, el flujo viejo (selector). */
      const metodo = typeof detail === "string" ? undefined : detail?.metodo;
      if (requestedPlan !== plan.code) return;
      if (teamName) setPresetTeamName(teamName);
      /* Equipo Pro con equipo ya elegido: el id viaja en el mismo pedido y el cobro no pregunta nada mas. */
      /*
       * CON EL ID, NO SOLO CON EL NOMBRE (08/10/2026).
       *
       * El equipo fijo solo sirve si viaja su `id`: ese id es el `target_id` del derecho de Equipo Pro
       * (`account_entitlements`), y sin el la solicitud de pago queda atada a `null` -el equipo nunca se
       * vuelve Pro y la anotacion se cae-. Por eso la condicion exige `targetId`: si el aviso llega sin id
       * (un camino viejo), esta pantalla NO se queda con un equipo a medias: vuelve a preguntar el equipo
       * como siempre, que es seguro.
       */
      if (plan.code === "team_pro" && teamName && targetId) setEquipoFijo({ id: targetId, nombre: teamName });
      /* El boton que el usuario toco en el wizard: el cobro se abre derecho en ese camino, sin selector. */
      if (plan.code === "team_pro" && metodo) setMetodoFijo(metodo);
      setOpen(true);
      if (targetId && plan.code === "featured_venue") {
        window.setTimeout(() => window.dispatchEvent(new CustomEvent("fulbito:focus-featured-venue", { detail: targetId })), 90);
      }
      window.setTimeout(() => cardRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
    }

    window.addEventListener("fulbito:open-payment-plan", openRequested);
    return () => window.removeEventListener("fulbito:open-payment-plan", openRequested);
  }, [plan.code]);

  /*
   * CUANDO EL ALTA ES UN ASISTENTE, LA TARJETA DEL PLAN NO VA.
   *
   * El 08/10/2026 el dueño listo todo lo que se leia en esa pantalla antes del primer campo: "camino a la
   * copa", "torneo pro", "fixture avanzado", "para organizador", "activar copa", "fixture", "bono",
   * "bonificado incluido en tu beneficio", "disponible", "abrilo para completar el alta", "no se cobra".
   * Seis de esos textos son de esta tarjeta, y la causa es que el alta vivia ADENTRO de ella.
   *
   * La tarjeta del plan es la pieza que VENDE el plan -precio, estado, a quien le sirve, que activa-, y
   * todo eso acompana al formulario aunque el usuario ya haya decidido: llega a esta pantalla porque toco
   * "Crear nuevo torneo", no porque este comparando precios. El asistente de cuatro pasos se explica solo
   * -cada paso dice que hay que hacer-, asi que la vitrina se aparta mientras se crea.
   *
   * NO SE PIERDE NADA: el unico dato de esta tarjeta que el asistente necesita -si el torneo esta
   * bonificado- se dice UNA vez, en el ultimo paso, en la misma frase que explica por que no se cobra.
   */
  /*
   * A QUIEN LE ESTAMOS COBRANDO (15/10/2026).
   *
   * El resumen de la tarjeta imprime el precio antes de que el formulario diga de que equipo habla, y en la
   * pantalla de Equipo eso se lee como una oferta nueva sobre un equipo que ya pago. Se dice el destino en
   * la MISMA linea del precio, y solo cuando no hay ambiguedad: con `equipoFijo` (la invitacion ya eligio)
   * o cuando queda UN solo equipo sin Equipo Pro. Con varios para elegir, el resumen no afirma ninguno.
   */
  const equiposDelDueno = data.user ? data.teams.filter((team) => team.owner_id === data.user?.id) : [];
  const equiposSinPro = equiposDelDueno.filter((team) => !data.entitlements.some((entitlement) => {
    if (entitlement.plan_code !== "team_pro" || entitlement.target_type !== "team") return false;
    if (entitlement.target_id !== team.id) return false;
    return isEntitlementActive(entitlement);
  }));
  const destinoDelCobro = plan.code !== "team_pro"
    ? null
    : equipoFijo?.nombre ?? (equiposSinPro.length === 1 ? equiposSinPro[0].name : null);

  const formulario = (
    <>
      <CheckoutPendingReset request={existingRequest} onCancelled={onCancelled} />
      <PaymentPlanFormRouter
        data={data}
        embeddedVenueRegistration={embeddedVenueRegistration}
        equipoFijo={equipoFijo}
        existingRequest={existingRequest}
        metodoFijo={metodoFijo}
        onCreated={onCreated}
        plan={plan}
        presetTeamName={presetTeamName}
      />
    </>
  );

  if (soloElAlta) return formulario;

  return (
    <PaymentPlanCardShell
      bonified={bonified}
      destino={destinoDelCobro}
      embeddedVenueRegistration={embeddedVenueRegistration}
      existingRequest={existingRequest}
      onToggle={() => setOpen((current) => !current)}
      open={open}
      plan={plan}
      ref={cardRef}
    >
      {formulario}
    </PaymentPlanCardShell>
  );
}


