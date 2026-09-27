"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleStop, RadioTower, X } from "lucide-react";
import { DrawMachineCanvas } from "@/components/draw-machine-canvas";
import type { DrawReveal } from "@/components/draw-bolillero";

/**
 * TRANSMITIR EL SORTEO: EL MISMO BOLILLERO, POR EL PUENTE DE ORACLE.
 *
 * Lo que sale al canal es el canvas de `DrawMachineCanvas` -el MISMO bolillero que se ve dentro de la
 * app-, capturado a 30 cuadros por segundo. No se pide camara y no se captura la pantalla del
 * telefono: la unica imagen que existe es la que el codigo dibuja. Por eso se puede transmitir sin
 * que se filtre nada de nadie, y por eso lo que el organizador ve en su pantalla es exactamente lo
 * que sale.
 *
 * El camino es el de un partido: el ofrecimiento va a `/api/live/puente/whip`, que verifica el
 * permiso y le agrega las credenciales; el video viaja del telefono al puente (MediaMTX) por UDP y de
 * ahi sale por RTMP al canal.
 */
export function DrawBroadcast({
  bolillas,
  llaves,
  onClose,
  revelacion,
  stage,
  torneo,
  tournamentId
}: {
  bolillas: Array<{ id: string; shortName: string }>;
  llaves: string[];
  onClose: () => void;
  revelacion: DrawReveal;
  stage: string;
  torneo: string;
  tournamentId: string;
}) {
  const cuadroRef = useRef<HTMLCanvasElement | null>(null);
  const equipoRef = useRef<RTCPeerConnection | null>(null);
  const salidaRef = useRef<MediaStream | null>(null);

  const [canal, setCanal] = useState<"kick" | "youtube">("kick");
  const [cuenta, setCuenta] = useState(0);
  const [detalle, setDetalle] = useState("Sale solo el gráfico del sorteo. Nada del teléfono.");
  const [estado, setEstado] = useState<"listo" | "conectando" | "al-aire" | "error">("listo");
  const [segundos, setSegundos] = useState(0);

  const reloj = useCallback((total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, "0");
    const s = Math.floor(total % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  // El reloj de la sesion: corre mientras se esta al aire.
  useEffect(() => {
    if (estado !== "al-aire") return;
    const latido = window.setInterval(() => setSegundos((n) => n + 1), 1000);
    return () => window.clearInterval(latido);
  }, [estado]);

  /**
   * Le pide al navegador H.264 primero: es lo que el puente puede reenviar por RTMP. Es la MISMA
   * funcion que usa la transmision de un partido: si el puente reenvia bien una cosa y la otra no, no
   * tiene sentido que cada pantalla elija su codec por su cuenta.
   */
  const preferirH264 = useCallback((equipo: RTCPeerConnection) => {
    const codecs = RTCRtpSender.getCapabilities("video")?.codecs ?? [];
    const h264 = codecs.filter((codec) => codec.mimeType.toLowerCase() === "video/h264");
    if (!h264.length) return;
    const resto = codecs.filter((codec) => codec.mimeType.toLowerCase() !== "video/h264");
    for (const transceptor of equipo.getTransceivers()) {
      if (transceptor.sender.track?.kind === "video" && "setCodecPreferences" in transceptor) {
        transceptor.setCodecPreferences([...h264, ...resto]);
      }
    }
  }, []);

  /** Corta la transmision, NO el dibujo: el lienzo sigue pintado y listo para volver a salir. */
  const cortar = useCallback(() => {
    equipoRef.current?.close();
    equipoRef.current = null;
    salidaRef.current?.getTracks().forEach((pista) => pista.stop());
    salidaRef.current = null;
    setCuenta(0);
    setEstado("listo");
    setDetalle("Se cortó la transmisión. El gráfico sigue listo para volver a salir.");
  }, []);

  async function salirAlAire() {
    const cuadro = cuadroRef.current;
    if (!cuadro) return;
    try {
      setEstado("conectando");

      // Cuenta regresiva sobre el lienzo: el que transmite ve que esta por salir, y los primeros
      // cuadros que llegan al canal ya tienen imagen.
      for (let n = 3; n >= 1; n -= 1) {
        setCuenta(n);
        setDetalle(`Saliendo al aire en ${n}…`);
        await new Promise((seguir) => window.setTimeout(seguir, 900));
      }
      setCuenta(0);
      setDetalle("Conectando con el puente…");

      const salida = cuadro.captureStream(30);
      salidaRef.current = salida;

      const equipo = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      equipoRef.current = equipo;
      for (const pista of salida.getTracks()) equipo.addTrack(pista, salida);
      preferirH264(equipo);

      const oferta = await equipo.createOffer();
      await equipo.setLocalDescription(oferta);
      await new Promise<void>((listo) => {
        if (equipo.iceGatheringState === "complete") return listo();
        const mirar = () => {
          if (equipo.iceGatheringState === "complete") {
            equipo.removeEventListener("icegatheringstatechange", mirar);
            listo();
          }
        };
        equipo.addEventListener("icegatheringstatechange", mirar);
        window.setTimeout(listo, 4000);
      });

      // El ofrecimiento va a una ruta nuestra: el servidor verifica el permiso y agrega las
      // credenciales del puente. El navegador nunca las ve.
      const respuesta = await fetch(
        `/api/live/puente/whip?tournamentId=${encodeURIComponent(tournamentId)}&canal=${canal}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          body: equipo.localDescription?.sdp ?? ""
        }
      );
      if (!respuesta.ok) {
        const texto = (await respuesta.text()).trim();
        throw new Error(texto || `El puente respondió ${respuesta.status}.`);
      }
      await equipo.setRemoteDescription({ type: "answer", sdp: await respuesta.text() });

      try {
        await navigator.wakeLock?.request("screen");
      } catch {
        // Si el telefono no lo permite, igual se transmite: solo hay que no bloquearlo a mano.
      }

      setSegundos(0);
      setEstado("al-aire");
      setDetalle("Estás al aire. Lo que sale al canal es solo el gráfico del sorteo.");
    } catch (error) {
      cortar();
      setEstado("error");
      setDetalle(error instanceof Error ? error.message : "No se pudo empezar a transmitir.");
    }
  }

  useEffect(() => () => cortar(), [cortar]);

  return (
    <section className="draw-broadcast" aria-label="Transmitir el sorteo">
      <button aria-label="Cerrar" className="draw-broadcast__close" onClick={onClose} type="button"><X size={16} /></button>
      <span className="draw-broadcast__kicker"><RadioTower size={14} />Transmitir</span>
      <strong className="draw-broadcast__title">Sorteo en vivo por el canal de Fulbito</strong>
      <p className="draw-broadcast__nota">
        Sale <b>solo el gráfico del sorteo</b>: el bolillero, la bolilla que sale y las llaves. No se
        ve tu pantalla, ni tus notificaciones, ni nada de tu teléfono.
      </p>

      {/* El lienzo de verdad: lo que se ve acá es exactamente lo que sale al canal. */}
      <DrawMachineCanvas
        bolillas={bolillas}
        cinta={stage}
        cuenta={cuenta}
        enVivo={estado === "al-aire"}
        llaves={llaves}
        ref={cuadroRef}
        revelacion={revelacion}
        torneo={torneo}
      />

      <div className="draw-broadcast__acciones">
        <div className="draw-broadcast__canal" role="group" aria-label="Canal">
          <button className={canal === "kick" ? "is-activo" : ""} onClick={() => setCanal("kick")} type="button">Kick</button>
          <button className={canal === "youtube" ? "is-activo" : ""} onClick={() => setCanal("youtube")} type="button">YouTube</button>
        </div>
        {estado === "al-aire" ? (
          <button className="is-cortar" onClick={cortar} type="button"><CircleStop size={15} />Cortar</button>
        ) : (
          <button className="is-primary" disabled={estado === "conectando"} onClick={() => void salirAlAire()} type="button">
            <RadioTower size={15} />{estado === "conectando" ? "Conectando…" : "Salir al aire"}
          </button>
        )}
      </div>

      <p className={estado === "error" ? "draw-broadcast__estado is-error" : "draw-broadcast__estado"}>
        <b>{estado === "al-aire" ? `Al aire · ${reloj(segundos)}` : estado === "conectando" ? "Conectando" : estado === "error" ? "No salió" : "Listo"}</b>
        <small>{detalle}</small>
      </p>
    </section>
  );
}
