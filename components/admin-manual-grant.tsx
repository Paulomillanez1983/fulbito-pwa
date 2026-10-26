"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, HandCoins, LoaderCircle, Search, ShieldCheck, Users } from "lucide-react";

import { Campo } from "@/components/admin-field";
import {
  mesesAcreditables,
  motivoMinimoDeAcreditacion,
  motivoValido,
  planParaTipo,
  textoDeMeses,
  tiposAcreditables
} from "@/lib/admin-grant";
import type { Objetivo, PersonaConObjetivos, TipoDeObjetivo } from "@/lib/admin-grant";
import type { PaymentRequest } from "@/lib/types";

/**
 * ACREDITAR UN BENEFICIO ELEGINDO LA PERSONA
 *
 * EL CASO
 *
 * El pago llego y el beneficio no se entrego. La persona escribio, o no escribio y se va a enterar
 * sola. Alguien del equipo verifica el cobro en la cuenta del banco o en Mercado Pago y desde aca
 * lo entrega en dos toques: se elige la persona, se marca lo que se le acredita y queda.
 *
 * POR QUE ES UN BUSCADOR Y NO UNA LISTA
 *
 * El padron completo en pantalla no sirve para elegir: hay que saber de antemano donde esta el que
 * se busca. Se escribe el nombre -o el correo, que es lo que aparece en el banco y en Mercado
 * Pago- y aparecen las personas con todo lo que se les puede acreditar.
 *
 * POR QUE LOS OBJETIVOS SON BOTONES DE OPCION Y NO UNA LISTA DESPLEGABLE
 *
 * Porque el nombre del equipo, del torneo o de la campana es el dato que se verifica contra el
 * pago: "Rayo" se reconoce de un vistazo, "Equipo Pro" no. Un desplegable taparia justo el nombre
 * que hay que leer antes de confirmar.
 */

type Elegido = { tipo: TipoDeObjetivo; id: string; nombre: string };

type Acreditado = {
  /* Id del pago que creo esta acreditacion: es lo que permite deshacerla (ver /grants/reverse). */
  pagoId: string;
  meses: number;
  planCode: string;
  planTitle: string;
  objetivo: string;
  tipo: string;
  venceEl: string | null;
};

const busquedaMinima = 3;

/** El resumen que va debajo del nombre: de un vistazo, que se le puede acreditar. */
function resumenDeObjetivos(persona: PersonaConObjetivos): string {
  const partes = tiposAcreditables()
    .map((tipo) => ({ cantidad: persona.objetivos[tipo]?.length ?? 0, etiqueta: planParaTipo(tipo)?.title ?? tipo }))
    .filter((item) => item.cantidad > 0)
    .map((item) => `${item.cantidad} ${item.etiqueta.toLowerCase()}`);
  const base = partes.length ? partes.join(" / ") : "Sin equipos ni torneos cargados";
  /* Sin esto la ficha no cambiaba despues de acreditar y parecia que no habia pasado nada (26/10/2026). */
  const hasta = fechaDeVencimiento(persona.equipoProHasta ?? null);
  return hasta ? `${base} · Equipo Pro hasta ${hasta}` : base;
}

function inicialDe(nombre: string): string {
  return (nombre.trim()[0] ?? "F").toUpperCase();
}

function fechaDeVencimiento(valor: string | null): string | null {
  if (!valor) return null;
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return null;
  return fecha.toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric" });
}

/**
 * LA CONFIRMACION DECIA "Vence el sin fecha de vencimiento" (26/10/2026).
 *
 * `fechaDeVencimiento` devolvia la frase "sin fecha de vencimiento" cuando el dato faltaba, y la
 * pantalla la metia adentro de otra frase que ya decia "Vence el ". Resultado medido acreditando a mano
 * un equipo por crear: "Vence el sin fecha de vencimiento." -que ademas de estar mal escrito asusta, porque
 * parece que el beneficio quedo sin control-.
 *
 * Ahora la funcion devuelve `null` cuando no hay fecha -un dato que no vino no es una frase- y la
 * oracion se arma aca, entera, para que no se pueda volver a encadenar mal. Y si el beneficio es el
 * credito sin equipo, se dice QUE PASA con el, que es la duda real del que acredita: cuando se activa.
 */
function resumenDeVigencia({ objetivo, venceEl }: Acreditado): string {
  const fecha = fechaDeVencimiento(venceEl);
  if (objetivo === "equipo por crear") {
    return fecha
      ? `Queda a nombre de la persona y se activa en el primer equipo que cree. Vence el ${fecha}.`
      : "Queda a nombre de la persona y se activa en el primer equipo que cree.";
  }
  return fecha ? `Vence el ${fecha}.` : "Sin fecha de vencimiento.";
}

export function AdminManualGrant({ onAcreditado, onAviso }: {
  /** La fila nueva se suma a la cola de pagos: es donde el resto del equipo la va a ver. */
  onAcreditado: (request: PaymentRequest) => void;
  onAviso: (texto: string) => void;
}) {
  const [consulta, setConsulta] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [buscado, setBuscado] = useState(false);
  const [personas, setPersonas] = useState<PersonaConObjetivos[]>([]);
  const [elegida, setElegida] = useState<PersonaConObjetivos | null>(null);
  const [elegido, setElegido] = useState<Elegido | null>(null);
  const [meses, setMeses] = useState<number>(1);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [revirtiendo, setRevirtiendo] = useState(false);
  const [revertido, setRevertido] = useState("");
  const [error, setError] = useState("");
  const [acreditado, setAcreditado] = useState<Acreditado | null>(null);

  useEffect(() => {
    const texto = consulta.trim();
    if (texto.length < busquedaMinima) {
      setPersonas([]);
      setBuscado(false);
      return;
    }
    let vigente = true;
    setBuscando(true);
    const temporizador = setTimeout(async () => {
      try {
        const respuesta = await fetch(`/api/admin/grants?query=${encodeURIComponent(texto)}`);
        const resultado = (await respuesta.json()) as { personas?: PersonaConObjetivos[]; error?: string };
        if (!vigente) return;
        if (!respuesta.ok) throw new Error(resultado.error || "No se pudo buscar.");
        setPersonas(resultado.personas ?? []);
        setBuscado(true);
      } catch (falla) {
        if (!vigente) return;
        setPersonas([]);
        setBuscado(true);
        setError(falla instanceof Error ? falla.message : "No se pudo buscar.");
      } finally {
        if (vigente) setBuscando(false);
      }
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [consulta]);

  function elegirPersona(persona: PersonaConObjetivos) {
    setElegida(persona);
    setElegido(null);
    setAcreditado(null);
    setError("");
  }

  const plan = elegido ? planParaTipo(elegido.tipo) : null;
  const puedeAcreditar = Boolean(elegida && elegido && plan && motivoValido(motivo)) && !enviando;

  async function acreditar() {
    if (!elegida || !elegido || !plan) return;
    setError("");
    setAcreditado(null);
    setEnviando(true);
    try {
      const respuesta = await fetch("/api/admin/grants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          profileId: elegida.id,
          tipo: elegido.tipo,
          objetivoId: elegido.id,
          meses,
          motivo
        })
      });
      const resultado = (await respuesta.json()) as {
        request?: PaymentRequest;
        acreditado?: Acreditado;
        error?: string;
      };
      // La fila nueva entra a la cola incluso cuando la entrega fallo: si quedo marcada como
      // activacion pendiente, ese es justamente el lugar donde hay que verla.
      if (resultado.request) onAcreditado(resultado.request);
      if (!respuesta.ok || !resultado.acreditado?.planCode) {
        setError(resultado.error || "No se pudo acreditar el beneficio.");
        return;
      }
      setAcreditado(resultado.acreditado);
      setMotivo("");
      onAviso(`Acreditado a mano: ${resultado.acreditado.planTitle} de ${resultado.acreditado.objetivo}.`);
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo acreditar el beneficio.");
    } finally {
      setEnviando(false);
    }
  }

  /**
   * DESHACER LA ACREDITACION QUE SE ACABA DE HACER (26/10/2026).
   *
   * Acreditar es de un solo sentido: se elige una persona de una lista y se confirma. En la base ya
   * habia tres acreditaciones de Equipo Pro en el mismo minuto, que es el rastro de alguien apretando
   * de nuevo porque no veia resultado. Ahora el estado se ve y el servidor rechaza el duplicado, pero
   * si se acredito a la persona equivocada no habia remedio.
   *
   * La confirmacion dice la consecuencia concreta -si estaba enganchado a un equipo, ese equipo pierde
   * el Pro- porque deshacer no es gratis: cambia lo que la persona puede hacer.
   */
  async function revertir() {
    if (!acreditado) return;
    const seguro = window.confirm(
      "Se anula la acreditacion y el beneficio deja de estar activo. Si ya estaba enganchado a un equipo, ese equipo pierde el Equipo Pro. ¿Revertir?"
    );
    if (!seguro) return;

    setRevirtiendo(true);
    setError("");
    try {
      const respuesta = await fetch("/api/admin/grants/reverse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentRequestId: acreditado.pagoId })
      });
      const resultado = (await respuesta.json()) as { error?: string; equiposAfectados?: number };
      if (!respuesta.ok) throw new Error(resultado.error || "No se pudo revertir la acreditacion.");

      setRevertido(
        (resultado.equiposAfectados ?? 0) > 0
          ? `Acreditacion revertida. ${resultado.equiposAfectados} equipo(s) perdieron el Equipo Pro.`
          : "Acreditacion revertida: el beneficio ya no esta activo."
      );
      setAcreditado(null);
      setMotivo("");
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo revertir la acreditacion.");
    } finally {
      setRevirtiendo(false);
    }
  }

  const objetivosAcreditables = elegida
    ? tiposAcreditables().filter(
        /* Equipo Pro se muestra siempre: el caso más común es acreditarle a alguien que todavía no
           creó el equipo, y ahí no hay nada que elegir. */
        (tipo) => tipo === "team" || (elegida.objetivos[tipo]?.length ?? 0) > 0
      )
    : [];

  return (
    <section className="admin-grant" id="acreditar">
      <header className="admin-grant__head">
        <span>Acreditar a mano</span>
        <h2>Entregar un beneficio eligiendo la persona</h2>
        <p>
          Para cuando el pago llego y el beneficio no se entrego: Mercado Pago que no volvio, una
          transferencia que nadie aprobo, plata en efectivo. Verifica el cobro en tu cuenta antes de
          acreditar: la verificacion la haces vos, y queda registrado quien la hizo y que encontro.
        </p>
      </header>

      <label className="admin-search-field">
        <Search size={17} />
        <input
          onChange={(event) => setConsulta(event.target.value)}
          placeholder="Buscar por nombre o correo"
          type="search"
          value={consulta}
        />
      </label>

      <p className="admin-grant__pista" aria-live="polite">
        {buscando
          ? "Buscando..."
          : consulta.trim().length < busquedaMinima
            ? `Escribi al menos ${busquedaMinima} letras. El correo tambien sirve: es lo que aparece en el banco y en Mercado Pago.`
            : buscado && !personas.length
              ? "No hay ninguna persona con ese nombre o correo."
              : elegida
                ? ""
                : `${personas.length} ${personas.length === 1 ? "persona" : "personas"} para elegir.`}
      </p>

      {personas.length ? (
        <ul className="admin-grant__personas">
          {personas.map((persona) => (
            <li key={persona.id}>
              <button
                aria-pressed={elegida?.id === persona.id}
                className={elegida?.id === persona.id ? "is-active" : ""}
                onClick={() => elegirPersona(persona)}
                type="button"
              >
                <span className="admin-grant__avatar">
                  {persona.avatarUrl ? <img alt="" src={persona.avatarUrl} /> : inicialDe(persona.nombre)}
                </span>
                <span className="admin-grant__persona-datos">
                  <strong>{persona.nombre}</strong>
                  {/* El correo primero: hay cuentas con el mismo nombre y sin esto se elige a ciegas. */}
                  <small>{persona.email || resumenDeObjetivos(persona)}</small>
                  {persona.email ? <small>{resumenDeObjetivos(persona)}</small> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {elegida && !objetivosAcreditables.length ? (
        <article className="admin-grant__vacio">
          <Users size={20} />
          <strong>{elegida.nombre} no tiene nada a lo que acreditarle un plan.</strong>
          <span>
            No tiene equipos, torneos, campanas, canchas ni perfil de profesor cargados. El
            directorio de comercios se publica gratis y no se cobra ni se acredita, asi que tampoco
            aparece aca.
          </span>
        </article>
      ) : null}

      {elegida && objetivosAcreditables.length ? (
        <div className="admin-grant__form">
          <h3>Acreditarle a {elegida.nombre}</h3>

          {objetivosAcreditables.map((tipo) => {
            const planDelTipo = planParaTipo(tipo);
            if (!planDelTipo) return null;
            return (
              <fieldset className="admin-grant__grupo" key={tipo}>
                <legend>
                  {planDelTipo.title}
                  {/*
                    ACA DECIA "Normalmente $ 5.000 / no se cobra nada aca" (26/10/2026).
                    Ese $5.000 no coincidia con ninguna otra pantalla -el asistente muestra $ 9.000 el
                    primer mes y $ 17.999 pleno-, y el operador lo leia como el precio real del plan. Una
                    acreditacion a mano no cobra: el monto no tiene nada que hacer aca. Si la persona ya
                    tiene el beneficio vigente, se dice, porque es lo que evita el segundo otorgamiento.
                  */}
                  <small>
                    {tipo === "team" && elegida.equipoProHasta
                      ? `Manual · sin cargo · ya vigente hasta ${fechaDeVencimiento(elegida.equipoProHasta)}`
                      : "Manual · sin cargo"}
                  </small>
                </legend>
                {(tipo === "team"
                  ? [
                      /* Sin equipo todavía: el beneficio queda a nombre de la persona y se engancha
                         al primero que cree. */
                      { id: "", nombre: "Todavía no tiene equipo (se engancha al primero que cree)" },
                      ...(elegida.objetivos[tipo] ?? [])
                    ]
                  : (elegida.objetivos[tipo] ?? [])
                ).map((objetivo: Objetivo) => (
                  <label
                    className={elegido?.id === objetivo.id ? "is-active" : ""}
                    key={objetivo.id}
                  >
                    <input
                      checked={elegido?.id === objetivo.id}
                      name="objetivo"
                      onChange={() => {
                        setElegido({ id: objetivo.id, nombre: objetivo.nombre, tipo });
                        setAcreditado(null);
                      }}
                      type="radio"
                    />
                    <span>
                      <strong>{objetivo.nombre}</strong>
                      <small>
                        {elegido?.id === objetivo.id
                          ? `Acreditar ${planDelTipo.title}`
                          : "Tocar para elegir"}
                      </small>
                    </span>
                  </label>
                ))}
              </fieldset>
            );
          })}

          <div className="admin-grant__meses">
            <span id="admin-grant-meses">Cuantos meses</span>
            <div role="group" aria-labelledby="admin-grant-meses">
              {mesesAcreditables.map((valor) => (
                <button
                  aria-pressed={meses === valor}
                  className={meses === valor ? "is-active" : ""}
                  key={valor}
                  onClick={() => setMeses(valor)}
                  type="button"
                >
                  {textoDeMeses(valor)}
                </button>
              ))}
            </div>
          </div>

          <Campo etiqueta={`Motivo de la acreditacion (minimo ${motivoMinimoDeAcreditacion} caracteres)`}>
            <textarea
              maxLength={400}
              onChange={(event) => setMotivo(event.target.value)}
              placeholder="Ej: Mercado Pago 15000 del 25/9, verificado en la cuenta del banco."
              rows={3}
              value={motivo}
            />
          </Campo>
          <small className="admin-grant__pista">
            Escribi como verificaste el cobro. Queda guardado con tu nombre y no lo ve el usuario.
          </small>

          <button
            className="admin-grant__confirmar"
            disabled={!puedeAcreditar}
            onClick={acreditar}
            type="button"
          >
            {enviando ? <LoaderCircle className="button-spinner" size={17} /> : <HandCoins size={17} />}
            {plan ? `Acreditar ${plan.title}` : "Acreditar"}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="admin-grant__error" role="alert">
          {error}
        </p>
      ) : null}

      {acreditado ? (
        <article className="admin-grant__resultado" aria-live="polite">
          <CheckCircle2 size={20} />
          <div>
            <strong>
              {acreditado.planTitle}
              {acreditado.objetivo === "equipo por crear" ? " a tu nombre" : ` de ${acreditado.objetivo}`}{" "}
              acreditado por {textoDeMeses(acreditado.meses)}.
            </strong>
            <span>{resumenDeVigencia(acreditado)}</span>
            <span>Se aviso a la persona y la fila quedo en la cola de pagos.</span>
            {/* Deshacer, en el mismo lugar donde se acaba de hacer: es el momento en que uno se da cuenta. */}
            <button
              className="admin-grant__revertir"
              disabled={revirtiendo}
              onClick={() => void revertir()}
              type="button"
            >
              {revirtiendo ? "Revirtiendo..." : "Revertir esta acreditacion"}
            </button>
          </div>
        </article>
      ) : null}

      {revertido ? (
        <p aria-live="polite" className="admin-grant__revertido" role="status">
          {revertido}
        </p>
      ) : null}

      <footer className="admin-grant__nota">
        <ShieldCheck size={17} />
        <span>
          Se puede acreditar equipo, torneo, publicidad, cancha y profesor. El beneficio se entrega
          por el mismo camino que un pago aprobado, asi que no hay dos formas distintas de otorgar
          lo mismo.
        </span>
      </footer>
    </section>
  );
}
