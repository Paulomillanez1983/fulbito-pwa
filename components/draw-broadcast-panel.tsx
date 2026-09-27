"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, LoaderCircle, RadioTower, RefreshCw, X } from "lucide-react";

/**
 * TRANSMITIR EL SORTEO EN VIVO, IGUAL QUE UN PARTIDO.
 *
 * Se pidio que el sorteo se transmita como se transmiten los partidos. Para los partidos, el vivo
 * por Kick funciona asi: la app le da al que transmite **la direccion y la clave del canal de
 * Kick** (que son del canal y no rotan) y las pega en Streamlabs -o en OBS-; el video sale del
 * telefono directo al canal de Fulbito, sin pasar por nosotros. Aca se hace exactamente lo mismo,
 * contra el mismo canal y con los mismos pasos, cambiando solo el sujeto: en vez de un partido, el
 * sorteo de un torneo (`stream_type: "draw"`).
 *
 * La diferencia con el panel del partido es una sola: **no hay grafica**. La grafica del partido es
 * el marcador; un sorteo no tiene marcador, asi que ese renglon no se muestra en vez de mostrar una
 * direccion que no lleva a nada.
 *
 * La direccion y la clave las trae el servidor (`/api/live/kick/ingest`): aca nunca se guardan ni
 * se piden por otro lado.
 */

type Ingesta = {
  clave: string;
  servidor: string;
  titulo: string;
  urlDelVivo: string | null;
};

const pasos = [
  "Instalá Streamlabs (gratis y sin límite de tiempo; también sirve Larix u OBS en la computadora).",
  "Tocá \"Copiar dirección y clave\" acá y pegalas en la app, como destino RTMP.",
  "Tocá transmitir. Cuando el video llegue al canal, esto lo dice solo."
];

export function DrawBroadcastPanel({
  onClose,
  tournamentId
}: {
  onClose: () => void;
  tournamentId: string;
}) {
  const [ingesta, setIngesta] = useState<Ingesta | null>(null);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState("");
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const respuesta = await fetch("/api/live/kick/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tournamentId })
      });
      const datos = await respuesta.json() as Ingesta & { allowed?: boolean; reason?: string; error?: string };
      /*
        PRIMERO EL MOTIVO, DESPUES EL CODIGO.

        El servidor explica el porque de dos maneras: `error` cuando algo falla y `reason` cuando la
        politica no deja. Mirar `respuesta.ok` antes que esos dos campos se come el motivo -un 403
        trae `reason` y no trae `error`- y deja un mensaje generico que no dice nada y manda a
        buscar el problema al lado equivocado. Paso exactamente eso, y se vio en el telefono.
      */
      if (datos.error) {
        setError(datos.error);
        setIngesta(null);
        return;
      }
      if (datos.allowed === false) {
        setError(datos.reason ?? "Tu cuenta no puede transmitir este sorteo.");
        setIngesta(null);
        return;
      }
      if (!respuesta.ok) {
        setError("No se pudieron traer los datos de la transmisión.");
        setIngesta(null);
        return;
      }
      setError("");
      setIngesta({ clave: datos.clave, servidor: datos.servidor, titulo: datos.titulo, urlDelVivo: datos.urlDelVivo });
    } catch {
      setError("No pudimos conectarnos con la app. Probá de nuevo.");
    } finally {
      setCargando(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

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

  return (
    <section className="live-stream-panel" aria-label="Transmitir el sorteo">
      <button aria-label="Cerrar" className="live-stream-panel__close" onClick={onClose} type="button"><X size={16} /></button>
      <span className="live-stream-panel__kicker"><RadioTower size={14} />Transmitir</span>
      <strong className="live-stream-panel__title">Sorteo en vivo por Kick</strong>

      {cargando && !ingesta ? (
        <p className="live-stream-panel__estado"><LoaderCircle className="is-spinning" size={15} />Preparando la transmisión...</p>
      ) : null}

      {error ? <p className="live-stream-panel__error">{error}</p> : null}

      {ingesta ? (
        <>
          <p className="live-stream-panel__estado">
            <b>Canal de Kick listo</b>
            <small>El video sale del teléfono directo al canal de Fulbito, sin pasar por nosotros.</small>
          </p>

          <div className="live-stream-panel__dato">
            <span>Dirección</span>
            <code>{ingesta.servidor}</code>
            <span>Clave</span>
            <code>{ingesta.clave}</code>
          </div>

          <div className="live-stream-panel__acciones">
            <button
              className="is-primary"
              onClick={() => void copiar(`Dirección: ${ingesta.servidor}\nClave: ${ingesta.clave}`, "campos")}
              type="button"
            >
              {copiado === "campos" ? <Check size={15} /> : <Copy size={15} />}
              {copiado === "campos" ? "Copiado" : "Copiar dirección y clave"}
            </button>
            <button onClick={() => void cargar()} type="button"><RefreshCw size={15} />Ver si estoy al aire</button>
            {ingesta.urlDelVivo ? (
              <a href={ingesta.urlDelVivo} rel="noreferrer" target="_blank"><ExternalLink size={15} />Ver el canal</a>
            ) : null}
          </div>

          <ol className="live-stream-panel__pasos">
            {pasos.map((paso) => <li key={paso}>{paso}</li>)}
          </ol>
          <a className="live-stream-panel__instalar" href="https://play.google.com/store/apps/details?id=com.streamlabs" rel="noreferrer" target="_blank">
            <ExternalLink size={15} />Instalar Streamlabs (gratis)
          </a>
          <p className="live-stream-panel__nota">
            La dirección y la clave son del canal de Fulbito: no rotan, así que la próxima vez es
            abrir y tocar transmitir. <b>Desde una computadora</b>, OBS es gratis, sin límites y sin
            marca de agua.
          </p>
        </>
      ) : null}
    </section>
  );
}
