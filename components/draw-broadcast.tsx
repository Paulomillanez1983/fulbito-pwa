"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleStop, RadioTower, X } from "lucide-react";
import type { DrawReveal } from "@/components/draw-bolillero";

/**
 * TRANSMITIR EL SORTEO. SOLO EL GRAFICO DEL SORTEO: NADA DEL TELEFONO.
 *
 * LA REGLA QUE MANDA ACA
 * ----------------------
 * Lo que sale al canal es **un canvas que dibuja esta app**, cuadro por cuadro. No se pide la
 * camara (`getUserMedia` no aparece en este archivo) y **no se captura la pantalla del telefono**
 * (`captureStream` se llama sobre el canvas propio, nunca sobre un elemento de video ni sobre el
 * documento). Eso no es una promesa: es la unica fuente de imagen que existe aca, asi que no hay
 * forma de que se filtre una notificacion, una pestana, el nombre de un contacto ni nada del
 * escritorio de quien transmite.
 *
 * POR QUE NO ES UNA CAPTURA DE PANTALLA
 * -------------------------------------
 * La tentacion era capturar la pantalla del sorteo tal como se ve en la app. No: eso manda al canal
 * el entorno del usuario. Aca se dibuja un grafico aparte -el bolillero, la bolilla que sale, el
 * equipo y las llaves que se van formando-, pensado para el aire, con la marca y el reloj. Lo que el
 * usuario ve en su pantalla y lo que sale al canal son dos cosas distintas, y esa diferencia es a
 * proposito.
 *
 * POR DONDE SALE
 * --------------
 * El mismo camino que un partido: el canvas se captura a 30 cuadros por segundo y el ofrecimiento se
 * manda a `/api/live/puente/whip`, que verifica el permiso, le agrega las credenciales y lo pasa al
 * puente (MediaMTX). El video viaja del telefono al puente por UDP: no pasa por la app.
 */

/** Lo que se ve arriba de todo: el nombre del torneo. */
export function DrawBroadcast({
  onClose,
  revelacion,
  llaves,
  stage,
  torneo,
  tournamentId
}: {
  onClose: () => void;
  /** La bolilla que se acaba de sacar: numero de extraccion, equipo y destino en la llave. */
  revelacion: DrawReveal;
  /** Las llaves que se van formando, ya como texto ("Llave 1: CAR vs RIV"). */
  llaves: string[];
  /** El estado que ya calcula la pantalla del sorteo ("En vivo", "Escenario listo"...). */
  stage: string;
  torneo: string;
  tournamentId: string;
}) {
  const cuadroRef = useRef<HTMLCanvasElement | null>(null);
  const relojDibujo = useRef<number | null>(null);
  const equipoRef = useRef<RTCPeerConnection | null>(null);
  const salidaRef = useRef<MediaStream | null>(null);
  const inicioRef = useRef(0);
  const revelacionRef = useRef(revelacion);
  const llavesRef = useRef(llaves);
  const stageRef = useRef(stage);
  const torneoRef = useRef(torneo);

  const [estado, setEstado] = useState<"listo" | "conectando" | "al-aire" | "error">("listo");
  const [detalle, setDetalle] = useState("Sale solo el gráfico del sorteo. Nada del teléfono.");
  const [canal, setCanal] = useState<"kick" | "youtube">("kick");
  const [segundos, setSegundos] = useState(0);

  useEffect(() => { revelacionRef.current = revelacion; }, [revelacion]);
  useEffect(() => { llavesRef.current = llaves; }, [llaves]);
  useEffect(() => { stageRef.current = stage; }, [stage]);
  useEffect(() => { torneoRef.current = torneo; }, [torneo]);

  const reloj = useCallback((total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, "0");
    const s = Math.floor(total % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  /**
   * El dibujo del aire. Se llama en cada cuadro y NO lee nada que no sea el estado del sorteo: no
   * toca el DOM, no mira la pantalla del telefono.
   */
  const dibujar = useCallback(() => {
    const cuadro = cuadroRef.current;
    const lienzo = cuadro?.getContext("2d");
    if (!cuadro || !lienzo) return;
    const ancho = cuadro.width;
    const alto = cuadro.height;
    const ahora = Date.now();
    const transcurrido = Math.max(0, Math.floor((ahora - inicioRef.current) / 1000));

    // Fondo: noche de cancha, con una luz arriba.
    const fondo = lienzo.createLinearGradient(0, 0, 0, alto);
    fondo.addColorStop(0, "#0b1a26");
    fondo.addColorStop(0.55, "#07111a");
    fondo.addColorStop(1, "#03070b");
    lienzo.fillStyle = fondo;
    lienzo.fillRect(0, 0, ancho, alto);

    const luz = lienzo.createRadialGradient(ancho / 2, alto * 0.36, 20, ancho / 2, alto * 0.36, alto * 0.85);
    luz.addColorStop(0, "rgba(63,145,180,.22)");
    luz.addColorStop(1, "rgba(0,0,0,0)");
    lienzo.fillStyle = luz;
    lienzo.fillRect(0, 0, ancho, alto);

    // Barra de arriba: marca + torneo + EN VIVO + reloj.
    lienzo.fillStyle = "rgba(6,14,20,.92)";
    lienzo.fillRect(0, 0, ancho, 78);
    lienzo.fillStyle = "#ffd24a";
    lienzo.fillRect(0, 76, ancho, 2);
    lienzo.fillStyle = "#f6f8fb";
    lienzo.font = "700 30px system-ui, sans-serif";
    lienzo.textBaseline = "middle";
    lienzo.fillText("FULBITO ARENA", 34, 39);

    lienzo.font = "600 24px system-ui, sans-serif";
    lienzo.fillStyle = "rgba(226,236,245,.86)";
    lienzo.fillText(torneoRef.current.slice(0, 42), 322, 40);

    const anchoReloj = 132;
    lienzo.fillStyle = "#e03030";
    lienzo.beginPath();
    lienzo.roundRect(ancho - anchoReloj - 170, 20, 118, 38, 19);
    lienzo.fill();
    lienzo.fillStyle = "#fff";
    lienzo.font = "800 19px system-ui, sans-serif";
    lienzo.fillText("EN VIVO", ancho - anchoReloj - 154, 40);
    lienzo.font = "700 22px system-ui, sans-serif";
    lienzo.fillStyle = "rgba(226,236,245,.9)";
    lienzo.fillText(reloj(transcurrido), ancho - anchoReloj - 40, 40);

    // El bolillero: una esfera con bolillas girando adentro.
    const cx = ancho * 0.34;
    const cy = alto * 0.52;
    const radio = 168;
    const esfera = lienzo.createRadialGradient(cx - 48, cy - 58, 24, cx, cy, radio);
    esfera.addColorStop(0, "rgba(214,232,242,.20)");
    esfera.addColorStop(0.7, "rgba(120,164,186,.10)");
    esfera.addColorStop(1, "rgba(10,20,28,.10)");
    lienzo.fillStyle = esfera;
    lienzo.beginPath();
    lienzo.arc(cx, cy, radio, 0, Math.PI * 2);
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.55)";
    lienzo.lineWidth = 3;
    lienzo.stroke();

    const giro = (transcurrido * 0.55) % (Math.PI * 2);
    const bolillas = ["CAR", "RIV", "FA", "PKR", "SLO", "LP", "CBS", "TAL"];
    bolillas.forEach((codigo, indice) => {
      const angulo = giro + (indice / bolillas.length) * Math.PI * 2;
      const orbita = radio * (indice % 2 === 0 ? 0.56 : 0.34);
      const bx = cx + Math.cos(angulo) * orbita;
      const by = cy + Math.sin(angulo) * orbita * 0.62;
      const tamano = indice % 2 === 0 ? 30 : 26;
      lienzo.beginPath();
      lienzo.arc(bx, by, tamano, 0, Math.PI * 2);
      lienzo.fillStyle = indice % 3 === 0 ? "#e8f2f7" : indice % 3 === 1 ? "#d9c27a" : "#bcd8e4";
      lienzo.fill();
      lienzo.fillStyle = "#0b1a26";
      lienzo.font = `800 ${tamano * 0.62}px system-ui, sans-serif`;
      lienzo.textAlign = "center";
      lienzo.fillText(codigo, bx, by + 1);
      lienzo.textAlign = "left";
    });
    // La boca de salida.
    lienzo.fillStyle = "rgba(255,210,74,.85)";
    lienzo.beginPath();
    lienzo.roundRect(cx + radio - 18, cy - 6, 96, 40, 20);
    lienzo.fill();
    lienzo.fillStyle = "#20180a";
    lienzo.font = "800 20px system-ui, sans-serif";
    lienzo.fillText(stageRef.current.slice(0, 12), cx + radio + 2, cy + 14);

    // La bolilla que salio: el equipo y su destino.
    const actual = revelacionRef.current;
    const panelX = ancho * 0.62;
    lienzo.fillStyle = "rgba(8,17,24,.86)";
    lienzo.beginPath();
    lienzo.roundRect(panelX, 128, ancho - panelX - 46, alto - 268, 22);
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.28)";
    lienzo.lineWidth = 2;
    lienzo.stroke();

    lienzo.textAlign = "center";
    lienzo.fillStyle = "rgba(226,236,245,.62)";
    lienzo.font = "700 18px system-ui, sans-serif";
    lienzo.fillText(
      actual ? `EXTRACCION ${actual.index}/${actual.total}` : "PROXIMA BOLILLA",
      panelX + (ancho - panelX - 46) / 2,
      170
    );

    const bolillaX = panelX + (ancho - panelX - 46) / 2;
    lienzo.beginPath();
    lienzo.arc(bolillaX, 268, 66, 0, Math.PI * 2);
    lienzo.fillStyle = "#e8f2f7";
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.8)";
    lienzo.lineWidth = 4;
    lienzo.stroke();
    lienzo.fillStyle = "#0b1a26";
    lienzo.font = "900 44px system-ui, sans-serif";
    lienzo.fillText(actual?.team.shortName ?? "FA", bolillaX, 270);

    lienzo.fillStyle = "#f6f8fb";
    lienzo.font = "800 34px system-ui, sans-serif";
    const nombre = (actual?.team.name ?? "Equipo por revelar").slice(0, 22);
    lienzo.fillText(nombre, bolillaX, 388);
    lienzo.fillStyle = "rgba(226,236,245,.74)";
    lienzo.font = "600 22px system-ui, sans-serif";
    lienzo.fillText(actual ? actual.destination.slice(0, 30) : "El sorteo arranca en un momento", bolillaX, 428);
    lienzo.textAlign = "left";

    // Las llaves que se van formando.
    const baseY = alto - 108;
    lienzo.fillStyle = "rgba(6,14,20,.92)";
    lienzo.fillRect(30, baseY - 30, ancho - 60, 96);
    lienzo.fillStyle = "rgba(226,236,245,.55)";
    lienzo.font = "700 16px system-ui, sans-serif";
    lienzo.fillText("COMO VA QUEDANDO EL SORTEO", 48, baseY - 10);
    lienzo.font = "700 21px system-ui, sans-serif";
    const visibles = llavesRef.current.slice(0, 4);
    if (visibles.length) {
      visibles.forEach((linea, indice) => {
        lienzo.fillStyle = indice === visibles.length - 1 ? "#ffd24a" : "rgba(232,242,247,.9)";
        lienzo.fillText(linea.slice(0, 30), 48 + indice * ((ancho - 96) / Math.max(1, visibles.length)), baseY + 24);
      });
    } else {
      lienzo.fillStyle = "rgba(232,242,247,.55)";
      lienzo.fillText("Todavía no hay llaves sorteadas", 48, baseY + 24);
    }

    setSegundos(transcurrido);
    relojDibujo.current = window.requestAnimationFrame(dibujar);
  }, [reloj]);

  /**
   * Le pide al navegador H.264 primero: es lo que el puente puede reenviar por RTMP.
   *
   * Es la MISMA funcion que usa la transmision de un partido, a proposito: si el puente reenvia bien
   * una cosa y la otra no, no tiene sentido que cada pantalla elija su codec por su cuenta. Se pide
   * sobre los transceptores, que es donde vive `setCodecPreferences` (en el enviador no existe).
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

  const cortar = useCallback(() => {
    if (relojDibujo.current) {
      window.cancelAnimationFrame(relojDibujo.current);
      relojDibujo.current = null;
    }
    equipoRef.current?.close();
    equipoRef.current = null;
    salidaRef.current?.getTracks().forEach((pista) => pista.stop());
    salidaRef.current = null;
    setEstado("listo");
    setDetalle("Se cortó la transmisión.");
  }, []);

  async function salirAlAire() {
    const cuadro = cuadroRef.current;
    if (!cuadro) return;
    try {
      setEstado("conectando");
      setDetalle("Preparando el gráfico y conectando con el puente…");
      inicioRef.current = Date.now();
      dibujar();

      /*
       * Se captura EL CANVAS PROPIO. Ni camara ni pantalla: la unica imagen que existe es la que
       * dibuja esta app.
       */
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
        // Si el teléfono no lo permite, igual se transmite: solo hay que no bloquearlo a mano.
      }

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
      <canvas className="draw-broadcast__lienzo" height={720} ref={cuadroRef} width={1280} />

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
