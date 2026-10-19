"use client";

import { CalendarClock, Check, ChevronDown, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/**
 * HORARIOS DISPONIBLES, EN LA MISMA TARJETA.
 *
 * El jugador no tiene que entrar a la ficha ni abrir otra pantalla: toca "Horarios disponibles"
 * y ve los proximos dias con las horas libres. Elige una y sale el WhatsApp ya escrito con ese
 * dia y esa hora, que es lo que hoy se escribe a mano en cada consulta.
 *
 * Lo que NO esta cargado, esta libre. El dueno solo marca lo que ocupa, y eso es lo que hace
 * que la herramienta se use: mantener una grilla completa no lo hace nadie.
 *
 * Si el que mira es el dueno, el mismo panel se vuelve editable: toca una hora y la marca o la
 * libera. No hay una pantalla aparte de "gestion de horarios" que despues nadie encuentra.
 */

type Turno = { dia: string; hora: number; estado: string };

type Props = {
  venueId: string;
  venueName: string;
  phone?: string | null;
  isOwner?: boolean;
  /** En la tarjeta va compacto; en la ficha, con mas aire. */
  tono?: "tarjeta" | "ficha";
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

/** "Lun a Dom 18 a 00" -> [18, 23]. Si no se entiende, se usa 8 a 23. */
function rangoHoras(openHours?: string | null): number[] {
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
  const horas: number[] = [];
  for (let h = desde; h < Math.min(hasta, 24); h += 1) horas.push(h);
  return horas.length ? horas : [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
}

export function VenueAvailability({ venueId, venueName, phone, isOwner = false, tono = "tarjeta" }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [slotMinutes, setSlotMinutes] = useState(60);
  const [openHours, setOpenHours] = useState<string | null>(null);
  const [dia, setDia] = useState(() => iso(new Date()));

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

  const horas = useMemo(() => rangoHoras(openHours), [openHours]);

  const ocupadas = useMemo(() => {
    const mapa = new Set<number>();
    turnos.filter((t) => t.dia === dia).forEach((t) => mapa.add(t.hora));
    return mapa;
  }, [turnos, dia]);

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

  function reservar(hora: number) {
    if (!digitos) return;
    const fecha = dias.find((d) => iso(d) === dia) ?? new Date();
    const cuando = fecha.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
    const texto = `Hola, quiero reservar el turno del ${cuando} a las ${String(hora).padStart(2, "0")}:00 en ${venueName} (Fulbito Arena).`;
    window.open(`https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`, "_blank", "noopener,noreferrer");
  }

  async function alternar(hora: number) {
    const clave = `${dia}-${hora}`;
    const yaOcupada = ocupadas.has(hora);
    setGuardando(clave);
    /* Optimista: el dueno toca y ve el cambio al instante. Si el backend falla, se revierte. */
    setTurnos((actual) =>
      yaOcupada
        ? actual.filter((t) => !(t.dia === dia && t.hora === hora))
        : [...actual, { dia, hora, estado: "ocupado" }]
    );
    try {
      const respuesta = await fetch(`/api/canchas/${venueId}/horarios`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dia, hora, ocupado: !yaOcupada })
      });
      if (!respuesta.ok) throw new Error("fallo");
    } catch {
      setTurnos((actual) =>
        yaOcupada
          ? [...actual, { dia, hora, estado: "ocupado" }]
          : actual.filter((t) => !(t.dia === dia && t.hora === hora))
      );
    } finally {
      setGuardando(null);
    }
  }

  async function cambiarDuracion(minutos: number) {
    setSlotMinutes(minutos);
    await fetch(`/api/canchas/${venueId}/horarios`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slotMinutes: minutos })
    }).catch(() => null);
  }

  const diaElegido = dias.find((d) => iso(d) === dia);

  return (
    <div
      className={`venue-horarios venue-horarios--${tono} ${abierto ? "is-open" : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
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

      {!abierto && pocos ? (
        <span className="venue-horarios__aviso">Quedan pocos horarios ese día</span>
      ) : null}

      {abierto ? (
        <div className="venue-horarios__panel">
          {isOwner ? (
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
          ) : null}

          <div className="venue-horarios__dias">
            {dias.map((d) => {
              const valor = iso(d);
              const activo = valor === dia;
              return (
                <button
                  className={activo ? "is-active" : ""}
                  key={valor}
                  onClick={() => setDia(valor)}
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
              <div className="venue-horarios__grid">
                {horas.map((hora) => {
                  const ocupada = ocupadas.has(hora);
                  const clave = `${dia}-${hora}`;
                  return (
                    <button
                      className={`${ocupada ? "is-ocupada" : "is-libre"} ${guardando === clave ? "is-guardando" : ""}`}
                      disabled={!isOwner && ocupada}
                      key={hora}
                      onClick={() => (isOwner ? void alternar(hora) : reservar(hora))}
                      type="button"
                    >
                      {String(hora).padStart(2, "0")}:00
                      {isOwner && ocupada ? <Check size={12} /> : null}
                    </button>
                  );
                })}
              </div>

              <p className="venue-horarios__pie">
                {isOwner
                  ? "Tocá una hora para marcarla ocupada o liberarla. Los turnos libres se le muestran al jugador."
                  : pocos
                    ? `Quedan ${libresDelDia} horarios ese día. Elegí uno y se abre WhatsApp con el mensaje escrito.`
                    : `${diaElegido ? nombreDia(diaElegido) : ""} tiene ${libresDelDia} horarios libres. Elegí uno y se abre WhatsApp.`}
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
