"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Check, ChevronLeft, LoaderCircle, ShieldCheck, Sparkles, Trophy, UserPlus } from "lucide-react";

import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { CreatorPaymentCard } from "@/components/payment-plan-forms";
import { etiquetaDePrimerMes, formatPaymentMoney, type PaymentPlan } from "@/lib/payments";
import type { ArenaData } from "@/lib/types";
import { buildPositionInviteHref } from "@/lib/use-team-player-invite";

/**
 * CREAR UN EQUIPO, EN CUATRO PASOS (12/10/2026).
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
 *   2. DOS FORMULARIOS pidiendo lo mismo: Nombre/Sigla/Barrio en el alta gratis (`arena-actions.tsx`) y otra
 *      vez adentro de la tarjeta Pro (`payment-plan-forms.tsx`). Quien elegia Pro escribia todo de nuevo.
 *   3. DOS ENTRADAS que crean un equipo (el alta gratis y el `insert` de la tarjeta Pro): cualquiera de las
 *      dos creaba un equipo, sin un solo lugar que fuera la verdad.
 *   4. CUATRO TITULOS para la misma zona ("Crea tu equipo", "No hay equipo propio", "Crear o elegir equipo",
 *      "Equipo Pro"). Y de fondo: guardar RECARGABA la pantalla (`arena-actions.tsx`).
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
 *     apilados). El CSS de `.alta-equipo-pasos__paso[hidden]` es la regla de autor que le gana al
 *     `display: grid` del contenedor: sin ella el `hidden` del markup es decorativo y vuelve el apilado.
 *   - UN SOLO BOTON PRINCIPAL por pantalla, y el PIE SE CALLA en el paso de pago: ahi los dos metodos viven
 *     en el cuerpo, dentro del formulario de cobro que ya existe.
 *   - "Volver" en el pie y EL ATRAS DEL TELEFONO retrocediendo un paso (listener de `popstate`).
 *   - NUNCA UN BOTON GRIS: si no se puede seguir, el motivo se escribe al lado del boton.
 *   - Copia corta: ~10 palabras por pantalla.
 *
 * ---------------------------------------------------------------------------
 * LOS CUATRO PASOS
 * ---------------------------------------------------------------------------
 *
 *   1. "Tu club"     -> UNA sola vez: Nombre (obligatorio), Sigla y Barrio. No recarga: guarda y sigue.
 *   2. "Tu equipo"   -> que es GRATIS (plantel, amistosos) y que suma Equipo Pro. Aca se toma la decision.
 *                       El precio aparece UNA sola vez, y es el de la unica fuente (`billing_plan_settings`).
 *   3. "Equipo Pro"  -> el bloque de precio + los DOS metodos (Mercado Pago / Transferencia) EN EL CUERPO,
 *                       con el pie callado y el boton apareciendo con el metodo elegido. Si eligio gratis,
 *                       este paso es la confirmacion de crear el equipo sin costo.
 *   4. "Listo"       -> que quedo activo y el paso siguiente real: invitar al plantel, ir a amistosos o a
 *                       torneos.
 *
 * ---------------------------------------------------------------------------
 * LO QUE NO SE TOCA: EL COBRO
 * ---------------------------------------------------------------------------
 *
 * El paso 3 NO reescribe el pago. Monta `CreatorPaymentCard` con `soloElAlta` -el MISMO formulario de
 * Equipo Pro, sin la tarjeta que repite el precio- y con el equipo ya creado. Adentro, ese formulario usa
 * las piezas compartidas de siempre (`PaymentMethodChoice`, `InlinePaymentAccount`, `ProofField`) y la
 * funcion compartida `iniciarCheckoutEquipoPro`. Como el equipo viaja resuelto (`equipoFijo`), el cobro NO
 * vuelve a pedir nombre, sigla ni barrio: ese era el formulario duplicado.
 *
 * El equipo se crea por la puerta que ya existe (`POST /api/teams`), UNA sola vez y SIN RECARGAR la
 * pantalla. Con `router.refresh()` el servidor vuelve a leer los datos y la pestaña muestra el club nuevo.
 *
 * Este archivo vive aparte de la pantalla grande por el tope de peso de `components/arena-experience.tsx`
 * (270.000 bytes, vigilado por varias pruebas): la pantalla grande solo lo monta.
 */

/** Las cuatro paradas, en el orden en que la persona resuelve el problema. */
const PASOS = [
  { titulo: "Tu club", pregunta: "¿Cómo se llama tu club?" },
  { titulo: "Tu equipo", pregunta: "Armá la identidad de tu club" },
  { titulo: "Equipo Pro", pregunta: "Activá Equipo Pro" },
  { titulo: "Listo", pregunta: "Listo, tu club está creado" }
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

/** Los dos caminos de la decision del paso 2. */
type Camino = "pro" | "gratis";

export function AltaDeEquipoPasos({
  data,
  planEquipoPro,
  primerMesYaUsado = false,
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
  onListo?: () => void;
  onSalir?: () => void;
}) {
  const [paso, setPaso] = useState(0);
  const [nombre, setNombre] = useState("");
  const [sigla, setSigla] = useState("");
  const [barrio, setBarrio] = useState("");
  const [camino, setCamino] = useState<Camino | null>(null);
  const [equipo, setEquipo] = useState<{ id: string; nombre: string } | null>(null);
  const [creando, setCreando] = useState(false);
  const [bloqueo, setBloqueo] = useState("");
  const [error, setError] = useState("");
  const [pagoEnCamino, setPagoEnCamino] = useState(false);
  const [origin, setOrigin] = useState("");
  const [invitados, setInvitados] = useState(0);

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

  /* El precio y lo que incluye, siempre de la unica fuente. Nunca un numero escrito a mano. */
  const precioPro = planEquipoPro && planEquipoPro.amount > 0 ? formatPaymentMoney(planEquipoPro.amount) : null;
  const precioProAntes = planEquipoPro?.regularAmount ? formatPaymentMoney(planEquipoPro.regularAmount) : null;
  const promoPrimerMes = planEquipoPro?.promotion?.firstMonthOnly ? planEquipoPro.promotion.discountValue : null;
  const proIncluye = planEquipoPro?.features ?? [];

  /*
   * EL EQUIPO SE CREA UNA SOLA VEZ, POR LA PUERTA QUE YA EXISTE.
   *
   * `POST /api/teams` es la MISMA ruta que usa el alta de la app y el alta dentro de la invitacion: no hay
   * una segunda forma de crear un equipo. La guarda (`equipo`) hace que volver un paso y seguir no cree
   * dos clubes. Y no hay `window.location.reload()`: guardar NO recarga la pantalla.
   */
  async function crearEquipo() {
    if (equipo) return equipo;
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) throw new Error("Poné el nombre del club.");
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
    if (!nombre.trim()) return setBloqueo("Poné el nombre del club: es lo único que no se puede completar después.");
    setBloqueo("");
    setError("");
    setPaso(1);
  }

  /*
   * LA DECISION DEL PASO 2. Elegir Pro crea el club ANTES de pedir la plata: el derecho de Equipo Pro vive
   * en `account_entitlements` con `target_type = team` y `target_id = <equipo>`, asi que sin el equipo
   * creado el pago quedaria atado a nada. Es el mismo orden que el asistente de invitacion.
   */
  async function elegirPro() {
    setBloqueo("");
    setError("");
    setCreando(true);
    try {
      await crearEquipo();
      setCamino("pro");
      setPaso(2);
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  /* EL CAMINO GRATIS ES DE PRIMERA: es el que mas gente toma y era el que estaba escondido en un pliegue. */
  function elegirGratis() {
    setBloqueo("");
    setError("");
    setCamino("gratis");
    setPaso(2);
  }

  /* EL PASO 3 DEL CAMINO GRATIS: la confirmacion que crea el club, sin costo y sin recargar. */
  async function confirmarGratis() {
    setBloqueo("");
    setCreando(true);
    try {
      await crearEquipo();
      setPaso(3);
      onListo?.();
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  /*
   * EL COBRO SE ABRE CON EL EQUIPO YA RESUELTO. `CreatorPaymentCard` escucha `fulbito:open-payment-plan`
   * (el evento que ya usa el asistente de invitacion) y con `targetId` deja el formulario de Equipo Pro con
   * el equipo fijo: no vuelve a preguntar nombre, sigla ni barrio.
   */
  useEffect(() => {
    if (paso !== 2 || camino !== "pro" || !equipo) return;
    window.dispatchEvent(
      new CustomEvent("fulbito:open-payment-plan", {
        detail: { planCode: "team_pro", targetId: equipo.id, teamName: equipo.nombre }
      })
    );
  }, [paso, camino, equipo]);

  /*
   * EL TITULO Y LA CONSIGNA DE CADA PASO. Cuando el camino es el GRATIS, el paso 3 no habla de un pago que
   * no existe: lleva su propio rotulo ("Sin costo"), igual que el paso de club del asistente de invitacion.
   */
  const tituloDePaso = (indice: number) => (indice === 2 && camino === "gratis" ? "Sin costo" : PASOS[indice].titulo);
  const preguntaDePaso = (indice: number) =>
    indice === 2 && camino === "gratis" ? "Creá tu club sin costo" : PASOS[indice].pregunta;

  /*
   * EL BOTON PRINCIPAL DE CADA PANTALLA. Existe UNO solo por paso, y el paso de pago no tiene ninguno en el
   * pie: la decision vive en el cuerpo, con los dos metodos. Un boton que no puede hacer su trabajo no se
   * dibuja gris: o no existe, o el motivo se escribe al lado (`alta-equipo-pasos__bloqueo`).
   */
  const principal = (() => {
    if (paso === 0) {
      return { etiqueta: "Seguir", onClick: seguirAlEquipo, pendiente: false };
    }
    if (paso === 1) {
      return { etiqueta: "Activar Equipo Pro", onClick: () => { void elegirPro(); }, pendiente: creando };
    }
    if (paso === 2 && camino === "gratis") {
      return { etiqueta: "Crear mi equipo", onClick: () => { void confirmarGratis(); }, pendiente: creando };
    }
    if (paso === 2 && camino === "pro" && !planEquipoPro) {
      /*
       * SI EL PRECIO NO SE PUDO LEER, NADIE QUEDA ENCERRADO (13/10/2026).
       *
       * El paso de pago monta el cobro SOLO si el plan existe. Cuando `planEquipoPro` llega en `null` -los
       * ajustes de precio no se pudieron leer de la base- ese paso se queda con la linea "estamos preparando
       * el cobro" y sin ningun boton: quien acababa de elegir Equipo Pro tenia el club YA CREADO -`elegirPro`
       * lo crea antes de pedir la plata- y ninguna salida de la pantalla. Volver un paso no ayudaba: el paso 2
       * ya estaba decidido.
       *
       * La salida es el camino que SIEMPRE esta disponible y no depende de ningun precio: seguir sin costo.
       * Y se corrige el camino, no solo el paso, porque el cierre habla distinto segun el camino -con `pro`
       * diria "tu pago quedo en camino" de un pago que nunca se inicio-. Con `gratis` el cierre dice la verdad:
       * el club quedo creado y Equipo Pro se activa cuando se quiera.
       */
      return {
        etiqueta: "Seguir gratis",
        onClick: () => {
          setCamino("gratis");
          setPaso(3);
          onListo?.();
        },
        pendiente: false
      };
    }
    return null;
  })();

  /* El resumen de lo que quedo activo, con el dato que existe. Nunca una fila con un campo vacio. */
  const resumen = useMemo(() => {
    const filas: { etiqueta: string; valor: string }[] = [];
    if (equipo?.nombre) filas.push({ etiqueta: "Tu club", valor: equipo.nombre });
    if (barrio.trim()) filas.push({ etiqueta: "Barrio", valor: barrio.trim() });
    filas.push(
      camino === "pro"
        ? { etiqueta: "Equipo Pro", valor: pagoEnCamino ? "Pago en camino" : "En activación" }
        : { etiqueta: "Plan", valor: "Gratis" }
    );
    return filas;
  }, [barrio, camino, equipo, pagoEnCamino]);

  return (
    <div className="alta-equipo-pasos">
      <header className="alta-pasos__cabecera">
        <div className="alta-pasos__cuenta">
          <span>
            Paso {paso + 1} <b>de {PASOS.length}</b> · {tituloDePaso(paso)}
          </span>
          <div
            aria-valuemax={PASOS.length}
            aria-valuemin={1}
            aria-valuenow={paso + 1}
            className="alta-pasos__barra"
            role="progressbar"
          >
            {PASOS.map((_, indice) => (
              <i className={indice <= paso ? "is-hecho" : ""} key={indice} />
            ))}
          </div>
        </div>
        <strong>{preguntaDePaso(paso)}</strong>
      </header>

      {/*
        LOS PASOS NO SE DESMONTAN. Se dibujan siempre y solo se muestra uno: si el navegador sacara del
        arbol los campos que no tienen `value` de React, lo cargado se perderia.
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

      {/* PASO 2: LA DECISION. Que es gratis y que suma Pro, con el precio UNA sola vez. */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 1}>
        <section className="alta-equipo-pasos__plan" aria-label="Plan gratuito">
          <span className="alta-equipo-pasos__plan-eyebrow">
            <ShieldCheck aria-hidden size={14} /> Incluido siempre
          </span>
          <h3>Tu club, gratis</h3>
          <ul className="alta-equipo-pasos__incluye">
            <li>
              <Check aria-hidden size={14} /> Plantel completo
            </li>
            <li>
              <Check aria-hidden size={14} /> Amistosos
            </li>
          </ul>
        </section>

        <section className="alta-equipo-pasos__plan is-pro" aria-label="Equipo Pro">
          <span className="alta-equipo-pasos__plan-eyebrow">
            <Sparkles aria-hidden size={14} /> Equipo Pro
          </span>
          <h3>Sumale lo premium</h3>
          {precioPro ? (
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
            {proIncluye.map((item) => (
              <li key={item}>
                <Check aria-hidden size={14} /> {item}
              </li>
            ))}
          </ul>
          {primerMesYaUsado ? (
            <p className="alta-equipo-pasos__guia">Ya usaste el descuento del primer mes: va el precio normal.</p>
          ) : null}
        </section>
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      {/*
        PASO 3. CON EQUIPO PRO, EL PIE SE CALLA Y HABLA EL CUERPO: el bloque de precio y los DOS metodos
        (Mercado Pago / Transferencia) son el formulario de cobro que ya existe, montado SIN la tarjeta que
        repite el precio (`soloElAlta`) y con el equipo ya creado (`equipoFijo`, por el evento de arriba).
        Si el camino es el GRATIS, este paso es la confirmacion de crear el club sin costo.
      */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 2}>
        {camino === "pro" ? (
          equipo && planEquipoPro ? (
            <section className="alta-equipo-pasos__cobro" aria-label="Cómo pagar Equipo Pro">
              <span className="alta-equipo-pasos__plan-eyebrow">
                <Sparkles aria-hidden size={14} /> Equipo Pro para {equipo.nombre}
              </span>
              <CreatorPaymentCard
                data={data}
                plan={planEquipoPro}
                soloElAlta
                onCancelled={() => undefined}
                onCreated={() => {
                  setPagoEnCamino(true);
                  setPaso(3);
                  onListo?.();
                }}
              />
              {/*
                SI MERCADO PAGO NO ESTA DISPONIBLE, SE DICE EN UNA LINEA. La marca de Mercado Pago es la
                oficial (`MercadoPagoBrandMark`), la misma que dibuja el formulario: aca se usa solo como
                referencia del metodo del que se habla.
              */}
              <p className="alta-equipo-pasos__guia">
                <MercadoPagoBrandMark /> o transferencia: elegí el método y el botón aparece.
              </p>
            </section>
          ) : (
            <p className="alta-equipo-pasos__guia">Estamos preparando el cobro de tu club…</p>
          )
        ) : (
          <section className="alta-equipo-pasos__plan" aria-label="Confirmar el club gratis">
            <span className="alta-equipo-pasos__plan-eyebrow">
              <ShieldCheck aria-hidden size={14} /> Sin costo
            </span>
            <h3>Crear mi equipo es gratis</h3>
            <p className="alta-equipo-pasos__guia">Tu club existe, juega amistosos y carga el plantel. Nada que pagar.</p>
            <ul className="alta-equipo-pasos__incluye">
              <li>
                <Check aria-hidden size={14} /> {nombre.trim() || "Tu club"} queda creado
              </li>
              <li>
                <Check aria-hidden size={14} /> Podés activar Equipo Pro cuando quieras
              </li>
            </ul>
          </section>
        )}
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      {/* PASO 4: LO QUE QUEDO ACTIVO Y EL PASO SIGUIENTE. Sin pie: las acciones son las del cierre. */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 3}>
        <div className="torneo-creado">
          <div className="torneo-creado__sello">
            <Check size={22} />
          </div>
          <strong>{camino === "pro" ? (pagoEnCamino ? "Tu pago quedó en camino" : "Tu club quedó listo") : "Listo, tu club está creado"}</strong>
          <span className="torneo-creado__nombre">{equipo?.nombre ?? nombre.trim()}</span>
          <small>
            {camino === "pro"
              ? "Apenas se acredite, el club queda Pro: escudo, fotos y copas."
              : "Club gratis: ya podés cargar el plantel y jugar amistosos."}
          </small>
        </div>

        {/* EL RESUMEN LLEVA SOLO DATOS QUE YA EXISTEN: si un dato no esta, su fila no esta. */}
        <section className="alta-equipo-pasos__resumen">
          <h3>Tu club quedó así</h3>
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

        {/* EL PLANTEL SE INVITA DESDE ACA, Y ES GRATIS. El link por puesto es el de siempre. */}
        <section className="alta-equipo-pasos__cierre">
          <h3>¿Quiénes juegan?</h3>
          <p className="alta-equipo-pasos__guia">
            Invitá a tus jugadores (<strong>gratis</strong>): cada uno carga su ficha desde el link.
          </p>
          <div className="alta-equipo-pasos__invitaciones">
            {["Arquero", "Defensa", "Volante", "Delantero"].map((puesto) => {
              const href = buildPositionInviteHref({
                origin,
                position: puesto,
                teamCode: equipo?.id ?? "",
                teamName: equipo?.nombre ?? nombre.trim(),
                teamProActive: camino === "pro"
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
        algo que pagar (`principal === null`): el unico boton es el del formulario de cobro.
      */}
      {paso < 3 ? (
        <div className={`alta-pasos__pie ${bloqueo ? "alta-pasos__pie--aviso" : ""}`}>
          {paso > 0 ? (
            <button
              className="alta-pasos__atras"
              onClick={() => {
                setBloqueo("");
                /* El "Volver" de la pantalla es EL MISMO atras del sistema: se le pide al historial. */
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
              {principal.pendiente ? "Creando el club" : principal.etiqueta}
            </button>
          ) : null}
          {/* El camino gratis es de primera: una salida visible del paso de la decision, sin gritar. */}
          {paso === 1 ? (
            <button className="alta-equipo-pasos__gratis" onClick={elegirGratis} type="button">
              Seguir gratis
            </button>
          ) : null}
          {bloqueo ? <small className="alta-equipo-pasos__bloqueo">{bloqueo}</small> : null}
        </div>
      ) : null}
    </div>
  );
}
