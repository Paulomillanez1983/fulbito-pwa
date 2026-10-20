"use client";

import { CalendarClock, Check, ChevronDown, Loader2, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useEffect, useMemo, useState } from "react";

/**
 * HORARIOS DISPONIBLES, EN LA MISMA TARJETA.
 *
 * El jugador no entra a otra pantalla: toca "Horarios disponibles", ve los proximos dias con las
 * horas libres, elige una, pone su nombre y sale el WhatsApp con ese dia y esa hora ya escritos.
 *
 * Al pedir, el turno queda `pendiente` en la base y el dueno recibe un aviso en la app. Ese es el
 * punto: el mensaje de WhatsApp se puede leer tarde o perderse entre veinte chats, pero el pedido
 * queda listado y se confirma con un toque. Confirmar lo pasa a `confirmado` (deja de estar
 * disponible); rechazar lo libera.
 *
 * Lo que NO tiene fila, esta libre. El dueno solo marca lo que ocupa: mantener una grilla entera
 * no lo hace nadie, y una herramienta que pide trabajo extra se abandona en una semana.
 */

type Turno = { tipo?: string | null; dia: string; hora: number; inicio_min?: number | null; estado: string; solicitante?: string | null; codigo?: string | null };

type Props = {
  venueId: string;
  venueName: string;
  phone?: string | null;
  isOwner?: boolean;
  tono?: "tarjeta" | "ficha";
  onSeleccion?: (turno: { dia: string; hora: number } | null) => void;
  /* En la gestion del dueno el panel arranca abierto: ahi no es una vista previa, es su trabajo. */
  abiertoInicial?: boolean;
};

const DIAS_VISIBLES = 7;

function iso(dia: Date) {
  const copia = new Date(dia.getTime() - dia.getTimezoneOffset() * 60000);
  return copia.toISOString().slice(0, 10);
}

function nombreDia(fecha: Date) {
  const hoy = new Date();
  const manana = new Date(hoy);
  manana.setDate(manana.getDate() + 1);
  if (iso(fecha) === iso(hoy)) return "Hoy";
  if (iso(fecha) === iso(manana)) return "Mañana";
  return fecha.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "");
}

function etiquetaDia(fecha: Date) {
  return fecha.toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "");
}

/** "Lun a Dom 18 a 00" -> [18..23]. Si no se entiende, 8 a 23. */
function diasDe(openHours?: string | null): Set<number> {
  /* Traduce "Lun a Vie" a los dias que la cancha abre. Sin esto, el dueno configuraba
     lunes a viernes y el jugador veia igual el sabado. 0=Dom ... 6=Sab. */
  const texto = (openHours ?? "").toLowerCase();
  if (texto.includes("lun a vie")) return new Set([1, 2, 3, 4, 5]);
  if (texto.includes("lun a sáb") || texto.includes("lun a sab")) return new Set([1, 2, 3, 4, 5, 6]);
  if (texto.includes("sáb y dom") || texto.includes("sab y dom")) return new Set([0, 6]);
  /* Lista libre: "Lun, Mié, Vie". */
  if (texto.includes(",")) {
    const mapa: Record<string, number> = { dom: 0, lun: 1, mar: 2, mié: 3, mie: 3, jue: 4, vie: 5, sáb: 6, sab: 6 };
    return new Set(Object.keys(mapa).filter((k) => texto.includes(k)).map((k) => mapa[k]));
  }
  return new Set([0, 1, 2, 3, 4, 5, 6]);
}

function rangoHoras(openHours?: string | null, paso = 1): number[] {
  const limpio = (openHours ?? "").toLowerCase();
  const match = limpio.match(/(\d{1,2})(?::\d{2})?\s*(?:a|hs|-|–)\s*(\d{1,2})(?::\d{2})?/);
  let desde = 8;
  let hasta = 23;
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    if (a >= 0 && a <= 23 && b >= 0 && b <= 24) {
      desde = a;
      hasta = b === 0 ? 24 : b;
    }
  }
  /* Devuelve MINUTOS desde la medianoche. La grilla avanza turno + 15 de recambio, asi que con
     60 minutos los horarios caen 18:00, 19:15, 20:30: entra el que sale y el que espera. */
  const minutos: number[] = [];
  const fin = Math.min(hasta, 24) * 60;
  for (let m = desde * 60; m < fin; m += paso) minutos.push(m);
  if (!minutos.length) for (let m = 8 * 60; m < 24 * 60; m += paso) minutos.push(m);
  return minutos;
}

/** 1155 -> "19:15" */
function fmt(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function VenueAvailability({ venueId, venueName, phone, isOwner = false, tono = "tarjeta", onSeleccion, abiertoInicial = false }: Props) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [cargando, setCargando] = useState(false);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [slotMinutes, setSlotMinutes] = useState(60);
  /* Tipos que ofrece la sede (f5/f7/f11/futsal). Si hay mas de uno, el dueno elige con cual trabaja. */
  const [tipos, setTipos] = useState<{ tipo: string; precio: number | null; duracion_min: number }[]>([]);
  const [tipoSel, setTipoSel] = useState<string | null>(null);
  /* Arranca en el primer formato: el dueno ve precio y duracion sin tocar nada. */
  useEffect(() => {
    if (!tipoSel && tipos.length) setTipoSel(tipos[0].tipo);
  }, [tipos, tipoSel]);
  const [openHours, setOpenHours] = useState<string | null>(null);
  const [dia, setDia] = useState(() => iso(new Date()));
  const [pidiendo, setPidiendo] = useState<number | null>(null);
  const [nombre, setNombre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  /* El dueno no edita por accidente: entra en modo edicion con un toque explicito. Asi, tocar una
     hora siempre significa "quiero este turno" y el boton de WhatsApp se habilita igual que para
     cualquier jugador. */

  const dias = useMemo(() => {
    const lista: Date[] = [];
    const base = new Date();
    for (let i = 0; i < DIAS_VISIBLES; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      lista.push(d);
    }
    return lista;
  }, []);

  const tipoActual = tipos.find((x) => x.tipo === tipoSel) ?? null;
  const duracion = tipoActual?.duracion_min ?? slotMinutes;
  const pasoMin = Math.max(30, duracion + 15);
  const horas = useMemo(() => rangoHoras(openHours, pasoMin), [openHours, pasoMin]);

  const ocupadas = useMemo(() => {
    const mapa = new Set<number>();
    turnos.filter((t) => t.dia === dia).forEach((t) => mapa.add(t.inicio_min ?? t.hora * 60));
    return mapa;
  }, [turnos, dia]);

  const pendientes = useMemo(() => turnos.filter((t) => t.estado === "pendiente"), [turnos]);
  const libresDelDia = horas.filter((h) => !ocupadas.has(h)).length;
  const pocos = libresDelDia > 0 && libresDelDia <= 3;

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setCargando(true);
    fetch(`/api/canchas/${venueId}/horarios`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((datos) => {
        if (!vigente || !datos) return;
        setTurnos(datos.ocupados ?? []);
        setSlotMinutes(datos.slotMinutes ?? 60);
        setOpenHours(datos.openHours ?? null);
        setTipos(datos.tipos ?? []);
      })
      .catch(() => null)
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [abierto, venueId]);

  const digitos = (phone ?? "").replace(/\D/g, "");

  /* Token explicito: el fetch del panel no siempre manda la cookie de sesion. */
  async function cabeceras() {
    const cliente = createSupabaseBrowserClient();
    const { data } = cliente ? await cliente.auth.getSession() : { data: { session: null } };
    const token = data.session?.access_token;
    return {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {})
    } as Record<string, string>;
  }

  /* Una hora de hoy que ya paso no es un horario disponible: mostrarla invita a pedir algo
     imposible y el dueno queda como si no contestara. */
  const horaActual = new Date().getHours();
  const esPasada = (min: number) => dia === iso(new Date()) && min <= horaActual * 60 + new Date().getMinutes();

  function textoReserva(hora: number) {
    const fecha = dias.find((d) => iso(d) === dia) ?? new Date();
    const cuando = fecha.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
    return `Hola, quiero reservar el turno del ${cuando} a las ${fmt(hora)} en ${venueName} (Fulbito Arena).`;
  }

  function abrirWhatsapp(hora: number, codigo?: string) {
    if (!digitos) return;
    /* El codigo va en el mensaje: el dueno lo ve en su panel y confirma sin adivinar cual pedido es. */
    /* Ademas del codigo viaja el link a la entrada con QR: el jugador la abre y le queda el
       comprobante a mano cuando llega a la cancha. */
    const texto = codigo
      ? `${textoReserva(hora)}\nRef: ${codigo}\nhttps://fulbitoarena.com.ar/turno/${codigo}`
      : textoReserva(hora);
    window.open(`https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`, "_blank", "noopener,noreferrer");
  }

  async function pedirTurno(hora: number) {
    if (nombre.trim().length < 2) {
      setAviso("Poné tu nombre para que la cancha sepa a quién confirmarle.");
      return;
    }
    setEnviando(true);
    setAviso(null);
    try {
      const respuesta = await fetch(`/api/canchas/${venueId}/horarios`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dia, inicio: hora, solicitante: nombre.trim(), tipo: tipoSel })
      });
      if (respuesta.status === 409) {
        setAviso("Ese horario se acaba de ocupar. Elegí otro.");
        return;
      }
      if (!respuesta.ok) throw new Error("fallo");
      setTurnos((actual) => [...actual, { dia, hora, estado: "pendiente", solicitante: nombre.trim() }]);
      setPidiendo(null);
      const datos = await respuesta.json().catch(() => null);
      abrirWhatsapp(hora, datos?.codigo);
    } catch {
      setAviso("No se pudo registrar el pedido. Probá de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  async function alternar(hora: number) {
    const yaOcupada = ocupadas.has(hora);
    setTurnos((actual) =>
      yaOcupada
        ? actual.filter((t) => !(t.dia === dia && (t.inicio_min ?? t.hora * 60) === hora))
        : [...actual, { dia, hora, estado: "ocupado" }]
    );
    try {
      await fetch(`/api/canchas/${venueId}/horarios`, {
        method: "PUT",
        headers: await cabeceras(),
        body: JSON.stringify({ dia, inicio: hora, ocupado: !yaOcupada })
      });
    } catch {
      setTurnos((actual) =>
        yaOcupada
          ? [...actual, { dia, hora, estado: "ocupado" }]
          : actual.filter((t) => !(t.dia === dia && (t.inicio_min ?? t.hora * 60) === hora))
      );
    }
  }

  async function resolver(hora: number, accion: "confirmar" | "rechazar", codigo?: string | null) {
    setTurnos((actual) =>
      accion === "confirmar"
        ? actual.map((t) => (t.dia === dia && (t.inicio_min ?? t.hora * 60) === hora ? { ...t, estado: "confirmado" } : t))
        : actual.filter((t) => !(t.dia === dia && (t.inicio_min ?? t.hora * 60) === hora))
    );
    try {
      const respuesta = await fetch(`/api/canchas/${venueId}/horarios`, {
        method: "PUT",
        headers: await cabeceras(),
        body: JSON.stringify({ dia, inicio: hora, accion, codigo })
      });
      /* Un fallo silencioso deja al dueno tocando botones muertos: si la API rechaza, se dice. */
      if (!respuesta.ok) {
        const detalle = await respuesta.json().catch(() => ({}));
        setAviso(`No se pudo ${accion === "confirmar" ? "confirmar" : "rechazar"}: ${respuesta.status} ${detalle?.error ?? ""}`.trim());
      } else {
        /* Se relee del servidor: el pedido aceptado tiene que desaparecer de "para confirmar"
           y el horario pasar a alquilado, sin depender de que el estado local haya coincidido. */
        const fresca = await fetch(`/api/canchas/${venueId}/horarios`, { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null);
        if (fresca?.ocupados) setTurnos(fresca.ocupados);
      }
    } catch {
      setAviso("No se pudo conectar con el servidor.");
    }
  }

  async function cambiarDuracion(minutos: number) {
    setSlotMinutes(minutos);
    await fetch(`/api/canchas/${venueId}/horarios`, {
      method: "PUT",
      headers: await cabeceras(),
      body: JSON.stringify({ slotMinutes: minutos })
    }).catch(() => null);
  }

  return (
    <div
      className={`venue-horarios venue-horarios--${tono} ${abierto ? "is-open" : ""} ${abiertoInicial ? "venue-horarios--panel" : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
      {/* El dueno ve el pedido sin abrir nada: si tiene que descubrir el panel, no lo usa. */}
              {pendientes.length ? (
                <div className="venue-horarios__pedidos">
                  <strong>
                    {pendientes.length === 1 ? "1 pedido para confirmar" : `${pendientes.length} pedidos para confirmar`}
                  </strong>
                  {pendientes.map((t) => (
                    <div className="venue-horarios__pedido" key={`${t.dia}-${t.hora}`}>
                      <div>
                        <b>{t.solicitante ?? "Sin nombre"}</b>
                        {t.tipo ? <span className="venue-horarios__tipo-pedido">{t.tipo.toUpperCase()}</span> : null}
                        {t.codigo ? <span className="venue-horarios__codigo">#{t.codigo}</span> : null}
                        <small>
                          {new Date(`${t.dia}T12:00:00`).toLocaleDateString("es-AR", {
                            weekday: "short",
                            day: "numeric",
                            month: "short"
                          })}
                          {" · "}
                          {fmt(t.inicio_min ?? t.hora * 60)}
                        </small>
                      </div>
                      {/* Botones con nombre, no iconos sueltos: el dueno tiene que ver de un
                          vistazo que puede aceptar el alquiler sin abrir nada mas. */}
                      <div className="venue-horarios__pedido-acciones">
                        <button
                          className="is-confirmar"
                          onClick={() => void resolver(t.inicio_min ?? t.hora * 60, "confirmar", t.codigo)}
                          type="button"
                        >
                          <Check size={16} />
                          Aceptar
                        </button>
                        <button
                          className="is-rechazar"
                          onClick={() => void resolver(t.inicio_min ?? t.hora * 60, "rechazar", t.codigo)}
                          type="button"
                        >
                          <X size={16} />
                          No
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
      <button
        aria-expanded={abierto}
        className="venue-horarios__disparo"
        onClick={() => setAbierto((v) => !v)}
        type="button"
      >
        <CalendarClock size={16} />
        <span>Horarios disponibles</span>
        <ChevronDown className="venue-horarios__flecha" size={15} />
      </button>

      {abierto ? (
        <div className="venue-horarios__panel">
          {/* El formato lo elige tambien el jugador: es lo que define precio y duracion del turno. */}
          {tipos.length > 1 ? (
            <div className="venue-horarios__tipos">
              <span>Tipo de cancha</span>
              <div>
                {tipos.map((t) => (
                  <button
                    className={tipoSel === t.tipo ? "is-active" : ""}
                    key={t.tipo}
                    onClick={() => setTipoSel(t.tipo)}
                    type="button"
                  >
                    {t.tipo.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {isOwner ? (
            <>
              <div className="venue-horarios__dueno">
                <span>Duración del turno</span>
                <div className="venue-horarios__duraciones">
                  {[60, 90, 120].map((m) => (
                    <button
                      aria-pressed={slotMinutes === m}
                      className={slotMinutes === m ? "is-active" : ""}
                      key={m}
                      onClick={() => void cambiarDuracion(m)}
                      type="button"
                    >
                      {m}′
                    </button>
                  ))}
                </div>
              </div>


            </>
          ) : null}

          <div className="venue-horarios__dias">
            {dias.filter((d) => diasDe(openHours).has(new Date(iso(d)).getDay())).map((d) => {
              const valor = iso(d);
              return (
                <button
                  className={valor === dia ? "is-active" : ""}
                  key={valor}
                  onClick={() => {
                    setDia(valor);
                    setPidiendo(null);
                    onSeleccion?.(null);
                  }}
                  type="button"
                >
                  <b>{nombreDia(d)}</b>
                  <small>{etiquetaDia(d)}</small>
                </button>
              );
            })}
          </div>

          {cargando ? (
            <div className="venue-horarios__cargando">
              <Loader2 className="venue-horarios__spinner" size={16} />
              Buscando horarios…
            </div>
          ) : (
            <>
              {/* Tablero del dia: el dueno ve de un vistazo cuanto le queda y cuanto cobra. */}
              <div className="venue-horarios__resumen">
                <span><b>{horas.filter((h) => !ocupadas.has(h) && !esPasada(h)).length}</b> libres</span>
                <span><b>{horas.filter((h) => ocupadas.has(h)).length}</b> alquilados</span>
                {tipoActual ? (
                  <span>
                    <b>{Number(tipoActual.precio) > 0 ? `$${Number(tipoActual.precio).toLocaleString("es-AR")}` : "—"}</b>
                    {Number(tipoActual.precio) > 0 ? " por turno" : " sin precio"}
                  </span>
                ) : null}
              </div>
              <div className="venue-horarios__grid">
                {horas.map((hora) => {
                  const ocupada = ocupadas.has(hora);
                  return (
                    <button
                      className={
                         esPasada(hora)
                           ? "is-pasada"
                           : ocupada
                             ? "is-ocupada"
                             : pidiendo === hora
                               ? "is-seleccionada"
                               : "is-libre"
                       }
                      disabled={esPasada(hora) || (!isOwner && ocupada)}
                      key={hora}
                      onClick={() => {
                        if (esPasada(hora)) return;
                        /* Tocar un horario lo elige; tocarlo de nuevo lo suelta. Es el mismo gesto
                           para elegir y para arrepentirse, sin modos ni botones extra.
                           El dueno, ademas, toca un turno tomado para liberarlo. */
                        if (pidiendo === hora) {
                          setPidiendo(null);
                          onSeleccion?.(null);
                          return;
                        }
                        if (isOwner && ocupada) {
                          void alternar(hora);
                          return;
                        }
                        setPidiendo(hora);
                        onSeleccion?.({ dia, hora });
                      }}
                      type="button"
                    >
                      {ocupada ? (
                        <span aria-label={`Alquilado ${fmt(hora)}`} className="venue-horarios__alquilado">{isOwner ? "$" : "⚽"}</span>
                      ) : (
                        fmt(hora)
                      )}
                    </button>
                  );
                })}
              </div>

              {/* El dueno tampoco necesita un modo: elige la hora y ahi mismo decide marcarla. */}
              {isOwner && pidiendo !== null ? (
                <div className="venue-horarios__pedir">
                  <label>Turno de las {String(pidiendo).padStart(2, "0")}:00</label>
                  <div>
                    <button onClick={() => void alternar(pidiendo)} type="button">
                      Marcar como ocupada
                    </button>
                  </div>
                </div>
              ) : null}
              {!isOwner && pidiendo !== null ? (
                <div className="venue-horarios__pedir">
                  <label htmlFor={`nombre-${venueId}`}>
                    Pedir el turno de las {String(pidiendo).padStart(2, "0")}:00
                  </label>
                  <div>
                    <input
                      autoComplete="name"
                      id={`nombre-${venueId}`}
                      onChange={(event) => setNombre(event.target.value)}
                      placeholder="Tu nombre"
                      value={nombre}
                    />
                    <button disabled={enviando} onClick={() => void pedirTurno(pidiendo)} type="button">
                      {enviando ? "Enviando…" : "Pedir y abrir WhatsApp"}
                    </button>
                  </div>
                </div>
              ) : null}

              <p className="venue-horarios__pie">
                {isOwner
                  ? "Tocá una hora para marcarla ocupada o liberarla. Los pedidos llegan acá y a la campanita."
                  : pocos
                    ? `Quedan ${libresDelDia} horarios ese día. Elegí uno y se abre WhatsApp con el mensaje escrito.`
                    : `${libresDelDia} horarios libres. Elegí uno y se abre WhatsApp con el mensaje escrito.`}
              </p>
            </>
          )}

          {aviso ? <span className="venue-horarios__aviso">{aviso}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
