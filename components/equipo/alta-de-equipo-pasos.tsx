"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Check, ChevronLeft, LoaderCircle, ShieldCheck, Sparkles, Trophy, UserPlus } from "lucide-react";

import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { canUseMercadoPagoCheckout, iniciarCheckoutEquipoPro } from "@/components/payment-plan-form-utils";
import { PaymentConsole } from "@/components/payment-console";
import { etiquetaDePrimerMes, formatPaymentMoney, type PaymentPlan } from "@/lib/payments";
import type { ArenaData } from "@/lib/types";
import { buildPositionInviteHref } from "@/lib/use-team-player-invite";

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

/** Las cuatro paradas, en el orden en que la persona resuelve el problema. */
const PASOS = [
  { titulo: "Tu equipo", pregunta: "¿Cómo se llama tu equipo?" },
  { titulo: "Tu equipo", pregunta: "Armá la identidad de tu equipo" },
  { titulo: "Equipo Pro", pregunta: "Activá Equipo Pro" },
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
  const [equipo, setEquipo] = useState<{ id: string; nombre: string } | null>(null);
  const [creando, setCreando] = useState(false);
  const [bloqueo, setBloqueo] = useState("");
  const [error, setError] = useState("");
  const [pagoEnCamino, setPagoEnCamino] = useState(false);
  /* Mercado Pago abriendose: es el estado de espera que bloquea el doble toque y avisa en pantalla. */
  const [abriendoPago, setAbriendoPago] = useState(false);
  /* La consola de transferencia, montada abajo del paso de pago recien cuando se toca "Transferencia". */
  const [consolaDePago, setConsolaDePago] = useState(false);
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

  /* Si Mercado Pago no esta habilitado, su boton NO se dibuja y se explica por que: nunca un boton muerto. */
  const mercadoPagoDisponible = canUseMercadoPagoCheckout("monthly", data.user);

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
   * LA DECISION DEL PASO 2. Elegir Pro crea el equipo ANTES de pedir la plata: el derecho de Equipo Pro vive
   * en `account_entitlements` con `target_type = team` y `target_id = <equipo>`, asi que sin el equipo
   * creado el pago quedaria atado a nada. Es el mismo orden que el asistente de invitacion.
   */
  async function elegirPro() {
    setBloqueo("");
    setError("");
    setCreando(true);
    try {
      await crearEquipo();
      setPaso(2);
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  /*
   * SI EL PRECIO NO SE PUDO LEER, NADIE QUEDA ENCERRADO (13/10/2026).
   *
   * El paso de pago monta los dos metodos SOLO si el plan existe. Cuando `planEquipoPro` llega en `null` -los
   * ajustes de precio no se pudieron leer de la base- ese paso se quedaria sin ningun boton, y quien acababa
   * de elegir Equipo Pro tenia el equipo YA CREADO. La salida honesta es seguir al cierre: el equipo quedo
   * creado SIN Equipo Pro y no puede competir hasta activarlo.
   */
  function continuarSinPro() {
    setBloqueo("");
    setPaso(3);
    onListo?.();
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
   * `arena-experience.tsx`). Mientras arranca, `abriendoPago` muestra la linea "Te estamos llevando a
   * Mercado Pago…" y bloquea el doble toque. Si falla, el motivo se escribe en `bloqueo`.
   */
  async function pagarConMercadoPago() {
    if (!equipo || !planEquipoPro || abriendoPago) return;
    setBloqueo("");
    setError("");
    setAbriendoPago(true);
    try {
      await iniciarCheckoutEquipoPro({
        plan: planEquipoPro,
        targetId: equipo.id,
        teamName: equipo.nombre,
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
   * TRANSFERENCIA monta la consola de pago con el EQUIPO FIJO y CON EL METODO: emite `fulbito:open-payment-plan`
   * con `metodo: "transferencia"`. Ese es el dato que faltaba: con el, `CreatorPaymentCard` setea
   * `metodoFijo="transferencia"` (`payment-plan-forms.tsx:2398`) y aparece el boton de enviar. Mismo criterio
   * que `invitacion-pro-pago` en `arena-experience.tsx`: la consola se monta en su `<section>` y se hace scroll
   * hacia ahi.
   */
  function pagarConTransferencia() {
    if (!equipo) return;
    setBloqueo("");
    setError("");
    setConsolaDePago(true);
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("fulbito:open-payment-plan", {
          detail: { planCode: "team_pro", targetId: equipo.id, teamName: equipo.nombre, metodo: "transferencia" }
        })
      );
      document.getElementById("alta-equipo-pro-pago")?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 80);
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
  const principal = (() => {
    if (paso === 0) {
      return { etiqueta: "Seguir", onClick: seguirAlEquipo, pendiente: false };
    }
    if (paso === 1) {
      return { etiqueta: "Activar Equipo Pro", onClick: () => { void elegirPro(); }, pendiente: creando };
    }
    if (paso === 2 && !planEquipoPro) {
      /* Sin precio confirmado, la unica salida honesta es seguir: el equipo quedo creado, sin Pro. */
      return { etiqueta: "Continuar", onClick: continuarSinPro, pendiente: false };
    }
    return null;
  })();

  return (
    <div className="alta-equipo-pasos">
      <header className="alta-pasos__cabecera">
        <div className="alta-pasos__cuenta">
          <span>
            Paso {paso + 1} <b>de {PASOS.length}</b> · {PASOS[paso].titulo}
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
        <strong>{PASOS[paso].pregunta}</strong>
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

      {/* PASO 2: QUE AGREGA EQUIPO PRO. Una sola tarjeta, sin comparar contra un camino que no existe. */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 1}>
        <section className="alta-equipo-pasos__plan is-pro" aria-label="Equipo Pro">
          <span className="alta-equipo-pasos__plan-eyebrow">
            <Sparkles aria-hidden size={14} /> Equipo Pro
          </span>
          <h3>Sumá Equipo Pro a tu equipo</h3>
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
            <li>
              <Check aria-hidden size={14} /> Escudo, fotos e identidad premium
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
        PASO 3. EL PIE SE CALLA Y HABLA EL CUERPO: los DOS metodos (Mercado Pago / Transferencia) son la
        unica accion de la pantalla. Mercado Pago arranca el pago DIRECTO; Transferencia monta la consola de
        pago con el equipo fijo Y el metodo (lo que hoy falta), que es lo que hace aparecer el boton de enviar.
      */}
      <div className="alta-equipo-pasos__paso" hidden={paso !== 2}>
        {equipo && planEquipoPro ? (
          <section className="alta-equipo-pasos__cobro" aria-label="Cómo pagar Equipo Pro">
            <span className="alta-equipo-pasos__plan-eyebrow">
              <Sparkles aria-hidden size={14} /> Equipo Pro para {equipo.nombre}
            </span>
            <div className="invitacion-wizard__pago-botones">
              {/* El boton de Mercado Pago solo existe si el pago esta habilitado: nunca un boton muerto. */}
              {mercadoPagoDisponible ? (
                <button
                  className="alta-pasos__seguir"
                  onClick={() => { void pagarConMercadoPago(); }}
                  type="button"
                >
                  <MercadoPagoBrandMark />
                </button>
              ) : null}
              <button
                className="invitacion-wizard__pago-alt"
                onClick={pagarConTransferencia}
                type="button"
              >
                <Banknote aria-hidden size={16} />
                Transferencia
              </button>
            </div>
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
              <ShieldCheck aria-hidden size={14} /> Equipo creado
            </span>
            <h3>Tu equipo quedó creado</h3>
            <p className="alta-equipo-pasos__guia">
              El precio no se pudo confirmar. Tu equipo quedó creado sin Equipo Pro y no puede competir hasta
              activarlo.
            </p>
          </section>
        )}
        {/* La consola de transferencia, montada abajo con el mismo criterio que `invitacion-pro-pago`. */}
        {consolaDePago ? (
          <section className="alta-equipo-pasos__pago" id="alta-equipo-pro-pago">
            <PaymentConsole data={data} planCodes={["team_pro"]} />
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
            {pagoEnCamino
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

        {/* EL PLANTEL SE INVITA DESDE ACA. El link por puesto es el de siempre. */}
        <section className="alta-equipo-pasos__cierre">
          <h3>¿Quiénes juegan?</h3>
          <p className="alta-equipo-pasos__guia">
            Invitá a tus jugadores: cada uno carga su ficha desde el link.
          </p>
          <div className="alta-equipo-pasos__invitaciones">
            {["Arquero", "Defensa", "Volante", "Delantero"].map((puesto) => {
              const href = buildPositionInviteHref({
                origin,
                position: puesto,
                teamCode: equipo?.id ?? "",
                teamName: equipo?.nombre ?? nombre.trim(),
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
              {principal.pendiente ? "Creando el equipo" : principal.etiqueta}
            </button>
          ) : null}
          {bloqueo ? <small className="alta-equipo-pasos__bloqueo">{bloqueo}</small> : null}
        </div>
      ) : null}
    </div>
  );
}
