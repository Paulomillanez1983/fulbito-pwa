"use client";

import { forwardRef, useCallback, useEffect, useRef } from "react";
import type { DrawReveal } from "@/components/draw-bolillero";

/**
 * EL BOLILLERO. UNO SOLO, Y ES EL MISMO EN LOS DOS LADOS.
 *
 * Antes habia dos: uno 3D dentro de la app (`DrawBolillero3D`, con three.js) y otro dibujado para la
 * transmision. Dos maquinas para el mismo sorteo, y encima distintas: lo que el organizador veia en su
 * pantalla no era lo que salia al canal. Decidido: queda ESTE, que es el que se transmite.
 *
 * Por que este y no el 3D: es el que sale al aire, asi que **lo que se ve en la app es exactamente lo
 * que sale por el canal** -una sola verdad-, y ademas la app deja de arrastrar three.js en el camino
 * del inicio, que es lo que abre todo el mundo desde el telefono.
 *
 * Este componente dibuja el cuadro y nada mas. No pide camara, no pide pantalla y no lee el DOM: la
 * unica imagen que existe es la que el codigo pinta aca. Por eso se puede transmitir sin que se
 * filtre nada del telefono de nadie.
 *
 * Se expone el canvas por `ref` porque la transmision necesita capturarlo (`captureStream`): el mismo
 * cuadro que se ve es el que se manda.
 */
export const DrawMachineCanvas = forwardRef<HTMLCanvasElement, {
  /** Las bolillas que estan adentro, con el nombre que se ve en el canal. */
  bolillas: Array<{ id: string; shortName: string }>;
  /** Texto de la cinta de arriba cuando NO se esta transmitiendo ("Escenario listo", etc). */
  cinta: string;
  /** Cuenta regresiva antes de salir al aire. 0 = sin cuenta. */
  cuenta?: number;
  /** Si esta en el aire: cinta roja EN VIVO y reloj. */
  enVivo?: boolean;
  /** Las llaves que se van formando, ya como texto. */
  llaves: string[];
  /** La bolilla que se acaba de sacar. */
  revelacion: DrawReveal;
  /** El nombre del torneo, arriba. */
  torneo: string;
}>(function DrawMachineCanvas(
  { bolillas, cinta, cuenta = 0, enVivo = false, llaves, revelacion, torneo },
  ref
) {
  const cuadroRef = useRef<HTMLCanvasElement | null>(null);
  const relojRef = useRef<number | null>(null);
  const desdeRef = useRef(0);
  const sacudidaRef = useRef(0);
  const ultimaExtraccionRef = useRef(-1);

  const bolillasRef = useRef(bolillas);
  const cintaRef = useRef(cinta);
  const cuentaRef = useRef(cuenta);
  const enVivoRef = useRef(enVivo);
  const llavesRef = useRef(llaves);
  const revelacionRef = useRef(revelacion);
  const torneoRef = useRef(torneo);
  useEffect(() => { bolillasRef.current = bolillas; }, [bolillas]);
  useEffect(() => { cintaRef.current = cinta; }, [cinta]);
  useEffect(() => { cuentaRef.current = cuenta; }, [cuenta]);
  useEffect(() => { enVivoRef.current = enVivo; }, [enVivo]);
  useEffect(() => { llavesRef.current = llaves; }, [llaves]);
  useEffect(() => { revelacionRef.current = revelacion; }, [revelacion]);
  useEffect(() => { torneoRef.current = torneo; }, [torneo]);

  const reloj = useCallback((total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, "0");
    const s = Math.floor(total % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  const dibujar = useCallback(() => {
    const cuadro = cuadroRef.current;
    const lienzo = cuadro?.getContext("2d");
    if (!cuadro || !lienzo) {
      relojRef.current = window.requestAnimationFrame(dibujar);
      return;
    }
    const ancho = cuadro.width;
    const alto = cuadro.height;
    const transcurrido = Math.max(0, Math.floor((Date.now() - desdeRef.current) / 1000));
    const actual = revelacionRef.current;

    // Cada extraccion nueva sacude la maquina un instante: se siente que paso algo.
    if (actual && actual.index !== ultimaExtraccionRef.current) {
      ultimaExtraccionRef.current = actual.index;
      sacudidaRef.current = 16;
    }
    const sacudida = sacudidaRef.current;
    if (sacudida > 0) sacudidaRef.current = sacudida - 1;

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

    // Cinta de arriba: marca, torneo, y a la derecha EN VIVO con reloj (o el estado del sorteo).
    lienzo.fillStyle = "rgba(6,14,20,.92)";
    lienzo.fillRect(0, 0, ancho, 78);
    lienzo.fillStyle = "#ffd24a";
    lienzo.fillRect(0, 76, ancho, 2);
    lienzo.fillStyle = "#f6f8fb";
    lienzo.font = "700 30px system-ui, sans-serif";
    lienzo.textBaseline = "middle";
    lienzo.textAlign = "left";
    lienzo.fillText("FULBITO ARENA", 34, 39);
    lienzo.font = "600 24px system-ui, sans-serif";
    lienzo.fillStyle = "rgba(226,236,245,.86)";
    lienzo.fillText(torneoRef.current.slice(0, 42), 322, 40);

    if (enVivoRef.current) {
      lienzo.fillStyle = "#e03030";
      lienzo.beginPath();
      lienzo.roundRect(ancho - 302, 20, 118, 38, 19);
      lienzo.fill();
      lienzo.fillStyle = "#fff";
      lienzo.font = "800 19px system-ui, sans-serif";
      lienzo.textAlign = "center";
      lienzo.fillText("EN VIVO", ancho - 243, 40);
      lienzo.textAlign = "left";
      lienzo.font = "700 22px system-ui, sans-serif";
      lienzo.fillStyle = "rgba(226,236,245,.9)";
      lienzo.fillText(reloj(transcurrido), ancho - 172, 40);
    } else {
      lienzo.textAlign = "right";
      lienzo.font = "700 20px system-ui, sans-serif";
      lienzo.fillStyle = "rgba(226,236,245,.72)";
      lienzo.fillText(cintaRef.current.slice(0, 26), ancho - 34, 40);
      lienzo.textAlign = "left";
    }

    // La maquina: una esfera con las bolillas de verdad girando adentro.
    const cx = ancho * 0.34 + (sacudida ? (sacudida % 4) - 2 : 0);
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
    lienzo.strokeStyle = enVivoRef.current ? "rgba(255,210,74,.75)" : "rgba(255,210,74,.45)";
    lienzo.lineWidth = 3;
    lienzo.stroke();

    const lista = bolillasRef.current.length
      ? bolillasRef.current
      : [{ id: "0", shortName: "FA" }];
    const giro = (transcurrido * (enVivoRef.current ? 0.85 : 0.5)) % (Math.PI * 2);
    lista.slice(0, 12).forEach((bolilla, indice) => {
      const angulo = giro + (indice / Math.max(1, lista.length)) * Math.PI * 2;
      const orbita = radio * (indice % 2 === 0 ? 0.56 : 0.34);
      const bx = cx + Math.cos(angulo) * orbita;
      const by = cy + Math.sin(angulo) * orbita * 0.62;
      const cercaDelTubo = Math.cos(angulo) > 0.86;
      const tamano = cercaDelTubo ? 33 : indice % 2 === 0 ? 30 : 26;
      if (cercaDelTubo) {
        // El "casi acierto": la bolilla que pasa por la boca se enciende. Es lo que sostiene la
        // mirada en un sorteo.
        lienzo.beginPath();
        lienzo.arc(bx, by, tamano + 10, 0, Math.PI * 2);
        lienzo.fillStyle = "rgba(255,210,74,.22)";
        lienzo.fill();
      }
      lienzo.beginPath();
      lienzo.arc(bx, by, tamano, 0, Math.PI * 2);
      lienzo.fillStyle = indice % 3 === 0 ? "#e8f2f7" : indice % 3 === 1 ? "#d9c27a" : "#bcd8e4";
      lienzo.fill();
      lienzo.fillStyle = "#0b1a26";
      lienzo.font = `800 ${tamano * 0.58}px system-ui, sans-serif`;
      lienzo.textAlign = "center";
      lienzo.fillText(bolilla.shortName.slice(0, 4), bx, by + 1);
      lienzo.textAlign = "left";
    });

    // La boca de salida.
    lienzo.fillStyle = "rgba(255,210,74,.85)";
    lienzo.beginPath();
    lienzo.roundRect(cx + radio - 18, cy - 6, 104, 40, 20);
    lienzo.fill();
    lienzo.fillStyle = "#20180a";
    lienzo.font = "800 19px system-ui, sans-serif";
    lienzo.textAlign = "center";
    lienzo.fillText(actual ? `#${actual.index}` : "SIN EXTRAER", cx + radio + 34, cy + 14);
    lienzo.textAlign = "left";

    // La tarjeta de la extraccion: la bolilla, el equipo y a donde va.
    const panelX = ancho * 0.62;
    lienzo.fillStyle = "rgba(8,17,24,.86)";
    lienzo.beginPath();
    lienzo.roundRect(panelX, 128, ancho - panelX - 46, alto - 268, 22);
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.28)";
    lienzo.lineWidth = 2;
    lienzo.stroke();

    lienzo.textAlign = "center";
    const centro = panelX + (ancho - panelX - 46) / 2;
    lienzo.fillStyle = "rgba(226,236,245,.62)";
    lienzo.font = "700 18px system-ui, sans-serif";
    lienzo.fillText(actual ? `EXTRACCION ${actual.index}/${actual.total}` : "PROXIMA BOLILLA", centro, 170);

    lienzo.beginPath();
    lienzo.arc(centro, 268, 66, 0, Math.PI * 2);
    lienzo.fillStyle = "#e8f2f7";
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.8)";
    lienzo.lineWidth = 4;
    lienzo.stroke();
    lienzo.fillStyle = "#0b1a26";
    lienzo.font = "900 44px system-ui, sans-serif";
    lienzo.fillText((actual?.team.shortName ?? "FA").slice(0, 4), centro, 270);

    lienzo.fillStyle = "#f6f8fb";
    lienzo.font = "800 34px system-ui, sans-serif";
    lienzo.fillText((actual?.team.name ?? "Equipo por revelar").slice(0, 22), centro, 388);
    lienzo.fillStyle = "rgba(226,236,245,.74)";
    lienzo.font = "600 22px system-ui, sans-serif";
    lienzo.fillText(actual ? actual.destination.slice(0, 30) : "El sorteo arranca en un momento", centro, 428);
    lienzo.textAlign = "left";

    // Abajo: como va quedando.
    const baseY = alto - 108;
    lienzo.fillStyle = "rgba(6,14,20,.92)";
    lienzo.fillRect(30, baseY - 30, ancho - 60, 96);
    lienzo.fillStyle = "rgba(226,236,245,.55)";
    lienzo.font = "700 16px system-ui, sans-serif";
    lienzo.fillText("COMO VA QUEDANDO EL SORTEO", 48, baseY - 10);
    const visibles = llavesRef.current.slice(0, 4);
    lienzo.font = "700 21px system-ui, sans-serif";
    if (visibles.length) {
      visibles.forEach((linea, indice) => {
        lienzo.fillStyle = indice === visibles.length - 1 ? "#ffd24a" : "rgba(232,242,247,.9)";
        lienzo.fillText(linea.slice(0, 30), 48 + indice * ((ancho - 96) / Math.max(1, visibles.length)), baseY + 24);
      });
    } else {
      lienzo.fillStyle = "rgba(232,242,247,.55)";
      lienzo.fillText("Todavía no hay llaves sorteadas", 48, baseY + 24);
    }

    // Cuenta regresiva antes de salir al aire: los primeros cuadros que llegan al canal ya tienen
    // imagen, en vez de un rectangulo negro.
    if (cuentaRef.current > 0) {
      lienzo.fillStyle = "rgba(3,7,11,.72)";
      lienzo.fillRect(0, 0, ancho, alto);
      lienzo.textAlign = "center";
      lienzo.fillStyle = "#ffd24a";
      lienzo.font = "900 190px system-ui, sans-serif";
      lienzo.fillText(String(cuentaRef.current), ancho / 2, alto / 2 + 10);
      lienzo.fillStyle = "rgba(232,242,247,.92)";
      lienzo.font = "800 34px system-ui, sans-serif";
      lienzo.fillText("SALIENDO AL AIRE", ancho / 2, alto / 2 + 120);
      lienzo.textAlign = "left";
    }

    relojRef.current = window.requestAnimationFrame(dibujar);
  }, [reloj]);

  /**
   * Dibuja desde que aparece, no desde que se transmite.
   *
   * En el panel de la app es la maquina del sorteo; en el aire es exactamente lo que sale. En los dos
   * casos tiene que estar pintada de entrada: el que va a transmitir mira y confirma con los ojos que
   * no hay nada suyo adentro, y en el canal los primeros cuadros ya tienen imagen.
   */
  useEffect(() => {
    desdeRef.current = Date.now();
    dibujar();
    return () => {
      if (relojRef.current) {
        window.cancelAnimationFrame(relojRef.current);
        relojRef.current = null;
      }
    };
  }, [dibujar]);

  return (
    <canvas
      className="draw-machine-canvas"
      height={720}
      ref={(nodo) => {
        cuadroRef.current = nodo;
        if (typeof ref === "function") ref(nodo);
        else if (ref) ref.current = nodo;
      }}
      width={1280}
    />
  );
});
