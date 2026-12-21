"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Check, ChevronLeft, Clock3, LoaderCircle, ShieldCheck, Sparkles, Trophy, UserPlus } from "lucide-react";

import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { abrirCheckoutDePago, cancelRememberedMercadoPagoCheckout, canUseMercadoPagoCheckout, iniciarCheckoutEquipoPro, InlinePaymentAccount, isRequestPending } from "@/components/payment-plan-form-utils";
import { PaymentConsole } from "@/components/payment-console";
import { etiquetaDePrimerMes, formatPaymentMoney, type PaymentPlan } from "@/lib/payments";
import type { ArenaData, PaymentRequest } from "@/lib/types";
import { buildPositionInviteHref } from "@/lib/use-team-player-invite";
import { creditoDeEquipoPro, esBeneficioDeEquipoVigente } from "@/lib/beneficios-de-equipo";
import { registrarEvento } from "@/lib/eventos";

/**
 * CREAR UN EQUIPO, EN CUATRO PASOS.
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 *
 * El dueno lo pidio con estas palabras: "la pantalla equipo para crearlo debe ser en 4 pasos como cuando
 * el usuario acepta la invitacion". Hasta hoy, la persona que abria la pestaña "Equipo" sin equipo veia UNA
 * PANTALLA LARGA con cuatro defectos medidos (ver `revision-ux-equipo-4-pasos.md`):
 *
 *   1. El PRECIO, DOS VECES: en la tarjeta del plan (`payment-plan-card-shell.tsx`) y otra vez arriba del
 *      selector de metodo (`payment-plan-form-utils.tsx`). Con el tachado y la promo, tres numeros.
 *   2. DOS FORMULARIOS pidiendo lo mismo: Nombre/Sigla/Barrio en el alta y otra vez adentro de la tarjeta Pro.
 *   3. DOS ENTRADAS que crean un equipo: cualquiera de las dos creaba un equipo, sin un solo lugar que fuera
 *      la verdad.
 *   4. CUATRO TITULOS para la misma zona. Y de fondo: guardar RECARGABA la pantalla.
 *
 * ---------------------------------------------------------------------------
 * EL MOLDE ES EL DEL ASISTENTE DE INVITACION, NO UNO NUEVO
 * ---------------------------------------------------------------------------
 *
 * La forma la fija `components/invitacion/wizard-de-aceptacion.tsx`, que ya esta probado por
 * `tests/security/wizard-aceptacion.test.mjs`. De ahi se copia SOLO el molde:
 *
 *   - "Paso N de 4 · {titulo}" + barra de progreso + LA PREGUNTA grande (`.alta-pasos__*`).
 *   - Los cuatro pasos SIEMPRE MONTADOS y ocultos con `hidden` (un paso por pantalla, nunca los cuatro
 *     apilados).
 *   - UN SOLO BOTON PRINCIPAL por pantalla, y el PIE SE CALLA en el paso de pago: ahi los dos metodos viven
 *     en el cuerpo.
 *   - "Volver" en el pie y EL ATRAS DEL TELEFONO retrocediendo un paso (listener de `popstate`).
 *   - NUNCA UN BOTON GRIS: si no se puede seguir, el motivo se escribe al lado del boton.
 *
 * ---------------------------------------------------------------------------
 * LOS CUATRO PASOS
 * ---------------------------------------------------------------------------
 *
 *   1. "Tu equipo"   -> UNA sola vez: Nombre (obligatorio), Sigla y Barrio. No recarga: guarda y sigue.
 *   2. "Tu equipo"   -> que agrega Equipo Pro al equipo (identidad, imagenes y COMPETIR). Aca se toma la
 *                       decision, y el precio aparece UNA sola vez, de la unica fuente (`billing_plan_settings`).
 *   3. "Equipo Pro"  -> LOS DOS BOTONES de pago EN EL CUERPO (Mercado Pago directo / Transferencia), con el
 *                       pie callado. No existe un camino "gratis": el club es gratis, el EQUIPO paga.
 *   4. "Listo"       -> que quedo y el paso siguiente real: invitar al plantel, ir a amistosos o a torneos.
 *
 * ---------------------------------------------------------------------------
 * EL CLUB NO ES UN EQUIPO, Y EL EQUIPO ES EL QUE PAGA (13/10/2026)
 * ---------------------------------------------------------------------------
 *
 * El club es la INSTITUCION (`professors.kind='institucion'`); un equipo es `teams`. Este asistente crea un
 * EQUIPO, asi que todos sus textos dicen "equipo". Y el dueño fue explicito: "el equipo pro [...] son los
 * unicos que nos dan el ingreso economico". Por eso NO existe un camino "gratis" como eleccion de plan: el
 * equipo se crea y despues activa Equipo Pro. El equipo existe sin Pro y NO puede competir hasta activarlo
 * (la inscripcion devuelve HTTP 402 `team_pro_required`, ver `app/api/tournament-teams/route.ts`). Ese es el
 * modelo real.
 *
 * Este archivo vive aparte de la pantalla grande por el tope de peso de `components/arena-experience.tsx`
 * (270.000 bytes, vigilado por varias pruebas): la pantalla grande solo lo monta.
 */

/**
 * Las cuatro paradas, en el orden en que la persona resuelve el problema.
 *
 * LOS TITULOS DECIAN OTRA COSA QUE EL CUERPO (16/10/2026). Los dos primeros eran "Tu equipo" -el mismo
 * titulo repetido-, y la parada 2 se anunciaba como "Armá la identidad" mientras su cuerpo es la tarjeta
 * de Equipo Pro con el precio. O sea: el contador no solo no avisaba que en el camino hay un PAGO, sino
 * que le ponia otro nombre justamente a la parada que lo cobra.
 *
 * El dueno lo pidio asi: que se sepa desde el principio que el paso 3 se paga. Ahora cada titulo nombra
 * lo que la parada hace -equipo, plan, pago, listo- y esos cuatro nombres son los que se leen bajo el
 * contador en `alta-pasos__hoja-de-ruta`, asi que el pago se ve desde el paso 1.
 */
const PASOS = [
  { titulo: "Tu equipo", pregunta: "¿Cómo se llama tu equipo?" },
  { titulo: "El plan", pregunta: "Esto es Equipo Pro" },
  { titulo: "El pago", pregunta: "¿Cómo querés pagar?" },
  { titulo: "Listo", pregunta: "Listo, tu equipo está creado" }
] as const;

/**
 * LA SIGLA SE DERIVA DEL NOMBRE CUANDO NO LA ESCRIBEN. Tres letras utiles, como el resto de la app: el
 * mismo criterio que aplica `/api/teams` del lado del servidor, para que la pantalla y la base no digan
 * cosas distintas.
 */
function siglaDeNombre(nombre: string) {
  const limpio = nombre.replace(/[^A-Za-z0-9]/g, "");
  return limpio.slice(0, 3).toUpperCase() || "EQU";
}

/*
 * QUE ES EL PAGO PENDIENTE, EN UNA LINEA (13/10/2026).
 *
 * Es la MISMA idea que `resumenDelPagoPendiente` del asistente de invitacion
 * (`components/invitacion/wizard-de-aceptacion.tsx:2292`): metodo + importe, sin parrafo. Aca el equipo
 * todavia no existe (viaja en el borrador), asi que la linea no puede nombrarlo: si todavia no hay equipo,
 * solo se dice el metodo y el importe.
 */
function resumenPagoPendiente(request: PaymentRequest) {
  const importe = formatPaymentMoney(request.amount);
  if (request.status === "pending_review") return `Transferencia · ${importe} · comprobante en revisión`;
  const fecha = request.created_at ? new Date(request.created_at).toLocaleDateString("es-AR") : "";
  return `Mercado Pago · ${importe}${fecha ? ` · iniciado el ${fecha}` : ""}`;
}

export function AltaDeEquipoPasos({
  data,
  planEquipoPro,
  primerMesYaUsado = false,
  pagoPendiente = null,
  soloPago = false,
  equipoExistente = null,
  onPagoCancelado,
  onListo,
  onSalir
}: {
  data: ArenaData;
  /**
   * El plan de Equipo Pro, ya podado con los planes que ESTA cuenta ya uso (`planesYaUsados`, resuelto por
   * el padre con la misma funcion que usa la consola de pago). Es la unica fuente de precio: si no se pudo
   * confirmar, llega `null` y el paso no inventa un numero.
   */
  planEquipoPro: PaymentPlan | null;
  /** El descuento de primer mes ya se gasto en esta cuenta: el paso lo dice en UNA linea. */
  primerMesYaUsado?: boolean;
  /**
   * EL PAGO QUE QUEDO A MEDIO CAMINO (13/10/2026). La solicitud de Equipo Pro de ESTA cuenta en
   * `checkout_pending` (Mercado Pago abierto y sin pagar) o `pending_review` (transferencia con comprobante
   * subido). La resuelve el padre con `pagoPendienteEquipoPro` -la misma pieza que usa el asistente de
   * invitacion- sobre `data.paymentRequests`. Si viene, el asistente ofrece las dos salidas: continuar el
   * pago o cancelarlo. Es lo que evita que el usuario quede encerrado y, sobre todo, que el equipo se cree
   * de nuevo como si fuera gratis.
   */
  pagoPendiente?: PaymentRequest | null;
  /** Al cancelar el pago, el padre refresca con el mecanismo que ya usa el proyecto (`router.refresh()`). */
  /**
   * SOLO EL PAGO, SIN LOS PASOS DE CREACION (16/10/2026).
   *
   * PEDIDO DEL DUENO: "necesito el metodo de los cuatro pasos, no el que tengo actualmente en la pantalla...
   * deja que para TODAS las pantallas existentes en las cuales aparezca el metodo de pago para equipo Pro, sea
   * el mismo... y que debe ser de cuatro pasos".
   *
   * Hasta hoy el pago del Equipo Pro tenia DOS formas: este asistente de cuatro pasos -cuando el equipo se
   * crea- y la consola de pago PELADA, montada suelta en el panel del club y en la invitacion a un torneo,
   * donde el equipo YA existe. Medido en el telefono el 16/10/2026 con el club XFCFCFC.
   *
   * `soloPago` monta ESTE MISMO asistente arrancando en el paso de pago, para los lugares donde no hay nada
   * que crear. Se reusa el asistente en vez de copiar su paso de pago a otro archivo: los dos metodos, el
   * manejo del pago pendiente y el precio ya viven aca, y una copia se desincroniza el dia que alguien cambie
   * uno de los dos. Una sola experiencia de pago, en los tres lados.
   */
  soloPago?: boolean;
  /** El equipo que ya existe y al que se le activa el plan. Es quien da el nombre en el paso de pago. */
  equipoExistente?: { id: string; nombre: string } | null;
  onPagoCancelado?: () => void;
  onListo?: () => void;
  onSalir?: () => void;
}) {
  /*
   * EL PASO DEL PAGO ES EL 2, y en modo `soloPago` se arranca ahi. No hace falta ocultar los otros pasos: ya
   * estan con `hidden={paso !== N}`, asi que con el indice en 2 se ve unicamente el cobro. Es la razon por la
   * que este modo es chico: el asistente ya estaba armado para mostrar un paso por vez.
   */
  const [paso, setPaso] = useState(soloPago ? 2 : 0);
  const [nombre, setNombre] = useState("");
  const [sigla, setSigla] = useState("");
  const [barrio, setBarrio] = useState("");
  const [equipo, setEquipo] = useState<{ id: string; nombre: string } | null>(null);
  const [creando, setCreando] = useState(false);
  const [bloqueo, setBloqueo] = useState("");
  const [error, setError] = useState("");
  const [pagoEnCamino, setPagoEnCamino] = useState(false);
  /* Mercado Pago abriendose: es el estado de espera que bloquea el doble toque y avisa en pantalla. */
  const [abriendoPago, setAbriendoPago] = useState(false);
  /* La consola de transferencia, montada abajo del paso de pago recien cuando se toca "Transferencia". */
  const [consolaDePago, setConsolaDePago] = useState(false);
  /*
   * EL COMPROBANTE QUE SE ENVIO DESDE ESTA PANTALLA (13/10/2026).
   *
   * El paso 3 tiene que tener UN SOLO estado, y el defecto medido era tener TRES a la vez: el chip
   * "Fulbito revisa el comprobante" (la tarjeta del plan), la tarjeta "SOLICITUD EN REVISION" con
   * "Preparar nuevo intento" (`CheckoutPendingReset`) y el formulario de transferencia invitando a enviar
   * OTRO comprobante, todo junto despues de enviar el primero.
   *
   * Este estado guarda la solicitud que se crea DESDE ESTA pantalla: el evento
   * `fulbito:payment-request-created` que publica la consola al enviar el comprobante. Con el, el paso 3
   * dibuja UN unico aviso de "comprobante en revision" y NO vuelve a montar el formulario. Un pago
   * pendiente de OTRO intento no lo enciende: ver `datosDeLaConsola`.
   */
  const [pagoDeEsteIntento, setPagoDeEsteIntento] = useState<PaymentRequest | null>(null);
  /* Los datos para transferir se muestran a pedido, con el mismo criterio que el asistente de invitacion. */
  const [verDatosTransferencia, setVerDatosTransferencia] = useState(false);
  const [origin, setOrigin] = useState("");
  const [invitados, setInvitados] = useState(0);
  /* El pago pendiente ya se resolvio en ESTA pantalla (se cancelo, o la aprobo Mercado Pago): el aviso se
     esconde sin esperar al refresco del servidor, y el refresco lo confirma. */
  const [pagoResuelto, setPagoResuelto] = useState(false);
  const [confirmandoCancelar, setConfirmandoCancelar] = useState(false);
  const [cancelandoPago, setCancelandoPago] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  /*
   * ---------------------------------------------------------------------------
   * EL BOTON ATRAS DEL TELEFONO VUELVE UN PASO, IGUAL QUE NUESTRO "Volver"
   * ---------------------------------------------------------------------------
   *
   * El asistente navega por ESTADO (`paso`), no por historial: sin esto, el atras del sistema saldria de
   * la app en vez de volver un paso. Es el MISMO criterio del asistente de invitacion, con una clave
   * propia (`fulbitoAltaEquipoStep`) para no pisar las claves de la app ni las del otro asistente.
   */
  const pasoEnHistorialRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pasoEnHistorialRef.current === paso) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), fulbitoAltaEquipoStep: paso },
      "",
      window.location.href
    );
    pasoEnHistorialRef.current = paso;
  }, [paso]);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const pasoDelHistorial = event.state?.fulbitoAltaEquipoStep;
      if (typeof pasoDelHistorial === "number") {
        setBloqueo("");
        pasoEnHistorialRef.current = pasoDelHistorial;
        setPaso(pasoDelHistorial);
        return;
      }
      /* Se retrocedio mas atras que el primer paso: el asistente sale, como el "Volver" del paso 1. */
      if (onSalir) onSalir();
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [onSalir]);

  /*
   * EL ENVIO DEL COMPROBANTE, DESDE ESTA PANTALLA (13/10/2026).
   *
   * La consola de transferencia publica `fulbito:payment-request-created` cuando el comprobante se envia
   * (`payment-console.tsx`, `onCreated`). El asistente lo escucha -solo mientras su consola esta montada-
   * para pasar al estado unico de "comprobante en revision" y desmontar el formulario: nunca los dos a la
   * vez. El filtro por `plan_code` deja afuera cualquier evento de otro plan.
   */
  useEffect(() => {
    if (!consolaDePago) return;
    function comprobanteEnviado(event: Event) {
      const request = (event as CustomEvent<PaymentRequest>).detail;
      if (!request || request.plan_code !== "team_pro") return;
      setPagoDeEsteIntento(request);
    }
    window.addEventListener("fulbito:payment-request-created", comprobanteEnviado);
    return () => window.removeEventListener("fulbito:payment-request-created", comprobanteEnviado);
  }, [consolaDePago]);

  /* El precio y lo que incluye, siempre de la unica fuente. Nunca un numero escrito a mano. */
  const precioPro = planEquipoPro && planEquipoPro.amount > 0 ? formatPaymentMoney(planEquipoPro.amount) : null;
  const precioProAntes = planEquipoPro?.regularAmount ? formatPaymentMoney(planEquipoPro.regularAmount) : null;
  const promoPrimerMes = planEquipoPro?.promotion?.firstMonthOnly ? planEquipoPro.promotion.discountValue : null;
  const proIncluye = planEquipoPro?.features ?? [];

  /* Si Mercado Pago no esta habilitado, su boton NO se dibuja y se explica por que: nunca un boton muerto. */
  const mercadoPagoDisponible = canUseMercadoPagoCheckout("monthly", data.user);

  /* El aviso de pago pendiente, mientras siga vivo y no se haya resuelto en esta misma pantalla. */
  const pendienteVisible = Boolean(pagoPendiente) && !pagoResuelto;

  /*
   * LA CONSOLA DE TRANSFERENCIA NO VE LOS PAGOS DE OTRO INTENTO (13/10/2026).
   *
   * `PaymentConsole` enciende `CheckoutPendingReset` ("Preparar nuevo intento") y la tarjeta del plan con
   * "Fulbito revisa el comprobante" con CUALQUIER solicitud pendiente del usuario, sin importar de que
   * intento venga: los lee de `data.paymentRequests`. En el paso 3 del alta eso mostraba el asistente
   * recien abierto como "ya enviado", al lado del formulario que invita a enviar: dos verdades opuestas.
   *
   * Aca se le entrega una copia de `data` SIN pendientes. El unico pago que esta consola puede mostrar es
   * el que se envia en ESTA pantalla, que se crea en la propia consola: no hay nada previo que precargar.
   * El acotado es del alta: la invitacion (`arena-experience.tsx`) monta la consola con `data` tal cual y
   * conserva su "Preparar nuevo intento" para el pago manual que quedo en revision.
   */
  const datosDeLaConsola = useMemo<ArenaData>(
    () => ({ ...data, paymentRequests: data.paymentRequests.filter((request) => !isRequestPending(request)) }),
    [data]
  );

  /*
   * EL EQUIPO SE CREA UNA SOLA VEZ, POR LA PUERTA QUE YA EXISTE.
   *
   * `POST /api/teams` es la MISMA ruta que usa el alta de la app y el alta dentro de la invitacion: no hay
   * una segunda forma de crear un equipo. La guarda (`equipo`) hace que volver un paso y seguir no cree
   * dos equipos. Y no hay `window.location.reload()`: guardar NO recarga la pantalla.
   */
  async function crearEquipo() {
    if (equipo) return equipo;
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) throw new Error("Poné el nombre del equipo.");
    const datos = new FormData();
    datos.set("teamName", nombreLimpio);
    datos.set("shortName", (sigla.trim() || siglaDeNombre(nombreLimpio)).slice(0, 4).toUpperCase());
    datos.set("neighborhood", barrio.trim());
    datos.set("primaryColor", "#eec15c");
    const respuesta = await fetch("/api/teams", { method: "POST", body: datos });
    const json = (await respuesta.json().catch(() => ({}))) as {
      error?: string;
      team?: { id: string; name: string; short_name?: string | null };
    };
    if (!respuesta.ok || !json.team) throw new Error(json.error || "No se pudo crear el equipo.");
    const creado = { id: json.team.id, nombre: json.team.name };
    setEquipo(creado);
    return creado;
  }

  /* PASO 1 -> PASO 2. El nombre es lo unico obligatorio, y el motivo se escribe al lado del boton. */
  function seguirAlEquipo() {
    if (!nombre.trim()) return setBloqueo("Poné el nombre del equipo: es lo único que no se puede completar después.");
    setBloqueo("");
    setError("");
    setPaso(1);
  }

  /*
   * LA DECISION DEL PASO 2, SIN CREAR EL EQUIPO TODAVIA (13/10/2026).
   *
   * ESTE ERA EL DEFECTO. Antes, elegir Pro creaba el equipo por `POST /api/teams` y RECIEN DESPUES arrancaba
   * el pago. El usuario que abria el checkout y no pagaba volvia a la app con el equipo YA CREADO, como si
   * fuera un equipo gratis. Palabras del dueno: "si el usuario no paga, vuelve a la aplicacion y el equipo
   * esta creado, y no deberia estar creado".
   *
   * Ahora la decision NO crea nada: el equipo viaja en el `fulfillmentDraft` que se manda al crear la
   * preferencia de Mercado Pago, y el SERVIDOR lo materializa cuando el pago se aprueba. Ese camino ya
   * existe y es el mismo del formulario: `fulfillApprovedPayment` -> `materializeDraftTarget`
   * (`lib/payment-fulfillment.ts:231`) inserta el equipo del borrador y cuelga el derecho de Equipo Pro
   * (`account_entitlements` con `target_type = 'team'`) en la MISMA aprobacion. Sin pago aprobado, no hay
   * equipo: no hace falta ninguna migracion.
   */
  function elegirPro() {
    setBloqueo("");
    setError("");
    setPaso(2);
  }

  /*
   * SI EL PRECIO NO SE PUDO LEER, NADIE QUEDA ENCERRADO (13/10/2026).
   *
   * El paso de pago monta los dos metodos SOLO si el plan existe. Cuando `planEquipoPro` llega en `null` -los
   * ajustes de precio no se pudieron leer de la base- esa persona se quedaria en el paso de pago sin ningun
   * boton. La salida honesta es seguir al cierre. Y como la decision del paso 2 YA NO crea el equipo, aca es
   * el unico lugar donde se crea a mano: sin precio confirmado no hay pago posible, y dejar a la persona sin
   * su equipo la encerraria. Queda creado SIN Equipo Pro y no puede competir hasta activarlo.
   */
  /* Embudo: que alguien llegue al paso del plan es el dato que dice donde se cae la gente. */
  useEffect(() => {
    if (paso === 1) void registrarEvento("paywall_seen");
  }, [paso]);

  async function continuarSinPro() {
    setBloqueo("");
    setError("");
    setCreando(true);
    try {
      await crearEquipo();
      void registrarEvento("team_created_free");
      setPaso(3);
      onListo?.();
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  /*
   * ---------------------------------------------------------------------------
   * LOS DOS BOTONES DEL PASO 3, Y MERCADO PAGO LLEVA DIRECTO AL PAGO (13/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Este paso NO delega el metodo en el formulario: el equipo viaja resuelto (`equipoFijo`) y eso ESCONDE el
   * selector de metodo (`payment-plan-forms.tsx:453`). Sin selector, `paymentMethod` queda vacio y no hay
   * ningun boton: la pantalla moria sin ninguna accion. Por eso el paso dibuja sus DOS botones, igual que el
   * asistente de invitacion (`invitacion/wizard-de-aceptacion.tsx:1578-1584`).
   *
   * MERCADO PAGO es una llamada DIRECTA a `iniciarCheckoutEquipoPro`: crea la preferencia, recuerda el
   * checkout y redirige, SIN montar la consola y sin depender del formulario (exactamente como
   * `arena-experience.tsx`). Y ahora viaja SIN `targetId`: el equipo no existe todavia. Va en el
   * `fulfillmentDraft` -nombre, sigla, barrio y copa- y lo crea el servidor recien cuando el pago se aprueba.
   * Si el usuario abre el checkout y no paga, NO queda ningun equipo creado.
   *
   * Mientras arranca, `abriendoPago` muestra la linea "Te estamos llevando a Mercado Pago…" y bloquea el
   * doble toque. Si falla, el motivo se escribe en `bloqueo`.
   */
  async function pagarConMercadoPago() {
    if (!planEquipoPro || abriendoPago) return;
    /* Con un pago pendiente, la ruta de la preferencia responde 409: primero se continua o se cancela. */
    if (pendienteVisible) return setBloqueo("Tenés un pago pendiente de Equipo Pro: continuá o cancelá ese pago primero.");
    setBloqueo("");
    setError("");
    setAbriendoPago(true);
    try {
      const nombreEquipo = nombre.trim();
      await iniciarCheckoutEquipoPro({
        plan: planEquipoPro,
        /* SIN `targetId`: el equipo lo materializa el servidor al aprobar (`materializeDraftTarget`). */
        targetId: null,
        teamName: nombreEquipo,
        tournamentId: data.activeTournament?.id ?? null,
        tournamentName: data.activeTournament?.name ?? null,
        fulfillmentDraft: {
          kind: "team",
          name: nombreEquipo,
          shortName: (sigla.trim() || siglaDeNombre(nombreEquipo)).slice(0, 4).toUpperCase(),
          neighborhood: barrio.trim() || null,
          primaryColor: "#eec15c",
          tournamentId: data.activeTournament?.id ?? null
        },
        onCreated: () => {
          setPagoEnCamino(true);
          setPaso(3);
          onListo?.();
        }
      });
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo iniciar el pago. Probá de nuevo.");
    } finally {
      setAbriendoPago(false);
    }
  }

  /*
   * ---------------------------------------------------------------------------
   * TRANSFERENCIA: EL UNICO CAMINO QUE SI NECESITA EL EQUIPO CREADO ANTES
   * ---------------------------------------------------------------------------
   *
   * Y es por una razon tecnica, no una decision de producto: el borrador diferido (`fulfillmentDraft`) solo lo
   * materializa el servidor para pagos de Mercado Pago (`lib/payment-fulfillment.ts:219`: si el proveedor no es
   * `mercadopago`, `materializeDraftTarget` no hace nada). La transferencia manual se aprueba desde el panel
   * del admin, y ahi el derecho de Equipo Pro necesita un `target_id` que exista. Por eso aca SI se crea el
   * equipo, pero SOLO cuando la persona toca "Transferencia": ya no se crea al elegir Pro. El camino de
   * Mercado Pago -el que el dueno reporto- queda sin crear nada hasta el pago.
   *
   * Monta la consola de pago con el EQUIPO FIJO y CON EL METODO: emite `fulbito:open-payment-plan` con
   * `metodo: "transferencia"`. Ese es el dato que faltaba: con el, `CreatorPaymentCard` setea
   * `metodoFijo="transferencia"` (`payment-plan-forms.tsx:2398`) y aparece el boton de enviar. Mismo criterio
   * que `invitacion-pro-pago` en `arena-experience.tsx`: la consola se monta en su `<section>` y se hace scroll
   * hacia ahi.
   */
  async function pagarConTransferencia() {
    if (creando || consolaDePago) return;
    if (pendienteVisible) return setBloqueo("Tenés un pago pendiente de Equipo Pro: continuá o cancelá ese pago primero.");
    setBloqueo("");
    setError("");
    setCreando(true);
    try {
      const creado = await crearEquipo();
      setConsolaDePago(true);
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("fulbito:open-payment-plan", {
            detail: { planCode: "team_pro", targetId: creado.id, teamName: creado.nombre, metodo: "transferencia" }
          })
        );
        document.getElementById("alta-equipo-pro-pago")?.scrollIntoView({ block: "start", behavior: "smooth" });
      }, 80);
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo preparar la transferencia.");
    } finally {
      setCreando(false);
    }
  }

  /*
   * ---------------------------------------------------------------------------
   * EL PAGO PENDIENTE: CONTINUAR O CANCELAR, NUNCA UN MURO (13/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Es el pedido del dueno, textual: "si no realiza el pago, va a encontrar 'continuar con el pago' o
   * 'cancelar el pago'". Se resuelve REUSANDO las piezas que ya existen -las mismas que usa el asistente de
   * invitacion (`wizard-de-aceptacion.tsx:1134` y `:1168`)-: continuar reabre el MISMO checkout sin crear una
   * preferencia nueva (que responderia 409), y cancelar llama a la ruta de cancelacion que ya existe.
   *
   * CONTINUAR:
   *   - `checkout_pending` (Mercado Pago abierto y sin pagar): se REABRE `checkout_url` con
   *     `abrirCheckoutDePago`, sin desmontar la app.
   *   - `pending_review` (transferencia con comprobante subido): no se cobra de nuevo; una linea dice que el
   *     comprobante esta en revision.
   * CANCELAR: `cancelRememberedMercadoPagoCheckout` -> `POST /api/payments/mercadopago/cancel-checkout`. Al
   * volver bien, el aviso se esconde y el padre refresca.
   */
  function continuarPagoPendiente() {
    if (!pagoPendiente) return;
    setBloqueo("");
    if (pagoPendiente.status === "pending_review") {
      setBloqueo("Tu comprobante está en revisión: no hace falta pagar de nuevo.");
      return;
    }
    const checkoutUrl = pagoPendiente.checkout_url;
    if (checkoutUrl) {
      setAbriendoPago(true);
      abrirCheckoutDePago(checkoutUrl);
      return;
    }
    setBloqueo("No pudimos recuperar el enlace del pago. Probá de nuevo en un momento.");
  }

  async function cancelarPagoPendiente() {
    if (!pagoPendiente || cancelandoPago) return;
    setCancelandoPago(true);
    setBloqueo("");
    try {
      const resultado = await cancelRememberedMercadoPagoCheckout(pagoPendiente.id);
      if (resultado.cancelled) {
        setPagoResuelto(true);
        onPagoCancelado?.();
        return;
      }
      const yaNoEsta =
        resultado.reason === "not_found" ||
        resultado.reason === "not_pending" ||
        resultado.reason === "provider_already_approved";
      if (yaNoEsta) {
        setPagoResuelto(true);
        onPagoCancelado?.();
        setBloqueo(resultado.error || "Ese pago ya no estaba pendiente. Actualizamos la pantalla.");
      } else {
        setBloqueo(resultado.error || "No pudimos cancelar el pago. Probá de nuevo.");
      }
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No pudimos cancelar el pago. Probá de nuevo.");
    } finally {
      setCancelandoPago(false);
      setConfirmandoCancelar(false);
    }
  }

  /* El resumen de lo que quedo activo, con el dato que existe. Nunca una fila con un campo vacio. */
  const resumen = useMemo(() => {
    const filas: { etiqueta: string; valor: string }[] = [];
    if (equipo?.nombre) filas.push({ etiqueta: "Tu equipo", valor: equipo.nombre });
    if (barrio.trim()) filas.push({ etiqueta: "Barrio", valor: barrio.trim() });
    filas.push({
      etiqueta: "Equipo Pro",
      valor: pagoEnCamino ? "Pago en camino" : planEquipoPro ? "En activación" : "Sin activar"
    });
    return filas;
  }, [barrio, equipo, pagoEnCamino, planEquipoPro]);

  /*
   * EL BOTON PRINCIPAL DE CADA PANTALLA. Existe UNO solo por paso, y el paso de pago no tiene ninguno en el
   * pie: la decision vive en el cuerpo, con los dos metodos. Un boton que no puede hacer su trabajo no se
   * dibuja gris: o no existe, o el motivo se escribe al lado (`alta-equipo-pasos__bloqueo`).
   */
  /*
   * CON EQUIPO PRO YA ACREDITADO NO SE PAGA: SE CREA EL EQUIPO (26/10/2026).
   *
   * El servidor ya hace su parte: `POST /api/teams` busca el beneficio `team_pro` con `target_id` vacio
   * de esa persona y lo engancha al equipo recien creado (`app/api/teams/route.ts`). Lo unico que faltaba
   * era que la pantalla se enterara: pedia el pago igual.
   *
   * Asi que con credito el camino es 1 -> 2 -> Listo: sin precio, sin metodos de pago, sin crear un
   * checkout que nadie va a pagar. La hoja de ruta muestra tres paradas y no cuatro, porque "El pago" no
   * es una parada que esta persona tenga que dar.
   */
  /* Se calcula aca y no en la pantalla grande: asi el asistente no le suma bytes a `arena-experience.tsx`,
     que esta contra el tope de peso. La regla es la misma que aplica el servidor al enganchar el credito. */
  const creditoEquipoPro = useMemo(
    () => creditoDeEquipoPro(data.entitlements, esBeneficioDeEquipoVigente),
    [data.entitlements]
  );
  const conCredito = Boolean(creditoEquipoPro);
  const paradas = conCredito ? [PASOS[0], PASOS[1], PASOS[3]] : PASOS;
  const paradaActual = conCredito && paso === 3 ? 2 : paso;

  /**
   * Crear el equipo con el credito ya acreditado. Es el mismo `crearEquipo()` del alta normal -una sola
   * puerta para crear equipos- y despues el cierre. No hay pago: no hay nada que cobrar.
   */
  async function activarConCredito() {
    setBloqueo("");
    setError("");
    setCreando(true);
    try {
      await crearEquipo();
      setPaso(3);
      onListo?.();
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  const principal = (() => {
    if (paso === 0) {
      return { etiqueta: "Seguir", onClick: seguirAlEquipo, pendiente: false };
    }
    if (paso === 1) {
      /* Con el credito acreditado no hay nada que activar ni que pagar: se crea el equipo y listo. */
      if (conCredito) {
        return { etiqueta: "Crear mi equipo", onClick: () => { void activarConCredito(); }, pendiente: creando };
      }
      /* Elegir Pro ya NO crea nada: solo avanza al paso de pago, donde el equipo viaja en el borrador. */
      return { etiqueta: "Activar Equipo Pro", onClick: elegirPro, pendiente: false };
    }
    if (paso === 2 && !planEquipoPro) {
      /* Sin precio confirmado no hay pago posible: se sigue dejando el equipo creado, pero sin Pro. */
      return { etiqueta: "Continuar", onClick: () => { void continuarSinPro(); }, pendiente: creando };
    }
    return null;
  })();

  /*
   * ---------------------------------------------------------------------------
   * CON UN PAGO EN CURSO NO SE MONTA NINGUN PASO (13/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Palabras del dueno, sobre una captura: "no deberia aparecer la parte de creacion del equipo si hay un
   * pago en curso". Quien vuelve de Mercado Pago sin pagar (o dejo el comprobante de transferencia) NO
   * tiene equipo: lo que tiene es un pago abierto. Mostrarle el paso 1 -"¿Como se llama tu equipo?", con
   * sus campos y su boton "Seguir"- AL LADO del aviso de pago pendiente son dos verdades opuestas en la
   * misma pantalla.
   *
   * La salida mas simple, y por eso la elegida: mientras el pago siga vivo, el asistente no dibuja NADA del
   * alta. Devuelve SOLO el bloque del pago pendiente, con sus dos salidas (continuar / cancelar) y su
   * confirmacion. Sin cabecera "Paso N de 4", sin campos, sin pie con "Seguir".
   *
   * ES MAS SIMPLE QUE NO MONTAR EL ASISTENTE DESDE EL PADRE: el aviso -continuar, cancelar y su
   * confirmacion- ya vive en este archivo y usa este estado, asi que el padre no tendria que duplicarlo ni
   * decidir cual de las dos pantallas montar. Al cancelar el pago, `pagoResuelto` apaga el aviso y el
   * asistente vuelve solo, en el paso 1, sin ninguna otra costura.
   */
  if (pendienteVisible && pagoPendiente) {
    return (
      <div className="alta-equipo-pasos">
        <section className="alta-equipo-pasos__cobro alta-equipo-pasos__pendiente" aria-label="Pago pendiente de Equipo Pro">
          <span className="alta-equipo-pasos__plan-eyebrow">
            <Clock3 aria-hidden size={14} /> Pago pendiente
          </span>
          <h3>Tenés un pago pendiente de Equipo Pro</h3>
          <p className="alta-equipo-pasos__guia">{resumenPagoPendiente(pagoPendiente)}</p>
          {confirmandoCancelar ? (
            <>
              <p className="alta-equipo-pasos__bloqueo">¿Cancelar el pago pendiente?</p>
              <div className="invitacion-wizard__pago-botones">
                <button className="alta-pasos__seguir" onClick={() => { void cancelarPagoPendiente(); }} type="button">
                  {cancelandoPago ? "Cancelando" : "Sí, cancelar el pago"}
                </button>
                <button className="invitacion-wizard__pago-alt" onClick={() => setConfirmandoCancelar(false)} type="button">
                  Volver
                </button>
              </div>
            </>
          ) : (
            <div className="invitacion-wizard__pago-botones">
              <button className="alta-pasos__seguir" onClick={continuarPagoPendiente} type="button">
                Continuar el pago
              </button>
              <button className="invitacion-wizard__pago-alt" onClick={() => setConfirmandoCancelar(true)} type="button">
                Cancelar el pago
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="alta-equipo-pasos">
      <header className="alta-pasos__cabecera">
        <div className="alta-pasos__cuenta">
          <span>
            Paso {paradaActual + 1} <b>de {paradas.length}</b> · {PASOS[paso].titulo}
          </span>
          <div
            aria-valuemax={paradas.length}
            aria-valuemin={1}
            aria-valuenow={paradaActual + 1}
            className="alta-pasos__barra"
            role="progressbar"
          >
            {/* Con credito, la parada del pago no existe para esta persona: se saltea, no se marca. */}
            {PASOS.map((_, indice) =>
                conCredito && indice === 2 ? null : (
                  <i
                    className={(conCredito && indice > 2 ? indice - 1 : indice) <= paradaActual ? "is-hecho" : ""}
                    key={indice}
                  />
                )
              )}
            </div>
            {/*
              LA HOJA DE RUTA (16/10/2026). La barra de arriba dice CUANTO falta; esta lista dice QUE
              falta, y es lo que contesta el pedido del dueno: que se sepa desde el principio que en el
              camino hay un pago. Sin esto, "Paso 1 de 4" recien se entiende cuando ya estas en el 3.
            */}
            <ol className="alta-pasos__hoja-de-ruta">
              {PASOS.map((parada, indice) => {
                /* "El pago" no es una parada para quien ya tiene el beneficio acreditado. */
                if (conCredito && indice === 2) return null;
                const posicion = conCredito && indice > 2 ? indice - 1 : indice;
                return (
                  <li
                    className={posicion === paradaActual ? "is-actual" : posicion < paradaActual ? "is-hecho" : ""}
                    key={parada.titulo}
                  >
                    {parada.titulo}
                  </li>
                );
              })}
            </ol>
          </div>
          <strong>{PASOS[paso].pregunta}</strong>
        </header>

      {/*
        LOS PASOS NO SE DESMONTAN. Se dibujan siempre y solo se muestra uno: si el navegador sacara del
        arbol los campos que no tienen `value` de React, lo cargado se perderia. El aviso del pago pendiente
        NO vive aca: cuando hay un pago en curso el asistente devuelve ANTES (ver la guarda de arriba) y no
        monta ningun paso.
      */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 0}>
        <div className="alta-equipo-pasos__campos">
          <label className="alta-equipo-pasos__campo">
            <span>Nombre del equipo</span>
            <input
              autoComplete="off"
              name="teamName"
              onChange={(event) => setNombre(event.currentTarget.value)}
              placeholder="Barrio Norte 2013"
              value={nombre}
            />
          </label>
          <label className="alta-equipo-pasos__campo">
            <span>Sigla (opcional)</span>
            <input
              autoComplete="off"
              maxLength={4}
              name="shortName"
              onChange={(event) => setSigla(event.currentTarget.value)}
              placeholder="BN2"
              value={sigla}
            />
          </label>
          <label className="alta-equipo-pasos__campo">
            <span>Barrio (opcional)</span>
            <input
              autoComplete="address-level3"
              name="neighborhood"
              onChange={(event) => setBarrio(event.currentTarget.value)}
              placeholder="Villa Crespo"
              value={barrio}
            />
          </label>
        </div>
        <p className="alta-equipo-pasos__guia">Se completa una sola vez: después no lo volvemos a preguntar.</p>
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      {/* PASO 2: QUE AGREGA EQUIPO PRO. Una sola tarjeta, sin comparar contra un camino que no existe. */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 1}>
        <section className="alta-equipo-pasos__plan is-pro" aria-label="Equipo Pro">
          <span className="alta-equipo-pasos__plan-eyebrow">
            <Sparkles aria-hidden size={14} /> Equipo Pro
          </span>
          <h3>{conCredito ? "Tu equipo ya tiene Equipo Pro" : "Sumá Equipo Pro a tu equipo"}</h3>
          {conCredito ? (
            /* ACREDITADO: se dice que esta incluido, hasta cuando, y que no se cobra. El precio no se
               escribe ni tachado: no hay nada que comparar. */
            <>
              <div className="alta-equipo-pasos__precio">
                <p className="alta-equipo-pasos__precio-final">
                  <strong>Incluido</strong>
                  <span>
                    {creditoEquipoPro?.venceEl
                      ? `hasta el ${new Date(creditoEquipoPro.venceEl).toLocaleDateString("es-AR", {
                          day: "2-digit",
                          month: "long",
                          year: "numeric"
                        })}`
                      : "sin vencimiento"}
                  </span>
                </p>
              </div>
              <p className="alta-equipo-pasos__guia">
                Ya está acreditado a tu nombre: no se cobra nada acá. Se activa ahora, cuando creás el equipo.
              </p>
            </>
          ) : precioPro ? (
            /*
             * EL PRECIO, UNA SOLA VEZ. Es el unico lugar de la pantalla donde se ve el importe: en la
             * tarjeta del plan y arriba del selector de metodo aparecia dos veces, con el tachado y la
             * promo, y en un telefono eran tres numeros. Los dos valores salen CALCULADOS del plan.
             */
            <div className="alta-equipo-pasos__precio">
              {promoPrimerMes ? (
                <p className="alta-equipo-pasos__precio-antes">
                  {precioProAntes ? <del>{precioProAntes}</del> : null}
                  <em>{etiquetaDePrimerMes(promoPrimerMes)}</em>
                </p>
              ) : null}
              <p className="alta-equipo-pasos__precio-final">
                <strong>{precioPro}</strong>
                <span>por mes</span>
              </p>
            </div>
          ) : (
            <p className="alta-equipo-pasos__guia">El precio se confirma al activarlo.</p>
          )}
          <ul className="alta-equipo-pasos__incluye">
            <li>
              <Check aria-hidden size={14} /> Competir en cualquier copa
            </li>
            <li>
              <Check aria-hidden size={14} /> Escudo, fotos e identidad premium
            </li>
            {proIncluye.map((item) => (
              <li key={item}>
                <Check aria-hidden size={14} /> {item}
              </li>
            ))}
          </ul>
          {primerMesYaUsado && !conCredito ? (
            <p className="alta-equipo-pasos__guia">Ya usaste el descuento del primer mes: va el precio normal.</p>
          ) : null}
        </section>
        {!conCredito ? (
          <div className="alta-equipo-pasos__sinpro">
            <button
              className="alta-equipo-pasos__sinpro-boton"
              disabled={creando}
              onClick={() => { void continuarSinPro(); }}
              style={{ background: "transparent", color: "inherit", border: "1px solid currentColor", borderRadius: 12, padding: "10px 16px", fontWeight: 600, opacity: creando ? 0.6 : 1 }}
              type="button"
            >
              {creando ? "Creando el equipo" : "Crear mi equipo sin pagar"}
            </button>
            <p className="alta-equipo-pasos__guia">
              Tu equipo queda creado y sirve para amistosos. Para competir en copas hace falta activar Equipo Pro.
            </p>
          </div>
        ) : null}
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      {/*
        PASO 3. EL PIE SE CALLA Y HABLA EL CUERPO: los DOS metodos (Mercado Pago / Transferencia) son la
        unica accion de la pantalla. Mercado Pago arranca el pago DIRECTO; Transferencia monta la consola de
        pago con el equipo fijo Y el metodo (lo que hoy falta), que es lo que hace aparecer el boton de enviar.
      */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 2}>
        {planEquipoPro ? (
          <section className="alta-equipo-pasos__cobro" aria-label="Cómo pagar Equipo Pro">
            <span className="alta-equipo-pasos__plan-eyebrow">
              <Sparkles aria-hidden size={14} /> Equipo Pro para {equipo?.nombre ?? equipoExistente?.nombre ?? nombre.trim()}
            </span>
            {/* Los DOS metodos. Con un pago pendiente este paso ni se alcanza: el asistente ya devolvio el
                bloque del pago arriba, asi que aca no hace falta el aviso de "continuá o cancelá". */}
            {!consolaDePago ? (
              <div className="invitacion-wizard__pago-botones invitacion-wizard__pago-botones--metodos">
                {/*
                  EL BOTON ES LA MARCA, Y EL NOMBRE VA AFUERA (16/10/2026). Palabras del dueno: "que el
                  boton sea solo el logo de Mercado Pago y el otro solo el billete, y fuera del boton diga
                  'Mercado Pago' y el otro 'Transferencia', en pequeno". El texto sale del boton para que
                  lo que se toca sea la marca y no una marca con leyenda adentro.
                  El nombre accesible no se pierde: va en `aria-label`, que es lo que lee el lector de
                  pantalla cuando el boton ya no tiene texto visible.
                */}
                {mercadoPagoDisponible ? (
                  <div className="invitacion-wizard__metodo">
                    <button
                      aria-label="Pagar con Mercado Pago"
                      className="alta-pasos__seguir"
                      onClick={() => { void pagarConMercadoPago(); }}
                      type="button"
                    >
                      <MercadoPagoBrandMark />
                    </button>
                    <small>Mercado Pago</small>
                  </div>
                ) : null}
                <div className="invitacion-wizard__metodo">
                  <button
                    aria-label="Pagar con transferencia"
                    className="invitacion-wizard__pago-alt"
                    onClick={() => { void pagarConTransferencia(); }}
                    type="button"
                  >
                    <Banknote aria-hidden size={26} />
                  </button>
                  <small>Transferencia</small>
                </div>
              </div>
            ) : null}
            {/* Mientras la preferencia se arma: una linea, y el doble toque bloqueado por `abriendoPago`. */}
            {abriendoPago ? (
              <p className="alta-equipo-pasos__guia" role="status">
                <LoaderCircle aria-hidden className="button-spinner" size={14} /> Te estamos llevando a Mercado Pago…
              </p>
            ) : null}
            {!mercadoPagoDisponible ? (
              <p className="alta-equipo-pasos__guia">Mercado Pago no está disponible todavía: elegí Transferencia.</p>
            ) : null}
          </section>
        ) : (
          /*
            SIN PRECIO CONFIRMADO, UNA SALIDA HONESTA (13/10/2026). Nada de "nada que pagar" ni de "gratis":
            el equipo quedo creado SIN Equipo Pro y NO puede competir hasta activarlo. La salida al cierre la
            da el boton "Continuar" del pie.
          */
          <section className="alta-equipo-pasos__plan" aria-label="Equipo creado sin Equipo Pro">
            <span className="alta-equipo-pasos__plan-eyebrow">
              <ShieldCheck aria-hidden size={14} /> Sin precio confirmado
            </span>
            <h3>El precio se confirma al activarlo</h3>
            <p className="alta-equipo-pasos__guia">
              No pudimos confirmar el precio. Si seguís, el equipo queda creado sin Equipo Pro: no puede
              competir hasta activarlo.
            </p>
          </section>
        )}
        {/* La consola de transferencia, montada abajo con el mismo criterio que `invitacion-pro-pago`. */}
        {/*
          EL PASO 3 DE TRANSFERENCIA TIENE UN SOLO ESTADO (13/10/2026).

          El defecto medido por el dueno: despues de enviar el comprobante, la pantalla mostraba TRES
          cosas a la vez -el aviso de que el comprobante esta en revision, la tarjeta "SOLICITUD EN
          REVISION" con "Preparar nuevo intento" y el formulario de transferencia invitando a enviar OTRO-.
          Aca se separa en dos estados EXCLUYENTES, cada uno con su condicion completa:

            - Se envio en ESTA pantalla (`pagoDeEsteIntento`): SOLO el aviso de que esta en revision, con
              la salida para ver los datos de la transferencia (`InlinePaymentAccount`). Sin el formulario
              y sin "Preparar nuevo intento", que es de otro contexto (la invitacion).
            - No se envio nada en ESTE intento: SOLO el formulario de transferencia, sin ningun cartel de
              "ya recibimos". Y esa consola mira `datosDeLaConsola`, sin los pendientes de otro intento.
        */}
        {/*
          VOLVER A LOS DOS METODOS (16/10/2026). Pedido del dueno: "si el usuario vuelve atras desde
          transferencia, vuelve a donde esta tambien Mercado Pago". Al elegir un metodo la pareja se
          esconde -elegir es comprometerse con uno-, asi que hace falta la puerta de vuelta: sin esto,
          quien abre la transferencia y se arrepiente queda encerrado en ella.
        */}
        {consolaDePago ? (
          <div className="invitacion-wizard__pago-botones">
            <button
              className="invitacion-wizard__pago-alt"
              onClick={() => setConsolaDePago(false)}
              type="button"
            >
              <ChevronLeft aria-hidden size={16} />
              Volver a los métodos de pago
            </button>
          </div>
        ) : null}
        {consolaDePago && pagoDeEsteIntento ? (
          <section
            className="alta-equipo-pasos__pago alta-equipo-pasos__revision"
            aria-label="Comprobante de transferencia en revisión"
          >
            <span className="alta-equipo-pasos__plan-eyebrow">
              <Clock3 aria-hidden size={14} /> Comprobante en revisión
            </span>
            <h3>Ya enviamos tu comprobante</h3>
            <p className="alta-equipo-pasos__guia">{resumenPagoPendiente(pagoDeEsteIntento)}</p>
            {verDatosTransferencia ? (
              <InlinePaymentAccount amount={pagoDeEsteIntento.amount} periodLabel="mes" />
            ) : null}
            <div className="invitacion-wizard__pago-botones">
              <button
                className="invitacion-wizard__pago-alt"
                onClick={() => setVerDatosTransferencia((actual) => !actual)}
                type="button"
              >
                <Banknote aria-hidden size={16} />
                {verDatosTransferencia ? "Ocultar los datos de la transferencia" : "Ver los datos de la transferencia"}
              </button>
            </div>
          </section>
        ) : null}
        {consolaDePago && !pagoDeEsteIntento ? (
          <section className="alta-equipo-pasos__pago" id="alta-equipo-pro-pago">
            <PaymentConsole data={datosDeLaConsola} planCodes={["team_pro"]} />
          </section>
        ) : null}
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      {/* PASO 4: LO QUE QUEDO Y EL PASO SIGUIENTE. Sin pie: las acciones son las del cierre. */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 3}>
        <div className="torneo-creado">
          <div className="torneo-creado__sello">
            <Check size={22} />
          </div>
          <strong>{pagoEnCamino ? "Tu pago quedó en camino" : "Listo, tu equipo está creado"}</strong>
          <span className="torneo-creado__nombre">{equipo?.nombre ?? nombre.trim()}</span>
          <small>
            {conCredito
              ? "Quedó Pro con el beneficio que ya tenías acreditado: escudo, fotos y copas habilitados."
              : pagoEnCamino
                ? "Apenas se acredite, el equipo queda Pro: escudo, fotos y copas."
                : planEquipoPro
                  ? "Activá Equipo Pro para competir en copas."
                  : "El equipo quedó creado sin Equipo Pro: no puede competir hasta activarlo."}
          </small>
        </div>

        {/* EL RESUMEN LLEVA SOLO DATOS QUE YA EXISTEN: si un dato no esta, su fila no esta. */}
        <section className="alta-equipo-pasos__resumen">
          <h3>Tu equipo quedó así</h3>
          <ul className="alta-equipo-pasos__resumen-lista">
            {resumen.map((fila) => (
              <li key={fila.etiqueta}>
                <span>{fila.etiqueta}</span>
                <strong>{fila.valor}</strong>
              </li>
            ))}
            {invitados > 0 ? (
              <li>
                <span>Invitados</span>
                <strong>{invitados}</strong>
              </li>
            ) : null}
          </ul>
        </section>

        {/* EL PLANTEL SE INVITA DESDE ACA, PERO SOLO SI EL EQUIPO YA EXISTE. Con el pago en camino todavia no
            hay equipo ni id: se dice, en vez de dibujar un link sin destino (`buildPositionInviteHref` devuelve
            vacio si no hay `teamCode`). */}
        <section className="alta-equipo-pasos__cierre">
          <h3>¿Quiénes juegan?</h3>
          {equipo ? (
            <>
              <p className="alta-equipo-pasos__guia">
                Invitá a tus jugadores: cada uno carga su ficha desde el link.
              </p>
              <div className="alta-equipo-pasos__invitaciones">
                {["Arquero", "Defensa", "Volante", "Delantero"].map((puesto) => {
                  const href = buildPositionInviteHref({
                    origin,
                    position: puesto,
                    teamCode: equipo.id,
                    teamName: equipo.nombre,
                    teamProActive: pagoEnCamino
                  });
                  return (
                    <a
                      className="alta-equipo-pasos__invitar"
                      href={href || undefined}
                      key={puesto}
                      onClick={() => setInvitados((cuenta) => cuenta + 1)}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <UserPlus size={15} />
                      Invitar un {puesto.toLowerCase()}
                    </a>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="alta-equipo-pasos__guia">
              Apenas se acredite el pago creamos tu equipo y vas a poder invitar al plantel.
            </p>
          )}
          <div className="alta-equipo-pasos__acciones">
            <a className="alta-equipo-pasos__destino" href="/app?tab=matches">
              <Trophy aria-hidden size={15} /> Ir a amistosos
            </a>
            <a className="alta-equipo-pasos__destino" href="/app?tab=league">
              <Banknote aria-hidden size={15} /> Ir a torneos
            </a>
          </div>
        </section>
      </div>

      {/*
        UN SOLO BOTON PRINCIPAL POR PANTALLA, Y EL PASO DE PAGO SIN PIE.
        En el paso de cierre las acciones son las del cierre, asi que el pie no se dibuja: un "Seguir"
        despues de terminar no lleva a ningun lado. Y en el paso de pago el principal NO existe cuando hay
        algo que pagar (`principal === null`): los dos botones son los del cuerpo.
      */}
      {paso < 3 ? (
        <div className={`alta-pasos__pie ${bloqueo ? "alta-pasos__pie--aviso" : ""}`}>
          {paso > 0 ? (
            <button
              className="alta-pasos__atras"
              onClick={() => {
                setBloqueo("");
                /*
                 * EN MODO `soloPago` NO SE LE PIDE AL HISTORIAL, SE SALE.
                 *
                 * El "Volver" normal es el mismo atras del sistema (`window.history.back()`), porque en el
                 * asistente cada paso deja su entrada y volver tiene que deshacer ese paso. Pero en `soloPago`
                 * no hay pasos anteriores: el asistente arranca en el cobro, asi que pedirle al historial
                 * seria volver a una pantalla que nunca se mostro -o salirse del pago de golpe y sin aviso-.
                 * Y no quedarse en "Volver" mudo: en este modo volver es salir del cobro, que es lo que la
                 * persona esta pidiendo.
                 */
                if (soloPago) {
                  if (onSalir) onSalir();
                  return;
                }
                window.history.back();
              }}
              type="button"
            >
              Volver
            </button>
          ) : (
            <button className="alta-pasos__atras" onClick={onSalir} type="button">
              <ChevronLeft size={15} /> Volver
            </button>
          )}
          {principal ? (
            <button
              className="alta-pasos__seguir"
              onClick={principal.onClick}
              type="button"
            >
              {principal.pendiente ? <LoaderCircle className="button-spinner" size={15} /> : null}
              {principal.pendiente ? "Creando el equipo" : principal.etiqueta}
            </button>
          ) : null}
          {bloqueo ? <small className="alta-equipo-pasos__bloqueo">{bloqueo}</small> : null}
        </div>
      ) : null}
    </div>
  );
}
