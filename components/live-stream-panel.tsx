"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, LoaderCircle, RadioTower, RefreshCw, X } from "lucide-react";

/**
 * Pantalla del que va a transmitir un partido.
 *
 * Muestra lo unico que necesita para salir al aire con una app gratuita (Streamlabs, OBS): la
 * direccion y la clave, con un boton que las copia en un toque. El video va del telefono
 * directo al canal de Fulbito: no pasa por nosotros, asi que no cuesta transferencia.
 *
 * Las dos cosas que se pidieron y que estan aca:
 * - Copiar sin tipear nada, incluida la version en un solo campo para las apps que lo piden
 *   junto.
 * - "Estas al aire": la app le pregunta a YouTube si el video ya llego, para que el que
 *   transmite no tenga que adivinar si funciono.
 * - La direccion de la grafica de Fulbito TV, con su boton de copiar y los pasos de OBS: el marcador
 *   de TV tiene que salir encima del video, y para eso hay que pegar una direccion en el programa.
 */

type Ingesta = {
  clave: string;
  direccionCompleta: string;
  servidor: string;
  urlDelVivo: string | null;
};

type Estado = "esperando" | "al-aire" | "prueba" | "terminada" | "sin-empezar";

const estadoTexto: Record<Estado, { clase: string; detalle: string; titulo: string }> = {
  "al-aire": {
    clase: "is-live",
    detalle: "Ya lo está viendo la gente en Fulbito TV.",
    titulo: "Estás al aire"
  },
  esperando: {
    clase: "is-waiting",
    detalle: "El canal está listo. Cuando empiece a llegar el video, esto cambia solo.",
    titulo: "Esperando el video"
  },
  prueba: {
    clase: "is-testing",
    detalle: "El video ya llega, pero la transmisión todavía no se publicó. En YouTube, tocá \"Pasar a en vivo\".",
    titulo: "Llega el video, falta publicar"
  },
  terminada: { clase: "is-done", detalle: "La transmisión ya terminó.", titulo: "Terminada" },
  "sin-empezar": { clase: "", detalle: "Todavía no empezó nada.", titulo: "Sin empezar" }
};

/**
 * Los pasos, con la app que conviene de verdad.
 *
 * Se recomienda **Streamlabs** y no Larix porque la version gratuita de Larix **corta la
 * transmision a los 60 minutos** (30 limpios + 30 con un aviso encima, segun el fabricante) y deja
 * marca de agua, y un partido dura mas que eso. De Streamlabs, su propia web dice que es gratis
 * "to one platform ... as much as you like" y acepta un destino RTMP propio; hay reseñas de
 * transmisiones de 10 horas desde el telefono. Larix y OBS quedan como alternativas.
 */
const pasos = [
  "Instalá Streamlabs (gratis y sin límite de tiempo; también sirve Larix u OBS en la computadora).",
  "Tocá \"Copiar\" acá y pegá la dirección y la clave en la app, como destino RTMP.",
  "Tocá transmitir. Acá va a decir \"Estás al aire\"."
];

export function LiveStreamPanel({
  eventId,
  matchId,
  onClose,
  titulo
}: {
  eventId: string;
  matchId: string;
  onClose: () => void;
  titulo: string;
}) {
  const [ingesta, setIngesta] = useState<Ingesta | null>(null);
  const [estado, setEstado] = useState<Estado>("sin-empezar");
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState("");
  const [cargando, setCargando] = useState(true);
  // La direccion de la grafica se arma con el origen real: el que transmite la pega tal cual en OBS,
  // y OBS no entiende una direccion sin dominio. Se calcula despues de montar porque `window` no
  // existe en el servidor.
  const [direccionGrafica, setDireccionGrafica] = useState("");

  useEffect(() => {
    setDireccionGrafica(`${window.location.origin}/overlay/${matchId}`);
  }, [matchId]);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const respuesta = await fetch(`/api/live/events/${eventId}/ingest`, { cache: "no-store" });
      const datos = await respuesta.json() as Ingesta & { error?: string; estado?: Estado };
      if (!respuesta.ok || datos.error) {
        setError(datos.error ?? "No se pudieron traer los datos de la transmisión.");
        setIngesta(null);
        return;
      }
      setError("");
      setIngesta({ clave: datos.clave, direccionCompleta: datos.direccionCompleta, servidor: datos.servidor, urlDelVivo: datos.urlDelVivo });
      setEstado(datos.estado ?? "sin-empezar");
    } catch {
      setError("No pudimos conectarnos con la app. Probá de nuevo.");
    } finally {
      setCargando(false);
    }
  }, [eventId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Mientras la pantalla esta abierta se pregunta cada minuto como viene: asi el cartel pasa a
  // "Estas al aire" solo, sin que el que transmite tenga que refrescar ni dudar.
  useEffect(() => {
    if (!ingesta) return;
    const intervalo = window.setInterval(() => { void cargar(); }, 60000);
    return () => window.clearInterval(intervalo);
  }, [cargar, ingesta]);

  async function copiar(texto: string, cual: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(cual);
      window.setTimeout(() => setCopiado(""), 2500);
    } catch {
      setCopiado("");
      setError("No se pudo copiar solo. Mantené apretado el texto para copiarlo a mano.");
    }
  }

  const cartel = estadoTexto[estado];

  return (
    <section className="live-stream-panel" aria-label="Transmitir el partido">
      <button aria-label="Cerrar" className="live-stream-panel__close" onClick={onClose} type="button"><X size={16} /></button>
      <span className="live-stream-panel__kicker"><RadioTower size={14} />Transmitir</span>
      <strong className="live-stream-panel__title">{titulo}</strong>

      {cargando && !ingesta ? (
        <p className="live-stream-panel__estado"><LoaderCircle className="is-spinning" size={15} />Preparando la transmisión...</p>
      ) : null}

      {error ? <p className="live-stream-panel__error">{error}</p> : null}

      {ingesta ? (
        <>
          <p className={`live-stream-panel__estado ${cartel.clase}`}>
            <b>{cartel.titulo}</b>
            <small>{cartel.detalle}</small>
          </p>

          <div className="live-stream-panel__dato">
            <span>Dirección</span>
            <code>{ingesta.servidor}</code>
            <span>Clave</span>
            <code>{ingesta.clave}</code>
            <span>Gráfica para OBS</span>
            <code>{direccionGrafica || `/overlay/${matchId}`}</code>
          </div>

          <div className="live-stream-panel__acciones">
            <button className="is-primary" onClick={() => void copiar(`Dirección: ${ingesta.servidor}\nClave: ${ingesta.clave}`, "campos")} type="button">
              {copiado === "campos" ? <Check size={15} /> : <Copy size={15} />}
              {copiado === "campos" ? "Copiado" : "Copiar dirección y clave"}
            </button>
            <button onClick={() => void copiar(ingesta.direccionCompleta, "junto")} type="button">
              {copiado === "junto" ? <Check size={15} /> : <Copy size={15} />}
              {copiado === "junto" ? "Copiado" : "Copiar todo junto"}
            </button>
            <button onClick={() => void copiar(direccionGrafica || `/overlay/${matchId}`, "grafica")} type="button">
              {copiado === "grafica" ? <Check size={15} /> : <Copy size={15} />}
              {copiado === "grafica" ? "Copiada" : "Copiar la gráfica"}
            </button>
            <button onClick={() => void cargar()} type="button"><RefreshCw size={15} />Ver si estoy al aire</button>
            <a href={direccionGrafica || `/overlay/${matchId}`} rel="noreferrer" target="_blank"><ExternalLink size={15} />Ver la gráfica</a>
            {ingesta.urlDelVivo ? (
              <a href={ingesta.urlDelVivo} rel="noreferrer" target="_blank"><ExternalLink size={15} />Ver la transmisión</a>
            ) : null}
          </div>

          <p className="live-stream-panel__nota">
            <b>La gráfica en OBS:</b> Fuentes → Navegador (Browser) → pegá la dirección de la gráfica. Ancho 1920 por alto 1080, y fondo transparente: así el marcador va encima del video y no tapa la cancha. Se actualiza solo cada pocos segundos.
          </p>

          <ol className="live-stream-panel__pasos">
            {pasos.map((paso) => <li key={paso}>{paso}</li>)}
          </ol>
          <a className="live-stream-panel__instalar" href="https://play.google.com/store/apps/details?id=com.streamlabs" rel="noreferrer" target="_blank">
            <ExternalLink size={15} />Instalar Streamlabs (gratis)
          </a>
          <p className="live-stream-panel__nota">
            La dirección y la clave son de este partido. La app las guarda: la próxima vez es abrir y tocar transmitir.{" "}
            <b>Desde una computadora</b>, OBS es gratis, sin límites y sin marca de agua, y admite la gráfica del marcador con transparencia.
          </p>
        </>
      ) : null}
    </section>
  );
}
