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
 * cuadro que se ve es el que se manda. Lo captura un solo lugar: el control del aire. No hay una
 * segunda copia del cuadro en la pantalla.
 */

/** Un equipo del tablero: lo que se dibuja en su fila. */
type TableroEquipo = { badgeUrl?: string | null; shortName: string };

/**
 * Una columna del tablero: un grupo (con sus equipos) o una llave (con su par).
 * Para los grupos, cada equipo va en su propia fila; para las llaves, los dos del par van juntos.
 */
type TableroItem = { detail?: string; equipos: TableroEquipo[]; title: string };

/** Un lugar del tablero que todavia no tiene equipo. */
const SIN_EQUIPO = /^(pendiente|libre|por sortear)$/i;

/**
 * Color estable por nombre: el mismo equipo tiene el mismo color siempre, sin guardar nada. Es lo que
 * hace legible una lista de dieciseis equipos cuando todavia no hay fotos de escudo.
 */
function colorEquipo(nombre: string) {
  let suma = 0;
  for (let i = 0; i < nombre.length; i += 1) suma = (suma * 31 + nombre.charCodeAt(i)) % 360;
  return `hsl(${suma} 58% 52%)`;
}

export const DrawMachineCanvas = forwardRef<HTMLCanvasElement, {
  /** Segundos que lleva al aire de verdad. El reloj del canal es este, no el de la pantalla. */
  aireSegundos?: number;
  /** Las bolillas que estan adentro, con el nombre que se ve en el canal. */
  bolillas: Array<{ id: string; shortName: string }>;
  /** Texto de la cinta de arriba cuando NO se esta transmitiendo ("Escenario listo", etc). */
  cinta: string;
  /** Cuenta regresiva antes de salir al aire. 0 = sin cuenta. */
  cuenta?: number;
  /** Si esta EN EL AIRE: cinta roja EN VIVO y reloj. */
  enVivo?: boolean;
  /** Si el show esta corriendo: las bolillas giran rapido y la maquina se sacude. */
  girando?: boolean;
  /** La bolilla que se acaba de sacar. */
  revelacion: DrawReveal;
  /** El tablero: los grupos (o las llaves) que se van llenando con cada bolilla. */
  tablero: TableroItem[];
  /** El nombre del torneo, arriba. */
  torneo: string;
}>(function DrawMachineCanvas(
  { aireSegundos = 0, bolillas, cinta, cuenta = 0, enVivo = false, girando = false, revelacion, tablero, torneo },
  ref
) {
  const cuadroRef = useRef<HTMLCanvasElement | null>(null);
  const relojRef = useRef<number | null>(null);
  const desdeRef = useRef(0);
  const sacudidaRef = useRef(0);
  const ultimaExtraccionRef = useRef(-1);
  // Los escudos ya pedidos, por direccion. El escudo es lo que hace que el tablero se vea como el de
  // un sorteo de verdad; se pide UNA vez por equipo y queda en memoria.
  const escudosRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const aireSegundosRef = useRef(aireSegundos);
  const bolillasRef = useRef(bolillas);
  const cintaRef = useRef(cinta);
  const cuentaRef = useRef(cuenta);
  const enVivoRef = useRef(enVivo);
  const girandoRef = useRef(girando);
  const revelacionRef = useRef(revelacion);
  const tableroRef = useRef(tablero);
  const torneoRef = useRef(torneo);
  useEffect(() => { aireSegundosRef.current = aireSegundos; }, [aireSegundos]);
  useEffect(() => { bolillasRef.current = bolillas; }, [bolillas]);
  useEffect(() => { cintaRef.current = cinta; }, [cinta]);
  useEffect(() => { cuentaRef.current = cuenta; }, [cuenta]);
  useEffect(() => { enVivoRef.current = enVivo; }, [enVivo]);
  useEffect(() => { girandoRef.current = girando; }, [girando]);
  useEffect(() => { revelacionRef.current = revelacion; }, [revelacion]);
  useEffect(() => { tableroRef.current = tablero; }, [tablero]);
  useEffect(() => { torneoRef.current = torneo; }, [torneo]);

  const reloj = useCallback((total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, "0");
    const s = Math.floor(total % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }, []);

  /**
   * El escudo del equipo, ya cargado.
   *
   * Se pide por NUESTRA direccion (`/api/live/escudo`) y no por la del almacenamiento: una imagen de
   * otro dominio "marca" el canvas, y un canvas marcado el navegador no lo deja transmitir. Es
   * exactamente el mismo camino que usa la transmision de un partido.
   *
   * Si el equipo no tiene escudo cargado -o todavia no llego-, devuelve null y se dibuja el circulo con
   * el color del equipo: el cuadro nunca queda con un hueco.
   */
  const escudo = useCallback((url?: string | null) => {
    if (!url) return null;
    const cache = escudosRef.current;
    let imagen = cache.get(url);
    if (!imagen) {
      imagen = new Image();
      imagen.src = `/api/live/escudo?url=${encodeURIComponent(url)}`;
      cache.set(url, imagen);
      return null;
    }
    return imagen.complete && imagen.naturalWidth > 0 ? imagen : null;
  }, []);

  /** El escudo encajado en una caja -respeta la forma, que no todas son cuadradas-, o la bolilla. */
  const dibujarEscudo = useCallback((
    lienzo: CanvasRenderingContext2D,
    url: string | null | undefined,
    nombre: string,
    cx: number,
    cy: number,
    caja: number
  ) => {
    const imagen = escudo(url);
    if (imagen) {
      const propio = imagen.naturalWidth / Math.max(1, imagen.naturalHeight);
      const ancho = propio >= 1 ? caja : caja * propio;
      const alto = propio >= 1 ? caja / propio : caja;
      lienzo.drawImage(imagen, cx - ancho / 2, cy - alto / 2, ancho, alto);
      return;
    }
    lienzo.beginPath();
    lienzo.arc(cx, cy, caja * 0.42, 0, Math.PI * 2);
    lienzo.fillStyle = colorEquipo(nombre);
    lienzo.fill();
  }, [escudo]);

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
    const alAire = enVivoRef.current;
    const show = alAire || girandoRef.current;

    // Cada extraccion nueva sacude la maquina un instante: se siente que paso algo.
    if (actual && actual.index !== ultimaExtraccionRef.current) {
      ultimaExtraccionRef.current = actual.index;
      sacudidaRef.current = 16;
    }
    const sacudida = sacudidaRef.current;
    if (sacudida > 0) sacudidaRef.current = sacudida - 1;

    const fondo = lienzo.createLinearGradient(0, 0, 0, alto);
    fondo.addColorStop(0, "#071a2c");
    fondo.addColorStop(0.55, "#05121f");
    fondo.addColorStop(1, "#02060c");
    lienzo.fillStyle = fondo;
    lienzo.fillRect(0, 0, ancho, alto);

    /* Las diagonales de luz del fondo de un sorteo de verdad. Son dos trazos: no cuestan nada y son
       lo que hace que el cuadro se lea como "transmision" y no como una pantalla de sistema. */
    lienzo.save();
    lienzo.globalAlpha = 0.14;
    lienzo.strokeStyle = "#7fe3ff";
    lienzo.lineWidth = 12;
    lienzo.beginPath();
    lienzo.moveTo(ancho * 0.62, -20);
    lienzo.lineTo(ancho * 0.94, alto + 20);
    lienzo.stroke();
    lienzo.beginPath();
    lienzo.moveTo(ancho * 0.2, alto + 30);
    lienzo.lineTo(ancho * 0.42, -30);
    lienzo.stroke();
    lienzo.restore();

    const luz = lienzo.createRadialGradient(ancho / 2, alto * 0.32, 20, ancho / 2, alto * 0.32, alto * 0.8);
    luz.addColorStop(0, "rgba(63,145,180,.18)");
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

    if (alAire) {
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
      lienzo.fillText(reloj(aireSegundosRef.current || transcurrido), ancho - 172, 40);
    } else {
      lienzo.textAlign = "right";
      lienzo.font = "700 20px system-ui, sans-serif";
      lienzo.fillStyle = "rgba(226,236,245,.72)";
      lienzo.fillText(cintaRef.current.slice(0, 26), ancho - 34, 40);
      lienzo.textAlign = "left";
    }

    /* LA MAQUINA: la esfera con las bolillas de verdad girando adentro. Es la mitad izquierda: el
       tablero necesita la parte de abajo de la pantalla. */
    const cx = ancho * 0.24 + (sacudida ? (sacudida % 4) - 2 : 0);
    const cy = alto * 0.41;
    const radio = 126;
    const esfera = lienzo.createRadialGradient(cx - 40, cy - 44, 20, cx, cy, radio);
    esfera.addColorStop(0, "rgba(214,232,242,.20)");
    esfera.addColorStop(0.7, "rgba(120,164,186,.10)");
    esfera.addColorStop(1, "rgba(10,20,28,.10)");
    lienzo.fillStyle = esfera;
    lienzo.beginPath();
    lienzo.arc(cx, cy, radio, 0, Math.PI * 2);
    lienzo.fill();
    lienzo.strokeStyle = show ? "rgba(255,210,74,.75)" : "rgba(255,210,74,.45)";
    lienzo.lineWidth = 3;
    lienzo.stroke();

    const lista = bolillasRef.current.length
      ? bolillasRef.current
      : [{ id: "0", shortName: "FA" }];
    const giro = (transcurrido * (show ? 0.85 : 0.5)) % (Math.PI * 2);
    lista.slice(0, 12).forEach((bolilla, indice) => {
      const angulo = giro + (indice / Math.max(1, lista.length)) * Math.PI * 2;
      const orbita = radio * (indice % 2 === 0 ? 0.58 : 0.36);
      const bx = cx + Math.cos(angulo) * orbita;
      const by = cy + Math.sin(angulo) * orbita * 0.62;
      const cercaDelTubo = Math.cos(angulo) > 0.86;
      const tamano = cercaDelTubo ? 29 : indice % 2 === 0 ? 26 : 22;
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
      lienzo.fillStyle = colorEquipo(bolilla.shortName);
      lienzo.fill();
      lienzo.strokeStyle = "rgba(6,14,20,.35)";
      lienzo.lineWidth = 2;
      lienzo.stroke();
      lienzo.fillStyle = "#fff";
      lienzo.font = `800 ${tamano * 0.52}px system-ui, sans-serif`;
      lienzo.textAlign = "center";
      lienzo.fillText(bolilla.shortName.slice(0, 4), bx, by + 1);
      lienzo.textAlign = "left";
    });

    /* La boca de salida. OJO con el ancho: "SIN EXTRAER" es largo y, si no entra en la pastilla, las
       letras de las puntas quedan dibujadas sobre el fondo oscuro y desaparecen -se leia "IN EXTRAE"-.
       La pastilla se mide contra su propio texto. */
    const bocaTexto = actual ? `#${actual.index}` : "SIN EXTRAER";
    lienzo.font = "800 16px system-ui, sans-serif";
    const bocaAncho = Math.max(84, lienzo.measureText(bocaTexto).width + 30);
    lienzo.fillStyle = "rgba(255,210,74,.9)";
    lienzo.beginPath();
    lienzo.roundRect(cx + radio - 16, cy - 4, bocaAncho, 34, 17);
    lienzo.fill();
    lienzo.fillStyle = "#20180a";
    lienzo.textAlign = "center";
    lienzo.fillText(bocaTexto, cx + radio - 16 + bocaAncho / 2, cy + 13);
    lienzo.textAlign = "left";

    // La tarjeta de la extraccion: la bolilla, el equipo y a donde va.
    const panelX = ancho * 0.44;
    const panelAncho = ancho - panelX - 40;
    const panelAlto = 324;
    lienzo.fillStyle = "rgba(8,17,24,.86)";
    lienzo.beginPath();
    lienzo.roundRect(panelX, 108, panelAncho, panelAlto, 22);
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.28)";
    lienzo.lineWidth = 2;
    lienzo.stroke();

    lienzo.textAlign = "center";
    const centro = panelX + panelAncho / 2;
    lienzo.fillStyle = "rgba(226,236,245,.62)";
    lienzo.font = "700 18px system-ui, sans-serif";
    lienzo.fillText(actual ? `EXTRACCION ${actual.index}/${actual.total}` : "PROXIMA BOLILLA", centro, 146);

    lienzo.beginPath();
    lienzo.arc(centro, 226, 56, 0, Math.PI * 2);
    lienzo.fillStyle = "#e8f2f7";
    lienzo.fill();
    /* El escudo real del equipo que acaba de salir: es lo que la gente quiere ver. Si el equipo
       todavia no tiene escudo cargado, quedan sus iniciales: el cuadro nunca queda vacio. */
    if (escudo(actual?.team.badgeUrl)) {
      lienzo.save();
      lienzo.beginPath();
      lienzo.arc(centro, 226, 52, 0, Math.PI * 2);
      lienzo.clip();
      dibujarEscudo(lienzo, actual?.team.badgeUrl, actual?.team.shortName ?? "FA", centro, 226, 92);
      lienzo.restore();
    } else {
      lienzo.fillStyle = "#071a2c";
      lienzo.font = "900 38px system-ui, sans-serif";
      lienzo.fillText((actual?.team.shortName ?? "FA").slice(0, 4), centro, 228);
    }
    lienzo.beginPath();
    lienzo.arc(centro, 226, 56, 0, Math.PI * 2);
    lienzo.strokeStyle = "rgba(255,210,74,.8)";
    lienzo.lineWidth = 4;
    lienzo.stroke();

    lienzo.fillStyle = "#f6f8fb";
    lienzo.font = "800 31px system-ui, sans-serif";
    lienzo.fillText((actual?.team.name ?? "Equipo por revelar").slice(0, 26), centro, 320);
    lienzo.fillStyle = "rgba(226,236,245,.74)";
    lienzo.font = "600 21px system-ui, sans-serif";
    lienzo.fillText(actual ? actual.destination.slice(0, 34) : "El sorteo arranca en un momento", centro, 358);
    lienzo.textAlign = "left";

    /* EL TABLERO: los grupos que se van llenando, en el orden en que salen las bolillas. Es lo que se
       pidio: "que en base a los equipos que van saliendo se vayan acomodando en la pantalla". */
    const filas = tableroRef.current.slice(0, 4);
    const tableroY = alto - 250;
    const tableroAlto = 226;
    lienzo.fillStyle = "rgba(4,10,18,.72)";
    lienzo.beginPath();
    lienzo.roundRect(24, tableroY, ancho - 48, tableroAlto, 20);
    lienzo.fill();
    lienzo.strokeStyle = "rgba(127,227,255,.16)";
    lienzo.lineWidth = 2;
    lienzo.stroke();

    if (filas.length) {
      /* COMO SE ARMA CADA COLUMNA.
         Un grupo tiene SIEMPRE cuatro lugares -los que faltan se ven como "POR SORTEAR", que es lo que
         hace que se entienda que el tablero se esta llenando-. Una llave no: son los dos equipos del
         par, en la misma fila, uno contra el otro. */
      const esGrupos = filas.some((fila) => fila.title.toLowerCase().startsWith("grupo"));
      const esPar = (fila: TableroItem) =>
        !esGrupos && fila.equipos.length === 2 && fila.equipos.some((equipo) => !SIN_EQUIPO.test(equipo.shortName));
      const porGrupo = Math.max(4, ...filas.map((fila) => (esPar(fila) ? 1 : fila.equipos.length)));
      const anchoCol = Math.min(300, (ancho - 96 - 14 * (filas.length - 1)) / filas.length);
      const anchoTotal = anchoCol * filas.length + 14 * (filas.length - 1);
      const arranque = (ancho - anchoTotal) / 2;
      const altoTitulo = 34;
      const altoFila = Math.min(44, (tableroAlto - altoTitulo - 22 - (porGrupo - 1) * 6) / porGrupo);

      // La pastilla de una fila, con su escudo real adentro.
      const filaDeEquipo = (equipo: TableroEquipo, x: number, y: number) => {
        const acabaDeSalir = Boolean(actual && actual.team.shortName === equipo.shortName);
        lienzo.beginPath();
        lienzo.roundRect(x, y, anchoCol, altoFila, 9);
        lienzo.fillStyle = "rgba(240,246,252,.95)";
        lienzo.fill();
        if (acabaDeSalir) {
          lienzo.strokeStyle = "#ffd24a";
          lienzo.lineWidth = 3;
          lienzo.stroke();
        }
        const caja = altoFila * 0.8;
        dibujarEscudo(lienzo, equipo.badgeUrl, equipo.shortName, x + 9 + caja / 2, y + altoFila / 2, caja);
        lienzo.textAlign = "left";
        lienzo.fillStyle = "#071a2c";
        lienzo.font = "800 20px system-ui, sans-serif";
        lienzo.fillText(equipo.shortName.toUpperCase().slice(0, 13), x + 9 + caja + 9, y + altoFila / 2 + 1);
      };

      // El lugar que todavia no tiene equipo.
      const filaVacia = (x: number, y: number) => {
        lienzo.beginPath();
        lienzo.roundRect(x, y, anchoCol, altoFila, 9);
        lienzo.fillStyle = "rgba(255,255,255,.07)";
        lienzo.fill();
        lienzo.strokeStyle = "rgba(226,236,245,.18)";
        lienzo.lineWidth = 2;
        lienzo.stroke();
        lienzo.textAlign = "left";
        lienzo.fillStyle = "rgba(226,236,245,.42)";
        lienzo.font = "700 16px system-ui, sans-serif";
        lienzo.fillText("POR SORTEAR", x + 16, y + altoFila / 2 + 1);
      };

      // La llave: los dos equipos del par, uno contra el otro.
      const filaDeLlave = (equipos: TableroEquipo[], x: number, y: number) => {
        lienzo.beginPath();
        lienzo.roundRect(x, y, anchoCol, altoFila, 9);
        lienzo.fillStyle = "rgba(240,246,252,.95)";
        lienzo.fill();
        const caja = altoFila * 0.8;
        const medio = y + altoFila / 2;
        const centro = x + anchoCol / 2;
        const conocido = (indice: number) => !SIN_EQUIPO.test(equipos[indice]?.shortName ?? "");
        if (conocido(0)) {
          dibujarEscudo(lienzo, equipos[0].badgeUrl, equipos[0].shortName, x + 9 + caja / 2, medio, caja);
          lienzo.textAlign = "left";
          lienzo.fillStyle = "#071a2c";
          lienzo.font = "800 19px system-ui, sans-serif";
          lienzo.fillText(equipos[0].shortName.toUpperCase().slice(0, 10), x + 9 + caja + 7, medio + 1);
        } else {
          lienzo.textAlign = "left";
          lienzo.fillStyle = "rgba(7,26,44,.42)";
          lienzo.font = "700 16px system-ui, sans-serif";
          lienzo.fillText("POR SORTEAR", x + 14, medio + 1);
        }
        lienzo.textAlign = "center";
        lienzo.fillStyle = "rgba(7,26,44,.5)";
        lienzo.font = "800 15px system-ui, sans-serif";
        lienzo.fillText("VS", centro, medio + 1);
        if (conocido(1)) {
          lienzo.textAlign = "right";
          lienzo.fillStyle = "#071a2c";
          lienzo.font = "800 19px system-ui, sans-serif";
          lienzo.fillText(equipos[1].shortName.toUpperCase().slice(0, 10), x + anchoCol - 9 - caja - 7, medio + 1);
          dibujarEscudo(lienzo, equipos[1].badgeUrl, equipos[1].shortName, x + anchoCol - 9 - caja / 2, medio, caja);
        } else {
          lienzo.textAlign = "right";
          lienzo.fillStyle = "rgba(7,26,44,.42)";
          lienzo.font = "700 16px system-ui, sans-serif";
          lienzo.fillText("POR SORTEAR", x + anchoCol - 14, medio + 1);
        }
        lienzo.textAlign = "left";
      };

      filas.forEach((fila, columna) => {
        const x = arranque + columna * (anchoCol + 14);
        lienzo.fillStyle = "#eaf3fb";
        lienzo.font = "800 22px system-ui, sans-serif";
        lienzo.fillText(fila.title.toUpperCase().slice(0, 18), x + 4, tableroY + 24);

        if (esPar(fila)) {
          filaDeLlave(fila.equipos, x, tableroY + altoTitulo);
          return;
        }
        for (let indice = 0; indice < porGrupo; indice += 1) {
          const y = tableroY + altoTitulo + indice * (altoFila + 6);
          const equipo = fila.equipos[indice];
          if (equipo && !SIN_EQUIPO.test(equipo.shortName)) filaDeEquipo(equipo, x, y);
          else filaVacia(x, y);
        }
      });
    } else {
      lienzo.fillStyle = "rgba(226,236,245,.55)";
      lienzo.font = "700 20px system-ui, sans-serif";
      lienzo.fillText("COMO VA QUEDANDO EL SORTEO", 48, tableroY + 40);
      lienzo.fillStyle = "rgba(232,242,247,.55)";
      lienzo.fillText("Todavía no hay nada sorteado", 48, tableroY + 76);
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
      // Ya al aire la cuenta es para el publico ("el sorteo empieza en 10"): por eso se dice distinto
      // que cuando todavia se esta saliendo.
      lienzo.fillText(alAire ? "EL SORTEO EMPIEZA EN" : "SALIENDO AL AIRE", ancho / 2, alto / 2 + 120);
      lienzo.textAlign = "left";
    }

    relojRef.current = window.requestAnimationFrame(dibujar);
  }, [dibujarEscudo, escudo, reloj]);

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
