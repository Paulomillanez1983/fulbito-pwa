"use client";

import { useEffect, useRef, useState } from "react";

import {
  AlertTriangle,
  Eye,
  EyeOff,
  Flag,
  Maximize2,
  MessageCircle,
  Minimize2,
  PartyPopper,
  Pause,
  Play,
  Plus,
  RotateCw,
  Scissors,
  Share2,
  Star,
  Undo2,
  Video,
  ZoomIn
} from "lucide-react";

import { fulbitoKickChannelUrl } from "@/lib/live-channels";
import {
  dibujarGolDelEquipo,
  dibujarGolTarjeta as dibujarTarjetaDelGol,
  type GolEnPantalla
} from "@/lib/gol-tarjeta";
import { playerCardNumbers } from "@/lib/player-card-data";

import { getPlayerInitials } from "@/lib/player-media";

import {
  overlayAperturaFactor,
  overlayAperturaPlan,
  overlayAperturaPrimeraMs,
  overlayGolDurationMs,
  overlayJugadorPorNumero,
  overlayPollMs,
  overlayRelojInicial,
  overlayRelojLectura,
  overlayRelojMedio,
  overlayRelojTexto,
  type LiveOverlayClock,
  type LiveOverlayPlayer,
  type LiveOverlaySnapshot
} from "@/lib/live-overlay";

/**
 * Una tienda que se suma a la app: se muestra en el banner de la pantalla de arranque.
 *
 * La lista NO se escribe a mano: sale de la tabla `stores` de Fulbito (las que estan publicadas y
 * activas), asi el banner se actualiza solo cuando entra una tienda nueva. Si no hay ninguna, se ven
 * los lugares libres marcados "Tu tienda acá".
 */
export type Auspiciante = {
  nombre: string;
  logo: string | null;
};

/**
 * Transmitir el partido DESDE EL NAVEGADOR DEL TELEFONO.
 *
 * Por que existe: un navegador no puede hablar el idioma que piden Kick y YouTube (RTMP), pero SI puede
 * mandar video como en una videollamada (WebRTC). El telefono le manda el video al "puente" (MediaMTX,
 * que corre en nuestro servidor) y el puente lo reenvia al canal en RTMP. Del lado de la persona: entra,
 * acepta la camara y ya esta al aire. Sin instalar nada, sin cuenta, sin pegar la clave.
 *
 * Lo que se ve en pantalla es EXACTAMENTE lo que sale al canal: todo se dibuja en el canvas.
 * - Los dos equipos con su nombre y el resultado.
 * - Arriba a la derecha, el logo de Fulbito girando como una moneda (siempre hacia la derecha).
 * - Cada 5 minutos entra el bumper de marca unos segundos (marketing dentro del partido).
 * - Los goles se anotan desde esta misma pantalla y quedan guardados en el partido.
 *
 * Orientacion: si el telefono se pone horizontal o vertical, el video se acomoda para ocupar TODA la
 * pantalla (nunca se recorta lo que sale al canal: se recorta lo que no entra, centrado).
 *
 * Lo unico que NO se puede esquivar: si la persona cambia de app o bloquea la pantalla, los navegadores
 * cortan la camara. Por eso la pantalla pide que el telefono quede enchufado y adelante.
 */

type Estado = "listo" | "conectando" | "al-aire" | "error";

/** Cada cuanto entra el bumper de marca, y cuanto dura (en milisegundos). */
const bumperCadaMs = 5 * 60 * 1000;
const bumperDuraMs = 4000;
// Los auspiciantes: uno cada 90 segundos y 4 segundos en pantalla. Son las tiendas que se suman a la
// app, asi que se ven dentro de la grabacion, como el logo de Fulbito.
const auspicianteCadaMs = 90 * 1000;
const auspicianteDuraMs = 4000;

/*
 * LO QUE SE PIDE AL CODIFICADOR Y LO QUE SE ESPERA DESPUES DEL RESULTADO.
 *
 * - `techoVideoKbps`: el techo normal, con el partido en juego (720p30 con movimiento).
 * - `techoPlacaKbps`: el techo con la placa en pantalla. Es una imagen quieta: no hace falta mas, y lo que
 *   se deja de subir y de reenviar al canal durante los minutos del entretiempo es el gasto que se ahorra
 *   en la maquina del puente (ver `ajustarTechoDeVideo`).
 * - `cierreAutomaticoSegundos`: cuanto se queda la transmision al aire despues de guardar el resultado
 *   antes de cortarse sola. Alcanza para que la placa se vea y quede en la grabacion.
 */
const techoVideoKbps = 3000;
const techoPlacaKbps = 600;
/*
 * CUANTO SE ESPERA ANTES DE CORTAR SOLA DESPUES DEL RESULTADO.
 *
 * Eran 7 segundos. Se subio a 20 por lo que reporto el canal: con la placa en pantalla hay que leer dos
 * botones y elegir, y en 7 segundos no daba tiempo -terminaba el corte antes de poder tocar "Seguir
 * filmando el festejo"-. Veinte segundos alcanzan para decidir y siguen evitando dejar la camara al aire
 * gastando datos del puente si nadie toca nada. Es un solo numero: se cambia aca y listo.
 */
const cierreAutomaticoSegundos = 20;
/*
 * EL FESTEJO: LOS MINUTOS DESPUES DEL PARTIDO.
 *
 * Al cerrar el resultado se ofrecen diez minutos mas de transmision para el festejo -los jugadores
 * abrazandose, el jugador del partido en pantalla-. Es el rato que las transmisiones grandes tienen y que
 * esta no tenia: el cierre terminaba en el resultado y el canal quedaba sin el mejor momento.
 */
const festejoMs = 10 * 60 * 1000;

/*
 * LA REPETICION: LOS NUMEROS, Y DE DONDE SALEN.
 *
 * No son inventados: es como se arma una repeticion en una transmision de verdad.
 *
 * - Cuanto guardar: la herramienta de vivo mas usada (OBS) guarda entre 10 y 20 segundos en memoria, y las
 *   plataformas de video dejan recortar entre 5 y 60. Con 30 segundos alcanza para armar la jugada entera.
 * - El clip se arma como en television: la JUGADA (lo que paso antes del gol) y el CIERRE (el festejo). La
 *   jugada manda -sin ella la repeticion no se entiende- y el festejo cierra.
 * - Sale al aire DESPUES del cierre, no en el instante del gol: primero se canta el gol, y cuando el festejo
 *   ya paso entra la repeticion. Asi el gol se ve dos veces, que es el punto de repetirlo.
 * - La camara lenta es lo que lo hace ver de television. La referencia de la industria es 0,5x, pero quince
 *   segundos a 0,5x ocupan treinta al aire y en un amistoso eso es una eternidad. A 0,75x se ve claramente
 *   mas lento y el clip sigue entrando en veinte segundos.
 */
/** Lo que se muestra ANTES del toque: la jugada. */
const repeticionAntesSegundos = 9;
/*
 * Lo que se muestra DESPUES del toque: el cierre.
 *
 * POR QUE CUATRO Y NO DOS.
 *
 * Dos quedaba JUSTO: el que filma toca el boton cuando el gol acaba de pasar, asi que si aprieta un instante
 * tarde -lo normal: primero mira que entro, despues toca-, el gol entero cae pegado al final del clip y se corta
 * ahi mismo. Y a 0,75x, que es como se pasa la repeticion, no se puede estirar mirando: el margen tiene que
 * estar en el material.
 *
 * Cuatro segundos de material son unos cinco y medio al aire con la camara lenta, y eso alcanza para que el
 * remate se vea entrando y el festejo arranque.
 *
 * Por que no mas: con seis -lo que habia antes- la repeticion volvia a mostrar casi todo el festejo que se
 * acababa de ver en vivo, y eso se noto como "repetido". Cuatro es el punto medio: sobra para que el gol no
 * quede justo, y no repite la fiesta entera.
 */
const repeticionDespuesSegundos = 4;
/** Cuanto se guarda en memoria. */
const repeticionGuardaMs = 30 * 1000;

/**
 * CUANTOS GOLES PUEDEN ESPERAR SU REPETICION A LA VEZ.
 *
 * Cada gol en espera se queda con sus 13 segundos de video en memoria (~4 MB), asi que la cola no puede
 * crecer sin tope en un telefono que ademas esta transmitiendo. Seis son casi dos minutos de repeticiones
 * encoladas: mas que eso ya es un partido que no se puede seguir.
 */
const repeticionesEnColaMaximas = 6;
/*
 * Cada cuanto se cierra un tramo. Cada tramo es un archivo COMPLETO (ver `abrirTramo`).
 *
 * Cinco segundos y no dos y medio: los tramos se pasan uno detras del otro, asi que CADA EMPALME SE VE, y con
 * tramos cortos una repeticion de quince segundos tendria seis parpadeos ("se ve todo tildado"). Con cinco
 * segundos quedan dos. El precio es que el clip puede empezar hasta cinco segundos antes de lo previsto, que
 * en una repeticion no se nota -el pedido es "unos segundos antes del gol"-, y ademas se reinicia la grabacion
 * la mitad de veces, que es menos trabajo para el telefono mientras transmite.
 */
const repeticionTramoMs = 5000;
/**
 * La calidad con la que se graba la repeticion.
 *
 * Sin decirlo, el grabador elige un valor bajisimo para 720p y la repeticion sale PIXELADA -bloques-, que es
 * lo que se vio en el partido. Dos megas y medio y medio alcanzan para que se vea bien sin cargar de mas al
 * telefono, que al mismo tiempo esta mandando el vivo.
 */
const repeticionBits = 2_500_000;
/** A que velocidad se pasa la repeticion. */
const repeticionVelocidad = 0.75;
  /**
   * La cortina de la repeticion: el logotipo chocando contra el lente.
   *
   * Dura lo mismo al entrar que al salir, y el cambio de imagen pasa en la mitad -cuando el logotipo ya tapa el
   * cuadro-, asi que el corte no se ve nunca. Mil cuatrocientos milisegundos es lo que tarda el ojo en seguir el
   * movimiento: menos, el golpe se pierde; mas, el que mira siente que le esconden el partido.
   */
  const repeticionGolpeMs = 1400;

/** El nombre que se muestra: si es larguisimo, la sigla del equipo. */
function nombreDe(equipo: LiveOverlaySnapshot["home"]) {
  const completo = (equipo.name ?? "").trim();
  const corto = (equipo.shortName ?? "").trim();
  if (completo.length > 26 && corto) return corto;
  return completo || corto;
}

/**
 * El nombre de la camara, en palabras de persona.
 * Los navegadores devuelven cosas como "camera 1, facing front": eso no se entiende. Aca se traduce a
 * "Camara frontal" / "Camara trasera", y si es una camara externa (una capturadora) se deja su nombre.
 */
/**
 * Si una camara es la frontal del telefono.
 *
 * Se mira la etiqueta que da el navegador. En Android viene en ingles ("camera2 1, facing front") y en
 * iPhone en el idioma del telefono ("Camara frontal" / "Front Camera"), asi que se miran las dos formas.
 * Si la etiqueta no dice nada (algunos equipos no la dan), la camara NO se descarta: mejor ofrecerla que
 * quedarse sin ninguna.
 */
function esCamaraFrontal(etiqueta: string) {
  const limpio = (etiqueta ?? "").trim();
  if (!limpio) return false;
  return /facing\s*front|frontal|\bfront\b|delantera|face\s*time/i.test(limpio);
}

function nombreDeCamara(etiqueta: string, indice: number) {
  const limpio = (etiqueta ?? "").trim();
  if (/facing\s*front|frontal|\bfront\b/i.test(limpio)) return "Cámara frontal";
  if (/facing\s*back|trasera|rear|\bback\b/i.test(limpio)) return "Cámara trasera";
  if (!limpio || /^camera\s*\d+$/i.test(limpio)) return `Cámara ${indice + 1}`;
  return limpio.length > 24 ? `${limpio.slice(0, 23)}…` : limpio;
}

/** Dibuja la camara llenando el cuadro: se recorta lo que sobra, centrado, sin deformar. */
/**
 * De donde salen las tiendas que se van mostrando: una "bolsa" mezclada.
 *
 * Como puede haber muchas tiendas y no queremos que salgan todas juntas ni que se repitan, se mezclan
 * todos los indices y se van sacando de a uno. Cuando la bolsa se vacia se vuelve a mezclar, asi en cada
 * vuelta el orden es distinto pero TODAS las que auspician tienen su turno (ninguna queda sin salir).
 */
function proximaTienda(bolsa: number[], total: number, evitar: number) {
  if (total <= 1) return 0;
  if (bolsa.length === 0) {
    for (let indice = 0; indice < total; indice += 1) bolsa.push(indice);
    // Mezcla al azar (Fisher-Yates).
    for (let i = bolsa.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [bolsa[i], bolsa[j]] = [bolsa[j], bolsa[i]];
    }
    // La primera de la vuelta nueva no puede ser la misma con la que cerro la anterior.
    if (bolsa.length > 1 && bolsa[bolsa.length - 1] === evitar) {
      [bolsa[bolsa.length - 1], bolsa[0]] = [bolsa[0], bolsa[bolsa.length - 1]];
    }
  }
  return bolsa.pop() ?? 0;
}

/**
 * Un auspiciante adentro del video: entra, se ve unos segundos y se va.
 *
 * Sale distinto cada vez (el lugar, la forma y la animacion se eligen al azar) para que no canse:
 * se desliza desde un costado, pica en una esquina, cruza por abajo o aparece arriba creciendo.
 * Se dibuja siempre sobre una placa oscura con borde dorado, asi se lee sobre cualquier imagen.
 */
function dibujarAuspiciante(
  lienzo: CanvasRenderingContext2D,
  tienda: { nombre: string; imagen: HTMLImageElement | null },
  ancho: number,
  alto: number,
  avance: number,
  variante: number,
  lado: number
) {
  // Entra en el primer 15% del tiempo y se va en el ultimo 15%: aparece y desaparece suave.
  const entrada = Math.min(1, avance / 0.15);
  const salida = Math.min(1, Math.max(0, (1 - avance) / 0.15));
  const vida = Math.min(entrada, salida);
  if (vida <= 0) return;

  const placaAlto = alto * 0.12;
  const texto = tienda.nombre.toUpperCase();
  lienzo.save();
  lienzo.globalAlpha = vida;
  lienzo.font = `900 ${Math.round(placaAlto * 0.34)}px system-ui, sans-serif`;
  const anchoTexto = lienzo.measureText(texto).width;
  const anchoLogo = tienda.imagen ? placaAlto * 0.8 : 0;
  const anchoPlaca = Math.min(ancho * 0.88, anchoLogo + anchoTexto + placaAlto * 0.9);

  let centroX = ancho / 2;
  let centroY = alto - placaAlto - alto * 0.18;
  let escala = 1;
  let giro = 0;

  /*
   * El piso: la franja de abajo es del cartel (escudos y resultado). La publicidad nunca baja de ahi, para
   * no tapar el marcador. Lo pidio el dueno del canal despues de ver una placa apoyada sobre el cartel.
   */
  const piso = alto * 0.78;

  /*
   * DIEZ FORMAS DISTINTAS DE ENTRAR.
   *
   * Lo pidio el canal: la publicidad de las tiendas tiene que aparecer de formas variadas (alrededor de
   * diez), porque una placa que entra siempre igual deja de mirarse a la tercera vez. Cada forma tiene su
   * lugar, su movimiento y su animacion, y todas respetan dos limites: no bajan de la franja del cartel
   * (`piso`) y no se ponen encima del resultado, que vive arriba a la izquierda (ver el resguardo al
   * final).
   */
  switch (variante) {
    case 0:
      // Se desliza desde un costado, por arriba.
      centroX = ancho / 2 + (1 - entrada) * ancho * 0.7 * lado;
      centroY = alto * 0.22;
      break;

    case 1: {
      // Pica en una esquina, arriba del cartel (rebote con escala, como una pelota).
      const pique = Math.abs(Math.sin(avance * Math.PI * 3)) * (1 - avance);
      centroY = piso - placaAlto * 0.6 - alto * 0.24 * pique;
      centroX = lado > 0 ? ancho - anchoPlaca / 2 - ancho * 0.04 : anchoPlaca / 2 + ancho * 0.04;
      escala = 0.92 + pique * 0.16;
      break;
    }

    case 2:
      // Cruza por abajo, de un lado al otro, justo arriba del cartel.
      centroX = ancho * (0.18 + avance * 0.64);
      if (lado < 0) centroX = ancho - centroX;
      centroY = piso - placaAlto * 0.55;
      break;

    case 3:
      // Aparece arriba al medio, creciendo.
      centroY = alto * 0.14;
      escala = 0.7 + entrada * 0.3;
      break;

    case 4: {
      // Modo pelota: entra saltando y va picando cada vez mas bajo, estirandose como una pelota.
      const salto = Math.abs(Math.sin(avance * Math.PI * 4)) * (1 - avance * 0.6);
      centroY = piso - placaAlto * 0.6 - alto * 0.26 * salto;
      centroX = ancho / 2 + (1 - entrada) * ancho * 0.45 * lado;
      escala = 0.9 + salto * 0.18;
      break;
    }

    case 5: {
      // Modo choque: entra volando de costado, choca contra el borde de la pantalla y queda temblando.
      const temblor = avance > 0.3 ? Math.sin(avance * 40) * 0.012 * (1 - avance) : 0;
      centroX = (lado > 0 ? ancho - anchoPlaca / 2 : anchoPlaca / 2) - (1 - entrada) * ancho * 0.9 * lado;
      centroY = alto * 0.3 + temblor * alto;
      giro = temblor * 1.4;
      escala = 0.97 + (1 - entrada) * 0.06;
      break;
    }

    case 6:
      // Diagonal: entra por un costado de arriba y baja cruzando la pantalla, con una pizca de giro.
      centroX = ancho * (0.5 + lado * (0.08 + avance * 0.42));
      centroY = alto * (0.2 + avance * 0.34);
      giro = -lado * 0.05 * (1 - avance);
      break;

    case 7:
      /*
       * Se despliega: nace chica abajo a la derecha (arriba del cartel), crece y se endereza. Es la
       * forma que mas se parece a un aviso que se abre en pantalla.
       */
      centroX = ancho - anchoPlaca / 2 - ancho * 0.04;
      centroY = piso - placaAlto * 0.7;
      escala = 0.55 + entrada * 0.45;
      giro = (1 - entrada) * 0.12 * lado;
      break;

    case 8: {
      // Sello: cae al medio de la pantalla, entra de golpe con un rebote de escala y se endereza.
      const golpe = Math.min(1, avance / 0.18);
      centroY = alto * 0.42;
      escala = 0.35 + golpe * 0.65 + (golpe < 1 ? 0.06 * Math.sin(golpe * Math.PI * 3) : 0);
      giro = (1 - golpe) * 0.18 * lado;
      break;
    }

    case 9: {
      // Pendulo: cuelga del borde de arriba, del lado derecho, y se hamaca mientras se ve.
      const vaiven = Math.sin(avance * Math.PI * 3) * 0.09 * (1 - avance * 0.4);
      centroX = ancho * 0.72;
      centroY = alto * 0.26 + Math.abs(vaiven) * alto * 0.04;
      giro = vaiven;
      escala = 0.86 + Math.abs(vaiven) * 0.4;
      break;
    }

    default:
      // Cualquier variante nueva que no este escrita cae en el deslizamiento de arriba: nunca queda sin
      // lugar ni fuera de la pantalla.
      centroX = ancho / 2 + (1 - entrada) * ancho * 0.7 * lado;
      centroY = alto * 0.22;
      break;
  }

  // El limite del piso, para todas las formas.
  centroY = Math.min(centroY, piso - (placaAlto * escala) / 2);

  /*
   * Y el resguardo del cartel: arriba a la izquierda vive el resultado, asi que la publicidad no entra
   * ahi. Del lado derecho si puede subir -es donde esta el logo del canal-, pero nunca se le pone encima
   * al marcador: si la placa cae en el rincon del cartel, se la baja justo debajo.
   */
  const rinconCartelX = ancho * 0.44;
  const rinconCartelY = alto * 0.22;
  const bordePlaca = centroX - (anchoPlaca * escala) / 2;
  const techoPlaca = centroY - (placaAlto * escala) / 2;
  if (techoPlaca < rinconCartelY && bordePlaca < rinconCartelX) {
    centroY = rinconCartelY + (placaAlto * escala) / 2;
  }

  const placaAncho = anchoPlaca * escala;
  const placaAltoReal = placaAlto * escala;
  const x = centroX - placaAncho / 2;
  const y = centroY - placaAltoReal / 2;
  const radio = placaAltoReal * 0.32;

  // El modo choque la deja temblando de costado: se gira un poco desde su propio centro.
  if (giro !== 0) {
    lienzo.translate(centroX, centroY);
    lienzo.rotate(giro);
    lienzo.translate(-centroX, -centroY);
  }

  lienzo.beginPath();
  lienzo.moveTo(x + radio, y);
  lienzo.arcTo(x + placaAncho, y, x + placaAncho, y + placaAltoReal, radio);
  lienzo.arcTo(x + placaAncho, y + placaAltoReal, x, y + placaAltoReal, radio);
  lienzo.arcTo(x, y + placaAltoReal, x, y, radio);
  lienzo.arcTo(x, y, x + placaAncho, y, radio);
  lienzo.closePath();
  lienzo.fillStyle = "rgba(6, 10, 18, .82)";
  lienzo.fill();
  lienzo.lineWidth = 3;
  lienzo.strokeStyle = "rgba(241, 199, 91, .85)";
  lienzo.stroke();

  const centroPlaca = x + placaAncho / 2;
  let textoX = centroPlaca;
  if (tienda.imagen) {
    const ladoLogo = Math.min(placaAltoReal * 0.76, placaAncho * 0.45);
    const xLogo = x + placaAltoReal * 0.14;
    lienzo.drawImage(tienda.imagen, xLogo, y + (placaAltoReal - ladoLogo) / 2, ladoLogo, ladoLogo);
    textoX = xLogo + ladoLogo + (placaAncho - (xLogo - x) - ladoLogo) / 2 - placaAltoReal * 0.1;
  }

  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";
  lienzo.fillStyle = "#fff8e6";
  lienzo.fillText(texto, textoX, y + placaAltoReal / 2, placaAncho - placaAltoReal);
  lienzo.restore();
}

function dibujarCamara(lienzo: CanvasRenderingContext2D, video: HTMLVideoElement, ancho: number, alto: number) {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const escala = Math.max(ancho / vw, alto / vh);
  const dw = vw * escala;
  const dh = vh * escala;
  lienzo.drawImage(video, (ancho - dw) / 2, (alto - dh) / 2, dw, dh);
}

/** El logo de Fulbito, girando como una moneda (siempre para el mismo lado). */
function dibujarLogoGirando(
  lienzo: CanvasRenderingContext2D,
  logo: HTMLImageElement,
  x: number,
  y: number,
  tamano: number,
  momento: number
) {
  // El ancho aparente sigue al coseno del angulo: asi se ve como una moneda dando vueltas.
  const vuelta = ((momento % 3600) / 3600) * Math.PI * 2;
  const ancho = Math.abs(Math.cos(vuelta)) * 0.92 + 0.08;
  lienzo.save();
  lienzo.translate(x, y);
  lienzo.scale(ancho, 1);
  lienzo.drawImage(logo, -tamano / 2, -tamano / 2, tamano, tamano);
  lienzo.restore();
}

/**
 * El escudo del equipo, redondo, con el anillo de su color (como en la grafica de OBS).
 * Si el equipo todavia no subio escudo, van sus iniciales: nunca queda un hueco vacio.
 */
function dibujarEscudo(
  lienzo: CanvasRenderingContext2D,
  escudo: HTMLImageElement | null,
  iniciales: string,
  color: string,
  cx: number,
  cy: number,
  radio: number
) {
  lienzo.save();
  lienzo.beginPath();
  lienzo.arc(cx, cy, radio, 0, Math.PI * 2);
  lienzo.closePath();
  lienzo.fillStyle = "rgba(3, 6, 12, .92)";
  lienzo.fill();

  if (escudo && escudo.complete && escudo.naturalWidth > 0) {
    lienzo.save();
    lienzo.clip();
    lienzo.drawImage(escudo, cx - radio, cy - radio, radio * 2, radio * 2);
    lienzo.restore();
  } else {
    lienzo.fillStyle = "#fff8e6";
    lienzo.textAlign = "center";
    lienzo.textBaseline = "middle";
    lienzo.font = `900 ${Math.round(radio * 0.82)}px Inter, system-ui, sans-serif`;
    lienzo.fillText((iniciales || "").toUpperCase().slice(0, 3), cx, cy + 1);
  }

  lienzo.lineWidth = Math.max(2, radio * 0.1);
  lienzo.strokeStyle = color || "#34c9ff";
  lienzo.beginPath();
  lienzo.arc(cx, cy, radio - lienzo.lineWidth / 2, 0, Math.PI * 2);
  lienzo.stroke();
  lienzo.restore();
}

/**
 * La cara de un jugador, recortada en circulo y llenando el medallon (se recorta lo que sobra, centrado:
 * la foto nunca se deforma). Es la misma idea que el escudo del equipo, pero con la cara de una persona:
 * es lo que hace una transmision de futbol cuando alguien mete un gol.
 */
function dibujarRetrato(
  lienzo: CanvasRenderingContext2D,
  imagen: HTMLImageElement,
  cx: number,
  cy: number,
  radio: number
) {
  const vw = imagen.naturalWidth || imagen.width;
  const vh = imagen.naturalHeight || imagen.height;
  if (!vw || !vh) return;
  const escala = Math.max((radio * 2) / vw, (radio * 2) / vh);
  const dw = vw * escala;
  const dh = vh * escala;
  lienzo.save();
  lienzo.beginPath();
  lienzo.arc(cx, cy, radio, 0, Math.PI * 2);
  lienzo.clip();
  lienzo.drawImage(imagen, cx - dw / 2, cy - dh / 2, dw, dh);
  lienzo.restore();
}

/**
 * El cartel del partido: los dos clubes y el resultado, ARRIBA A LA IZQUIERDA.
 *
 * Tiene dos tamaños, y el chico es el de casi todo el partido:
 * - CHICO (`apertura` 0): los dos escudos y el resultado. Nada mas.
 * - ABIERTO (`apertura` 1): ademas va el nombre de cada club.
 *
 * Lo pidio el dueno del canal despues de ver un partido entero: con los nombres siempre en pantalla, el
 * cartel se comia un pedazo de video de principio a fin, y en un partido el video es lo que importa.
 * Ahora el cartel se abre cada 5 o 7 minutos por 15 o 17 segundos (y tambien cuando hay un gol), y
 * despues se vuelve a encoger.
 *
 * La apertura no es un salto: el ancho de la caja y la aparicion de los nombres siguen el MISMO numero
 * (`apertura`, de 0 a 1), asi el cartel se estira y se encoge como una sola pieza.
 *
 * Dos formas, segun como este el telefono:
 * - Horizontal: escudo y nombre uno al lado del otro, como en una transmision de liga.
 * - Vertical: hay mucho menos ancho, asi que el cartel se estira y el escudo va ARRIBA del nombre
 *   (si se ponen al lado, el escudo se come el lugar del nombre y el nombre desaparece).
 */
function dibujarCartel(
  lienzo: CanvasRenderingContext2D,
  partido: LiveOverlaySnapshot,
  ancho: number,
  alto: number,
  escudos: { casa: HTMLImageElement | null; fuera: HTMLImageElement | null },
  apertura: number,
  reloj: { medio: string; texto: string } | null = null,
  /**
   * Si la pantalla esta TRANSMITIENDO en este momento.
   *
   * Manda la pantalla y no el estado que venga guardado del partido: es la unica que sabe si el vivo esta
   * saliendo. Nacio de un caso real -el cuadradito decia "EN PAUSA" con el partido al aire y el reloj
   * corriendo, porque el estado guardado del partido todavia no decia que estaba en juego-. Si la pantalla
   * esta al aire, es un vivo, sin vueltas.
   */
  enVivo = false
) {
  const vertical = ancho < alto;
  const vivo = enVivo || partido.live;
  const t = Math.max(0, Math.min(1, apertura));
  /*
   * EL MARGEN ES EL DE LAS TRANSMISIONES DE VERDAD.
   *
   * La convencion de television es dejar 5% de margen para lo que se ve (action safe) y 10% para el
   * texto (title safe): los televisores recortan los bordes, y ademas el reproductor de YouTube y el de
   * Kick dibujan sus propios controles encima del cuadro. Con 3% el cartel quedaba fuera de esa zona.
   */
  const margen = Math.round(ancho * 0.05);
  /*
   * El cartel se mide con el LADO CORTO del cuadro: asi, en un telefono parado, no se agranda de mas.
   *
   * Y es FINO a proposito. El canal lo pidio dos veces: primero mas chico, y despues -despues de verlo en
   * el vivo- mas fino, porque se veia "tosco, muy grande". La referencia es la de las transmisiones de
   * verdad: el cartel de un partido oficial ocupa entre el 7% y el 10% del alto del cuadro (medido sobre
   * un cuadro de 1080p son unos 80 a 110 pixeles). Con 0.09 del lado corto queda en 65 pixeles en nuestro
   * cuadro de 720p, que equivale a 97 en 1080p: adentro de esa medida y bastante mas fino que los 90 que
   * tenia (que equivalian a 135). Los dos tamaños (el chico y el abierto) siguen bajando parejo.
   */
  const cajaAlto = Math.round(Math.min(ancho, alto) * (vertical ? 0.11 : 0.09));
  /*
   * EL CUADRADITO DE "EN VIVO" TIENE SU LUGAR RESERVADO, ADENTRO DEL AREA SEGURA.
   *
   * Antes iba pegado al borde izquierdo del cuadro -fue un pedido del canal, para aprovechar el margen de
   * ese lado-, y al verlo en un TELEVISOR se veia cortado y "corrido" hacia la izquierda. La razon: los
   * televisores recortan los primeros centimetros del cuadro (el "overscan", que puede ser del 3 al 5 por
   * ciento según el aparato), asi que lo que toca el borde no se ve. El reproductor tambien recorta cuando
   * alguien mira en pantalla completa.
   *
   * Ahora el cuadradito arranca DENTRO del area segura -el mismo 5% que usa el cartel- y el cartel corre a
   * su lado. Nada de lo que sale al aire toca los bordes: se ve entero en un telefono, en una computadora y
   * en un televisor de cualquier medida.
   */
  const bloqueAncho = margen;
  const bloqueAlto = cajaAlto;
  const huecoBloque = Math.round(cajaAlto * 0.16);
  const x = margen + bloqueAncho + huecoBloque;
  // Arriba a la izquierda: es el margen que pidio el canal.
  const y = margen;

  const placa = Math.round(cajaAlto * (vertical ? 0.5 : 0.62));
  const placaAncho = Math.round(placa * 1.8);
  const separacion = Math.round(cajaAlto * 0.16);
  // El escudo: al lado del nombre en horizontal, arriba del nombre en vertical.
  const radio = cajaAlto * (vertical ? 0.22 : 0.31);
  const hueco = cajaAlto * (vertical ? 0.06 : 0.13);

  /*
   * EL ANCHO SALE DE DOS COLUMNAS (una por club) Y EL RESULTADO AL MEDIO.
   *
   * La caja chica es del tamaño justo: el escudo y el resultado. La abierta es la de siempre -la misma
   * que ya estaba aprobada-, recortada a lo que entra en la pantalla: en un telefono parado el cuadro es
   * angosto, y ahi el cartel abierto se achica en vez de salirse. Todo lo demas se acomoda solo: el
   * resultado queda siempre al medio, y los escudos en su punta.
   */
  const columnaChica = radio * 2 + cajaAlto * 0.12;
  const cajaChica = 12 + separacion * 2 + placaAncho + columnaChica * 2;
  const cajaAbierta = Math.max(cajaChica, Math.min(ancho * (vertical ? 0.86 : 0.62), 640));
  const cajaAncho = Math.round(cajaChica + (cajaAbierta - cajaChica) * t);

  /*
   * El cartel se arma en tres columnas: nombre del local, resultado al medio, nombre del visitante.
   * Cada nombre tiene su columna y se achica para entrar ahi: asi el resultado nunca se pisa con un
   * nombre largo (que es lo que pasaba con "MIXIS BALON CLUB").
   */
  const columna = (cajaAncho - placaAncho - separacion * 2 - 12) / 2;
  const nombreIzq = nombreDe(partido.home).toUpperCase();
  const nombreDer = nombreDe(partido.away).toUpperCase();

  /*
   * El lugar del nombre es el que va a tener CON EL CARTEL ABIERTO, y no cambia mientras el cartel se
   * estira: asi la letra no se deforma ni cambia de tamaño, solo aparece y desaparece.
   */
  const columnaAbierta = (cajaAbierta - placaAncho - separacion * 2 - 12) / 2;
  const anchoNombre = vertical ? columnaAbierta - cajaAlto * 0.12 : columnaAbierta - radio * 2 - hueco;

  /** Cuanto puede medir la letra para que el nombre entre en su lugar (negrita mayuscula ~0.62em). */
  function tamanoDe(nombre: string) {
    const porAlto = cajaAlto * (vertical ? 0.19 : 0.3);
    const porAncho = (anchoNombre * 0.98) / (Math.max(nombre.length, 1) * 0.62);
    return Math.round(Math.max(cajaAlto * 0.12, Math.min(porAlto, porAncho)));
  }

  const esquina = Math.round(cajaAlto * 0.16);

  lienzo.save();
  /*
   * La sombra: es lo que hace que la placa se lea sobre CUALQUIER imagen. Sin ella, cuando el fondo es
   * claro (un paredon blanco, una cancha de cemento) el cartel se pierde. Todas las cadenas la usan.
   */
  lienzo.shadowColor = "rgba(0, 0, 0, .45)";
  lienzo.shadowBlur = Math.round(cajaAlto * 0.22);
  lienzo.shadowOffsetY = Math.round(cajaAlto * 0.06);
  lienzo.fillStyle = "rgba(6, 10, 18, .78)";
  lienzo.beginPath();
  lienzo.roundRect(x, y, cajaAncho, cajaAlto, esquina);
  lienzo.fill();

  // El borde fino, ya sin sombra (si no, queda con doble perfil).
  lienzo.shadowColor = "transparent";
  lienzo.shadowBlur = 0;
  lienzo.shadowOffsetY = 0;
  lienzo.lineWidth = 1.5;
  lienzo.strokeStyle = "rgba(255, 255, 255, .16)";
  lienzo.beginPath();
  lienzo.roundRect(x, y, cajaAncho, cajaAlto, esquina);
  lienzo.stroke();

  // La barrita del estado: roja en vivo, dorada si el partido todavia no arranco.
  lienzo.fillStyle = partido.live ? "#ff4152" : "#f1c75b";
  lienzo.beginPath();
  lienzo.roundRect(x, y, 5, cajaAlto, 2.5);
  lienzo.fill();

  const centro = y + cajaAlto / 2;
  const centroIzq = x + 10 + columna / 2;
  const centroDer = x + cajaAncho - 10 - columna / 2;
  // Con el cartel chico no hay nombre con el que alinearse: el escudo se centra en su mitad.
  const centroEscudoY = vertical ? y + cajaAlto * 0.31 : centro;
  const escudoY = centro + (centroEscudoY - centro) * t;
  const centroNombreY = vertical ? y + cajaAlto * 0.75 : centro;
  const centroIzqEscudo = vertical ? centroIzq : x + 8 + radio;
  const centroDerEscudo = vertical ? centroDer : x + cajaAncho - 8 - radio;

  dibujarEscudo(lienzo, escudos.casa, partido.home.initials, partido.home.color, centroIzqEscudo, escudoY, radio);
  dibujarEscudo(lienzo, escudos.fuera, partido.away.initials, partido.away.color, centroDerEscudo, escudoY, radio);

  const placaX = x + cajaAncho / 2 - placaAncho / 2;
  const placaY = centro - placa / 2;
  // El degradado va de arriba a abajo (no en diagonal): queda mas plano, como las placas de ahora.
  const degradado = lienzo.createLinearGradient(placaX, placaY, placaX, placaY + placa);
  degradado.addColorStop(0, "rgba(255, 246, 219, .97)");
  degradado.addColorStop(1, "rgba(222, 174, 66, .95)");
  lienzo.fillStyle = degradado;
  lienzo.beginPath();
  lienzo.roundRect(placaX, placaY, placaAncho, placa, Math.round(placa * 0.16));
  lienzo.fill();

  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";
  lienzo.fillStyle = "#06080d";
  lienzo.font = `900 ${Math.round(placa * 0.62)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(`${partido.home.score} - ${partido.away.score}`, x + cajaAncho / 2, centro + 1);

  /*
   * EL CARTELITO DE EN VIVO, PEGADO AL BORDE IZQUIERDO DEL CUADRO.
   *
   * El canal corrigio el primer intento: el espacio libre que hay que aprovechar es el del lado
   * IZQUIERDO -el margen que queda entre el borde del cuadro y el cartel-, no el de la derecha. Asi que la
   * linea de color del cartel se CONTINUA hacia el borde con un cuadradito del mismo color que dice
   * "EN VIVO" (como los que usan las cadenas deportivas), pegado a la pantalla. Cambia de color segun el
   * estado: rojo cuando el vivo esta saliendo, dorado cuando todavia no arranco (y ahi dice EN PAUSA).
   *
   * Que dice sale de `vivo` (ver arriba): si la pantalla esta transmitiendo, dice EN VIVO. Antes salia del
   * estado guardado del partido, y con el partido al aire y el reloj corriendo el cuadradito decia "EN
   * PAUSA": el estado guardado todavia no habia pasado a "en juego".
   */
  const esTorneo = partido.kind === "tournament";
  /*
   * EL RELOJ DEL PARTIDO, PEGADO AL CARTEL.
   *
   * Va SIEMPRE a la vista (tambien con el cartel chico, que es el 95% del partido), porque el tiempo es lo
   * que mas se mira de una transmision. Va al lado del cartel y no adentro porque necesita su propio lugar
   * para leerse grande: el cartel ya tiene los escudos y el resultado.
   *
   * Lo maneja el que filma: no arranca solo. Cuando el arbitro pita, aprieta "Inicio" y de ahi corre; en el
   * entretiempo se para, y en el segundo tiempo sigue con el rotulo "2T".
   */
  let bordeDerecho = x + cajaAncho;
  if (reloj) {
    const letraTiempo = Math.round(cajaAlto * 0.4);
    const letraMedio = Math.round(cajaAlto * 0.22);
    lienzo.font = `900 ${letraMedio}px Inter, system-ui, sans-serif`;
    const anchoMedio = lienzo.measureText(reloj.medio).width;
    lienzo.font = `900 ${letraTiempo}px Inter, system-ui, sans-serif`;
    const anchoTiempo = lienzo.measureText(reloj.texto).width;
    const padReloj = Math.round(cajaAlto * 0.26);
    const anchoReloj = Math.round(padReloj * 2 + anchoMedio + letraMedio * 0.55 + anchoTiempo);
    const relojX = x + cajaAncho + Math.round(cajaAlto * 0.22);
    const centroReloj = y + cajaAlto / 2;

    lienzo.save();
    lienzo.shadowColor = "rgba(0, 0, 0, .45)";
    lienzo.shadowBlur = Math.round(cajaAlto * 0.22);
    lienzo.shadowOffsetY = Math.round(cajaAlto * 0.06);
    lienzo.fillStyle = "rgba(6, 10, 18, .78)";
    lienzo.beginPath();
    lienzo.roundRect(relojX, y, anchoReloj, cajaAlto, esquina);
    lienzo.fill();
    lienzo.shadowColor = "transparent";
    lienzo.shadowBlur = 0;
    lienzo.shadowOffsetY = 0;
    lienzo.lineWidth = 1.5;
    lienzo.strokeStyle = "rgba(255, 255, 255, .16)";
    lienzo.beginPath();
    lienzo.roundRect(relojX, y, anchoReloj, cajaAlto, esquina);
    lienzo.stroke();
    lienzo.restore();

    lienzo.textAlign = "left";
    lienzo.textBaseline = "middle";
    lienzo.fillStyle = "#f1c75b";
    lienzo.font = `900 ${letraMedio}px Inter, system-ui, sans-serif`;
    lienzo.fillText(reloj.medio, relojX + padReloj, centroReloj);
    lienzo.fillStyle = "#fff8e6";
    lienzo.font = `900 ${letraTiempo}px Inter, system-ui, sans-serif`;
    lienzo.fillText(reloj.texto, relojX + padReloj + anchoMedio + letraMedio * 0.55, centroReloj + 1);

    bordeDerecho = relojX + anchoReloj;
  }

  const colorBloque = vivo ? "#ff4152" : "#f1c75b";
  // La letra se achica si el cuadradito es angosto (en un telefono parado el margen es mas chico que el alto).
  const letraBloque = Math.round(Math.min(cajaAlto * 0.26, bloqueAncho * 0.4));

  lienzo.save();
  lienzo.shadowColor = "rgba(0, 0, 0, .45)";
  lienzo.shadowBlur = Math.round(cajaAlto * 0.22);
  lienzo.shadowOffsetY = Math.round(cajaAlto * 0.06);
  lienzo.fillStyle = colorBloque;
  lienzo.beginPath();
  // Adentro del area segura, no pegado al borde (ver el comentario de la geometria, arriba).
  lienzo.roundRect(margen, y, bloqueAncho, bloqueAlto, Math.round(bloqueAlto * 0.16));
  lienzo.fill();
  lienzo.restore();

  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";
  lienzo.fillStyle = vivo ? "#ffffff" : "#06080d";
  lienzo.font = `900 ${letraBloque}px Inter, system-ui, sans-serif`;
  lienzo.fillText("EN", margen + bloqueAncho / 2, y + bloqueAlto * 0.35);
  lienzo.fillText(vivo ? "VIVO" : "PAUSA", margen + bloqueAncho / 2, y + bloqueAlto * 0.68);

  // Los nombres son lo que aparece y desaparece con la apertura: entran y salen con ella.
  if (t > 0.01) {
    lienzo.globalAlpha = t;
    lienzo.fillStyle = "#fff8e6";

    /*
     * LOS NOMBRES VAN PEGADOS AL RESULTADO.
     *
     * Es la convencion de cualquier transmision: el ojo va del escudo al nombre y de ahi al numero, asi
     * que el nombre arranca en la placa y crece hacia afuera (el de casa hacia la izquierda, el del
     * visitante hacia la derecha). Centrado en su columna, el nombre queda flotando lejos del resultado.
     * En vertical no hay ancho para eso: ahi sigue centrado abajo del escudo.
     */
    const separacionNombre = Math.round(cajaAlto * 0.2);

    /*
     * LA MISMA LETRA PARA LOS DOS NOMBRES.
     *
     * Lo pidio el canal: si un equipo tiene el nombre largo y el otro corto, el largo se achicaba y el
     * corto quedaba grande, y el cartel se veia desprolijo (uno enorme al lado de uno chico). Ahora se
     * calcula la letra que necesita el nombre MAS largo y esa misma se usa para los dos: los dos achican
     * lo mismo y quedan simetricos.
     */
    const fuenteNombres = Math.min(tamanoDe(nombreIzq), tamanoDe(nombreDer));

    // Casa: alineado contra la placa.
    const fuenteIzq = fuenteNombres;
    lienzo.font = `900 ${fuenteIzq}px Inter, system-ui, sans-serif`;
    const dibujadoIzq = Math.min(anchoNombre, lienzo.measureText(nombreIzq).width);
    const alineacionIzq: CanvasTextAlign = vertical ? "center" : "right";
    const xIzq = vertical ? centroIzq : placaX - separacionNombre;
    lienzo.textAlign = alineacionIzq;
    lienzo.fillText(nombreIzq, xIzq, centroNombreY, anchoNombre);
    subrayar(lienzo, xIzq, centroNombreY, dibujadoIzq, alineacionIzq, partido.home.color, fuenteIzq);

    // Visitante: alineado contra la placa, hacia el otro lado, con la MISMA letra que el de casa.
    const fuenteDer = fuenteNombres;
    lienzo.font = `900 ${fuenteDer}px Inter, system-ui, sans-serif`;
    const dibujadoDer = Math.min(anchoNombre, lienzo.measureText(nombreDer).width);
    const alineacionDer: CanvasTextAlign = vertical ? "center" : "left";
    const xDer = vertical ? centroDer : placaX + placaAncho + separacionNombre;
    lienzo.textAlign = alineacionDer;
    lienzo.fillText(nombreDer, xDer, centroNombreY, anchoNombre);
    subrayar(lienzo, xDer, centroNombreY, dibujadoDer, alineacionDer, partido.away.color, fuenteDer);

    /*
     * Y abajo del cartel, el rotulo del estado y la competencia: es el detalle de las transmisiones de
     * verdad (ahi dice "EN VIVO" y de que torneo es). Va debajo y no arriba porque arriba se saldria de
     * la zona segura del cuadro.
     */
    /*
     * Y CUANDO EL CARTEL SE ABRE, ENTRA LA PASTILLA CON DE QUE ES EL VIVO.
     *
     * El canal lo dejo asi: "AMISTOSO EN VIVO" aparece cuando el cartel se despliega. Con el cartel chico
     * el unico aviso es el cuadradito del borde; cuando se abre, la pastilla dice de que es (amistoso o
     * torneo) sin repetir el estado que ya dice el cuadradito.
     */
    const etiqueta = partido.live
      ? esTorneo
        ? "TORNEO EN VIVO"
        : "AMISTOSO EN VIVO"
      : esTorneo
        ? "TORNEO"
        : "AMISTOSO";
    const letraPastilla = Math.round(cajaAlto * 0.3);
    lienzo.font = `900 ${letraPastilla}px Inter, system-ui, sans-serif`;
    lienzo.textBaseline = "middle";
    lienzo.textAlign = "left";
    const puntoRadio = Math.max(2.5, letraPastilla * 0.34);
    const anchoEtiqueta = lienzo.measureText(etiqueta).width;
    const altoPastilla = Math.round(cajaAlto * 0.62);
    const airePastilla = Math.round(letraPastilla * 0.7);
    const anchoPastilla = Math.round(puntoRadio * 2 + letraPastilla * 0.45 + anchoEtiqueta + airePastilla * 2);
    // La pastilla va despues del reloj (que esta siempre): asi ninguno tapa al otro.
    const pastillaX = bordeDerecho + Math.round(cajaAlto * 0.22);
    const pastillaY = y + (cajaAlto - altoPastilla) / 2;

    lienzo.save();
    lienzo.fillStyle = "rgba(6, 10, 18, .78)";
    lienzo.beginPath();
    lienzo.roundRect(pastillaX, pastillaY, anchoPastilla, altoPastilla, altoPastilla / 2);
    lienzo.fill();
    lienzo.lineWidth = 1.5;
    lienzo.strokeStyle = "rgba(255, 255, 255, .16)";
    lienzo.stroke();
    lienzo.restore();

    const centroPastilla = pastillaY + altoPastilla / 2;
    const puntoX = pastillaX + airePastilla + puntoRadio;
    lienzo.beginPath();
    lienzo.arc(puntoX, centroPastilla, puntoRadio, 0, Math.PI * 2);
    lienzo.fillStyle = partido.live ? "#ff4152" : "#f1c75b";
    lienzo.fill();
    lienzo.fillStyle = "#fff8e6";
    lienzo.font = `900 ${letraPastilla}px Inter, system-ui, sans-serif`;
    lienzo.fillText(etiqueta, puntoX + puntoRadio + letraPastilla * 0.45, centroPastilla + 0.5);

    /*
     * Y abajo del cartel, la competencia.
     *
     * El estado ("EN VIVO" y de que es) ya lo dice la pastilla que va al lado del cartel, asi que aca NO
     * se repite: va solo lo que aporta -el nombre del torneo, la fecha, el grupo-. Antes se leia
     * "EN VIVO · AMISTOSO", que era lo mismo dos veces.
     */
    const competencia = [partido.competition, partido.stage]
      .map((texto) => (texto ?? "").trim().toUpperCase())
      .filter((texto) => texto.length > 0 && texto !== "AMISTOSO" && texto !== "TORNEO")
      .join(" · ");
    if (competencia) {
      const letra = Math.round(cajaAlto * 0.2);
      lienzo.font = `900 ${letra}px Inter, system-ui, sans-serif`;
      lienzo.textAlign = "left";
      lienzo.textBaseline = "middle";
      lienzo.fillStyle = "rgba(241, 199, 91, .95)";
      lienzo.fillText(competencia, x + 10, y + cajaAlto + letra * 1.15);
    }

    lienzo.globalAlpha = 1;
  }

  lienzo.restore();
}

/**
 * El subrayado del color del club, del ancho justo del nombre.
 *
 * Es un detalle chico y se nota: el club se reconoce por su color sin leer el nombre. Se dibuja con la
 * misma alineacion que el texto para que quede pegado abajo, sin corrimientos.
 */
function subrayar(
  lienzo: CanvasRenderingContext2D,
  textoX: number,
  textoY: number,
  anchoTexto: number,
  alineacion: CanvasTextAlign,
  color: string,
  fuente: number
) {
  const alto = Math.max(2, Math.round(fuente * 0.11));
  const y = Math.round(textoY + fuente * 0.62);
  const x = alineacion === "right" ? textoX - anchoTexto : alineacion === "center" ? textoX - anchoTexto / 2 : textoX;
  lienzo.save();
  lienzo.globalAlpha = Math.min(lienzo.globalAlpha, 0.9);
  lienzo.fillStyle = color || "#f1c75b";
  lienzo.beginPath();
  lienzo.roundRect(x, y, anchoTexto, alto, alto / 2);
  lienzo.fill();
  lienzo.restore();
}

/** El bumper de marca: entra cada tanto unos segundos, para que Fulbito se vea dentro del partido. */
function dibujarBumper(lienzo: CanvasRenderingContext2D, logo: HTMLImageElement, ancho: number, alto: number, avance: number) {
  const entra = Math.min(1, avance / 0.25);
  const sale = Math.min(1, (1 - avance) / 0.25);
  const opacidad = Math.max(0, Math.min(entra, sale));
  const tamano = Math.round(Math.min(ancho, alto) * (0.26 + 0.04 * (1 - opacidad)));

  lienzo.save();
  lienzo.fillStyle = `rgba(3, 6, 12, ${0.55 * opacidad})`;
  lienzo.fillRect(0, 0, ancho, alto);
  lienzo.globalAlpha = opacidad;
  lienzo.drawImage(logo, ancho / 2 - tamano / 2, alto / 2 - tamano / 2 - tamano * 0.12, tamano, tamano);
  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";
  lienzo.fillStyle = "#fff8e6";
  lienzo.font = `900 ${Math.round(tamano * 0.26)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("FULBITO TV", ancho / 2, alto / 2 + tamano * 0.62);
  lienzo.restore();
}

/**
 * EL GOLPE DE MARCA: EL LOGOTIPO CHOCANDO CONTRA LA PANTALLA.
 *
 * Es la cortina de la repeticion. Una repeticion no puede empezar de golpe: se veria el salto entre el vivo
 * y el video. Entonces entra la marca -el logotipo de Fulbito, grande, chocando contra la pantalla- y
 * cuando se corre, ya esta corriendo la repeticion y el corte no se nota.
 *
 * El "choque" es lo que lo hace sentir un golpe y no una aparicion: el logo entra MAS GRANDE de lo que tiene
 * que quedar (se pasa de tamano), rebota, y la pantalla tiembla con el un instante. Despues se acomoda.
 */
function dibujarBumperGolpe(
  lienzo: CanvasRenderingContext2D,
  logo: HTMLImageElement | null,
  ancho: number,
  alto: number,
  avance: number
) {
  if (!logo) return;
  const t = Math.max(0, Math.min(1, avance));
  const corto = Math.min(ancho, alto);
  /*
   * La misma pieza sirve para entrar y para salir: la primera mitad es la ENTRADA -el logotipo se viene encima
   * hasta tapar el cuadro- y la segunda es la SALIDA -se va hacia la cancha, al reves que como vino-. Por eso
   * las dos puntas de la repeticion se sienten iguales.
   */
  const entrando = t <= 0.5;
  const fase = entrando ? t / 0.5 : (t - 0.5) / 0.5;
  // Se viene encima: crece cada vez mas rapido, como algo que se acerca a la camara, y se pasa de tamano en el
  // golpe. Al salir hace el mismo camino al reves.
  const escala = entrando ? 0.18 + Math.pow(fase, 2.3) * 3.1 : 3.28 * (1 - Math.pow(fase, 1.75));
  const tamano = corto * escala;
  // El sacudon del choque: la camara tiembla un instante y se acomoda.
  const golpe = entrando ? Math.max(0, 1 - (1 - fase) * 3.5) : 0;
  const temblor = golpe * corto * 0.018;
  const desliz = Math.sin(t * 52) * temblor;

  lienzo.save();
  /*
   * EL FONDO LO PONE EL LOGOTIPO, NO UN RECTANGULO NEGRO.
   *
   * Es lo que pidio el canal: "que no se vea una pantalla negra, sino que se vea solamente el logo, como que
   * choca contra el lente". El logotipo es transparente y crece hasta tapar el cuadro entero, asi que la
   * cortina es la marca. Lo unico que se agrega es el resplandor del golpe, y solo en el momento del impacto:
   * sin el, el cambio de imagen se veria por los bordes de la marca.
   */
  if (entrando && fase > 0.5) {
    const luz = (fase - 0.5) / 0.5;
    const resplandor = lienzo.createRadialGradient(ancho / 2, alto / 2, 0, ancho / 2, alto / 2, corto * (0.35 + luz * 0.55));
    resplandor.addColorStop(0, `rgba(4, 7, 12, ${0.9 * luz})`);
    resplandor.addColorStop(0.6, `rgba(4, 7, 12, ${0.45 * luz})`);
    resplandor.addColorStop(1, "rgba(4, 7, 12, 0)");
    lienzo.fillStyle = resplandor;
    lienzo.fillRect(0, 0, ancho, alto);
  }
  lienzo.globalAlpha = entrando ? Math.min(1, 0.45 + fase * 1.4) : Math.max(0, 1 - Math.pow(fase, 2.2));
  lienzo.drawImage(logo, ancho / 2 - tamano / 2 + desliz, alto / 2 - tamano / 2, tamano, tamano);

  // El titulo: aparece cuando el logotipo ya tapo el cuadro y se va con el. Va en un lugar fijo para que no
  // salte mientras la marca cambia de tamano.
  const titulo = entrando ? Math.max(0, (fase - 0.62) / 0.38) : Math.max(0, 1 - fase / 0.4);
  if (titulo > 0) {
    lienzo.globalAlpha = Math.min(1, titulo);
    lienzo.textAlign = "center";
    lienzo.textBaseline = "middle";
    lienzo.fillStyle = "rgba(255, 248, 230, .96)";
    lienzo.font = `800 ${Math.round(corto * 0.05)}px Inter, system-ui, sans-serif`;
    lienzo.fillText("REPETICIÓN", ancho / 2, alto * 0.78);
  }
  lienzo.restore();
}


/**
 * La tarjeta del gol la dibuja `lib/gol-tarjeta`: aca solo se le pasa el escudo que esta pantalla ya
 * tiene cargado.
 *
 * POR QUE EL DIBUJO NO VIVE ACA. Porque asi se puede MIRAR sin filmar: la carta se dibuja en un canvas
 * suelto y se saca una foto para revisarla antes de que salga al aire. Antes, para ver como habia
 * quedado, habia que salir con un telefono y meter un gol. Es la misma decision que con las placas del
 * sorteo (`lib/placa-de-cierre`, `lib/placa-de-llaves`).
 */
function dibujarGolTarjeta(
  lienzo: CanvasRenderingContext2D,
  gol: GolEnPantalla,
  ancho: number,
  alto: number,
  avance: number
) {
  dibujarTarjetaDelGol(lienzo, gol, ancho, alto, avance, dibujarEscudo);
}


/**
 * EL JUGADOR DEL PARTIDO, EN PANTALLA.
 *
 * Despues del partido el canal quiere el festejo: la camara sigue -los jugadores festejando- y encima,
 * medio transparente, el jugador del partido. Es el momento que las transmisiones grandes tienen y que aca
 * no habia: el cierre no termina en el resultado, termina en la cancha.
 *
 * Va abajo a la izquierda, dentro del area segura, y bien transparente: tiene que sumar a la imagen, no
 * taparla. La foto y el numero salen del plantel que ya esta cargado, el mismo que usan los goles.
 */
function dibujarJugadorDelPartido(
  lienzo: CanvasRenderingContext2D,
  mvp: { nombre: string; numero: number | null; photoUrl: string } | null,
  ancho: number,
  alto: number,
  retratos: Map<string, HTMLImageElement>
) {
  if (!mvp) return;
  const corto = Math.min(ancho, alto);
  const margen = Math.round(ancho * 0.05);
  const fotoRadio = corto * 0.052;
  const pad = corto * 0.032;
  const cajaAlto = fotoRadio * 2 + pad * 1.5;
  const textoX = margen + pad + fotoRadio * 2 + pad * 0.8;

  const nombre = mvp.nombre || "Jugador del partido";
  const texto = mvp.numero === null ? nombre : `${mvp.numero} · ${nombre}`;
  lienzo.font = `900 ${Math.round(corto * 0.03)}px Inter, system-ui, sans-serif`;
  const anchoTexto = Math.min(ancho - textoX - margen - pad, lienzo.measureText(texto).width);
  const cajaAncho = textoX - margen + Math.max(anchoTexto, corto * 0.17) + pad;
  // Arriba del limite de abajo: ahi el reproductor pone su barra y no se veria.
  const y = Math.min(alto - margen - cajaAlto, alto * 0.9 - cajaAlto);

  lienzo.save();
  // Medio transparente: se ve la cancha a traves de la placa.
  lienzo.globalAlpha = 0.88;
  lienzo.fillStyle = "rgba(6, 10, 18, .55)";
  lienzo.beginPath();
  lienzo.roundRect(margen, y, cajaAncho, cajaAlto, cajaAlto * 0.22);
  lienzo.fill();
  lienzo.strokeStyle = "rgba(241, 199, 91, .4)";
  lienzo.lineWidth = Math.max(1.5, corto * 0.004);
  lienzo.beginPath();
  lienzo.roundRect(margen, y, cajaAncho, cajaAlto, cajaAlto * 0.22);
  lienzo.stroke();

  const caraX = margen + pad + fotoRadio;
  const caraY = y + cajaAlto / 2;
  const foto = mvp.photoUrl ? retratos.get(mvp.photoUrl) : undefined;
  if (foto?.complete && foto.naturalWidth > 0) {
    dibujarRetrato(lienzo, foto, caraX, caraY, fotoRadio);
  } else {
    lienzo.beginPath();
    lienzo.arc(caraX, caraY, fotoRadio, 0, Math.PI * 2);
    lienzo.fillStyle = "rgba(241, 199, 91, .18)";
    lienzo.fill();
    lienzo.strokeStyle = "rgba(241, 199, 91, .5)";
    lienzo.lineWidth = 1;
    lienzo.stroke();
    lienzo.textAlign = "center";
    lienzo.fillStyle = "#fff8e6";
    lienzo.font = `900 ${Math.round(fotoRadio * 1.05)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(getPlayerInitials({ display_name: nombre }), caraX, caraY + 1);
  }

  lienzo.textAlign = "left";
  lienzo.textBaseline = "middle";
  lienzo.fillStyle = "#f1c75b";
  lienzo.font = `900 ${Math.round(corto * 0.022)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("JUGADOR DEL PARTIDO", textoX, y + cajaAlto * 0.34);
  lienzo.fillStyle = "#fff8e6";
  lienzo.font = `900 ${Math.round(corto * 0.03)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(texto, textoX, y + cajaAlto * 0.68, anchoTexto);
  lienzo.restore();
}

/**
 * LA PLACA QUE VA EN PANTALLA, con los dos momentos que la usan.
 *
 * La misma pieza sirve para el final del partido ("SE FINALIZÓ EL PARTIDO") y para el entretiempo
 * ("FINAL DEL PRIMER TIEMPO" + "en breve, el segundo tiempo"). Lo unico que cambia es el titulo, el aviso
 * y lo que se hace despues: la placa -los dos escudos, el resultado, los goleadores, el logo y las
 * tiendas- es la misma.
 */
type PlacaFinal = {
  fecha: string;
  goles: GolAnotado[];
  inicio: number;
  marcador: { casa: number; fuera: number };
  /** El aviso de abajo del titulo (en el final va vacio). */
  nota: string;
  titulo: string;
};

/** Un gol anotado desde la pantalla, con lo que hace falta para la placa final. */
type GolAnotado = {
  lado: "casa" | "fuera";
  numero: number | null;
  nombre: string;
  photoUrl: string;
  minuto: number | null;
};

/*
 * LOS GOLES DEL PARTIDO SE GUARDAN TAMBIEN EN EL TELEFONO.
 *
 * Por que existe: el canal transmitio un partido, corto la transmision, la volvio a arrancar, y al
 * finalizar le tomo solo el resultado de la ULTIMA transmision (0-1) en vez del partido real (3-2). La
 * lista de goles vivia nada mas que en memoria: al cortar y volver a empezar se perdia, y la placa del
 * resultado -y el aviso de coherencia- quedaban mirando solo el ratito final.
 *
 * Guardandola en el telefono, la pantalla se acuerda de los goles de TODO el partido aunque se corte, se
 * retome o se recargue la pagina. No reemplaza al marcador de la base (ese sigue siendo el que manda en
 * el resultado): es la memoria de lo que paso en la transmision, para poder avisar cuando los dos
 * numeros no coinciden.
 */
function claveDeGoles(matchId: string) {
  return `fulbito:goles:${matchId}`;
}

function leerGolesGuardados(matchId: string): GolAnotado[] {
  try {
    const crudo = window.localStorage.getItem(claveDeGoles(matchId));
    if (!crudo) return [];
    const datos = JSON.parse(crudo) as unknown;
    if (!Array.isArray(datos)) return [];
    return datos
      .filter((gol): gol is Record<string, unknown> => Boolean(gol) && typeof gol === "object")
      .map((gol) => ({
        lado: gol.lado === "fuera" ? ("fuera" as const) : ("casa" as const),
        minuto: typeof gol.minuto === "number" ? gol.minuto : null,
        nombre: typeof gol.nombre === "string" ? gol.nombre : "",
        numero: typeof gol.numero === "number" ? gol.numero : null,
        photoUrl: typeof gol.photoUrl === "string" ? gol.photoUrl : ""
      }));
  } catch {
    // Sin almacenamiento (o con datos rotos) se arranca sin historial: la transmision no se rompe por esto.
    return [];
  }
}

/*
 * EL RELOJ DEL PARTIDO TAMBIEN SE GUARDA EN EL TELEFONO.
 *
 * Por la misma razon que los goles: si la pantalla se recarga (o el que filma cierra la app sin querer en
 * el entretiempo), el reloj sigue donde estaba y no hay que acordarse del minuto a mano.
 */
function claveDelReloj(matchId: string) {
  return `fulbito:reloj:${matchId}`;
}

function leerRelojGuardado(matchId: string): LiveOverlayClock {
  try {
    const crudo = window.localStorage.getItem(claveDelReloj(matchId));
    if (!crudo) return overlayRelojInicial;
    const datos = JSON.parse(crudo) as Partial<LiveOverlayClock> | null;
    const half = datos?.half === 2 ? 2 : 1;
    const carriedMs = typeof datos?.carriedMs === "number" && datos.carriedMs >= 0 ? datos.carriedMs : 0;
    // Si venia corriendo, se sigue contando desde el momento en que se guardo: el rato con la pantalla
    // cerrada no se cuenta, que es lo correcto (no se estaba filmando).
    const runningSinceMs =
      typeof datos?.runningSinceMs === "number" && datos.runningSinceMs > 0 ? datos.runningSinceMs : null;
    return { carriedMs, half, runningSinceMs };
  } catch {
    return overlayRelojInicial;
  }
}

function guardarRelojGuardado(matchId: string, reloj: LiveOverlayClock) {
  try {
    window.localStorage.setItem(claveDelReloj(matchId), JSON.stringify(reloj));
  } catch {
    // Si el telefono no deja guardar, queda el comportamiento de siempre.
  }
}

function guardarGolesGuardados(matchId: string, goles: GolAnotado[]) {
  try {
    window.localStorage.setItem(claveDeGoles(matchId), JSON.stringify(goles));
  } catch {
    // Si el telefono no deja guardar, queda el comportamiento de antes (memoria de la sesion).
  }
}

/** La fecha y la hora del partido en palabras, para la placa del resultado (vacio si no tiene horario). */
function fechaDelPartido(iso: string) {
  if (!iso) return "";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  const dia = fecha.toLocaleDateString("es-AR", { day: "numeric", month: "long" });
  const hora = fecha.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
  return `${dia} · ${hora}`;
}

/**
 * EL FONDO DE LA PLACA: LA CANCHA, OSCURECIDA PARA QUE EL TEXTO SE LEA.
 *
 * Es la cancha de noche que ya usa la app (el mismo fondo del estadio), con tres capas encima:
 * 1. la foto, tapando todo el cuadro y bajada para que entre la cancha iluminada y no el cielo;
 * 2. un velo oscuro, porque arriba de la foto el texto blanco y dorado no se leeria;
 * 3. una vinneta, que oscurece los bordes y deja el centro -donde va todo- mas limpio.
 *
 * Se prepara UNA VEZ por tamaño en un canvas aparte y despues se pega en cada cuadro: hacer estas tres
 * capas sesenta veces por segundo, en un telefono que ademas esta codificando video, es tirar trabajo.
 */
function prepararFondoFinal(cancha: HTMLImageElement | null, ancho: number, alto: number) {
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const contexto = lienzo.getContext("2d");
  if (!contexto) return lienzo;

  const hayFoto = Boolean(cancha?.complete && (cancha?.naturalWidth ?? 0) > 0);
  if (hayFoto && cancha) {
    const escala = Math.max(ancho / cancha.naturalWidth, alto / cancha.naturalHeight);
    const dibujoAncho = cancha.naturalWidth * escala;
    const dibujoAlto = cancha.naturalHeight * escala;
    // El sesgo baja la foto: la cancha esta en la parte de abajo de la imagen, arriba esta el cielo.
    contexto.drawImage(cancha, (ancho - dibujoAncho) / 2, (alto - dibujoAlto) * 0.72, dibujoAncho, dibujoAlto);
  } else {
    // Si la foto todavia no cargo, un verde de cancha: nunca queda un fondo vacio.
    const verde = contexto.createLinearGradient(0, 0, 0, alto);
    verde.addColorStop(0, "rgba(10, 28, 19, 1)");
    verde.addColorStop(1, "rgba(5, 15, 11, 1)");
    contexto.fillStyle = verde;
    contexto.fillRect(0, 0, ancho, alto);
  }

  contexto.fillStyle = "rgba(4, 7, 14, .74)";
  contexto.fillRect(0, 0, ancho, alto);

  const vinneta = contexto.createRadialGradient(ancho / 2, alto * 0.5, alto * 0.18, ancho / 2, alto * 0.5, alto * 0.95);
  vinneta.addColorStop(0, "rgba(0, 0, 0, 0)");
  vinneta.addColorStop(1, "rgba(0, 0, 0, .72)");
  contexto.fillStyle = vinneta;
  contexto.fillRect(0, 0, ancho, alto);

  return lienzo;
}

/** El fondo ya preparado para ese tamaño, o se prepara ahora. Se vuelve a preparar si la foto recien llego. */
const fondosFinales = new Map<string, { cancha: HTMLImageElement | null; lienzo: HTMLCanvasElement }>();

function fondoFinalPara(cancha: HTMLImageElement | null, ancho: number, alto: number) {
  const clave = `${ancho}x${alto}`;
  const guardado = fondosFinales.get(clave);
  const listoAhora = Boolean(cancha?.complete && (cancha?.naturalWidth ?? 0) > 0);
  const estabaListo = Boolean(guardado?.cancha?.complete && (guardado?.cancha?.naturalWidth ?? 0) > 0);
  if (guardado && guardado.cancha === cancha && (estabaListo || !listoAhora)) return guardado.lienzo;
  const lienzo = prepararFondoFinal(cancha, ancho, alto);
  fondosFinales.set(clave, { cancha, lienzo });
  return lienzo;
}

/** La caja de 16:9 mas grande que entra en el cuadro, centrada (el video puede ser horizontal o parado). */
function cajaDieciseisNueve(ancho: number, alto: number) {
  const proporcion = 16 / 9;
  if (ancho / alto > proporcion) {
    const cajaAlto = alto;
    const cajaAncho = Math.round(alto * proporcion);
    return { alto: cajaAlto, ancho: cajaAncho, x: Math.round((ancho - cajaAncho) / 2), y: 0 };
  }
  const cajaAncho = ancho;
  const cajaAlto = Math.round(ancho / proporcion);
  return { alto: cajaAlto, ancho: cajaAncho, x: 0, y: Math.round((alto - cajaAlto) / 2) };
}

/**
 * LA PLACA DEL RESULTADO FINAL.
 *
 * Es la pantalla del cierre: el partido terminó y esto es lo que queda. Dice las cinco cosas que pide
 * una transmisión de fútbol al final: la marca (el logo original de Fulbito), que el partido terminó, el
 * resultado con los dos escudos, quiénes hicieron los goles y quiénes auspician.
 *
 * La misma función dibuja las dos cosas:
 * - Lo que se ve en la transmisión, arriba de la cámara (el video sigue corriendo por debajo).
 * - La imagen que se comparte (un canvas del mismo tamaño 16:9 que se baja como PNG).
 * Así lo que se comparte es EXACTAMENTE lo que se vio en el vivo.
 *
 * La caja de 16:9 centrada es lo que hace que salga bien tanto en un video horizontal como en uno
 * parado (donde la placa queda en el medio, con aire arriba y abajo).
 */
function dibujarPlacaFinal(
  lienzo: CanvasRenderingContext2D,
  datos: {
    auspiciantes: Array<{ nombre: string; imagen: HTMLImageElement | null }>;
    cancha: HTMLImageElement | null;
    escudos: { casa: HTMLImageElement | null; fuera: HTMLImageElement | null };
    fecha: string;
    /** El aviso de abajo del titulo ("En breve, el segundo tiempo"), o vacio. */
    nota: string;
    goles: GolAnotado[];
    logo: HTMLImageElement | null;
    marcador: { casa: number; fuera: number };
    partido: LiveOverlaySnapshot;
    retratos: Map<string, HTMLImageElement>;
    /** El titulo de la placa: el final del partido o el final del primer tiempo. */
    titulo: string;
  },
  ancho: number,
  alto: number,
  avance: number
) {
  const entra = Math.max(0, Math.min(1, avance / 0.12));
  if (entra <= 0) return;

  const caja = cajaDieciseisNueve(ancho, alto);
  const W = caja.ancho;
  const H = caja.alto;

  lienzo.save();
  lienzo.globalAlpha = entra;
  lienzo.translate(caja.x, caja.y);

  // El fondo: la cancha de noche con su velo y su vinneta (preparada aparte y pegada aca).
  const fondo = fondoFinalPara(datos.cancha, W, H);
  lienzo.drawImage(fondo, 0, 0);

  // El marco dorado del canal.
  const margenMarco = H * 0.035;
  lienzo.strokeStyle = "rgba(241, 199, 91, .4)";
  lienzo.lineWidth = Math.max(2, H * 0.004);
  lienzo.beginPath();
  lienzo.roundRect(margenMarco, margenMarco, W - margenMarco * 2, H - margenMarco * 2, H * 0.03);
  lienzo.stroke();

  /*
   * EL REPARTO DE LA PLACA, DE ARRIBA ABAJO.
   *
   * Todo en un solo lugar y con nombres, en vez de numeros sueltos repartidos por la funcion. Nacio de lo
   * que reporto el canal: en la placa del entretiempo el aviso caia encima del resultado y la franja de
   * auspiciantes quedaba fuera de la pantalla, tapada por la barra del reproductor.
   *
   * Dos reglas que hay que respetar al tocar estos numeros:
   *
   *   1. Nada mas abajo de `limiteAbajo`. El reproductor de YouTube pone su barra de progreso y sus
   *      botones en el ultimo tramo de la pantalla: lo que se dibuje ahi no se ve. La franja de los
   *      auspiciantes vivia en 0.94 y por eso no aparecia.
   *   2. Cada renglon tiene su lugar y no se pisan. El aviso del entretiempo tiene su propio renglon
   *      arriba del resultado: es mas facil leer los dos separados que encimados.
   */
  const limiteAbajo = H * 0.9;
  const yLogo = H * 0.1;
  const yMarca = H * 0.168;
  const yTitulo = H * 0.232;
  const yNota = H * 0.288;
  const yEscudos = H * 0.42;
  const yNombres = H * 0.53;
  const yFecha = H * 0.575;
  const yGolesTitulo = H * 0.628;
  const yGolesInicio = H * 0.665;
  const filaGol = H * 0.04;

  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";

  // El logo original de Fulbito, con su anillo, y el nombre del canal.
  const ladoLogo = H * 0.105;
  if (datos.logo) {
    lienzo.save();
    lienzo.beginPath();
    lienzo.arc(W / 2, yLogo, ladoLogo / 2, 0, Math.PI * 2);
    lienzo.closePath();
    lienzo.clip();
    lienzo.drawImage(datos.logo, W / 2 - ladoLogo / 2, yLogo - ladoLogo / 2, ladoLogo, ladoLogo);
    lienzo.restore();
    lienzo.beginPath();
    lienzo.arc(W / 2, yLogo, ladoLogo / 2, 0, Math.PI * 2);
    lienzo.lineWidth = Math.max(2, H * 0.005);
    lienzo.strokeStyle = "rgba(241, 199, 91, .85)";
    lienzo.stroke();
  }
  lienzo.fillStyle = "#f1c75b";
  lienzo.font = `900 ${Math.round(H * 0.028)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("FULBITO TV", W / 2, yMarca);

  // Que el partido terminó: es lo que el canal pidió que diga la transmisión.
  lienzo.fillStyle = "#fff8e6";
  lienzo.font = `900 ${Math.round(H * 0.042)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(datos.titulo, W / 2, yTitulo);

  /*
   * Y el aviso, abajo del título: en el entretiempo dice que vuelve el segundo tiempo. Es lo que hace que
   * la placa del descanso sirva de algo, porque el que está mirando se entera de que el partido no terminó.
   *
   * Tiene su propio renglón, con el aire que hace falta para que no toque el resultado: antes caía encima
   * de la placa dorada del marcador y no se leía ni el aviso ni el resultado.
   */
  if (datos.nota) {
    lienzo.fillStyle = "#f1c75b";
    lienzo.font = `900 ${Math.round(H * 0.028)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(datos.nota.toUpperCase(), W / 2, yNota);
  }

  // Los dos escudos y el resultado, cada uno en su lugar.
  const centroEscudosY = yEscudos;
  const radioEscudo = H * 0.066;
  const xCasa = W * 0.28;
  const xFuera = W * 0.72;
  dibujarEscudo(lienzo, datos.escudos.casa, datos.partido.home.initials, datos.partido.home.color, xCasa, centroEscudosY, radioEscudo);
  dibujarEscudo(lienzo, datos.escudos.fuera, datos.partido.away.initials, datos.partido.away.color, xFuera, centroEscudosY, radioEscudo);

  lienzo.fillStyle = "#fff8e6";
  lienzo.font = `900 ${Math.round(H * 0.03)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(nombreDe(datos.partido.home).toUpperCase(), xCasa, yNombres, W * 0.32);
  lienzo.fillText(nombreDe(datos.partido.away).toUpperCase(), xFuera, yNombres, W * 0.32);

  const placaAlto = H * 0.17;
  const placaAncho = Math.min(W * 0.32, H * 0.36);
  const placaX = W / 2 - placaAncho / 2;
  const placaY = centroEscudosY - placaAlto / 2;
  const degradado = lienzo.createLinearGradient(placaX, placaY, placaX, placaY + placaAlto);
  degradado.addColorStop(0, "rgba(255, 246, 219, .98)");
  degradado.addColorStop(1, "rgba(222, 174, 66, .96)");
  lienzo.fillStyle = degradado;
  lienzo.beginPath();
  lienzo.roundRect(placaX, placaY, placaAncho, placaAlto, placaAlto * 0.18);
  lienzo.fill();
  lienzo.fillStyle = "#06080d";
  lienzo.font = `900 ${Math.round(placaAlto * 0.62)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(`${datos.marcador.casa} - ${datos.marcador.fuera}`, W / 2, centroEscudosY + 2);

  // La fecha y la hora del partido, entre los dos nombres.
  if (datos.fecha) {
    lienzo.fillStyle = "rgba(159, 176, 196, .95)";
    lienzo.font = `700 ${Math.round(H * 0.022)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(datos.fecha, W / 2, yFecha);
  }

  // Los goles, con la cara de quien los hizo: es lo que pidió el canal.
  lienzo.fillStyle = "#f1c75b";
  lienzo.font = `900 ${Math.round(H * 0.023)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("LOS GOLES", W / 2, yGolesTitulo);

  /*
   * Los goleadores van en dos columnas -los de casa a la izquierda, los del visitante a la derecha- y se
   * muestran hasta TRES por lado. Con mas, la placa se llenaria de nombres, no se leeria nada, y el cuarto
   * renglon cae encima de la franja de auspiciantes: los demas se resumen ("+2 mas") en el renglon que
   * sigue, que queda libre.
   */
  /*
   * LOS GOLEADORES: DOS LISTAS ESPEJO, LAS DOS PEGADAS AL MEDIO.
   *
   * Lo pidio el canal despues de ver la placa: una lista quedaba pegada al borde izquierdo y la otra
   * tirada hacia el centro, y no se veia acomodado. Ahora son una espejo de la otra: la cara de cada
   * jugador va pegada al medio -al lado del resultado- y el texto sale hacia afuera. Asi hay la misma
   * distancia al centro de los dos lados, tenga el lado que tenga mas goles.
   */
  const dibujarGoleadores = (lista: GolAnotado[], lado: "casa" | "fuera") => {
    const filaAlto = filaGol;
    const inicioY = yGolesInicio;
    const radioCara = H * 0.019;
    const aire = H * 0.014; // entre la cara y su texto
    const huecoMedio = W * 0.05; // el aire que queda en el medio, entre las dos listas
    const bordeCasa = W / 2 - huecoMedio / 2;
    const bordeFuera = W / 2 + huecoMedio / 2;
    const anchoMaximo = W * 0.17;
    const centroFila = (indice: number) => inicioY + indice * filaAlto + filaAlto / 2;
    const caraX = (indice: number) => (lado === "casa" ? bordeCasa - radioCara : bordeFuera + radioCara);
    const xExtremo = lado === "casa" ? bordeCasa - radioCara * 2 - aire : bordeFuera + radioCara * 2 + aire;
    const alineacion: CanvasTextAlign = lado === "casa" ? "right" : "left";

    if (lista.length === 0) {
      lienzo.fillStyle = "rgba(159, 176, 196, .9)";
      lienzo.font = `700 ${Math.round(H * 0.022)}px Inter, system-ui, sans-serif`;
      lienzo.textAlign = alineacion;
      lienzo.fillText("Sin goles", xExtremo, centroFila(0));
      lienzo.textAlign = "center";
      return;
    }

    // Tres por lado: el cuarto renglon ya chocaria con la franja de auspiciantes de abajo.
    lista.slice(0, 3).forEach((gol, indice) => {
      const filaY = centroFila(indice);
      const cara = caraX(indice);
      const foto = gol.photoUrl ? datos.retratos.get(gol.photoUrl) : undefined;
      if (foto?.complete && foto.naturalWidth > 0) {
        dibujarRetrato(lienzo, foto, cara, filaY, radioCara);
      } else {
        lienzo.beginPath();
        lienzo.arc(cara, filaY, radioCara, 0, Math.PI * 2);
        lienzo.fillStyle = "rgba(241, 199, 91, .18)";
        lienzo.fill();
        lienzo.strokeStyle = "rgba(241, 199, 91, .5)";
        lienzo.lineWidth = 1;
        lienzo.stroke();
        lienzo.textAlign = "center";
        lienzo.fillStyle = "#fff8e6";
        lienzo.font = `900 ${Math.round(radioCara * 1.1)}px Inter, system-ui, sans-serif`;
        lienzo.fillText(getPlayerInitials({ display_name: gol.nombre }), cara, filaY + 1);
      }

      const nombre = gol.nombre ? (gol.numero !== null ? `${gol.numero} · ${gol.nombre}` : gol.nombre) : "—";
      const textoMinuto = gol.minuto === null ? "" : `${gol.minuto}'`;
      // El ancho que ocupa el nombre dibujado, para poder poner el minuto justo al lado (de cada lado,
      // del lado del medio).
      lienzo.font = `900 ${Math.round(H * 0.024)}px Inter, system-ui, sans-serif`;
      const anchoMinuto = textoMinuto ? lienzo.measureText(textoMinuto).width : 0;
      lienzo.font = `700 ${Math.round(H * 0.024)}px Inter, system-ui, sans-serif`;
      const anchoNombre = Math.min(
        Math.max(anchoMaximo - anchoMinuto, H * 0.05),
        lienzo.measureText(nombre).width
      );

      lienzo.textAlign = alineacion;
      if (lado === "casa") {
        // El nombre primero, y el minuto entre el nombre y la cara (que es la que esta al medio).
        const fin = cara - radioCara - aire;
        lienzo.fillStyle = "#fff8e6";
        lienzo.font = `700 ${Math.round(H * 0.024)}px Inter, system-ui, sans-serif`;
        lienzo.fillText(nombre, fin, filaY, anchoMaximo);
        if (textoMinuto) {
          lienzo.fillStyle = "#f1c75b";
          lienzo.font = `900 ${Math.round(H * 0.024)}px Inter, system-ui, sans-serif`;
          lienzo.fillText(textoMinuto, fin - anchoNombre - aire * 0.6, filaY);
        }
      } else {
        // Espejo: el minuto primero y el nombre hacia afuera.
        const arranque = cara + radioCara + aire;
        if (textoMinuto) {
          lienzo.fillStyle = "#f1c75b";
          lienzo.font = `900 ${Math.round(H * 0.024)}px Inter, system-ui, sans-serif`;
          lienzo.fillText(textoMinuto, arranque, filaY);
        }
        lienzo.fillStyle = "#fff8e6";
        lienzo.font = `700 ${Math.round(H * 0.024)}px Inter, system-ui, sans-serif`;
        lienzo.fillText(nombre, arranque + anchoMinuto + (textoMinuto ? aire * 0.6 : 0), filaY, anchoMaximo - anchoMinuto);
      }
      lienzo.textAlign = "center";
    });

    if (lista.length > 3) {
      lienzo.fillStyle = "rgba(159, 176, 196, .9)";
      lienzo.font = `700 ${Math.round(H * 0.022)}px Inter, system-ui, sans-serif`;
      lienzo.textAlign = alineacion;
      lienzo.fillText(`+${lista.length - 3} más`, xExtremo, centroFila(3));
      lienzo.textAlign = "center";
    }
  };

  dibujarGoleadores(
    datos.goles.filter((gol) => gol.lado === "casa"),
    "casa"
  );
  dibujarGoleadores(
    datos.goles.filter((gol) => gol.lado === "fuera"),
    "fuera"
  );

  /*
   * LA FRANJA DE LOS AUSPICIANTES: UN LUGAR PROPIO, CON SU CARTEL.
   *
   * Antes iban sueltos contra el borde de abajo (a 0.94 del alto) sin fondo, y quedaban fuera de la
   * pantalla: los tapaba la barra del reproductor. Ahora es una franja dedicada, con su cartel y su
   * rótulo, y adentro cada auspiciante sobre una plaqueta clara: así se leen aunque el logo sea oscuro,
   * y no hace falta que sean enormes.
   *
   * Y se muestran TODOS, también los que no tienen logo cargado -con su nombre-. Antes se filtraban los
   * que no tenían imagen: un auspiciante sin logo desaparecía de la placa, justo lo contrario de lo que
   * se busca.
   */
  const franjaAlto = H * 0.075;
  const franjaY = limiteAbajo - franjaAlto;
  const franjaX = W * 0.11;
  const franjaAncho = W * 0.78;
  const franjaPad = franjaAlto * 0.34;
  const centroFranja = franjaY + franjaAlto / 2;

  lienzo.fillStyle = "rgba(6, 10, 18, .58)";
  lienzo.beginPath();
  lienzo.roundRect(franjaX, franjaY, franjaAncho, franjaAlto, franjaAlto * 0.32);
  lienzo.fill();
  lienzo.strokeStyle = "rgba(241, 199, 91, .26)";
  lienzo.lineWidth = 1.5;
  lienzo.beginPath();
  lienzo.roundRect(franjaX, franjaY, franjaAncho, franjaAlto, franjaAlto * 0.32);
  lienzo.stroke();

  lienzo.textAlign = "left";
  lienzo.fillStyle = "#f1c75b";
  lienzo.font = `900 ${Math.round(H * 0.023)}px Inter, system-ui, sans-serif`;
  const rotulo = datos.auspiciantes.length > 0 ? "CON EL APOYO DE" : "FULBITO";
  lienzo.fillText(rotulo, franjaX + franjaPad, centroFranja);

  // La línea que separa el rótulo de los auspiciantes.
  const lineaX = franjaX + franjaPad + lienzo.measureText(rotulo).width + franjaPad * 0.8;
  lienzo.strokeStyle = "rgba(241, 199, 91, .22)";
  lienzo.lineWidth = 1;
  lienzo.beginPath();
  lienzo.moveTo(lineaX, franjaY + franjaAlto * 0.24);
  lienzo.lineTo(lineaX, franjaY + franjaAlto * 0.76);
  lienzo.stroke();

  // Los auspiciantes: plaqueta clara con el logo, y si no hay logo, el nombre.
  const chipAlto = franjaAlto * 0.64;
  const chipGap = franjaPad * 0.7;
  const chipFuente = Math.round(H * 0.021);
  const desde = lineaX + franjaPad * 0.8;
  const hasta = franjaX + franjaAncho - franjaPad;

  lienzo.font = `800 ${chipFuente}px Inter, system-ui, sans-serif`;
  const tieneLogo = (tienda: { imagen: HTMLImageElement | null; nombre: string }) =>
    Boolean(tienda.imagen?.complete && (tienda.imagen?.naturalWidth ?? 0) > 0);
  const anchoDe = (tienda: { imagen: HTMLImageElement | null; nombre: string }) =>
    tieneLogo(tienda)
      ? chipAlto * 2.3
      : Math.min(chipAlto * 3.6, lienzo.measureText(tienda.nombre || "Auspiciante").width + chipAlto * 0.6);

  let x = desde;
  let mostrados = 0;
  for (const tienda of datos.auspiciantes) {
    const ancho = anchoDe(tienda);
    // Al "+N" se le reserva su lugar: no se muestra uno a medias ni se come el aviso de los que faltan.
    const quedan = datos.auspiciantes.length - mostrados - 1;
    const reserva = quedan > 0 ? chipGap + chipFuente * 3 : 0;
    if (x + ancho > hasta - reserva) break;

    const conLogo = tieneLogo(tienda);
    lienzo.beginPath();
    lienzo.roundRect(x, centroFranja - chipAlto / 2, ancho, chipAlto, chipAlto * 0.24);
    lienzo.fillStyle = conLogo ? "rgba(255, 248, 230, .94)" : "rgba(255, 248, 230, .12)";
    lienzo.fill();

    if (conLogo && tienda.imagen) {
      lienzo.save();
      lienzo.beginPath();
      lienzo.roundRect(x, centroFranja - chipAlto / 2, ancho, chipAlto, chipAlto * 0.24);
      lienzo.clip();
      lienzo.drawImage(
        tienda.imagen,
        x + chipAlto * 0.16,
        centroFranja - chipAlto * 0.34,
        ancho - chipAlto * 0.32,
        chipAlto * 0.68
      );
      lienzo.restore();
    } else {
      lienzo.fillStyle = "#fff8e6";
      lienzo.font = `800 ${chipFuente}px Inter, system-ui, sans-serif`;
      lienzo.textAlign = "center";
      lienzo.fillText(tienda.nombre || "Auspiciante", x + ancho / 2, centroFranja + 1, ancho - chipAlto * 0.3);
      lienzo.textAlign = "left";
    }
    x += ancho + chipGap;
    mostrados += 1;
  }

  if (mostrados < datos.auspiciantes.length) {
    lienzo.fillStyle = "rgba(159, 176, 196, .95)";
    lienzo.font = `800 ${chipFuente}px Inter, system-ui, sans-serif`;
    lienzo.fillText(`+${datos.auspiciantes.length - mostrados}`, x, centroFranja + 1);
  }
  if (datos.auspiciantes.length === 0) {
    // Sin tiendas cargadas queda la dirección de la app: es la marca igual.
    lienzo.fillStyle = "rgba(159, 176, 196, .95)";
    lienzo.font = `800 ${Math.round(H * 0.022)}px Inter, system-ui, sans-serif`;
    lienzo.fillText("fulbitoarena.com.ar", desde, centroFranja + 1);
  }
  lienzo.textAlign = "center";

  lienzo.restore();
}

/**
 * Espera a que las imagenes esten cargadas, con un techo de tiempo.
 *
 * Sirve para que la imagen que se comparte salga con los escudos ya puestos y no con huecos: si alguna
 * tarda, se dibuja igual lo que haya (nunca se cuelga esperando una imagen).
 */
async function esperarImagenes(imagenes: Array<HTMLImageElement | null | undefined>, tiempoMaximoMs = 2500) {
  const pendientes = imagenes.filter(
    (imagen): imagen is HTMLImageElement => imagen !== null && imagen !== undefined && !imagen.complete
  );
  if (pendientes.length === 0) return;
  await Promise.race([
    Promise.all(
      pendientes.map(
        (imagen) =>
          new Promise<void>((listo) => {
            imagen.addEventListener("load", () => listo(), { once: true });
            imagen.addEventListener("error", () => listo(), { once: true });
          })
      )
    ),
    new Promise<void>((listo) => window.setTimeout(listo, tiempoMaximoMs))
  ]);
}

function relojDe(segundos: number) {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos % 60;
  return `${String(minutos).padStart(2, "0")}:${String(resto).padStart(2, "0")}`;
}

export function PhoneBroadcast({
  auspiciantes,
  matchId,
  partidoInicial,
  puenteDePrueba,
  version = "",
  youtubeConectado = false
}: {
  /** Las tiendas publicadas en la app, para el banner de auspiciantes de la pantalla de arranque. */
  auspiciantes?: Auspiciante[];
  /** Si el canal de YouTube de Fulbito ya esta conectado: recien ahi se puede elegir ese destino. */
  youtubeConectado?: boolean;
  matchId: string;
  partidoInicial: LiveOverlaySnapshot;
  /** Solo para las pruebas locales: si viene, se usa esta direccion en vez de pedirla al servidor. */
  puenteDePrueba?: string;
  /**
   * La version del codigo que se esta usando (los primeros caracteres del commit).
   *
   * Esta pantalla se puede quedar con una version vieja guardada por el service worker, y desde afuera no
   * hay forma de saber cual esta corriendo: mostrarla aca hace que se vea de un vistazo. Nacio de un caso
   * real -se corrigio el cartel y el resultado, y la pantalla siguio dias con el cartel viejo sin que
   * nadie pudiera notarlo-.
   */
  version?: string;
}) {
  const contenedorRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const equipoRef = useRef<RTCPeerConnection | null>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);

  /*
   * LA REPETICION INSTANTANEA.
   *
   * La pantalla graba lo que va dibujando mientras esta al aire -o sea, lo que sale al canal- y lo guarda en
   * TRAMOS COMPLETOS de dos segundos y medio, los ultimos treinta. Cuando hay un gol, se arman con esos
   * tramos la jugada y el festejo, y eso se pasa en el lugar del vivo. Entra con el golpe de marca (ver
   * `dibujarBumperGolpe`), asi el corte entre el vivo y el video no se nota.
   *
   * El que filma sigue viendo la camara en vivo mientras la repeticion sale al aire (ver `enviar__camara`):
   * el tiene que poder seguir filmando, no quedarse mirando la repeticion.
   */
  const trozosRef = useRef<Array<{ t: number; dato: Blob }>>([]);
  const grabadorRef = useRef<MediaRecorder | null>(null);
  const fuenteParaRepeticionRef = useRef<MediaStream | null>(null);
  const tipoDeRepeticionRef = useRef<string>("video/webm");
  const temporizadorRef = useRef<number | null>(null);
  /**
   * Los goles que todavia no salieron al aire, EN ORDEN: una cola, no una casilla.
   *
   * Era UNA sola casilla y cada gol la pisaba sin preguntar. Con dos goles seguidos, el momento del
   * primero se perdia y ese gol se quedaba sin su repeticion: la del segundo mira 9 segundos hacia
   * atras y muchas veces los muestra a los dos juntos, asi que la falta no se notaba. Con la cola, cada
   * gol guarda SU momento y sale el suyo.
   */
  /*
   * LA COLA DE REPETICIONES: CADA GOL ESPERA SU TURNO CON SU CLIP YA APARTADO.
   *
   * POR QUE NO ALCANZABA CON GUARDAR LA HORA DEL GOL. El video se guarda en tramos de 5 segundos y el
   * buffer solo conserva los ultimos 30 segundos (`repeticionGuardaMs`). La ventana de un gol es de 13
   * segundos (9 antes, 4 despues), asi que un gol se puede repetir mientras pasen menos de 30 segundos
   * desde que lo metieron. Y como cada repeticion ocupa la pantalla 18,7 segundos (13 s a 0,75x mas la
   * cortina), la cola se drena MAS LENTO de lo que se llena cuando hay goles seguidos:
   *
   *     gol 1  -> sale a los 4 s                                    ok
   *     gol 2  -> espera, sale a los ~23 s  -> su ventana ya no esta entera, pero el gol si   ok
   *     gol 3  -> espera, sale a los ~42 s  -> su gol quedo a 42 s: EL BUFFER YA LO TIR0        SE PIERDE
   *
   * O sea: con tres goles en menos de un minuto, el tercero se quedaba sin repeticion -y con un mensaje que
   * decia "todavia no hay jugada grabada", que ademas era mentira-. Con diez goles en un partido tranquilo
   * nunca pasa; con un partido loco, si.
   *
   * LA SOLUCION: APARTAR EL CLIP CUANDO EXISTE ENTERO, NO CUANDO LE TOCA EL TURNO.
   *
   * Cuando un gol cumple sus 4 segundos, su ventana esta completa en el buffer. En ese momento se APARTAN
   * los tramos de ese gol y se guardan CON EL, en la cola. Como los tramos son los mismos objetos
   * inmutables que el buffer iba a descartar, apartarlos no copia ni un byte de video: solo mantiene vivo
   * el pedazo. Asi la cola puede ser larga -diez goles seguidos- y cada uno reproduce su clip entero,
   * porque el material ya esta reservado y nadie se lo lleva.
   *
   * Y si alguno se quedo sin material igual -porque el telefono se quedo sin cuadros un rato-, sale de la
   * cola al instante con un aviso cierto, en lugar de frenar a los que vienen atras.
   */
  const golesPendientesRef = useRef<Array<{ gol: number; tramos: Array<{ t: number; dato: Blob }> | null }>>([]);
  const repeticionRef = useRef<{
    /** Cuando arranca la cortina de entrada. */
    golpe: number;
    /** Cuando el logotipo tapa el cuadro: ahi la pantalla cambia al video de la repeticion. */
    entradaMedio: number;
    /** Cuando arranca la cortina de salida. */
    salidaInicio: number;
    /** Cuando el logotipo vuelve a tapar: ahi la pantalla vuelve al vivo. */
    salidaMedio: number;
    /** Cuando termina todo. */
    fin: number;
    video: HTMLVideoElement;
  } | null>(null);
  const [repetiendo, setRepetiendo] = useState(false);
  const [puedeRepetir, setPuedeRepetir] = useState(false);
  // La cancha de noche: el fondo de la placa del resultado.
  const canchaRef = useRef<HTMLImageElement | null>(null);
  // Los escudos de los equipos. Se piden por nuestra propia direccion (ver app/api/live/escudo): si el
  // canvas dibujara una imagen de otro dominio, el navegador lo "marca" y prohibe transmitirlo.
  const escudosRef = useRef<{ casa: HTMLImageElement | null; fuera: HTMLImageElement | null }>({
    casa: null,
    fuera: null
  });
  /*
   * Las tiendas que auspician, ya cargadas como imagen para poder dibujarlas dentro del video. Se piden
   * por NUESTRA direccion (/api/live/escudo): una imagen de otro dominio "marca" el canvas y el navegador
   * prohibiria transmitirlo.
   */
  const auspiciantesRef = useRef<Array<{ nombre: string; imagen: HTMLImageElement | null }>>([]);
  // Cual esta saliendo ahora (y como), y cuando le toca al proximo.
  const auspicianteRef = useRef<{ indice: number; inicio: number; variante: number; lado: number } | null>(null);
  const proximoAuspicianteRef = useRef<number>(45000);
  // La bolsa mezclada de tiendas: de aca sale cual se muestra cada vez (ver `proximaTienda`).
  const bolsaAuspiciantesRef = useRef<number[]>([]);
  /*
   * El cartel de los clubes: cuando esta abierto (mostrando los nombres) y cuando le toca abrirse de
   * nuevo. Son referencias y no estados porque los mira el dibujado, que corre en cada cuadro.
   */
  const aperturaRef = useRef<{ inicio: number; duracion: number } | null>(null);
  const proximaAperturaRef = useRef<number>(overlayAperturaPrimeraMs);
  // El gol que se esta cantando ahora: quien lo hizo (con su cara), en que equipo y desde cuando se ve.
  /*
   * El gol que se esta cantando ahora, con su reloj.
   *
   * La forma la define `lib/gol-tarjeta` (`GolEnPantalla`), que es tambien la que dibuja la carta: asi lo
   * que se arma aca y lo que se pinta alla no pueden separarse. Lo unico que agrega esta pantalla es
   * `inicio`, que es desde cuando se ve -y eso solo lo sabe el reloj del telefono-.
   */
  const golRef = useRef<(GolEnPantalla & { inicio: number }) | null>(null);

  /*
   * EL GOL DEL EQUIPO Y LA MARCA DE LA REPETICION: LA MISMA PILDORA.
   *
   * Es el escudo del clubito y la palabra GOL, y aparece en los dos momentos en que NO hay carta de
   * jugador: cuando se canta el gol y todavia no se sabe quien lo hizo, y mientras corre la repeticion
   * -que es lo que dice de quien fue el gol que se esta viendo de nuevo-.
   *
   * `ms` es lo que dura cada uno: los 9 segundos del gol, o lo que le queda a la repeticion. El avance que
   * dibuja la pildora sale de ahi, asi que las dos duraciones viven en el mismo lugar.
   */
  const golDelEquipoRef = useRef<(GolEnPantalla & { inicio: number; ms: number }) | null>(null);
  /*
   * Las caras de los jugadores ya pedidas, para que el gol salga con la foto puesta.
   *
   * El plantel se conoce desde antes (viene en la grafica): en cuanto se sale al aire se piden las caras
   * de los primeros jugadores de cada equipo por nuestra propia direccion, y cuando alguien mete un gol
   * su cara ya esta cargada. Si no llegara a tiempo, el banner sale igual con las iniciales y la foto
   * entra cuando llega: NUNCA se espera a la foto para cantar el gol.
   */
  const retratosRef = useRef<Map<string, HTMLImageElement>>(new Map());
  // La publicacion de YouTube creada para esta transmision: es la que se cierra cuando se corta.
  const publicacionRef = useRef<string>("");
  /*
   * El partido terminado: mientras esto tenga algo, lo que se transmite es la placa del resultado (no la
   * camara con el cartel). Se guarda el marcador y los goles del momento del cierre para que la placa no
   * cambie despues.
   */
  const placaRef = useRef<PlacaFinal | null>(null);
  // Si estamos al aire. Se guarda en una referencia para poder consultarlo desde los avisos del
  // telefono (el giro) sin volver a dibujar la pantalla entera.
  const alAireRef = useRef(false);
  const relojRef = useRef<number | null>(null);
  const inicioRef = useRef<number>(0);
  const pistaVideoRef = useRef<MediaStreamTrack | null>(null);
  const partidoRef = useRef<LiveOverlaySnapshot>(partidoInicial);
  /*
   * Los goles anotados desde esta pantalla, en orden.
   *
   * Se guarda cada gol con lo que hace falta para las tres cosas que dependen de el: deshacer (el lado,
   * para restar uno en ese mismo equipo), el minuto y quien lo hizo (para la placa final). El marcador
   * que manda sigue siendo el del servidor: esto es la lista de lo que paso, no el resultado.
   */
  const golesRef = useRef<GolAnotado[]>([]);
  /*
   * El reloj del partido (lo maneja el que filma) y un "tick" por segundo para que la pantalla lo muestre
   * corriendo. El dibujado lo lee de la referencia, que siempre esta al dia.
   */
  const cronometroRef = useRef<LiveOverlayClock>(overlayRelojInicial);
  const [, setRelojTick] = useState(0);
  // Si hay un gol viajando al servidor: el relevo del marcador lo respeta (ver el relevo, mas abajo).
  const guardandoRef = useRef(false);
  /*
   * EL TECHO DE DATOS DEL VIDEO, Y LO QUE DE VERDAD SE ESTA GASTANDO.
   *
   * El techo baja cuando la placa tapa la camara -es una imagen quieta- y vuelve a subir cuando vuelve el
   * video (ver `ajustarTechoDeVideo`). Y lo que se gasta de verdad se mide del envio y se muestra en el
   * mando: asi el ahorro del entretiempo se ve, en vez de tener que creerle a la calculadora.
   */
  const enviadorRef = useRef<RTCRtpSender | null>(null);
  const techoRef = useRef(3000);
  const [kbpsActuales, setKbpsActuales] = useState<number | null>(null);
  const [estado, setEstado] = useState<Estado>("listo");
  const [detalle, setDetalle] = useState("Tocá el botón y aceptá la cámara.");
  const [zoom, setZoom] = useState(1);
  const [zoomMax, setZoomMax] = useState(0);
  // Las camaras que ve el dispositivo y cual se esta usando (para camaras externas / capturadoras).
  const [camaras, setCamaras] = useState<Array<{ id: string; nombre: string }>>([]);
  const [completa, setCompleta] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [marcador, setMarcador] = useState({
    casa: partidoInicial.home.score,
    fuera: partidoInicial.away.score
  });
  const [guardando, setGuardando] = useState(false);
  // El boton de deshacer tiene que aparecer solo cuando hay algo que deshacer: con una referencia no
  // alcanza, porque el dibujado no se vuelve a hacer solo cuando cambia.
  const [puedeDeshacer, setPuedeDeshacer] = useState(false);
  // La ayuda de "toca + para el gol" se va sola despues del primer gol: no queda tapando el video.
  const [pistaGol, setPistaGol] = useState(true);
  // Cortar de un toque es peligroso: el segundo toque confirma, y a los 4 segundos se olvida.
  const [confirmarCorte, setConfirmarCorte] = useState(false);
  // El primer toque de "Finalizar partido" pregunta; con el segundo se cierra el resultado de verdad.
  const [confirmarFinal, setConfirmarFinal] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  // El partido ya cerrado: la pantalla deja de pedir goles y muestra el resultado y la imagen.
  const [finalizado, setFinalizado] = useState(false);
  /*
   * Cuando el marcador de la base quedo atras de los goles anotados en la pantalla: hay que elegir con
   * cual cerrar. Existe por el caso que reporto el canal (corto la transmision, la retomo, y la base
   * tenia 0-1 cuando el partido habia sido 3-2).
   */
  const [desfasaje, setDesfasaje] = useState<{
    base: { casa: number; fuera: number };
    pantalla: { casa: number; fuera: number };
  } | null>(null);
  // La imagen del resultado, lista para compartir o bajar (se arma al cerrar el partido o al entretiempo).
  const [imagenFinal, setImagenFinal] = useState<{ archivo: File; url: string } | null>(null);
  // La placa que esta en pantalla: la del final del partido o la del entretiempo.
  const [placa, setPlaca] = useState<{ marcador: { casa: number; fuera: number }; nota: string; titulo: string } | null>(
    null
  );
  // El primer toque de "Fin del primer tiempo" pregunta; con el segundo se para el reloj y entra la placa.
  const [confirmarEntretiempo, setConfirmarEntretiempo] = useState(false);
  // Deshacer tambien pregunta: cambia un resultado que ya se esta viendo en el canal.
  const [confirmarDeshacer, setConfirmarDeshacer] = useState(false);
  // La cuenta atras del cierre automatico despues del resultado (ver `armarCierreAutomatico`).
  const [cierreEnSegundos, setCierreEnSegundos] = useState<number | null>(null);
  /*
   * EL FESTEJO Y EL JUGADOR DEL PARTIDO.
   *
   * Al cerrar el resultado se puede seguir diez minutos mas (ver `empezarFestejo`) y poner en pantalla al
   * jugador del partido, medio transparente, mientras los jugadores festejan (ver
   * `dibujarJugadorDelPartido`). El elegido se guarda en una referencia porque lo mira el dibujado.
   */
  const [festejoHasta, setFestejoHasta] = useState<number | null>(null);
  const [festejoRestante, setFestejoRestante] = useState(0);
  const [mvp, setMvp] = useState<{ nombre: string; numero: number | null; photoUrl: string } | null>(null);
  const mvpRef = useRef<{ nombre: string; numero: number | null; photoUrl: string } | null>(null);
  // Los dos desplegables del elegido: de que equipo y que jugador.
  const [mvpEquipo, setMvpEquipo] = useState<"casa" | "fuera">("casa");
  const [mvpJugador, setMvpJugador] = useState("");
  // Si el mando esta escondido: el que transmite ve el video entero, sin controles encima.
  const [mandoOculto, setMandoOculto] = useState(false);
  // Si la pantalla esta de pie con la transmision al aire: se transmite en horizontal, hay que girarlo.
  const [enVertical, setEnVertical] = useState(false);
  /*
   * POR QUE NO SE PUDO GIRAR LA PANTALLA, si no se pudo.
   *
   * Se muestra junto al cartel de "gira el telefono". Nacio del reporte del canal -"giro el telefono y no
   * gira la pantalla"-: el intento fallaba y el error se descartaba en silencio, asi que no habia forma de
   * saber si el problema era del telefono o de la app (ver `prepararPantallaHorizontal`).
   */
  const [giroProblema, setGiroProblema] = useState<string | null>(null);
  // Si ya compartio, para avisarle (y que no toque dos veces creyendo que no funciono).
  const [compartido, setCompartido] = useState<"nada" | "compartido" | "copiado">("nada");
  // Anotar un gol tambien confirma: el primer toque pregunta, el segundo suma. Un roce en el bolsillo
  // no puede cambiar el resultado de un partido.
  const [confirmarGol, setConfirmarGol] = useState<"casa" | "fuera" | null>(null);
  /*
   * DE QUIEN FUE EL GOL.
   *
   * Despues de confirmar el gol se abre esta pregunta: el numero del jugador que lo hizo, elegido entre
   * los que estan cargados en el equipo. El numero se convierte en el nombre (el plantel lo tiene) y el
   * nombre sale en el banner del video. Se puede saltear: ahi el gol se canta con el nombre del equipo.
   */
  const [autorDe, setAutorDe] = useState<"casa" | "fuera" | null>(null);
  const [numeroSuelto, setNumeroSuelto] = useState("");
  // Por cual de los dos canales nuestros sale la transmision: Kick (Fulbito TV) o YouTube (Fulbito LATAM).
  const [canal, setCanal] = useState<"kick" | "youtube">("kick");

  /*
   * COMO SALE EL CUADRO: HORIZONTAL, SIEMPRE.
   *
   * Antes se elegia entre horizontal, vertical y automatico, y se recordaba la ultima eleccion. El canal lo
   * cerro: entre todos los partidos la transmision tiene que verse igual, y de pie el cuadro sale recortado
   * al medio -se pierde mas de la mitad de la cancha-. Asi que ahora es horizontal y nada mas.
   *
   * Al salir al aire se le pide al navegador que gire la pantalla con su propio comando
   * (`screen.orientation.lock`), que es la unica forma de que la CAMARA entregue el cuadro horizontal de
   * verdad y no un recorte del centro. Ese comando pide pantalla completa primero, asi que se pide. Si el
   * navegador se niega -pasa en varios Android, o si la persona cancela-, el cuadro igual sale horizontal
   * (se recorta el centro del video) y queda el cartel que avisa que hay que girar el teléfono.
   */
  /**
   * PONER LA PANTALLA EN HORIZONTAL: UNA SOLA VEZ, EN ORDEN, Y SIN SILENCIOS.
   *
   * El comando del navegador para girar la pantalla (`screen.orientation.lock`) tiene una condicion que no
   * se puede saltear: la pantalla tiene que estar antes en PANTALLA COMPLETA. Lo probamos en el telefono del
   * canal, con la pantalla de transmision abierta, y el navegador contesta exactamente esto:
   *
   *     SecurityError: The page needs to be fullscreen in order to call screen.orientation.lock()
   *
   * Y aca estaba el defecto: en el mismo toque se pedia la pantalla completa DOS veces -una desde el boton
   * de pantalla completa, sobre el contenedor, y otra desde aca, sobre la pagina-, las dos peticiones se
   * pisaban entre si, el comando del giro salia antes de que la pantalla completa estuviera lista y fallaba.
   * Todo el error se descartaba en silencio, asi que la pantalla quedaba de pie y no habia forma de saber
   * por que. Eso es lo que el canal reporto como "giro el telefono y no gira la pantalla".
   *
   * Ahora es UNA sola secuencia, esperada paso por paso: pantalla completa -> giro. Y si algo no se puede,
   * se dice cual de las dos cosas fue, porque de eso depende que se arregle: si el telefono tiene la
   * rotacion automatica apagada, el comando la pasa por encima y no hay problema; pero si el navegador no
   * da la pantalla completa, no hay comando que valga y hay que girarlo a mano.
   */
  async function prepararPantallaHorizontal() {
    const giro = (
      screen as unknown as {
        orientation?: { lock?: (modo: string) => Promise<void>; unlock?: () => void };
      }
    ).orientation;
    let problema = "";

    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      problema = "el navegador no dio la pantalla completa";
    }

    try {
      await giro?.lock?.("landscape");
    } catch {
      /*
       * OJO: A ESTA PROMESA NO SE LE CREE. Se mira la pantalla, no la respuesta.
       *
       * Probado en el telefono del canal, con la app adelante: el comando del giro RECHAZO con
       * "AbortError: A call to screen.orientation.lock() or screen.orientation.unlock() canceled this call"
       * ... y la pantalla QUEDO horizontal igual (landscape-primary, angulo 90) mientras duro la pantalla
       * completa. Ese rechazo es del aviso, no del hecho: pasa porque el navegador ya venia acomodando la
       * orientacion al entrar en pantalla completa.
       *
       * Si se le creyera al error, la app diria "no se pudo girar" con la pantalla ya girada, le pediria al
       * que transmite que la gire a mano -al pedo- y encima no se enteraria nadie de que en realidad si se
       * pudo. Por eso, despues de intentarlo, se espera un momento y se mira como quedo la pantalla.
       */
    }

    const girada = await esperarHorizontal();
    if (girada && !problema) {
      setGiroProblema(null);
      setDetalle("Pantalla horizontal: el vivo sale de costado, con toda la cancha.");
      return true;
    }
    if (girada) {
      // Se giro, aunque la pantalla completa no se pudo: alcanza. No hay nada que pedirle a la persona.
      setGiroProblema(null);
      setDetalle("Pantalla horizontal. El botón de pantalla completa no respondió, pero el vivo sale bien.");
      return true;
    }

    /*
     * No se pudo. Se avisa con el motivo, no con un cartel generico: el que transmite ve la pantalla de pie
     * y necesita saber que el problema es del telefono, no del vivo.
     */
    if (!problema) problema = "el navegador no dejó girar la pantalla";
    setGiroProblema(problema);
    return false;
  }

  /**
   * Espera un momento y dice si la pantalla quedo horizontal DE VERDAD.
   *
   * Se le pregunta al navegador por el estado (`screen.orientation`) y, si no lo informa, por la forma de la
   * pantalla. Es la unica forma de saber si el giro paso, porque la respuesta del comando puede ser un error
   * con la pantalla ya girada (esta explicado arriba).
   */
  async function esperarHorizontal() {
    const giro = (screen as unknown as { orientation?: { type?: string; angle?: number } }).orientation;
    for (let intento = 0; intento < 6; intento += 1) {
      const tipo = giro?.type ?? "";
      const apaisada = tipo.startsWith("landscape") || window.matchMedia("(orientation: landscape)").matches;
      if (apaisada) return true;
      await new Promise((listo) => window.setTimeout(listo, 200));
    }
    return false;
  }

  // El logo de Fulbito, que se dibuja en el video (arriba a la derecha, en el bumper y en la placa final).
  useEffect(() => {
    const imagen = new Image();
    imagen.src = "/assets/logo-fulbito-transparente.png";
    imagen.onload = () => {
      logoRef.current = imagen;
    };
  }, []);

  /*
   * La cancha de noche, para el fondo de la placa del resultado: es el fondo que ya usa la app, asi la
   * placa queda con la misma cara que el resto de Fulbito. Se pide de nuestra propia direccion (es un
   * archivo nuestro), asi que el canvas queda limpio y se puede transmitir y exportar.
   */
  useEffect(() => {
    const imagen = new Image();
    imagen.src = "/assets/arena-stadium-bg-v2.webp";
    imagen.onload = () => {
      canchaRef.current = imagen;
    };
  }, []);

  // Las tiendas que auspician (las publicadas en la app), listas para dibujar: con logo si tienen, y
  // con el nombre si no. Se cargan una vez y quedan en memoria para que aparecer no cueste nada.
  useEffect(() => {
    /*
     * Solo las tiendas publicadas de la app. Se saco el atajo de prueba que permitia dibujar una tienda
     * que no existia: ya no hace falta (la lista sale de la base) y era una puerta de mas.
     */
    const lista = auspiciantes ?? [];
    auspiciantesRef.current = lista.map((tienda) => ({ imagen: null, nombre: tienda.nombre }));
    lista.forEach((tienda, indice) => {
      if (!tienda.logo) return;
      const imagen = new Image();
      imagen.src = `/api/live/escudo?url=${encodeURIComponent(tienda.logo)}`;
      imagen.onload = () => {
        const actual = auspiciantesRef.current[indice];
        if (actual) actual.imagen = imagen;
      };
    });
  }, [auspiciantes]);

  // Los escudos del partido, listos para dibujar en el cartel.
  useEffect(() => {
    const cargar = (badgeUrl?: string | null) => {
      if (!badgeUrl) return null;
      const imagen = new Image();
      imagen.src = `/api/live/escudo?url=${encodeURIComponent(badgeUrl)}`;
      return imagen;
    };
    escudosRef.current = {
      casa: cargar(partidoInicial.home.badgeUrl),
      fuera: cargar(partidoInicial.away.badgeUrl)
    };
  }, [partidoInicial.home.badgeUrl, partidoInicial.away.badgeUrl]);

  /*
   * Los goles del partido que este telefono ya tenia guardados.
   *
   * Se leen al abrir la pantalla: si la transmision se corto y se retoma (o se recargo la pagina), la
   * lista sigue ahi y la placa del resultado muestra el partido entero, no el ultimo ratito.
   */
  useEffect(() => {
    golesRef.current = leerGolesGuardados(matchId);
    setPuedeDeshacer(golesRef.current.length > 0);
    cronometroRef.current = leerRelojGuardado(matchId);
  }, [matchId]);

  /*
   * El reloj corre en pantalla: uno por segundo alcanza para que se vea avanzar (el dibujado lo lee de la
   * referencia en cada cuadro, asi que no pierde precision por esto).
   */
  useEffect(() => {
    const reloj = window.setInterval(() => {
      if (cronometroRef.current.runningSinceMs !== null) setRelojTick((valor) => valor + 1);
    }, 1000);
    return () => window.clearInterval(reloj);
  }, []);

  // El marcador se relee cada pocos segundos: si otro lo cambia, esta pantalla se entera.
  useEffect(() => {
    const reloj = window.setInterval(() => {
      void (async () => {
        try {
          const respuesta = await fetch(`/api/live/overlay/${matchId}`, { cache: "no-store" });
          if (!respuesta.ok) return;
          const datos = (await respuesta.json()) as LiveOverlaySnapshot;
          if (datos?.home && datos?.away) {
            /*
             * Mientras un gol se esta guardando, el marcador de la pantalla manda.
             *
             * Si el relevo pisara el numero justo en ese momento, el video volveria al marcador viejo
             * apenas se canta el gol (y despues, cuando el servidor confirma, ya coinciden los dos y
             * nadie lo arregla hasta el proximo relevo). Todo lo demas -los nombres, los planteles, el
             * estado- si viene del servidor.
             */
            const enVuelo = guardandoRef.current;
            const casa = enVuelo ? partidoRef.current.home.score : datos.home.score;
            const fuera = enVuelo ? partidoRef.current.away.score : datos.away.score;
            partidoRef.current = {
              ...datos,
              home: { ...datos.home, score: casa },
              away: { ...datos.away, score: fuera }
            };
            if (!enVuelo) setMarcador({ casa: datos.home.score, fuera: datos.away.score });
            // El plantel tambien puede cambiar (alguien carga una foto): se dejan pedidas las que falten.
            precargarRetratos(datos);
          }
        } catch {
          // Sin red queda el ultimo marcador bueno: nunca se inventa un resultado.
        }
      })();
    }, overlayPollMs);
    return () => window.clearInterval(reloj);
  }, [matchId]);

  // El reloj de "al aire" y el estado de pantalla completa.
  useEffect(() => {
    if (estado !== "al-aire") return;
    const reloj = window.setInterval(() => setSegundos((valor) => valor + 1), 1000);
    return () => window.clearInterval(reloj);
  }, [estado]);

  useEffect(() => {
    const mirar = () => setCompleta(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", mirar);
    return () => document.removeEventListener("fullscreenchange", mirar);
  }, []);

  // La pregunta de "¿cortar?" se olvida sola: si no, el boton queda armado y el proximo roce corta.
  useEffect(() => {
    if (!confirmarCorte) return;
    const reloj = window.setTimeout(() => setConfirmarCorte(false), 4000);
    return () => window.clearTimeout(reloj);
  }, [confirmarCorte]);

  // Y la de "¿fin del primer tiempo?", igual: para el reloj y saca una placa, no puede quedar armada.
  useEffect(() => {
    if (!confirmarEntretiempo) return;
    const reloj = window.setTimeout(() => setConfirmarEntretiempo(false), 4000);
    return () => window.clearTimeout(reloj);
  }, [confirmarEntretiempo]);

  // La de deshacer, igual: cambia el resultado, no puede quedar armada esperando un roce.
  useEffect(() => {
    if (!confirmarDeshacer) return;
    const reloj = window.setTimeout(() => setConfirmarDeshacer(false), 4000);
    return () => window.clearTimeout(reloj);
  }, [confirmarDeshacer]);

  /*
   * LA CUENTA ATRAS DEL CIERRE AUTOMATICO.
   *
   * Un paso por segundo; al llegar a cero se corta de verdad (ver `armarCierreAutomatico`). El que quiere
   * seguir filmando lo decide desde el mando, con dos salidas que dicen lo que hacen: "Seguir filmando el
   * festejo" -levanta la placa y devuelve la camara- o "Cortar ahora".
   */
  /*
   * EL FESTEJO CORRE EN PANTALLA, y al terminarse la transmision se corta sola. Al lado del reloj del
   * partido se ve cuanto queda, y "Cortar" esta siempre a mano: no hay que esperar los diez minutos.
   */
  useEffect(() => {
    if (festejoHasta === null) return;
    const mirar = () => {
      const resta = festejoHasta - Date.now();
      setFestejoRestante(Math.max(0, resta));
      if (resta <= 0) {
        setFestejoHasta(null);
        void cortar(true);
      }
    };
    mirar();
    const reloj = window.setInterval(mirar, 1000);
    return () => window.clearInterval(reloj);
  }, [festejoHasta]);

  useEffect(() => {
    if (cierreEnSegundos === null) return;
    if (cierreEnSegundos <= 0) {
      setCierreEnSegundos(null);
      void cortar(true);
      return;
    }
    const reloj = window.setTimeout(() => setCierreEnSegundos((valor) => (valor === null ? null : valor - 1)), 1000);
    return () => window.clearTimeout(reloj);
  }, [cierreEnSegundos]);

  /*
   * LO QUE SE ESTA GASTANDO DE VERDAD.
   *
   * Se mide del propio envio -cuantos bytes salieron en el ultimo tramo- y se muestra en el mando. Es el
   * dato que deja ver cuanto baja el gasto mientras la placa esta en pantalla, sin tener que creerle a la
   * calculadora.
   */
  useEffect(() => {
    if (estado !== "al-aire") return;
    let anterior: { bytes: number; cuando: number } | null = null;
    const reloj = window.setInterval(() => {
      void (async () => {
        const enviador = enviadorRef.current;
        if (!enviador || typeof enviador.getStats !== "function") return;
        try {
          const informe = await enviador.getStats();
          let bytes = 0;
          informe.forEach((linea) => {
            const fila = linea as { bytesSent?: number; type?: string };
            if (fila.type === "outbound-rtp") bytes += Number(fila.bytesSent ?? 0);
          });
          const ahora = Date.now();
          if (anterior && ahora > anterior.cuando) {
            const kbps = Math.round(((bytes - anterior.bytes) * 8) / (ahora - anterior.cuando));
            setKbpsActuales(kbps > 0 ? kbps : 0);
          }
          anterior = { bytes, cuando: ahora };
        } catch {
          // Sin informe no se muestra el dato: es un dato, no una alarma.
        }
      })();
    }, 5000);
    return () => window.clearInterval(reloj);
  }, [estado]);

  /*
   * SE TRANSMITE EN HORIZONTAL.
   *
   * La pantalla se gira sola al salir al aire, pero hay navegadores que no lo permiten. Si el telefono
   * queda de pie con el vivo saliendo, se avisa con un cartel: en horizontal entra toda la cancha, y de pie
   * el cuadro sale recortado al medio.
   */
  useEffect(() => {
    const medio = window.matchMedia("(orientation: portrait)");
    const mirar = () => setEnVertical(medio.matches);
    mirar();
    medio.addEventListener("change", mirar);
    return () => medio.removeEventListener("change", mirar);
  }, []);

  // La pregunta de "¿anotar el gol?" tambien se olvida sola, para que no quede un boton armado.
  useEffect(() => {
    if (!confirmarGol) return;
    const reloj = window.setTimeout(() => setConfirmarGol(null), 4000);
    return () => window.clearTimeout(reloj);
  }, [confirmarGol]);

  // Y la de "¿finalizar el partido?", igual: cierra un resultado, no puede quedar armada.
  useEffect(() => {
    if (!confirmarFinal) return;
    const reloj = window.setTimeout(() => setConfirmarFinal(false), 4000);
    return () => window.clearTimeout(reloj);
  }, [confirmarFinal]);

  // Al aire queda anotado tambien en la referencia, que es lo que mira el aviso del giro.
  useEffect(() => {
    alAireRef.current = estado === "al-aire";
  }, [estado]);

  /*
   * El cuadro cambia de forma: vertical (720x1280) u horizontal (1280x720).
   *
   * Manda la CAMARA, no la pantalla. Si el telefono entrega el video horizontal (porque se giro, o
   * porque el navegador no acompana el giro: pasa en varios Android con el bloqueo de rotacion), el
   * cuadro tiene que ir horizontal igual. Antes mandaba la pantalla y, al girar el telefono, el video
   * salia torcido y el cartel quedaba en el lugar de siempre.
   */
  useEffect(() => {
    const medio = window.matchMedia("(orientation: portrait)");
    const ajustar = () => {
      const cuadro = canvasRef.current;
      if (!cuadro) return;
      const camara = videoRef.current?.srcObject;
      const pista = camara instanceof MediaStream ? camara.getVideoTracks()[0] : null;
      const ajustes = (pista?.getSettings?.() ?? {}) as MediaTrackSettings;
      /*
       * EL CUADRO QUE SALE AL AIRE ES SIEMPRE HORIZONTAL (1280x720), sin importar como este el telefono.
       *
       * Antes esto dependia de una eleccion del que transmite (horizontal, vertical o automatico). El canal
       * lo cerro: entre todos los partidos la transmision tiene que verse igual. Si el telefono esta de pie,
       * el video entra recortado al medio -se pierde cancha-, y por eso ademas se le pide al telefono que
       * gire (ver `prepararPantallaHorizontal`).
       */
      cuadro.width = 1280;
      cuadro.height = 720;

      /*
       * Al girar tambien se pide pantalla completa: asi el video se agranda y no queda con franjas.
       * Algunos navegadores solo la dan con un toque previo de la persona; si la rechazan, no pasa nada
       * (la pantalla queda igual que estaba).
       */
      if (alAireRef.current && document.fullscreenEnabled && !document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
    };
    ajustar();
    medio.addEventListener("change", ajustar);
    // Estos dos avisan cuando el aparato se gira aunque el navegador tarde en reacomodar la pantalla.
    window.addEventListener("orientationchange", ajustar);
    window.addEventListener("resize", ajustar);
    return () => {
      medio.removeEventListener("change", ajustar);
      window.removeEventListener("orientationchange", ajustar);
      window.removeEventListener("resize", ajustar);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (relojRef.current !== null) window.cancelAnimationFrame(relojRef.current);
      equipoRef.current?.close();
      const origen = videoRef.current?.srcObject;
      if (origen instanceof MediaStream) origen.getTracks().forEach((pista) => pista.stop());
    };
  }, []);

  /** Pide pantalla completa: en el telefono, ademas, se van las barras del navegador. */
  async function alternarPantallaCompleta() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await contenedorRef.current?.requestFullscreen();
      }
    } catch {
      // Si el telefono no lo permite, se sigue transmitiendo igual: no se rompe nada.
    }
  }

  /** Le pide al navegador H.264 primero: es lo que el puente puede reenviar por RTMP. */
  function preferirH264(equipo: RTCPeerConnection) {
    const codecs = RTCRtpSender.getCapabilities("video")?.codecs ?? [];
    const h264 = codecs.filter((codec) => codec.mimeType.toLowerCase() === "video/h264");
    if (!h264.length) return;
    const resto = codecs.filter((codec) => codec.mimeType.toLowerCase() !== "video/h264");
    for (const transceptor of equipo.getTransceivers()) {
      if (transceptor.sender.track?.kind === "video" && "setCodecPreferences" in transceptor) {
        transceptor.setCodecPreferences([...h264, ...resto]);
      }
    }
  }

  /** Pide una camara concreta y la deja andando en el <video>. Devuelve la pista de video. */
  async function abrirCamara(restriccion: MediaTrackConstraints) {
    const anterior = videoRef.current?.srcObject;
    if (anterior instanceof MediaStream) anterior.getTracks().forEach((pista) => pista.stop());

    /* LA CALIDAD DEL VIVO SE DEFINE ACA.
       El video: 720p y con la tasa de cuadros limitada a 30. Pedir 60 no se ve mejor en un canal de
       barrio y come micro, bateria y subida -justo lo que tiene que estar libre para que no se corte-.
       El audio: se toma con las correcciones puestas. En una cancha hay viento, gente y un eco natural;
       sin esto, el micro amplifica todo eso y el partido se escucha mal. En MONO (channelCount 1)
       porque en un partido no hay nada que ubicar en el espacio, y ocupa la mitad. */
    const camara = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, ...restriccion },
      audio: {
        autoGainControl: true,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true
      }
    });
    const video = videoRef.current;
    if (!video) throw new Error("No se pudo preparar la pantalla.");
    video.srcObject = camara;
    await video.play();

    const pista = camara.getVideoTracks()[0] ?? null;
    pistaVideoRef.current = pista;

    /*
     * El cuadro sigue a la camara en el mismo momento en que se abre: si el telefono entrega el video
     * horizontal (telefono girado, o rotacion bloqueada y el navegador no acompana), la transmision sale
     * horizontal. Sin esto quedaba el cuadro vertical de antes y el video se veia torcido.
     */
    const cuadro = canvasRef.current;
    const ajustes = (pista?.getSettings?.() ?? {}) as MediaTrackSettings;
    const anchoCamara = Number(ajustes.width ?? 0);
    const altoCamara = Number(ajustes.height ?? 0);
    if (cuadro && anchoCamara && altoCamara) {
      // Siempre horizontal, igual que al arrancar (ver el comentario de arriba y `prepararPantallaHorizontal`).
      cuadro.width = 1280;
      cuadro.height = 720;
    }
    const capacidades = (pista?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { zoom?: { max?: number } };
    setZoomMax(Number(capacidades.zoom?.max ?? 0));
    setZoom(1);
    return camara;
  }

  /**
   * A donde se manda el ofrecimiento de video.
   *
   * En produccion es una ruta NUESTRA: ahi el servidor verifica el permiso y le agrega el usuario y la
   * clave del puente. El navegador nunca ve esas credenciales, y el puente no necesita certificado,
   * porque el telefono habla con una direccion segura de la app.
   */
  function urlDelApreton() {
    if (puenteDePrueba) return puenteDePrueba;
    // El canal viaja en el pedido: el puente publica en el camino que le toca (Kick o YouTube).
    return `/api/live/puente/whip?matchId=${encodeURIComponent(matchId)}&canal=${canal}`;
  }

  /**
   * Compartir el partido para que lo vean: abre el menu del telefono, donde estan WhatsApp, Instagram,
   * TikTok, Facebook y lo que tenga instalado. Si el telefono no tiene ese menu, deja el enlace copiado
   * (y abajo queda el boton de WhatsApp, que anda en todos).
   */
  async function compartir() {
    const texto = `¡Mirá el partido en vivo! ${nombreCasa} vs ${nombreFuera}, por Fulbito TV`;
    try {
      if (navigator.share) {
        await navigator.share({ text: `${texto} ${fulbitoKickChannelUrl}`, title: "Fulbito TV", url: fulbitoKickChannelUrl });
        setCompartido("compartido");
        return;
      }
      await navigator.clipboard.writeText(`${texto} ${fulbitoKickChannelUrl}`);
      setCompartido("copiado");
    } catch {
      // Si cierra el menu sin elegir nada, no hay nada que avisar.
    }
  }

  async function empezar() {
    try {
      setEstado("conectando");
      setDetalle("Pidiendo la cámara…");
      /*
       * LA PANTALLA COMPLETA Y EL GIRO, EN EL MISMO TOQUE Y EN UNA SOLA SECUENCIA.
       *
       * Va aca y no en el boton de pantalla completa porque el navegador solo lo permite con un toque de la
       * persona, y este es el toque: despues del primer "await" ya no vale. Y va UNA sola vez: antes se
       * pedia dos veces -desde dos lugares distintos- y las peticiones se pisaban entre si (ver
       * `prepararPantallaHorizontal`).
       */
      void prepararPantallaHorizontal();

      const camara = await abrirCamara({ facingMode: { ideal: "environment" } });
      await listarCamaras();

      const video = videoRef.current;
      const cuadro = canvasRef.current;
      if (!video || !cuadro) throw new Error("No se pudo preparar la pantalla.");
      const lienzo = cuadro.getContext("2d");
      if (!lienzo) throw new Error("El teléfono no soporta el dibujado del cartel.");

      inicioRef.current = Date.now();
      // Se sale al aire limpio: el cartel chico y sin el banner de un gol de la transmision anterior.
      aperturaRef.current = null;
      proximaAperturaRef.current = overlayAperturaPrimeraMs;
      golRef.current = null;
      // Y se dejan pedidas las caras del plantel: cuando haya un gol, la foto ya esta.
      precargarRetratos(partidoRef.current);
      /*
       * Si se vuelve a salir al aire con el partido ya finalizado (se corto y se retomo), la placa del
       * resultado sigue en pantalla. El "inicio" se vuelve a sellar porque el reloj del dibujado arranca
       * de cero otra vez: si no, la placa quedaria invisible.
       */
      if (placaRef.current) placaRef.current.inicio = 0;
      // Los goles anotados no se pierden al cortar y retomar: siguen siendo los del mismo partido, y son
      // los que salen en la placa del resultado.
      setPuedeDeshacer(golesRef.current.length > 0);

      // Lo que se transmite es el canvas: ahi van la camara, el cartel, el logo y el bumper juntos.
      const dibujar = () => {
        const ancho = cuadro.width;
        const alto = cuadro.height;
        /*
         * MIENTRAS HAY REPETICION, LO QUE SALE AL CANAL ES LA REPETICION.
         *
         * La camara no se toca: sigue andando y el que filma la sigue viendo. Lo unico que cambia es lo que
         * se dibuja: en lugar de la imagen de ahora, va el video de los ultimos segundos. Cuando el video
         * termina, vuelve el vivo solo.
         */
        const repeticion = repeticionRef.current;
        const ahora = Date.now();
        /*
         * EL GOL ESPERA SU REPETICION: CUANDO EL FESTEJO YA PASO, SALE AL AIRE SOLA.
         *
         * No sale en el instante del gol -primero se canta el gol, que es la noticia- y sale con el cierre
         * adentro: por eso se espera. El que filma no toca nada mas que el boton de gol.
         */
         /*
          * SI HAY VARIOS GOLES ESPERANDO, SALEN EN ORDEN: UNO POR GOL.
          *
          * Era una sola casilla y cada gol la pisaba, asi que un gol podia quedarse sin repeticion. Ahora
          * sale el mas viejo de la cola y los demas esperan su turno.
          */
          const pendiente = golesPendientesRef.current[0];
          if (pendiente) {
            /*
             * EL CIERRE TERMINA EN EL GOL MAS CUATRO SEGUNDOS, no en el momento en que la repeticion alcanza a
             * salir. En el caso normal es exactamente lo mismo -sale apenas se cumple el plazo, asi que `ahora`
             * ya es `gol + 4`-, pero cuando tiene que esperar a que termine otra, sin este tope la espera se
             * sumaria al cierre: tres goles seguidos darian una repeticion de casi un minuto.
             */
            const vencido = pendiente.gol + repeticionDespuesSegundos * 1000;
            const hasta = Math.min(ahora, vencido);

            /*
             * PRIMERO SE APARTA EL CLIP, DESPUES SE ESPERA EL TURNO.
             *
             * Apenas el gol cumple sus 4 segundos su ventana esta entera en el buffer, y ese es el momento de
             * quedarsela: si se esperara a que le toque el turno -con otro gol repitiendose delante-, el
             * buffer de 30 segundos ya la habria tirado. Ver el comentario de `golesPendientesRef`.
             */
            if (ahora >= vencido && !pendiente.tramos) {
              pendiente.tramos = trozosRef.current.filter(
                (trozo) => trozo.t >= pendiente.gol - repeticionAntesSegundos * 1000 && trozo.t <= hasta + repeticionTramoMs
              );
            }

            if (pendiente.tramos && !repeticion) {
              const tramos = pendiente.tramos;
              golesPendientesRef.current.shift();
              if (tramos.length < 2) {
                // Sin material no hay repeticion posible: se dice la verdad y se sigue con el que viene.
                setDetalle("Ese gol no se pudo repetir: el video de esos segundos ya no estaba.");
              } else {
                void pasarRepeticion(pendiente.gol - repeticionAntesSegundos * 1000, hasta, tramos);
              }
            }
          }
        /*
         * MIENTRAS LA CORTINA ESTA PUESTA, LO QUE SALE AL CANAL ES LA REPETICION.
         *
         * La camara no se toca: sigue andando y el que filma la sigue viendo. Lo unico que cambia es lo que se
         * dibuja: entre los dos momentos en que el logotipo tapa el cuadro va el video de la repeticion, y en el
         * resto va el vivo. Los dos cambios de imagen pasan escondidos debajo de la cortina.
         */
        const mostrandoRepeticion = Boolean(repeticion && ahora >= repeticion.entradaMedio && ahora < repeticion.salidaMedio);
        if (repeticion && ahora >= repeticion.fin) {
          repeticionRef.current = null;
          setRepetiendo(false);
        }
        dibujarCamara(lienzo, mostrandoRepeticion && repeticion ? repeticion.video : video, ancho, alto);

        const logo = logoRef.current;
        const desde = Date.now() - inicioRef.current;

        /*
         * El bumper de marca se lleva la pantalla ENTERA: entra a los 20 segundos (para que se vea aunque
         * la transmision sea corta) y despues cada 5 minutos. Mientras esta, no se dibuja nada mas: ni el
         * cartel de los clubes, ni el logo del margen, ni la publicidad. Es el unico momento en que la
         * pantalla queda limpia, y es lo que pidio el canal: cuando entra la marca, desaparece todo lo
         * demas; cuando se va, vuelven los escudos y el resultado.
         */
        const enCiclo = desde % bumperCadaMs;
        const primeraVez = desde > 20000 && desde < 20000 + bumperDuraMs;
        const conBumper = Boolean(logo) && (primeraVez || (desde > 60000 && enCiclo < bumperDuraMs));

        /*
         * EL PARTIDO TERMINADO MANDA SOBRE TODO LO DEMAS.
         *
         * Cuando el partido se finaliza, lo que sale al aire es la placa del resultado: no van ni el
         * cartel, ni la publicidad, ni el bumper. Es la pantalla de cierre, y dura hasta que se corta.
         */
        const finalDelPartido = placaRef.current;
        if (finalDelPartido) {
          dibujarPlacaFinal(
            lienzo,
            {
              auspiciantes: auspiciantesRef.current,
              cancha: canchaRef.current,
              escudos: escudosRef.current,
              fecha: finalDelPartido.fecha,
              goles: finalDelPartido.goles,
              logo,
              marcador: finalDelPartido.marcador,
              nota: finalDelPartido.nota,
              partido: partidoRef.current,
              retratos: retratosRef.current,
              titulo: finalDelPartido.titulo
            },
            ancho,
            alto,
            (desde - finalDelPartido.inicio) / 1000
          );
        } else if (!conBumper) {
          /*
           * El cartel de los clubes: chico casi todo el partido (los dos escudos y el resultado, arriba a
           * la izquierda) y cada 5 o 7 minutos se abre por 15 o 17 segundos para mostrar los nombres.
           */
          if (desde >= proximaAperturaRef.current) abrirCartel(overlayAperturaPlan().duraMs, desde);
          const apertura = overlayAperturaFactor(desde, aperturaRef.current);
          // El tiempo que corre en pantalla (lo maneja el que filma): "1T 12:34".
          const relojCartel = {
            medio: overlayRelojMedio(cronometroRef.current.half),
            texto: overlayRelojTexto(overlayRelojLectura(cronometroRef.current))
          };
          // El ultimo dato manda el "EN VIVO" del cuadradito: si esta pantalla esta al aire, es un vivo.
          dibujarCartel(
            lienzo,
            partidoRef.current,
            ancho,
            alto,
            escudosRef.current,
            apertura,
            relojCartel,
            alAireRef.current
          );

          /*
           * EL JUGADOR DEL PARTIDO, sobre la camara.
           *
           * Va con el festejo (ver `ponerJugadorDelPartido`) y no sobre la placa del resultado: ahi la
           * pantalla ya dice todo lo que tiene que decir.
           */
          if (!placaRef.current) dibujarJugadorDelPartido(lienzo, mvpRef.current, ancho, alto, retratosRef.current);

          if (logo) {
            dibujarLogoGirando(lienzo, logo, ancho - alto * 0.09, alto * 0.09, alto * 0.12, Date.now());
          }

          /*
           * Los auspiciantes: cada 90 segundos sale uno (el primero a los 45), durante 4 segundos y
           * distinto cada vez. La tienda, el lugar y la animacion se eligen al azar: no sale siempre de la
           * misma forma, que es lo que lo hace publicidad y no decorado.
           */
          const tiendas = auspiciantesRef.current;
          if (tiendas.length > 0 && desde >= proximoAuspicianteRef.current) {
            auspicianteRef.current = {
              indice: proximaTienda(bolsaAuspiciantesRef.current, tiendas.length, auspicianteRef.current?.indice ?? -1),
              inicio: desde,
              lado: Math.random() < 0.5 ? -1 : 1,
              // Diez formas distintas: deslizar, picar, cruzar, crecer, modo pelota, choque contra la
              // pantalla, diagonal, desplegarse, sello al medio y pendulo.
              variante: Math.floor(Math.random() * 10)
            };
            // El rato hasta la proxima no es siempre igual (75 a 105 segundos): asi no se siente como un
            // reloj y el partido no queda interrumpido todo el tiempo.
            proximoAuspicianteRef.current = desde + auspicianteCadaMs + Math.floor(Math.random() * 30000) - 15000;
          }
          const saliendo = auspicianteRef.current;
          if (saliendo && desde - saliendo.inicio <= auspicianteDuraMs && tiendas[saliendo.indice]) {
            const avance = (desde - saliendo.inicio) / auspicianteDuraMs;
            dibujarAuspiciante(lienzo, tiendas[saliendo.indice], ancho, alto, avance, saliendo.variante, saliendo.lado);
          }

          // El banner del gol va ultimo y encima de todo: es la noticia del momento.
          const gol = golRef.current;
          if (gol) {
            const avance = (desde - gol.inicio) / overlayGolDurationMs;
            if (avance > 1) golRef.current = null;
            else dibujarGolTarjeta(lienzo, gol, ancho, alto, avance);
          }
          /*
           * LA PILDORA DEL EQUIPO, CUANDO NO HAY CARTA.
           *
           * La carta manda: si esta en pantalla, la pildora no se dibuja -las dos juntas serian un bulto-.
           * Por eso se la ve en los dos momentos en que no hay carta: apenas se canta el gol, cuando
           * todavia no se sabe quien lo hizo, y durante la repeticion, cuando la carta ya se fue. En la
           * repeticion es la que dice de quien es el gol que se esta viendo de nuevo.
           */
          const golDelEquipo = golDelEquipoRef.current;
          if (golDelEquipo && !golRef.current) {
            const avancePildora = (desde - golDelEquipo.inicio) / golDelEquipo.ms;
            if (avancePildora > 1) golDelEquipoRef.current = null;
            else dibujarGolDelEquipo(lienzo, golDelEquipo, ancho, alto, avancePildora, dibujarEscudo);
          }
        } else if (logo) {
          const avance = primeraVez ? (desde - 20000) / bumperDuraMs : enCiclo / bumperDuraMs;
          dibujarBumper(lienzo, logo, ancho, alto, avance);
        }

        /*
         * EL GOLPE DE MARCA ENTRA ULTIMO Y ENCIMA DE TODO.
         *
         * Es la cortina de la repeticion: el logotipo chocando contra la pantalla tapa el corte entre el vivo
         * y el video que empieza. Va despues de todo -del cartel, de la publicidad, del banner del gol-
         * porque mientras esta, no tiene que verse nada mas.
         */
          /*
           * LA CORTINA VA ULTIMA Y ENCIMA DE TODO: nada puede quedar por encima de ella.
           *
           * Entra cuando arranca la repeticion y vuelve a entrar cuando termina, para devolver el vivo. En el
           * medio, la repeticion corre sola con sus graficos en vivo por encima.
           */
          const cortina = repeticionRef.current;
          if (cortina) {
            if (ahora < cortina.entradaMedio) {
              dibujarBumperGolpe(lienzo, logo, ancho, alto, (ahora - cortina.golpe) / (cortina.entradaMedio - cortina.golpe));
            } else if (ahora >= cortina.salidaInicio && ahora < cortina.fin) {
              dibujarBumperGolpe(lienzo, logo, ancho, alto, (ahora - cortina.salidaInicio) / (cortina.fin - cortina.salidaInicio));
            }
          }

        relojRef.current = window.requestAnimationFrame(dibujar);
      };
      dibujar();

      const salida = cuadro.captureStream(30);
      for (const pista of camara.getAudioTracks()) salida.addTrack(pista);
      /*
       * LA REPETICION GRABA LA CAMARA LIMPIA, NO LO QUE SALE AL CANAL.
       *
       * Antes grababa el canvas, o sea exactamente lo que salia al aire. Por eso la repeticion volvia a mostrar
       * la tarjeta del goleador y la publicidad que se acababan de ver: quedaban grabadas adentro del video.
       *
       * Asi no lo hace la television, y asi se hace ahora: la repeticion es la IMAGEN LIMPIA, y los graficos se
       * dibujan en vivo por encima -el cartel y el reloj siguen corriendo durante la repeticion, porque los
       * dibuja la pantalla, no el video-.
       *
       * Se graba la pista de video de la camara: 1280x720, la misma medida en que se abre (ver `abrirCamara`) y
       * la misma del canvas, asi que entra justo. Sin audio: la repeticion va muda -el sonido del partido sigue
       * saliendo en vivo- y ademas sale mas liviana, que es menos trabajo para el telefono mientras transmite.
       */
      arrancarGrabacion(new MediaStream(camara.getVideoTracks()));

      setDetalle("Conectando con el puente…");
      const equipo = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      equipoRef.current = equipo;
      for (const pista of salida.getTracks()) equipo.addTrack(pista, salida);
      preferirH264(equipo);

      /* EL TOPE DEL BITRATE: LA CALIDAD PAREJA Y EL GASTO BAJO, EN LA MISMA MEDIDA.
         Sin tope, WebRTC sube el bitrate todo lo que la red le permita: con buena señal puede pedir 6 u
         8 Mbps para 720p30, que en el canal no se ven mejor -el techo lo pone la plataforma- pero se
         llevan la subida del venue y el egreso de la maquina de Oracle. Con el tope: la imagen se man-
         tiene pareja, no se rompe cuando la señal baja un rato, y la subida queda libre para lo que de
         verdad importa, que es que no se corte.
         Y "motion": ante la duda, el codificador cuida el movimiento antes que el detalle fino. En un
         partido, el movimiento es todo. */
      try {
         const enviadorVideo = equipo.getSenders().find((item) => item.track?.kind === "video");
         if (enviadorVideo) {
           // Se guarda para poder bajarle el techo cuando la placa tapa la camara (ver
           // `ajustarTechoDeVideo`): es el ahorro del entretiempo, y se hace sin cortar el envio.
           enviadorRef.current = enviadorVideo;
           techoRef.current = techoVideoKbps;
           const parametros = enviadorVideo.getParameters();
          parametros.encodings = (parametros.encodings?.length ? parametros.encodings : [{}]).map((codificacion) => ({
            ...codificacion,
            maxBitrate: techoVideoKbps * 1000
          }));
          parametros.degradationPreference = "balanced";
          await enviadorVideo.setParameters(parametros);
        }
        const pistaDelCuadro = salida.getVideoTracks()[0];
        if (pistaDelCuadro && "contentHint" in pistaDelCuadro) pistaDelCuadro.contentHint = "motion";
      } catch {
        // Si el telefono no deja tocar los parametros, se transmite igual: esto mejora, no habilita.
      }

      const oferta = await equipo.createOffer();
      await equipo.setLocalDescription(oferta);
      // WHIP manda el ofrecimiento con los candidatos ya juntados: hay que esperar a que termine.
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

      /*
       * SI SE SALE POR YOUTUBE, PRIMERO HAY QUE CREAR LA PUBLICACION.
       *
       * En Kick la clave del canal publica sola: se empuja el video y sale. En YouTube no: el puente
       * empuja a la clave FIJA del canal, y esa clave no muestra nada si no hay una publicacion
       * esperandola. Se crea antes de conectar, para que cuando llegue el video ya haya donde mostrarlo.
       * Si esto falla se avisa, que es mejor que salir al aire con la certeza de que no lo ve nadie.
       */
      if (canal === "youtube" && !puenteDePrueba) {
        const publicacion = await fetch("/api/live/youtube/partido", {
          body: JSON.stringify({ matchId }),
          headers: { "Content-Type": "application/json" },
          method: "POST"
        });
        const datos = (await publicacion.json().catch(() => null)) as
          | { broadcastId?: string; error?: string; reason?: string }
          | null;
        if (!publicacion.ok) {
          throw new Error(datos?.error ?? datos?.reason ?? `YouTube no aceptó la transmisión (${publicacion.status}).`);
        }
        /*
         * Se guarda el identificador de la publicacion para poder CERRARLA cuando se corta.
         * Sin esto, cortar apagaba el envio pero en YouTube la publicacion quedaba como si siguiera al
         * aire: es el "queda pendiente ahi" que no quiere el canal.
         */
        publicacionRef.current = datos?.broadcastId ?? "";
      }

      // El ofrecimiento va a nuestra direccion: el servidor le agrega las credenciales del puente.
      const respuesta = await fetch(urlDelApreton(), {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: equipo.localDescription?.sdp ?? ""
      });
      if (!respuesta.ok) {
        const texto = (await respuesta.text()).trim();
        throw new Error(texto || `El puente respondió ${respuesta.status}.`);
      }
      await equipo.setRemoteDescription({ type: "answer", sdp: await respuesta.text() });

      // Que la pantalla no se apague: sin esto, a los minutos se corta la cámara.
      try {
        await navigator.wakeLock?.request("screen");
      } catch {
        // Si el teléfono no lo permite, igual se transmite; solo hay que no bloquearlo a mano.
      }

      setSegundos(0);
      setEstado("al-aire");
      /*
       * SI SE VUELVE A SALIR AL AIRE DESPUES DEL RESULTADO, LA CAMARA ES LO QUE SE VE.
       *
       * Caso real: el partido se cerro, la placa quedo en pantalla y la transmision se corto sola. Al volver
       * a transmitir -para el festejo- sin esto seguia saliendo la placa del resultado, asi que el que filma
       * no veia la camara. Ahora, si habia una placa en pantalla, se levanta al volver: el resultado ya esta
       * guardado y lo que hace falta es la imagen.
       */
      if (placaRef.current) {
        placaRef.current = null;
        setPlaca(null);
        void ajustarTechoDeVideo(techoVideoKbps);
      }
      setDetalle("Estás al aire.");
    } catch (error) {
      setEstado("error");
      setDetalle(error instanceof Error ? error.message : "No se pudo empezar a transmitir.");
    }
  }

  /**
   * Cuantos goles conoce ESTA pantalla de cada lado.
   *
   * Son los de todo el partido (los de la memoria del telefono), no los de la ultima transmision: es lo
   * que se compara contra la base antes de cerrar el resultado.
   */
  function contarGoles() {
    return {
      casa: golesRef.current.filter((gol) => gol.lado === "casa").length,
      fuera: golesRef.current.filter((gol) => gol.lado === "fuera").length
    };
  }

  /** Pinta el marcador dentro del video: el cartel de la grafica se dibuja desde esta misma referencia. */
  function pintarMarcador(casa: number, fuera: number) {
    partidoRef.current = {
      ...partidoRef.current,
      home: { ...partidoRef.current.home, score: casa },
      away: { ...partidoRef.current.away, score: fuera }
    };
  }

  /**
   * Guarda un gol en el partido, por el MISMO camino que usa el resto de la app.
   *
   * `/api/live/score` suma o resta un gol por toque, y lo hace del lado del servidor: ahi se sabe de que
   * tabla es el partido (`matches` si es de torneo, `friendly_matches` si es un amistoso) y se validan
   * los permisos y la ventana del partido. Devuelve el marcador que quedo guardado.
   *
   * ANTES ESTA PANTALLA ESCRIBIA SIEMPRE EN `friendly_matches`.
   *
   * En un partido de torneo esa fila no existe: la base no daba error, el marcador no se guardaba en
   * ningun lado, y quedaba distinto lo que se veia en el video (que se actualiza en memoria) y lo que
   * tenian la app y la base. Ahora la pantalla no escribe tablas: le pide el gol al servidor, que es el
   * unico que sabe donde va, y el resultado que vale es el que el servidor devuelve.
   */
  async function guardarGol(lado: "casa" | "fuera", delta: 1 | -1) {
    setGuardando(true);
    // Mientras el gol viaja al servidor, el relevo no toca el marcador de la pantalla (ver el relevo).
    guardandoRef.current = true;
    try {
      const esAmistoso = partidoRef.current.kind === "friendly";
      const respuesta = await fetch("/api/live/score", {
        body: JSON.stringify({
          ...(esAmistoso ? { friendlyMatchId: matchId } : { matchId }),
          delta,
          slot: lado === "casa" ? "home" : "away"
        }),
        headers: { "content-type": "application/json" },
        method: "POST"
      });
      const datos = (await respuesta.json().catch(() => null)) as
        | { error?: string; reason?: string; score?: { away: number; home: number } }
        | null;
      if (!respuesta.ok || !datos?.score) {
        // El motivo lo dice el servidor: la ventana cerrada, un resultado ya cerrado, falta de permisos.
        setDetalle(datos?.error || datos?.reason || `No se pudo guardar el gol (${respuesta.status}).`);
        return null;
      }
      // La API nombra los lados en ingles (`home`/`away`); adentro de esta pantalla son `casa`/`fuera`.
      // El cambio de nombre se hace aca, una sola vez, y no se repite por todos lados.
      return { casa: datos.score.home, fuera: datos.score.away };
    } catch {
      setDetalle("No se pudo guardar el gol: no hay conexión.");
      return null;
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  /**
   * Abre el cartel para que se lean los nombres de los clubes.
   *
   * Lo llaman dos cosas: el reloj del dibujado (cada 5 o 7 minutos, por 15 o 17 segundos) y un gol (para
   * que el partido se lea mientras se canta). En los dos casos queda agendada la proxima apertura: asi un
   * gol no dispara dos veces la misma.
   */
  function abrirCartel(duracionMs: number, desde: number) {
    aperturaRef.current = { inicio: desde, duracion: duracionMs };
    proximaAperturaRef.current = desde + overlayAperturaPlan().cadaMs;
  }

  /** El plantel cargado en uno de los dos equipos: de ahi sale quien hizo el gol. */
  function plantelDe(lado: "casa" | "fuera"): LiveOverlayPlayer[] {
    return partidoRef.current[lado === "casa" ? "home" : "away"].players ?? [];
  }

  /**
   * La cara de un jugador, lista para dibujar DENTRO del video.
   *
   * Se pide por nuestra propia direccion (/api/live/escudo), igual que los escudos: una imagen de otro
   * dominio "marca" el canvas y el navegador prohibiria transmitirlo. Vuelve enseguida y se completa
   * sola: el banner dibuja el retrato recien cuando la imagen ya esta, y hasta entonces van las
   * iniciales. Nunca se espera a la foto para cantar el gol.
   */
  function cargarRetrato(url: string) {
    const ya = retratosRef.current.get(url);
    if (ya) return ya;
    const imagen = new Image();
    imagen.src = `/api/live/escudo?url=${encodeURIComponent(url)}`;
    retratosRef.current.set(url, imagen);
    return imagen;
  }

  /**
   * Deja pedidas de antemano las caras del plantel, para que el gol salga con la foto puesta.
   *
   * Cuantas: las de los primeros jugadores de cada equipo (el plantel viene ordenado por numero de
   * camiseta), con un techo de 12 por lado. No se piden las de todos: un plantel de 30 por lado son 60
   * imagenes, y eso le pelea ancho de banda al video que se esta subiendo desde el mismo telefono. Las
   * que no se piden por adelantado se piden en el momento del gol, que es el camino de siempre.
   */
  function precargarRetratos(partido: LiveOverlaySnapshot) {
    for (const equipo of [partido.home, partido.away]) {
      for (const jugador of (equipo.players ?? []).slice(0, 12)) {
        /*
         * Se pide la foto de la CARTA, que es la que va a usar la tarjeta del gol: la cara recortada -que
         * es la que se usa en el cartel- tiene otra proporcion y en la carta vertical no entra igual. Se
         * piden las dos: la carta usa la primera y el cartel la segunda.
         */
        if (jugador.photoUrl) cargarRetrato(jugador.photoUrl);
        if (jugador.cardPhotoUrl) cargarRetrato(jugador.cardPhotoUrl);
      }
    }
  }

  /**
   * Canta un gol en el video.
   *
   * Los dos momentos del mismo gol: primero con el nombre del equipo (apenas se confirma, para que el
   * gol no se pierda), y despues con el del jugador, cuando se elige el numero: ahi entran su nombre y
   * su foto. El reloj del banner es el mismo que usa el dibujado, que arranca cuando se sale al aire.
   */
  function cantarGol(lado: "casa" | "fuera", jugador: LiveOverlayPlayer | null) {
    const equipo = partidoRef.current[lado === "casa" ? "home" : "away"];
    /*
     * CUANTOS GOLES LLEVA ESTE JUGADOR EN EL PARTIDO.
     *
     * Se cuenta aca, y no mas tarde, por una razon de orden que importa: este llamado ocurre ANTES de que el
     * gol quede firmado con su autor en `golesRef` (ver `elegirAutor`). Asi que lo que hay en la lista son
     * los goles ANTERIORES del mismo jugador, y el que se esta cantando es uno mas. Ese total es justo lo
     * que necesita la placa para saber si acaba de hacer un hat trick.
     *
     * Se busca por numero de camiseta; si el plantel no lo tiene, por nombre.
     */
    const previos = jugador
      ? golesRef.current.filter((gol) =>
          gol.lado === lado &&
          (jugador.number !== null ? gol.numero === jugador.number : gol.nombre === jugador.name)
        ).length
      : 0;

    /*
     * LOS NUMEROS DE LA CARTA, CALCULADOS CON LA MISMA FUNCION QUE USA LA APP.
     *
     * `playerCardNumbers` es la pieza que usa tambien la ficha del jugador en la pantalla de Equipo. Si
     * el OVR de la carta que se comparte y el de la carta que sale al aire se calcularan por separado,
     * un dia dirian cosas distintas para el mismo jugador. Los datos crudos -sus goles, sus tarjetas y
     * los partidos jugados del equipo- vienen en el plantel del overlay, que es de donde ya sale el
     * nombre de quien hizo el gol.
     */
    const numeros = jugador
      ? playerCardNumbers(
          {
            position: jugador.position,
            goals: jugador.goals,
            yellow_cards: jugador.yellowCards,
            red_cards: jugador.redCards
          },
          { played: equipo.played }
        )
      : null;

    // La foto de la CARTA (la de cuerpo entero) si la tiene: en una carta vertical manda esa, no la cara.
    const fotoDeLaCarta = jugador?.cardPhotoUrl || jugador?.photoUrl || "";

    const enPantalla: GolEnPantalla = {
      nombre: jugador?.name ?? "",
      alias: jugador?.alias ?? "",
      numero: jugador?.number ?? null,
      // El puesto, para que la carta diga en que juega el que hizo el gol: en tres letras y completo.
      puesto: jugador?.position ?? "",
      puestoLargo: jugador?.positionLong ?? "",
      // 1 = el gol que se esta cantando. 3 o mas = hat trick.
      delJugador: jugador ? previos + 1 : 0,
      equipo: nombreDe(equipo) || (lado === "casa" ? "Local" : "Visitante"),
      color: equipo.color,
      foto: fotoDeLaCarta ? cargarRetrato(fotoDeLaCarta) : null,
      // El escudo del club es el mismo que ya dibuja el cartel: no se pide ninguna imagen nueva.
      escudo: escudosRef.current[lado === "casa" ? "casa" : "fuera"],
      escudoIniciales: equipo.initials,
      ovr: numeros?.ovr ?? 0,
      rasgo: numeros?.rasgo ?? "",
      stats: numeros?.stats ?? []
    };

    /*
     * CON AUTOR, CARTA. SIN AUTOR, EL ESCUDO Y LA PALABRA.
     *
     * Antes, cuando el gol se cantaba sin saber quien lo hizo -que es como se canta siempre, para que el gol
     * no se pierda mientras se elige al autor-, salia la misma carta grande con el nombre del club en el
     * lugar del jugador: una carta sin cara, sin OVR y sin numeros. El dueño del canal la vio transmitiendo
     * y pidio sacarla: "solamente el escudo del equipo, que diga Gol". Eso es la pildora de
     * `lib/gol-tarjeta`, y dura lo mismo que duraba la carta (9 segundos).
     */
    if (jugador) {
      golRef.current = { ...enPantalla, inicio: Date.now() - inicioRef.current };
      golDelEquipoRef.current = null;
    } else {
      golRef.current = null;
      golDelEquipoRef.current = {
        ...enPantalla,
        inicio: Date.now() - inicioRef.current,
        ms: overlayGolDurationMs
      };
    }
  }

  /**
   * Lista las camaras que ve el dispositivo, SIN LA FRONTAL.
   *
   * Con esto se puede elegir una camara concreta: sirve para camaras externas conectadas por USB y,
   * sobre todo, para las capturadoras (la senal de una camara de verdad que entra por HDMI).
   *
   * LA FRONTAL QUEDA AFUERA A PROPOSITO. Lo pidio el canal: al pasar a la camara frontal, la transmision
   * se cortaba en algunos telefonos (cambiar de lente obliga a mover la pista de video en el mismo envio,
   * y no todos los navegadores lo aguantan). Y para transmitir un partido la frontal no sirve: la camara
   * mira la cancha, no al que transmite. Sacandola de la lista, no se puede elegir ni por el selector ni
   * por ningun boton.
   */
  async function listarCamaras() {
    try {
      const dispositivos = await navigator.mediaDevices.enumerateDevices();
      const video = dispositivos
        .filter((dispositivo) => dispositivo.kind === "videoinput")
        .filter((dispositivo) => !esCamaraFrontal(dispositivo.label))
        .map((dispositivo, indice) => ({
          id: dispositivo.deviceId,
          nombre: nombreDeCamara(dispositivo.label, indice)
        }));
      setCamaras(video);
    } catch {
      // Si el dispositivo no deja listarlas, se transmite con la camara trasera y listo.
    }
  }

  /**
   * El minuto del partido, contado desde su horario (que es como se cuenta siempre).
   *
   * Si el partido no tiene horario cargado no se inventa un minuto: la placa final sale sin el minuto, y
   * es mejor eso que un "1'" que no significa nada.
   */
  function minutoDeJuego() {
    const horario = partidoRef.current.scheduledAt;
    if (!horario) return null;
    const arranque = new Date(horario).getTime();
    if (!Number.isFinite(arranque)) return null;
    return Math.max(1, Math.round((Date.now() - arranque) / 60000));
  }

  /** El autor elegido (o ninguno, si se saltea): se canta el gol y se cierra la pregunta. */
  function elegirAutor(jugador: LiveOverlayPlayer | null) {
    if (autorDe) {
      cantarGol(autorDe, jugador);
      // Y queda anotado quien lo hizo: es lo que sale despues en la placa final.
      const ultimo = [...golesRef.current].reverse().find((gol) => gol.lado === autorDe);
      if (ultimo && jugador) {
        ultimo.nombre = jugador.name;
        ultimo.numero = jugador.number;
        ultimo.photoUrl = jugador.photoUrl;
        // Se guarda DESPUES de completarlo, para que la memoria del telefono tenga tambien quien lo hizo.
        guardarGolesGuardados(matchId, golesRef.current);
      }
    }
    setAutorDe(null);
    setNumeroSuelto("");
  }

  /**
   * El autor por su numero de camiseta.
   *
   * El numero se busca en el plantel del equipo: si esta cargado, sale su nombre; si no, igual sale el
   * numero, porque es lo que el que transmite sabe. Nunca se inventa un nombre.
   */
  function elegirPorNumero() {
    if (!autorDe || !numeroSuelto) return;
    elegirAutor(
      // Si ese numero no esta en el plantel, igual se canta el gol con el numero: sin puesto, porque no se
      // sabe, pero nunca inventado.
      overlayJugadorPorNumero(plantelDe(autorDe), numeroSuelto) ?? {
        /*
         * Ese numero no esta en el plantel: se canta igual, con el numero y nada mas. Sin goles ni
         * tarjetas, la carta no puede calcular un OVR honesto, asi que sale sin OVR y sin barras
         * (`lib/gol-tarjeta` dibuja el disco y las seis barras solo si hay numeros).
         */
        name: "",
        alias: "",
        number: Number(numeroSuelto),
        photoUrl: "",
        cardPhotoUrl: "",
        position: "",
        positionLong: "",
        goals: 0,
        yellowCards: 0,
        redCards: 0
      }
    );
  }

  /**
   * Anota un gol desde la pantalla.
   *
   * Se ve en el video AL INSTANTE -el que transmite no puede esperar a la red para ver el gol en
   * pantalla- y despues se confirma contra la base. Si la base no lo toma, el video vuelve al marcador
   * que si quedo guardado y se explica por que: lo que se ve y lo que tiene la app nunca pueden decir
   * cosas distintas.
   */
  async function anotar(lado: "casa" | "fuera") {
    /*
     * SIN RELOJ CORRIENDO NO SE ANOTA.
     *
     * El canal lo reporto: se podia marcar un gol antes de que arrancara el primer tiempo -el marcador ya
     * estaba en pantalla, y se tocaba-. El partido empieza cuando el arbitro pita, y eso lo dice el reloj:
     * si no esta corriendo, el gol no existe. Los botones ya vienen apagados; esto es el respaldo, por si
     * llega el toque igual (un roce, una pantalla que quedo vieja).
     */
    if (cronometroRef.current.runningSinceMs === null) {
      setDetalle("Primero arrancá el reloj: el gol se marca con el partido en juego.");
      return;
    }
    // Primer toque: pregunta. Segundo toque (sobre el mismo equipo): suma el gol.
    if (confirmarGol !== lado) {
      setConfirmarGol(lado);
      return;
    }
    setConfirmarGol(null);
    setPistaGol(false);
    const anterior = marcador;
    const siguiente = { ...marcador, [lado]: marcador[lado] + 1 };
    setMarcador(siguiente);
    pintarMarcador(siguiente.casa, siguiente.fuera);
    /*
     * EL CARTEL DEL EQUIPO YA NO SE ABRE CON EL GOL.
     *
     * Se abria aca "para que se lea quien juega", pero justo en ese momento sale tambien el banner del gol:
     * en pantalla quedaban DOS placas encimadas, la del equipo (los escudos, los nombres y el resultado) y la
     * del jugador. Dos placas juntas son ruido, y la noticia del momento es QUIEN hizo el gol: quien va
     * ganando ya lo dice el marcador, que no se va nunca de la pantalla.
     *
     * Se saca SOLO esta apertura, la que dispara el gol. El cartel sigue con su vida de siempre: chico casi
     * todo el partido y abriendose cada 5 a 7 minutos para mostrar los nombres.
     */
    cantarGol(lado, null);
    setDetalle(`Gol de ${lado === "casa" ? nombreCasa : nombreFuera}.`);

    const guardado = await guardarGol(lado, 1);
    if (!guardado) {
      // No quedo en la base: no se canta en el video tampoco.
      setMarcador(anterior);
      pintarMarcador(anterior.casa, anterior.fuera);
      golRef.current = null;
      return;
    }

    golesRef.current.push({ lado, minuto: minutoDeJuego(), nombre: "", numero: null, photoUrl: "" });
    guardarGolesGuardados(matchId, golesRef.current);
    setPuedeDeshacer(true);
    // Y el gol ya disparo solo la repeticion: sale unos segundos despues, con la jugada y el festejo.
    marcarGolParaRepetir();
    // Manda el servidor: si su marcador es otro (por ejemplo si alguien mas sumo un gol), gana el suyo.
    if (guardado.casa !== siguiente.casa || guardado.fuera !== siguiente.fuera) {
      setMarcador(guardado);
      pintarMarcador(guardado.casa, guardado.fuera);
    }
    // Y recien ahi se pregunta quien lo hizo: el numero del jugador sale del plantel del equipo.
    setNumeroSuelto("");
    setAutorDe(lado);
  }

  /**
   * PEDIR DESHACER: DOS TOQUES, PORQUE CAMBIA LO QUE SE VE EN EL CANAL.
   *
   * El primer toque pregunta -"seguro que queres deshacer el resultado"- y el segundo lo hace. Es el mismo
   * criterio que el resto de las acciones que cambian algo al aire (el gol, el entretiempo, el final): la
   * pregunta se olvida sola a los cuatro segundos, para que no quede armada y el proximo roce la ejecute.
   *
   * Va aparte de `deshacer()` para que la funcion que hace el cambio quede igual de simple y se pueda llamar
   * sin pregunta desde donde haga falta.
   */
  async function pedirDeshacer() {
    if (!confirmarDeshacer) {
      setConfirmarDeshacer(true);
      return;
    }
    setConfirmarDeshacer(false);
    await deshacer();
  }

  /** Deshace el ultimo gol (por si se toco de mas). Resta uno en el equipo que lo hizo, server-side. */
  async function deshacer() {
    const ultimoGol = golesRef.current[golesRef.current.length - 1];
    const lado = ultimoGol?.lado;
    if (!lado) return;
    const anterior = marcador;
    const siguiente = { ...marcador, [lado]: Math.max(0, marcador[lado] - 1) };
    setMarcador(siguiente);
    pintarMarcador(siguiente.casa, siguiente.fuera);
    // El gol deshecho tampoco se canta: si no, el banner queda hablando de un gol que ya no esta.
    golRef.current = null;
    // Ni queda su pildora en la repeticion: no se puede marcar un gol que se acaba de anular.
    golDelEquipoRef.current = null;

    const guardado = await guardarGol(lado, -1);
    if (!guardado) {
      setMarcador(anterior);
      pintarMarcador(anterior.casa, anterior.fuera);
      return;
    }

    golesRef.current.pop();
    guardarGolesGuardados(matchId, golesRef.current);
    setPuedeDeshacer(golesRef.current.length > 0);
    if (guardado.casa !== siguiente.casa || guardado.fuera !== siguiente.fuera) {
      setMarcador(guardado);
      pintarMarcador(guardado.casa, guardado.fuera);
    }
  }

  /*
   * EL CAMBIO DE CAMARA EN VIVO YA NO EXISTE.
   *
   * Estaba el selector ("Camara trasera", o la capturadora por USB) y detras, esto: reemplazar la pista de
   * video en el envio que ya estaba al aire. Era, ademas, el mecanismo que cortaba la transmision en algunos
   * telefonos -el mismo que obligo a sacar la camara frontal-. El canal pidio sacar el boton, y sin boton
   * esto quedaba sin quien lo llame: se fue con el. La camara se elige sola al salir al aire.
   */

  /** Acerca o aleja, si el teléfono lo permite. */
  async function cambiarZoom(valor: number) {
    setZoom(valor);
    const pista = pistaVideoRef.current;
    if (!pista) return;
    try {
      await pista.applyConstraints({ advanced: [{ zoom: valor } as unknown as MediaTrackConstraintSet] });
    } catch {
      // Muchos telefonos no dejan: el control queda igual y no rompe la transmision.
    }
  }

  /**
   * Corta la transmisión: se apaga la cámara, se cierra el envío y se cierra la publicación del canal.
   *
   * El primer toque solo pregunta (si se cortara al primero, un roce en el bolsillo dejaría el partido sin
   * transmisión). El segundo toque corta de verdad. `forzado` lo usa "Finalizar partido", que ya preguntó
   * lo suyo.
   *
   * Al cerrar el envío, el puente deja de recibir y corta el reenvío a los canales: la transmisión se
   * termina de verdad y no queda nada al aire. En YouTube, además, se cierra la publicación (con
   * `enableAutoStop` se cerraría sola, pero pedirla es la garantía de que no quede pendiente ahí).
   */
  /**
   * Arranca la grabacion que alimenta la repeticion.
   *
   * SE GRABA EN TRAMOS COMPLETOS, Y ESA ES LA DIFERENCIA QUE HACE QUE FUNCIONE.
   *
   * La primera version grababa una sola tirada y despues pegaba los pedazos en un archivo. No sirve: un
   * archivo armado con pedazos pegados sale SIN DURACION y sin indices, y el navegador no lo reproduce -quedo
   * en pantalla negra, que es exactamente lo que se vio-. La forma que si funciona es al reves: cada tramo se
   * cierra como un archivo ENTERO, con su propia cabecera, y la repeticion se arma encadenando tramos enteros
   * con `MediaSource`, que los pega sin que se vea el corte.
   *
   * Los tramos se cierran cada dos segundos y medio: cuanto mas cortos, mas fino el corte por donde empieza la
   * repeticion. Se guardan los ultimos treinta segundos y lo que sobra se tira: la memoria del telefono es del
   * partido, no de la aplicacion.
   */
  function arrancarGrabacion(fuente: MediaStream) {
    pararGrabacion();
    if (typeof MediaRecorder === "undefined") return;
    /*
     * El formato: el primero que el telefono acepte. Chrome graba webm. Si no hay ninguno, la pantalla
     * funciona igual: se queda sin repeticion, pero sin romperse.
     */
    const candidatos = ["video/webm;codecs=vp8", "video/webm", "video/mp4"];
    let tipo = "video/webm";
    for (const candidato of candidatos) {
      try {
        if (MediaRecorder.isTypeSupported(candidato)) { tipo = candidato; break; }
      } catch { /* este telefono no lo sabe decir: se prueba el siguiente */ }
    }
    fuenteParaRepeticionRef.current = fuente;
    tipoDeRepeticionRef.current = tipo;
    abrirTramo();
  }

  /**
   * Abre un tramo de grabacion, lo cierra solo, y abre el que sigue.
   *
   * El hueco entre tramo y tramo se nota en la repeticion, asi que el que sigue se abre apenas se cierra el
   * anterior: ese es el pedacito que hace que los empalmes no se vean.
   */
  function abrirTramo() {
    const fuente = fuenteParaRepeticionRef.current;
    if (!fuente || typeof MediaRecorder === "undefined") return;
    let grabador: MediaRecorder;
    try {
      // Con la calidad dicha a mano: si no, el grabador elige una muy baja y la repeticion sale pixelada.
      grabador = new MediaRecorder(fuente, {
        mimeType: tipoDeRepeticionRef.current,
        videoBitsPerSecond: repeticionBits
      });
    } catch {
      return;
    }
    const pedazos: Blob[] = [];
    grabador.ondataavailable = (evento) => {
      if (evento.data && evento.data.size) pedazos.push(evento.data);
    };
    grabador.onstop = () => {
      const dato = new Blob(pedazos, { type: tipoDeRepeticionRef.current });
      if (dato.size > 2000) {
        trozosRef.current.push({ t: Date.now(), dato });
        const desde = Date.now() - repeticionGuardaMs;
        trozosRef.current = trozosRef.current.filter((trozo) => trozo.t >= desde);
        setPuedeRepetir(trozosRef.current.length >= 2);
      }
      // Y enseguida el que sigue: el hueco entre tramos tiene que ser el mas chico posible.
      if (grabadorRef.current === grabador) abrirTramo();
    };
    grabador.start();
    grabadorRef.current = grabador;
    temporizadorRef.current = window.setTimeout(() => {
      if (grabador.state === "recording") {
        try { grabador.stop(); } catch { /* ya estaba cerrado */ }
      }
    }, repeticionTramoMs);
  }

  function pararGrabacion() {
    if (temporizadorRef.current !== null) {
      window.clearTimeout(temporizadorRef.current);
      temporizadorRef.current = null;
    }
    const grabador = grabadorRef.current;
    grabadorRef.current = null;
    if (grabador && grabador.state !== "inactive") {
      try { grabador.stop(); } catch { /* ya estaba parado */ }
    }
    trozosRef.current = [];
    fuenteParaRepeticionRef.current = null;
    golesPendientesRef.current = [];
    repeticionRef.current = null;
    setPuedeRepetir(false);
    setRepetiendo(false);
  }

  /**
   * Espera a que el video tenga cuadros.
   *
   * Esto es lo que faltaba: la pantalla dibujaba el video antes de que tuviera su primer cuadro, dibujaba un
   * cuadro vacio, y la repeticion no se veia. Y si el telefono no avisa nada, no se espera para siempre: la
   * transmision no se puede trabar por la repeticion.
   */
  function esperarCuadros(video: HTMLVideoElement): Promise<void> {
    return new Promise((resolver) => {
      let listo = false;
      const terminar = () => { if (!listo) { listo = true; resolver(); } };
      if (video.readyState >= 2 && video.videoWidth > 0) { terminar(); return; }
      video.addEventListener("loadeddata", terminar);
      video.addEventListener("canplay", terminar);
      window.setTimeout(terminar, 2500);
    });
  }

  /**
   * Pasa la repeticion: los tramos de `[desde, hasta]`, encadenados, en el lugar del vivo.
   *
   * Se encadenan con `MediaSource`, que es lo que permite pegar tramos sin que se vea el corte. Si el telefono
   * no lo tiene, se pasan uno detras del otro: se ve un parpadeo en cada empalme, pero se ve.
   */
  /**
   * `tramosListos` viene cuando el clip ya fue apartado por la cola (ver `golesPendientesRef`): es el
   * material de ESE gol, reservado cuando su ventana estaba entera. Si no viene, se busca en el buffer de
   * ahora -que es lo que hace la repeticion a mano, la del boton-.
   */
  async function pasarRepeticion(desde: number, hasta: number, tramosListos?: Array<{ t: number; dato: Blob }>) {
    if (repeticionRef.current) return;
    const tramos = tramosListos ?? trozosRef.current.filter((trozo) => trozo.t >= desde && trozo.t <= hasta + repeticionTramoMs);
    if (tramos.length < 2) {
      setDetalle("Todavía no hay jugada grabada para repetir.");
      return;
    }
    const video = document.createElement("video");
    video.playsInline = true;
    video.muted = true;
    let limpiar = () => {};
    try {
      /*
       * LOS TRAMOS SE PASAN UNO DETRAS DEL OTRO.
       *
       * Se probo encadenarlos con `MediaSource` -que los pegaria sin ningun parpadeo entre tramo y tramo- y EN
       * LA TRANSMISION AL AIRE no aguanta: pega el primer tramo y despues el navegador suelta el pegote, con
       * este error textual, medido en el telefono durante un partido:
       *
       *     InvalidStateError: This SourceBuffer has been removed from the parent media source
       *
       * Con eso, la repeticion no llegaba a armarse nunca. Uno detras del otro, en cambio, anda siempre: cada
       * tramo es un archivo completo, se reproduce entero y se pasa al siguiente. El precio es un parpadeo de
       * un cuadro en cada empalme; el beneficio es que la repeticion sale. Primero que salga.
       */
      let indice = 0;
      const urls: string[] = [];
      const siguiente = () => {
        if (indice >= tramos.length) return;
        const url = URL.createObjectURL(tramos[indice].dato);
        urls.push(url);
        video.src = url;
        void video.play().catch(() => {});
        video.onended = () => { indice += 1; siguiente(); };
      };
      siguiente();
      limpiar = () => { urls.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* nada */ } }); };
      // El video tiene que tener cuadros ANTES de que la pantalla lo dibuje (ver `esperarCuadros`).
      await esperarCuadros(video);
      video.playbackRate = repeticionVelocidad;
      const clipMs = ((repeticionAntesSegundos + repeticionDespuesSegundos) / repeticionVelocidad) * 1000;
        const ahora = Date.now();
        /*
         * LAS MARCAS DE LA CORTINA.
         *
         * El logotipo choca contra el lente y, en el momento en que tapa el cuadro, la pantalla cambia de imagen:
         * ahi empieza la repeticion. Al terminar, lo mismo al reves -el logotipo vuelve a tapar, se cambia al
         * vivo y se va hacia la cancha-. Como el cambio pasa escondido debajo del logotipo, el corte no se ve.
         */
        const medioChoque = repeticionGolpeMs / 2;
        const entradaMedio = ahora + medioChoque;
        const salidaMedio = entradaMedio + clipMs;
        repeticionRef.current = {
          golpe: ahora,
          entradaMedio,
          salidaInicio: salidaMedio - medioChoque,
          salidaMedio,
          fin: salidaMedio + medioChoque,
          video
        };

      /*
       * LA REPETICION LLEVA SU MARCA: EL ESCUDO Y LA PALABRA GOL.
       *
       * La repeticion graba la CAMARA LIMPIA y los graficos los dibuja esta pantalla en vivo por encima
       * (ver el comentario de `arrancarGrabacion`): por eso la pildora puede quedar durante todo el video y
       * decir de quien fue el gol que se esta viendo otra vez.
       *
       * Arranca cuando la carta del jugador se va -si hay carta-, para no pisarla: las dos juntas serian un
       * bulto. Y termina con el video, porque `ms` es lo que le queda a la repeticion.
       */
      const finDelVideo = repeticionRef.current.fin;
      const aparece = Math.max(ahora, golRef.current ? golRef.current.inicio + overlayGolDurationMs : ahora);
      const equipoDelGol = golRef.current ?? golDelEquipoRef.current;
      if (equipoDelGol && finDelVideo > aparece) {
        golDelEquipoRef.current = { ...equipoDelGol, inicio: aparece, ms: finDelVideo - aparece };
      }

      setRepetiendo(true);
      setDetalle("Repetición al aire.");
      void video.play().catch(() => {});
      window.setTimeout(limpiar, repeticionGolpeMs + clipMs + 2500);
    } catch {
      setDetalle("No se pudo armar la repetición en este teléfono.");
      limpiar();
    }
  }

  /**
   * El gol dispara la repeticion, solo: el que filma no tiene que hacer nada mas.
   *
   * Se guarda el momento del gol y se deja pasar el festejo. Cuando el festejo ya paso, entra la repeticion
   * con la jugada y el cierre. El que filma sigue viendo la cancha y filmando todo el tiempo.
   */
  function marcarGolParaRepetir() {
    /*
      Se guarda el momento de ESTE gol y se espera turno. Ningun gol pisa al anterior: cada uno tiene su
      repeticion, que es lo que pide el canal ("que la repeticion funcione para todos los goles").
    */
      /*
       * SE ENCOLA CON LA HORA Y SIN CLIP: el clip se aparta solo cuando el gol cumple sus 4 segundos, que es
       * cuando su ventana esta entera (ver el comentario de `golesPendientesRef`).
       *
       * Y LA COLA TIENE TOPE. Cada gol en espera se queda con sus tramos de video en memoria (13 segundos de
       * grabacion, ~4 MB al bitrate de la repeticion), asi que una cola sin tope es memoria que crece sin
       * control en el telefono que esta transmitiendo. Con seis alcanza de sobra -son casi dos minutos de
       * repeticiones encoladas-; si aparece un septimo, se cae el mas viejo, que es el que menos importa.
       */
      if (golesPendientesRef.current.length >= repeticionesEnColaMaximas) {
        golesPendientesRef.current.shift();
        setDetalle("Se descartó la repetición más vieja: hay demasiados goles seguidos.");
      }
      golesPendientesRef.current.push({ gol: Date.now(), tramos: null });
    setDetalle("Gol anotado: la repetición sale en unos segundos.");
  }

  /** Pasa la repeticion a mano: los ultimos segundos de lo que ya salio al aire. */
  async function repetir() {
    const ahora = Date.now();
    await pasarRepeticion(ahora - repeticionAntesSegundos * 1000, ahora);
  }

  /**
   * Cierra los vivos oficiales de ESTE partido que quedaron abiertos.
   *
   * Un vivo viejo ocupa el canal: mientras siga abierto, el partido que venga en la misma franja horaria no
   * puede transmitir ("No hay canal disponible"). Se cierran al cortar, que es cuando ese vivo deja de tener
   * sentido. No se espera la respuesta: cortar no puede depender de esto.
   */
  async function cerrarVivosDelPartido() {
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
      const supabase = createSupabaseBrowserClient();
      await supabase
        .from("live_stream_events")
        .update({ lifecycle_status: "complete" })
        .eq("friendly_match_id", matchId)
        .not("lifecycle_status", "in", "(complete,cancelled,failed)");
      await supabase
        .from("live_stream_events")
        .update({ lifecycle_status: "complete" })
        .eq("match_id", matchId)
        .not("lifecycle_status", "in", "(complete,cancelled,failed)");
    } catch {
      // No es critico: el arreglo del permiso igual deja transmitir al mismo partido.
    }
  }

  async function cortar(forzado = false) {
    if (!forzado && !confirmarCorte) {
      setConfirmarCorte(true);
      return;
    }
    setConfirmarCorte(false);
    setPuedeDeshacer(false);
    setPistaGol(true);
    // Se apaga todo lo que miraba al envio: la cuenta atras del cierre, el envio y lo que se medía de el.
    setCierreEnSegundos(null);
    setKbpsActuales(null);
    enviadorRef.current = null;
    techoRef.current = techoVideoKbps;
    // Se apaga la grabacion de la repeticion, y se cierran los vivos de este partido que quedaron abiertos:
    // un vivo viejo ocupa el canal y le impide transmitir al proximo partido de la misma franja.
    pararGrabacion();
    void cerrarVivosDelPartido();
    if (relojRef.current !== null) window.cancelAnimationFrame(relojRef.current);
    equipoRef.current?.close();
    equipoRef.current = null;
    const origen = videoRef.current?.srcObject;
    if (origen instanceof MediaStream) origen.getTracks().forEach((pista) => pista.stop());
    const publicacion = publicacionRef.current;
    publicacionRef.current = "";
    if (publicacion) {
      // Sin esperar la respuesta: cortar tiene que ser instantaneo. Se cierra por detras.
      void fetch(
        `/api/live/youtube/partido?matchId=${encodeURIComponent(matchId)}&broadcastId=${encodeURIComponent(publicacion)}`,
        { method: "DELETE" }
      ).catch(() => null);
    }
    setEstado("listo");
    setDetalle("Transmisión cortada. El canal quedó cerrado.");
  }

  /**
   * FINALIZAR EL PARTIDO: el resultado queda guardado y cerrado.
   *
   * Cargar un gol y cerrar el partido son dos cosas distintas: el gol se carga en vivo, con la ventana
   * del partido abierta; el resultado final lo cierra el que organiza cuando termina. Esto lo hace del
   * lado del servidor (`/api/live/score` con `finalizar`), que es el único que sabe de qué tabla es el
   * partido y quién puede cerrarlo.
   *
   * Y después corta la transmisión: el partido terminó, no tiene sentido dejar la cámara al aire. Se
   * dice en la pregunta, para que nadie se sorprenda.
   */
  /**
   * Arma la IMAGEN del resultado (PNG 16:9) para compartir por WhatsApp o guardar.
   *
   * Se dibuja con la MISMA funcion que la placa que sale al aire, así lo que se comparte es exactamente
   * lo que se vio en la transmisión. Antes de dibujar se esperan las imágenes (escudos, logo, caras de
   * los goleadores) con un techo de tiempo: si alguna no llega, la imagen sale igual con lo que haya.
   */
  async function generarImagenFinal() {
    const datos = placaRef.current;
    if (!datos) return;
    await esperarImagenes([
      logoRef.current,
      canchaRef.current,
      escudosRef.current.casa,
      escudosRef.current.fuera,
      ...auspiciantesRef.current.map((tienda) => tienda.imagen),
      ...datos.goles.map((gol) => (gol.photoUrl ? retratosRef.current.get(gol.photoUrl) : null))
    ]);

    const lienzo = document.createElement("canvas");
    lienzo.width = 1200;
    lienzo.height = 675;
    const contexto = lienzo.getContext("2d");
    if (!contexto) return;
    dibujarPlacaFinal(
      contexto,
      {
        auspiciantes: auspiciantesRef.current,
        cancha: canchaRef.current,
        escudos: escudosRef.current,
        fecha: datos.fecha,
        goles: datos.goles,
        logo: logoRef.current,
        marcador: datos.marcador,
        nota: datos.nota,
        partido: partidoRef.current,
        retratos: retratosRef.current,
        titulo: datos.titulo
      },
      lienzo.width,
      lienzo.height,
      1
    );

    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/png"));
    if (!blob) return;
    const equipo = partidoRef.current;
    const nombre = `fulbito-${equipo.home.shortName}-${datos.marcador.casa}-${datos.marcador.fuera}-${equipo.away.shortName}.png`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9.-]+/g, "-")
      .toLowerCase();
    setImagenFinal((anterior) => {
      if (anterior) URL.revokeObjectURL(anterior.url);
      return { archivo: new File([blob], nombre, { type: "image/png" }), url: URL.createObjectURL(blob) };
    });
  }

  /** El texto que acompaña la imagen al compartirla. */
  function textoDelResultado() {
    const datos = placaRef.current;
    const equipo = partidoRef.current;
    if (!datos) return "";
    const goles = datos.goles
      .filter((gol) => gol.nombre)
      .map((gol) => `${gol.nombre}${gol.minuto !== null ? ` (${gol.minuto}')` : ""}`)
      .join(" · ");
    return [
      `${nombreDe(equipo.home)} ${datos.marcador.casa} - ${datos.marcador.fuera} ${nombreDe(equipo.away)}`,
      goles ? `Goles: ${goles}` : "",
      // El titulo de la placa (final del partido o final del primer tiempo): la placa y el texto dicen lo mismo.
      `${datos.titulo.charAt(0)}${datos.titulo.slice(1).toLowerCase()} en Fulbito TV`
    ]
      .filter((linea) => linea.length > 0)
      .join("\n");
  }

  /** Comparte la imagen con el menú del teléfono (WhatsApp, Instagram, lo que tenga). */
  async function compartirFinal() {
    if (!imagenFinal) return;
    const texto = textoDelResultado();
    // El menú del sistema es el único que puede mandar la imagen adentro de WhatsApp. Si el navegador no
    // lo tiene (o el teléfono no lo permite), se baja el archivo: nunca queda sin poder sacarla.
    if (navigator.canShare?.({ files: [imagenFinal.archivo] })) {
      try {
        await navigator.share({ files: [imagenFinal.archivo], text: texto, title: "Resultado final" });
        return;
      } catch {
        // Si cancela el menú, no es un error: queda la imagen ahí para bajarla.
        return;
      }
    }
    descargarFinal();
  }

  /** Baja la imagen del resultado. */
  function descargarFinal() {
    if (!imagenFinal) return;
    const enlace = document.createElement("a");
    enlace.download = imagenFinal.archivo.name;
    enlace.href = imagenFinal.url;
    enlace.rel = "noopener";
    enlace.click();
  }

  /**
   * ARRANCA EL JUEGO: el reloj, y la transmision si todavia no esta al aire.
   *
   * Es el boton que aprieta el que filma cuando el arbitro pita. Si ya venia transmitiendo (esta filmando
   * el calentamiento y los equipos entrando), solo arranca el reloj. Si corto en el entretiempo, ademas
   * vuelve a salir al aire. Y si hay una placa en pantalla, se levanta: vuelve la camara.
   */
  async function arrancarJuego() {
    if (!alAireRef.current) {
      await empezar();
      // Si no pudo salir al aire, el reloj no arranca: un reloj sin transmision no le sirve a nadie.
      if (!alAireRef.current) return;
    }
    if (placaRef.current) {
      placaRef.current = null;
      setPlaca(null);
      setImagenFinal((anterior) => {
        if (anterior) URL.revokeObjectURL(anterior.url);
        return null;
      });
      // La camara vuelve: el techo de datos tambien vuelve a lo normal.
      void ajustarTechoDeVideo(techoVideoKbps);
    }
    const reloj = cronometroRef.current;
    if (reloj.runningSinceMs === null) {
      cronometroRef.current = { ...reloj, runningSinceMs: Date.now() };
      guardarRelojGuardado(matchId, cronometroRef.current);
      setRelojTick((valor) => valor + 1);
    }
    setDetalle(`Reloj corriendo: ${overlayRelojMedio(cronometroRef.current.half)} tiempo.`);
  }

  /**
   * EL TECHO DE DATOS DEL VIDEO, SEGUN LO QUE HAYA EN PANTALLA.
   *
   * Con la placa en pantalla no hay camara: es una imagen quieta, y con el mismo techo de siempre se
   * gastaria lo mismo que con el partido en juego. Bajandolo, los minutos de entretiempo cuestan una
   * fraccion de lo que costaba -el egreso de la maquina del puente, que es lo que se mide-. Vuelve a
   * subir cuando vuelve la camara.
   *
   * Se cambia SIN cortar el envio -es el mismo canal, con otro techo, con `setParameters`-, que es la gran
   * diferencia con cambiar de camara: aquello reconectaba el envio y se caia la transmision.
   */
  async function ajustarTechoDeVideo(kbps: number) {
    const enviador = enviadorRef.current;
    if (!enviador || techoRef.current === kbps) return;
    try {
      const parametros = enviador.getParameters();
      parametros.encodings = (parametros.encodings?.length ? parametros.encodings : [{}]).map((codificacion) => ({
        ...codificacion,
        maxBitrate: kbps * 1000
      }));
      await enviador.setParameters(parametros);
      techoRef.current = kbps;
    } catch {
      // Si el telefono no deja, se transmite igual: esto ahorra, no habilita.
    }
  }

  /**
   * EL CIERRE AUTOMATICO DESPUES DEL RESULTADO.
   *
   * Cuando el resultado ya quedo guardado y la placa esta en pantalla, la transmision se corta sola a los
   * pocos segundos: el partido termino y no tiene sentido dejar la camara al aire gastando datos del
   * servidor. En el mando se ve la cuenta atras y quedan dos salidas que dicen lo que hacen: seguir
   * filmando el festejo -levanta la placa y devuelve la camara, diez minutos mas- o cortar ahora.
   */
  function armarCierreAutomatico() {
    setCierreEnSegundos(cierreAutomaticoSegundos);
  }

  /**
   * EL FESTEJO: DIEZ MINUTOS MAS DESPUES DEL RESULTADO.
   *
   * Lo pidio el canal: cuando el partido termina, el mejor momento es el de despues -los jugadores
   * festejando-. En vez de cortar a los siete segundos, se puede seguir diez minutos mas con la camara al
   * aire. La placa del resultado se levanta (vuelve la camara y el cartelito del resultado) y el techo de
   * datos vuelve al del partido. Al terminar los diez minutos, la transmision se corta sola.
   */
  async function empezarFestejo() {
    setCierreEnSegundos(null);
    placaRef.current = null;
    setPlaca(null);
    setImagenFinal((anterior) => {
      if (anterior) URL.revokeObjectURL(anterior.url);
      return null;
    });
    await ajustarTechoDeVideo(techoVideoKbps);
    setFestejoHasta(Date.now() + festejoMs);
    setDetalle("Festejo al aire: 10 minutos más. Cortá cuando quieras.");
  }

  /** Pone (o saca) al jugador del partido en pantalla: sale del plantel que ya esta cargado. */
  function ponerJugadorDelPartido() {
    if (mvp) {
      mvpRef.current = null;
      setMvp(null);
      setDetalle("El jugador del partido salió de pantalla.");
      return;
    }
    const equipo = mvpEquipo === "casa" ? partidoRef.current.home : partidoRef.current.away;
    const jugador = equipo.players.find((item) => String(item.number ?? item.name) === mvpJugador);
    if (!jugador) {
      setDetalle("Elegí primero el jugador del partido.");
      return;
    }
    const elegido = {
      nombre: jugador.name,
      numero: jugador.number,
      photoUrl: jugador.photoUrl
    };
    mvpRef.current = elegido;
    setMvp(elegido);
    // La foto del elegido tambien se pide, si no estaba ya de los goles.
    precargarRetratos(partidoRef.current);
    setDetalle(`${jugador.name} quedó como jugador del partido, en pantalla.`);
  }

  /** Para el reloj y guarda lo que corrio (lo usan el entretiempo y el final del partido). */
  function pararReloj() {
    const reloj = cronometroRef.current;
    if (reloj.runningSinceMs === null) return;
    cronometroRef.current = { carriedMs: overlayRelojLectura(reloj), half: reloj.half, runningSinceMs: null };
    guardarRelojGuardado(matchId, cronometroRef.current);
    setRelojTick((valor) => valor + 1);
  }

  /** Muestra una placa (la del entretiempo o la del final) y arma la imagen para compartir. */
  async function mostrarPlaca(titulo: string, nota: string, marcadorDeLaPlaca: { casa: number; fuera: number } = marcador) {
    placaRef.current = {
      fecha: fechaDelPartido(partidoRef.current.scheduledAt),
      goles: [...golesRef.current],
      inicio: Date.now() - inicioRef.current,
      marcador: { ...marcadorDeLaPlaca },
      nota,
      titulo
    };
    setPlaca({ marcador: { ...marcadorDeLaPlaca }, nota, titulo });
    /*
     * La placa tapa la camara: lo que sale al aire es una imagen quieta. Ahi el techo de datos baja (ver
     * `ajustarTechoDeVideo`), que es lo que hace que los minutos de placa -el entretiempo- cuesten una
     * fraccion de lo que costarian con el techo del partido en juego.
     */
    void ajustarTechoDeVideo(techoPlacaKbps);
    await generarImagenFinal();
  }

  /**
   * FIN DEL PRIMER TIEMPO.
   *
   * Lo que hace, en orden: para el reloj, pasa el marcador a "segundo tiempo" (para cuando vuelva a
   * arrancar) y pone en pantalla la placa del entretiempo con el resultado y el aviso de que vuelve el
   * segundo tiempo. NO corta la transmision sola: el que filma corta cuando quiere, igual que en el final
   * -asi la placa queda en el video del canal y no se pierde-, y en el mando le queda el aviso al lado.
   */
  async function finDelPrimerTiempo() {
    if (!confirmarEntretiempo) {
      setConfirmarEntretiempo(true);
      return;
    }
    setConfirmarEntretiempo(false);
    pararReloj();
    cronometroRef.current = { ...cronometroRef.current, half: 2 };
    guardarRelojGuardado(matchId, cronometroRef.current);
    setRelojTick((valor) => valor + 1);
    await mostrarPlaca("FINAL DEL PRIMER TIEMPO", "En breve, el segundo tiempo");
    setDetalle("Primer tiempo cerrado. La placa está en pantalla: cortá cuando quieras.");
  }

  async function finalizar(decision?: "base" | { casa: number; fuera: number }) {
    // El primer toque pregunta. Despues (o cuando ya se eligio con que marcador cerrar) se cierra.
    if (decision === undefined && !confirmarFinal) {
      setConfirmarFinal(true);
      return;
    }
    setConfirmarFinal(false);

    /*
     * SI LA PANTALLA SABE DE MAS GOLES QUE LA BASE, NO SE CIERRA EN SILENCIO.
     *
     * Es el caso que reporto el canal: corto la transmision, la retomo, anoto goles, y al finalizar la
     * base tenia 0-1 cuando el partido habia sido 3-2. La base es la que manda en el resultado, pero si
     * la pantalla tiene anotados mas goles que los que la base conoce, algun gol no quedo guardado (una
     * transmision anterior, un corte, una caida de red). Antes eso se cerraba sin decir nada y el
     * resultado final salia mal; ahora se pregunta y se puede corregir.
     */
    const anotados = contarGoles();
    if (decision === undefined && (anotados.casa > marcador.casa || anotados.fuera > marcador.fuera)) {
      setDesfasaje({ base: { ...marcador }, pantalla: anotados });
      return;
    }

    const correccion = decision !== undefined && decision !== "base" ? decision : null;
    setCerrando(true);
    try {
      const esAmistoso = partidoRef.current.kind === "friendly";
      const respuesta = await fetch("/api/live/score", {
        body: JSON.stringify({
          ...(esAmistoso ? { friendlyMatchId: matchId } : { matchId }),
          finalizar: true,
          ...(correccion ? { marcador: { away: correccion.fuera, home: correccion.casa } } : {})
        }),
        headers: { "content-type": "application/json" },
        method: "POST"
      });
      const datos = (await respuesta.json().catch(() => null)) as
        | { error?: string; reason?: string; score?: { away: number; home: number } }
        | null;
      if (!respuesta.ok || !datos?.score) {
        setDetalle(datos?.error || datos?.reason || `No se pudo cerrar el resultado (${respuesta.status}).`);
        return;
      }
      const guardado = { casa: datos.score.home, fuera: datos.score.away };
      setMarcador(guardado);
      pintarMarcador(guardado.casa, guardado.fuera);
      /*
       * LA PLACA FINAL QUEDA EN PANTALLA, Y NO SE CORTA SOLA.
       *
       * El partido terminó: lo que sale al aire es la placa del resultado (los dos escudos, el marcador,
       * los goleadores, el logo y las tiendas). No se corta automáticamente -el que transmite decide
       * cuándo- así la placa queda también en la grabación del canal, que es donde la gente la vuelve a
       * ver. Antes se cortaba al cerrar y la placa se perdía.
       */
      // El partido terminó: el reloj se para donde quedó y la placa final entra en pantalla.
      pararReloj();
      setFinalizado(true);
      setDesfasaje(null);
      await mostrarPlaca("SE FINALIZÓ EL PARTIDO", "", guardado);
      await generarImagenFinal();
      /*
       * Y la transmision se corta sola unos segundos despues: el partido termino, no se deja la camara al
       * aire gastando datos del puente. Queda la cuenta atras a la vista y el boton de quedarse al aire.
       */
      armarCierreAutomatico();
      setDetalle(`Resultado guardado. La placa está en pantalla: la transmisión se corta en ${cierreAutomaticoSegundos} s.`);
    } catch {
      setDetalle("No se pudo cerrar el resultado: no hay conexión.");
    } finally {
      setCerrando(false);
    }
  }

  const alAire = estado === "al-aire";
  const nombreCasa = nombreDe(partidoInicial.home) || "Local";
  const nombreFuera = nombreDe(partidoInicial.away) || "Visitante";
  // La letra de cada equipo, para la bola del boton de gol (la referencia muestra "+B" y el nombre al lado).
  const inicialCasa = nombreCasa.trim().charAt(0).toUpperCase();
  const inicialFuera = nombreFuera.trim().charAt(0).toUpperCase();
  /*
   * SI EL RELOJ ESTA CORRIENDO -y por lo tanto, si se puede tocar el partido-.
   *
   * Manda todo lo que hace al partido: el boton del reloj (arrancar el tiempo o cerrarlo), los botones de
   * gol -antes se podia marcar un gol con el reloj en cero, antes de que el arbitro pitara-, y la ayuda que
   * se lee abajo.
   */
  const enJuego = cronometroRef.current.runningSinceMs !== null;
  /*
   * EL MANDO SE ACOMODA SEGUN LA PANTALLA QUE HAY DE VERDAD, NO SEGUN LA QUE QUISIERA TENER.
   *
   * Aca me equivoque y hay que dejarlo escrito. Primero el reparto horizontal dependia de
   * `@media (orientation: landscape)`; como el telefono del canal no gira la app, la pantalla quedaba de
   * pie. Entonces "arregle" eso forzando el reparto horizontal mientras la transmision estaba al aire...
   * y fue peor: en una pantalla de pie, un reparto pensado para pantalla apaisada amontona todo -el reloj
   * pisado por el resultado, los nombres de los equipos cortados, botones fuera del borde-. Es la captura
   * que mando el canal.
   *
   * La leccion: si la pantalla esta de pie, el mando va de pie (una columna, legible). El reparto apaisado
   * es para cuando la pantalla ES apaisada. Y para que la pantalla sea apaisada de verdad existe
   * `prepararPantallaHorizontal`, que es donde habia que trabajar.
   */
  const apaisado = !enVertical;

  return (
    <div
      /*
       * LAS CLASES DICEN QUE SE PUEDE USAR EN ESTE MOMENTO.
       *
       * `is-final` cuando el partido termino y `sin-deshacer` cuando no hay ningun gol para deshacer: con eso
       * el CSS esconde los controles que ya no sirven (ver el bloque de dinamismo en enviar.css). La pantalla
       * queda con lo que se puede tocar, y nada mas.
       */
      className={`enviar${alAire ? " is-vivo" : ""}${finalizado ? " is-final" : ""}${mandoOculto ? " is-sin-mando" : ""}${apaisado ? " is-apaisado" : ""}${puedeDeshacer ? "" : " sin-deshacer"}`}
      ref={contenedorRef}
    >
      {/*
        EL CUADRO: LO QUE SALE AL CANAL, Y LA VISTA DEL QUE FILMA.

        El canvas esta siempre montado (aunque no se vea hasta que se transmite): ahi se dibuja la camara con
        el cartel, y es lo que se manda al puente. Si se desmontara, no habria nada que transmitir.

        Encima va la CAMARA CRUDA, que es lo que mira el que filma. Las dos piezas dicen cosas distintas: el
        canvas es lo que ve la gente en el canal -el cartel, la publicidad, la tarjeta del gol, la repeticion-,
        y la camara es la cancha, limpia. El que filma necesita la cancha: si mirara el canvas, durante una
        repeticion estaria viendo la repeticion en vez de lo que pasa enfrente, y se perderia el festejo.
      */}
      <div className="enviar__cuadro">
        <canvas className="enviar__video" ref={canvasRef} />
        <video className="enviar__camara" ref={videoRef} playsInline muted />
      </div>

      {alAire ? (
        <>
          {/* Arriba: la senal y el reloj del lado izquierdo. El logo de Fulbito va dibujado en el video
              (arriba a la derecha): si los controles fueran ahi, lo taparian. */}
          <div className="enviar__barra enviar__barra--arriba">
            {/*
              EL ESTADO Y EL CRONOMETRO, EN UNA SOLA PIEZA.

              Estaban separados y -peor- el cronometro de la transmision usaba la MISMA clase que el reloj
              del partido (`enviar__reloj`): dos cosas distintas con el mismo nombre, asi que las reglas que
              movian el reloj del partido movian tambien este, y uno terminaba tapando al otro. Ahora el
              cronometro vive adentro del cartel de EN VIVO, con su propia clase, y no se pisan.
            */}
            <span className="enviar__vivo">
              <i aria-hidden="true" />
              EN VIVO
              <em className="enviar__aire">{relojDe(segundos)}</em>
            </span>
            {/* Tambien al aire se puede compartir: engancha gente mientras se juega. */}
            <button
              aria-label="Compartir el partido"
              className="enviar__icono"
              onClick={() => void compartir()}
              title="Compartir el partido"
              type="button"
            >
              <Share2 aria-hidden="true" size={20} />
            </button>
            <button
              aria-label={completa ? "Salir de pantalla completa" : "Ver en pantalla completa"}
              className="enviar__icono"
              onClick={() => void alternarPantallaCompleta()}
              title={completa ? "Salir de pantalla completa" : "Ver en pantalla completa"}
              type="button"
            >
              {completa ? <Minimize2 aria-hidden="true" size={20} /> : <Maximize2 aria-hidden="true" size={20} />}
            </button>
            {/*
              VER EL VIDEO SIN LOS CONTROLES.

              El que transmite no siempre necesita el mando a la vista: cuando sigue la jugada, lo que quiere
              es ver el cuadro entero. Este boton esconde todo el panel -los botones NO salen en el video, son
              pantalla de esta pantalla- y queda solo este boton para volver.
            */}
            <button
              aria-label={mandoOculto ? "Mostrar los controles" : "Ocultar los controles"}
              aria-pressed={mandoOculto}
              className={`enviar__icono${mandoOculto ? " is-activo" : ""}`}
              onClick={() => setMandoOculto((valor) => !valor)}
              title={mandoOculto ? "Mostrar los controles" : "Ver el video sin controles"}
              type="button"
            >
              {mandoOculto ? <Eye aria-hidden="true" size={20} /> : <EyeOff aria-hidden="true" size={20} />}
            </button>
          </div>

          {/*
            SI EL TELEFONO QUEDA DE PIE, SE AVISA.

            Se transmite en horizontal y la pantalla se gira sola al salir al aire, pero hay navegadores que
            no dejan. De pie, el cuadro sale recortado al medio: mas de la mitad de la cancha queda afuera.
            El cartel no tapa nada del video que sale al canal (es pantalla de la pantalla) y desaparece solo
            cuando el telefono se gira.
          */}
          {enVertical && !mandoOculto ? (
            <p className="enviar__gira">
              <RotateCw aria-hidden="true" size={18} />
              {giroProblema
                ? `Girá el teléfono a mano: ${giroProblema}`
                : "Girá el teléfono: se transmite en horizontal"}
            </p>
          ) : null}

          {/*
            El mando, abajo y en un solo panel (la zona donde llega el pulgar).
            - El marcador de bolsillo: el resultado al medio y un boton grande por equipo. Asi se anota un
              gol sin apuntar a un boton chico, y el resultado se ve sin tener que mirar el video.
            - Abajo, los tres controles: cambiar de camara, acercar y cortar.
          */}
          <div className="enviar__mando">
            {/*
              OJO CON EL RESULTADO (ver la nota en `finalizar`).

              Aparece solo cuando la pantalla tiene anotados MAS goles que los que la base conoce: quiere
              decir que algun gol no quedo guardado (una transmision anterior, un corte, una caida de red).
              Se elige con cual cerrar, con los dos numeros a la vista: un resultado distinto al que se
              jugo no se cierra sin que el que transmite lo haya visto.
            */}
            {desfasaje ? (
              <div className="enviar__desfasaje">
                <header>
                  <AlertTriangle aria-hidden="true" size={16} />
                  <div>
                    <span>Revisá el resultado antes de cerrar</span>
                    <strong>
                      La base dice {desfasaje.base.casa}–{desfasaje.base.fuera} y acá se anotaron{" "}
                      {desfasaje.pantalla.casa}–{desfasaje.pantalla.fuera}
                    </strong>
                    <small>
                      Puede ser que los goles de una transmisión anterior no hayan quedado guardados. Elegí con
                      cuál cerrar: corregir deja el marcador en lo que se anotó en esta pantalla.
                    </small>
                  </div>
                </header>
                <div className="enviar__desfasaje-acciones">
                  <button onClick={() => void finalizar(desfasaje.pantalla)} type="button">
                    Corregir a {desfasaje.pantalla.casa}–{desfasaje.pantalla.fuera} y cerrar
                  </button>
                  <button onClick={() => void finalizar("base")} type="button">
                    Cerrar con {desfasaje.base.casa}–{desfasaje.base.fuera}
                  </button>
                  <button onClick={() => setDesfasaje(null)} type="button">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : null}

            {/*
              LA PLACA QUE ESTÁ EN PANTALLA (el final del partido o el entretiempo).

              Misma pieza para los dos momentos: cambia el título y el aviso. Con el partido finalizado el
              resultado ya quedó cerrado; en el entretiempo todavía se pueden corregir goles.
            */}
            {placa ? (
              <div className="enviar__final">
                <header>
                  <Flag aria-hidden="true" size={16} />
                  <div>
                    <span>{placa.titulo}</span>
                    <strong>
                      {nombreCasa} {placa.marcador.casa} – {placa.marcador.fuera} {nombreFuera}
                    </strong>
                    <small>
                      {placa.nota
                        ? `La placa está en pantalla. Cortá cuando quieras: al arrancar de nuevo, sigue el segundo tiempo.`
                        : "La placa del resultado está en pantalla. La transmisión se corta sola en unos segundos."}
                    </small>
                  </div>
                </header>
                {/*
                  LA CUENTA ATRAS DEL CIERRE.
 
                  El partido terminó: la placa queda unos segundos y la transmisión se corta sola, para no
                  dejar la cámara al aire gastando datos del puente. Y quedan dos salidas que dicen lo que
                  hacen: seguir filmando el festejo -levanta la placa, vuelve la cámara y da diez minutos
                  más- o cortar en el acto.
                */}
                {finalizado ? (
                  <>
                    {/*
                      LAS DOS SALIDAS, SIEMPRE A LA VISTA.

                      Antes estaban adentro del bloque de la cuenta atrás: cuando la cuenta terminaba -o el
                      corte se disparaba- desaparecían, y el que filma se quedaba sin ninguna forma de
                      seguir filmando el festejo. El canal lo reportó tal cual: "no se ve el botón Seguir
                      filmando ni el festejo".

                      Ahora quedan fijas mientras la placa esté en pantalla, y la cuenta atrás es solo el
                      aviso de que se va a cortar sola. Cada botón dice lo que hace, con la cámara como
                      parte de la promesa: uno levanta la placa y devuelve la imagen, el otro corta.
                    */}
                    <div className="enviar__cierre">
                      {cierreEnSegundos !== null ? (
                        <p>
                          Se corta sola en <b>{cierreEnSegundos} s</b> si no tocás nada.
                        </p>
                      ) : null}
                      <div className="enviar__cierre-acciones">
                          <button onClick={() => void empezarFestejo()} type="button">
                            <PartyPopper aria-hidden="true" size={16} />
                            <span>
                              Seguir filmando el festejo
                              <small>Vuelve la cámara y tenés 10 minutos más</small>
                            </span>
                          </button>
                          <button onClick={() => void cortar(true)} type="button">
                            <Scissors aria-hidden="true" size={16} />
                            <span>
                              Cortar ahora
                              <small>Se termina la transmisión</small>
                            </span>
                      </button>
                      </div>
                    </div>

                    {festejoHasta !== null ? (
                      <p className="enviar__festejo">
                        <PartyPopper aria-hidden="true" size={15} />
                        Festejo al aire: quedan <b>{relojDe(Math.ceil(festejoRestante / 1000))}</b>
                        <button onClick={() => void cortar(true)} type="button">
                          Cortar
                        </button>
                      </p>
                    ) : null}

                    {/*
                      EL JUGADOR DEL PARTIDO.

                      Sale del plantel que ya está cargado (el mismo de los goles), se pone en pantalla con un
                      toque y se saca con el mismo botón. Va medio transparente sobre la cámara, mientras los
                      jugadores festejan: es el cierre que tienen las transmisiones grandes.
                    */}
                    <div className="enviar__mvp">
                      <header>
                        <Star aria-hidden="true" size={16} />
                        <div>
                          <span>Jugador del partido</span>
                          <small>Se pone en pantalla, medio transparente, mientras festejan.</small>
                        </div>
                      </header>
                      <div className="enviar__mvp-elegir">
                        <select
                          aria-label="Equipo del jugador del partido"
                          onChange={(evento) => {
                            setMvpEquipo(evento.target.value === "fuera" ? "fuera" : "casa");
                            setMvpJugador("");
                          }}
                          value={mvpEquipo}
                        >
                          <option value="casa">{nombreCasa}</option>
                          <option value="fuera">{nombreFuera}</option>
                        </select>
                        <select
                          aria-label="Jugador del partido"
                          onChange={(evento) => setMvpJugador(evento.target.value)}
                          value={mvpJugador}
                        >
                          <option value="">Elegí el jugador…</option>
                          {(mvpEquipo === "casa" ? partidoInicial.home : partidoInicial.away).players.map((jugador) => (
                            <option key={`${jugador.number ?? jugador.name}`} value={String(jugador.number ?? jugador.name)}>
                              {jugador.number === null ? jugador.name : `${jugador.number} · ${jugador.name}`}
                            </option>
                          ))}
                        </select>
                        <button onClick={ponerJugadorDelPartido} type="button">
                          {mvp ? "Sacar de pantalla" : "Poner en pantalla"}
                        </button>
                      </div>
                      {mvp ? (
                        <small className="enviar__mvp-aviso">
                          En pantalla: {mvp.numero === null ? mvp.nombre : `${mvp.numero} · ${mvp.nombre}`}
                        </small>
                      ) : null}
                    </div>
                  </>
                ) : null}
                {imagenFinal ? (
                  <figure className="enviar__final-imagen">
                    <img alt="Placa del resultado final" src={imagenFinal.url} />
                    <figcaption>
                      <button onClick={() => void compartirFinal()} type="button">
                        <Share2 aria-hidden="true" size={16} />
                        Compartir
                      </button>
                      <button onClick={descargarFinal} type="button">
                        Descargar
                      </button>
                    </figcaption>
                  </figure>
                ) : (
                  <p className="enviar__final-generando">Armando la imagen del resultado…</p>
                )}
              </div>
            ) : null}

            {/*
              EL RELOJ DEL PARTIDO Y EL ENTRETIEMPO (ver `arrancarJuego` y `finDelPrimerTiempo`).

              "Inicio" es lo que aprieta el que filma cuando el árbitro pita: arranca el tiempo en pantalla
              y, si todavía no estaba transmitiendo, sale al aire (así puede filmar el calentamiento y los
              equipos entrando, y arrancar el reloj justo en el pitazo). "Fin del 1er tiempo" para el reloj
              y pone en pantalla la placa del descanso con el resultado; después, "Inicio" vuelve a salir y
              sigue con "2T". Los botones dicen lo que va a pasar antes de tocarlos.
            */}
            <div className="enviar__reloj">
              <div className="enviar__reloj-tiempo">
                {/*
                  ACA YA NO VA EL TIEMPO, SOLO EL ESTADO.

                  El tiempo estaba dos veces en la pantalla: en el cartel que se graba en el video (arriba a
                  la izquierda, que es el que ve el que mira el partido) y aca, en el mando. El canal pidio
                  dejar uno solo: el de arriba. Asi que aca queda nada mas el estado del reloj y lo que se
                  esta subiendo, que es lo que el mando aporta y el cartel no dice.
                */}
                <small>
                  {cronometroRef.current.runningSinceMs === null ? "reloj parado" : "reloj corriendo"}
                  {/* Lo que se está subiendo de verdad: con la placa en pantalla baja solo (ver
                      `ajustarTechoDeVideo`), y acá se ve. */}
                  {kbpsActuales !== null ? ` · ${kbpsActuales >= 1000 ? `${(kbpsActuales / 1000).toFixed(1)} Mbps` : `${kbpsActuales} kbps`}` : ""}
                </small>
              </div>
              {/*
                UN SOLO BOTON, EL QUE TOCA EN ESTE MOMENTO.

                Antes estaban los dos a la vista y no decian lo mismo que hacia el reloj: se podia
                arrancar el 1er tiempo y cerrarlo con el mismo par de botones, y ya en el entretiempo
                seguia apareciendo "Fin del 1er tiempo". El canal lo pidio al reves: un boton que diga
                lo que se puede hacer ahora, y nada mas. El recorrido completo es:

                   Empezar el 1er tiempo  ->  Terminar el 1er tiempo  ->  Empezar el 2do tiempo
                   ->  Terminar el partido (que cierra el partido y guarda el resultado)

                El reloj manda: si esta corriendo, el boton cierra el tiempo; si esta parado, arranca el
                tiempo en el que estamos. No hay forma de tocar el que no es.
              */}
              <div className="enviar__reloj-acciones">
                {enJuego ? (
                  <button
                    className={`enviar__control enviar__control--entretiempo${confirmarEntretiempo || confirmarFinal ? " is-confirmando" : ""}`}
                    onClick={() => (cronometroRef.current.half === 1 ? void finDelPrimerTiempo() : void finalizar())}
                    type="button"
                  >
                    <Pause aria-hidden="true" size={16} />
                    {/*
                      LOS BOTONES DICEN QUE VA A PASAR, EN PALABRAS DEL QUE FILMA.
 
                      El canal lo pidio asi: "que sea mas practico, mas entendible para el usuario que
                      graba". Antes el del segundo tiempo decia "Final del 2do tiempo" y no se entendia que
                      con eso se cierra el partido y se guarda el resultado. Ahora es "Terminar el partido",
                      y el arranque del segundo tiempo es "Empezar el 2do tiempo": empezar y terminar, como
                      se habla.
                    */}
                    {cronometroRef.current.half === 1
                      ? confirmarEntretiempo
                        ? "¿Terminar el 1er tiempo?"
                        : "Terminar el 1er tiempo"
                      : confirmarFinal
                        ? "¿Terminar el partido?"
                        : "Terminar el partido"}
                  </button>
                ) : (
                  <button
                    className="enviar__control enviar__control--inicio"
                    onClick={() => void arrancarJuego()}
                    type="button"
                  >
                    <Play aria-hidden="true" size={16} />
                    {cronometroRef.current.half === 1 ? "Empezar el 1er tiempo" : "Empezar el 2do tiempo"}
                  </button>
                )}
              </div>
              <p className="enviar__reloj-ayuda">
                {cronometroRef.current.half === 1 && !enJuego
                  ? "Arrancá el reloj cuando el árbitro pita: hasta entonces no se pueden marcar goles."
                  : cronometroRef.current.half === 2 && enJuego
                    ? "Al terminar, «Terminar el partido» cierra el resultado y te ofrece seguir filmando el festejo."
                    : "Los goles se marcan con el reloj corriendo."}
              </p>
            </div>

            {/*
              El resultado, en su propio renglon y grande: es lo primero que se mira. Deshacer va al
              costado, lejos de los botones de gol, para no tocarlo sin querer.
            */}
            <div className="enviar__marcador">
              <span className="enviar__tanteador">
                <b>{marcador.casa}</b>
                <i aria-hidden="true">–</i>
                <b>{marcador.fuera}</b>
              </span>
            </div>

            {/*
              DESHACER, ABAJO Y AL MEDIO.

              Estaba en el techo, al lado del resultado, y el canal lo leyo como lo que parece: "una flechita
              de volver" entre los iconos de arriba (compartir, ojo, pantalla completa). Deshacer pertenece a
              los goles, asi que se va abajo, al medio del piso, entre los dos botones de gol, y con su
              palabra escrita para que no haya dudas de que hace.
            */}
            <div className="enviar__deshacer">
              <button
                aria-label="Deshacer el último gol"
                className={`enviar__control enviar__control--undo${confirmarDeshacer ? " is-confirmando" : ""}`}
                disabled={guardando}
                onClick={() => void pedirDeshacer()}
                title="Deshacer el último gol"
                type="button"
              >
                <Undo2 aria-hidden="true" size={18} />
                {/* La pregunta, adentro del boton: es donde esta mirando el dedo. */}
                <span>{confirmarDeshacer ? "¿Seguro que querés deshacer el resultado?" : "Deshacer"}</span>
              </button>
            </div>

             {/*
               DE QUIEN FUE EL GOL.
 
               Aparece apenas se confirma un gol, con los jugadores cargados en ese equipo: se toca el
               numero y sale el nombre en el banner del video. El campo del numero esta siempre, para el
               equipo que todavia no tiene el plantel cargado; y "Sin número" cierra la pregunta y deja el
               gol cantado con el nombre del equipo. Nada de esto frena el partido: el gol ya se sumo.
             */}
             {autorDe ? (
               <div className="enviar__autor">
                 <header>
                   <span>¿Quién hizo el gol?</span>
                   <b>{autorDe === "casa" ? nombreCasa : nombreFuera}</b>
                   <button onClick={() => elegirAutor(null)} type="button">
                     Sin número
                   </button>
                 </header>

                 {plantelDe(autorDe).length > 0 ? (
                   <div className="enviar__autor-lista">
                     {plantelDe(autorDe).map((jugador, indice) => (
                       <button
                         key={`autor-${jugador.number ?? "s"}-${indice}`}
                         onClick={() => elegirAutor(jugador)}
                         type="button"
                       >
                         {/*
                           La cara del jugador, la misma que tiene cargada en su equipo: se toca la cara
                           correcta y no un numero a ciegas. Aca va derecho desde el almacenamiento (es
                           una imagen de pantalla, no del video): por el proxy propio pasa solo lo que se
                           dibuja DENTRO de la transmision, que es donde el canvas se marca.
                         */}
                         {jugador.photoUrl ? (
                           <img alt="" className="enviar__autor-cara" src={jugador.photoUrl} />
                         ) : (
                           <span aria-hidden="true" className="enviar__autor-cara is-vacia">
                             {getPlayerInitials({ display_name: jugador.name })}
                           </span>
                         )}
                         <b>{jugador.number ?? "–"}</b>
                         <span>{jugador.name || "Sin nombre"}</span>
                       </button>
                     ))}
                   </div>
                 ) : (
                   <p className="enviar__autor-aviso">
                     Este equipo todavía no tiene el plantel cargado: poné el número y listo.
                   </p>
                 )}

                 <label className="enviar__autor-numero">
                   <span>Número</span>
                   <input
                     aria-label="Número del jugador que hizo el gol"
                     inputMode="numeric"
                     maxLength={2}
                     onChange={(evento) => setNumeroSuelto(evento.target.value.replace(/\D/g, ""))}
                     placeholder="9"
                     value={numeroSuelto}
                   />
                   <button disabled={!numeroSuelto} onClick={() => elegirPorNumero()} type="button">
                     Listo
                   </button>
                 </label>
               </div>
             ) : null}

             {/* Un boton por equipo: anchos, con aire entre ellos y separados del resultado. */}
            <div className="enviar__goles">
              <button
                className={`enviar__gol${confirmarGol === "casa" ? " is-confirmando" : ""}`}
                disabled={guardando || !enJuego}
                onClick={() => void anotar("casa")}
                type="button"
              >
                {/*
                  LA BOLA VERDE CON EL "+" Y LA LETRA DEL EQUIPO, y el nombre al lado: es el boton de la
                  referencia que trajo el canal. La bola es lo que se toca -queda grande, abajo a la
                  izquierda, donde llega el pulgar- y el nombre acompana para no dudar de que equipo es.
                */}
                <span aria-hidden="true" className="enviar__gol-bola">
                  <Plus size={18} />
                  <i>{inicialCasa}</i>
                </span>
                <b>{confirmarGol === "casa" ? "¿Confirmás el gol?" : nombreCasa}</b>
              </button>

              <button
                className={`enviar__gol${confirmarGol === "fuera" ? " is-confirmando" : ""}`}
                disabled={guardando || !enJuego}
                onClick={() => void anotar("fuera")}
                type="button"
              >
                <span aria-hidden="true" className="enviar__gol-bola">
                  <Plus size={18} />
                  <i>{inicialFuera}</i>
                </span>
                <b>{confirmarGol === "fuera" ? "¿Confirmás el gol?" : nombreFuera}</b>
              </button>
            </div>

            {/*
              LA REPETICION, A MANO DEL QUE FILMA.

              Es el boton que hace lo que hace una repeticion de television: vuelve a mostrar los ultimos
              segundos, con el golpe de marca adelante. Existe solo con la transmision al aire y con algo ya
              grabado, y dice su estado: mientras la repeticion sale al aire, el boton lo dice, para que nadie
              toque de nuevo pensando que el toque no entro.

              Lo que se repite es lo que YA salio al canal, asi que la jugada del gol esta adentro: el que
              filma toca el boton cuando el gol acaba de pasar.
            */}
            {alAire ? (
              <button
                className={`enviar__repetir${repetiendo ? " is-activa" : ""}`}
                disabled={!puedeRepetir || repetiendo}
                onClick={() => void repetir()}
                type="button"
              >
                <span aria-hidden="true" className="enviar__repetir-flecha">↺</span>
                <b>{repetiendo ? "Repitiendo…" : "Repetición"}</b>
              </button>
            ) : null}

            {pistaGol ? (
              <p className="enviar__pista">
                {enJuego ? (
                  <>
                    Tocá <b>+</b> al lado del equipo que hizo el gol
                  </>
                ) : (
                  // Con el reloj parado no se marca: el partido no arranco (o el tiempo ya se cerro).
                  <>Los goles se marcan con el <b>reloj corriendo</b></>
                )}
              </p>
            ) : null}

            {/*
              Acercar, en su propio renglon y a todo el ancho: apretado al lado de "Cortar" no se podia
              usar (lo pidio el dueno del canal), y asi el dedo tiene toda la barra para arrastrar.
            */}
            {zoomMax > 0 ? (
              <label className="enviar__zoom">
                <ZoomIn aria-hidden="true" size={16} />
                <span>Acercar</span>
                <input
                  aria-label="Acercar o alejar"
                  max={zoomMax}
                  min={1}
                  onChange={(evento) => void cambiarZoom(Number(evento.target.value))}
                  step={0.1}
                  type="range"
                  value={zoom}
                />
                <b>{zoom.toFixed(1)}x</b>
              </label>
            ) : null}

            <div className="enviar__barra enviar__barra--abajo">
              {/*
                EL SELECTOR DE CAMARA YA NO ESTA.

                Primero se fue la camara frontal -al cambiarla, la transmision se cortaba en algunos
                equipos-. Despues el canal pidio sacar tambien el boton: ocupaba lugar y, con un telefono
                comun, no habia nada que elegir (la lista ya viene sin la frontal, asi que mostraba
                "Camara trasera" una y otra vez). Ahora la camara se elige sola al salir al aire: la
                trasera, o la ultima que se haya usado.
              */}
              <button
                className={`enviar__control enviar__control--cortar${confirmarCorte ? " is-confirmando" : ""}`}
                onClick={() => void cortar()}
                title="Corta la transmisión y cierra el canal. El resultado queda como está."
                type="button"
              >
                <Scissors aria-hidden="true" size={16} />
                {/* El nombre dice la CONSECUENCIA, que es lo que distingue a este boton del otro:
                    cortar deja el partido como esta. Antes decia solo "Cortar" y se confundia con
                    "Finalizar partido", que ademas cierra el resultado para siempre. */}
                {confirmarCorte ? "¿Cortar ahora?" : "Cortar (sigue el partido)"}
              </button>

              {/*
                FINALIZAR EL PARTIDO.

                Es distinto de cortar: acá el partido terminó, así que además de cortar la transmisión se
                cierra el resultado en la base (queda final y bloqueado, no se toca más). El primer toque
                pregunta y dice las dos cosas que van a pasar, porque cerrar un resultado no se deshace de
                un toque.
              */}
              <button
                className={`enviar__control enviar__control--final${confirmarFinal ? " is-confirmando" : ""}`}
                disabled={cerrando}
                onClick={() => void finalizar()}
                title="El partido terminó: guarda y cierra el resultado, y corta la transmisión."
                type="button"
              >
                <Flag aria-hidden="true" size={16} />
                {/* Y aca al reves: el nombre tiene que avisar que esto NO es solo cortar el vivo —
                    cierra el resultado en la base y queda bloqueado, no se deshace.
                    OJO: el aviso de confirmacion de abajo se deja EXACTAMENTE como estaba
                    ("Se guarda y se corta"): dice las DOS consecuencias, y una version anterior de este
                    cambio lo habia acortado a "Cierra el resultado", comiendose la mitad del aviso justo
                    en una accion irreversible. Lo atrapo kick-live.test.mjs. */}
                {cerrando
                  ? "Cerrando…"
                  : confirmarFinal
                    ? "¿Finalizar? Se guarda y se corta"
                    : "Finalizar partido (cierra el resultado)"}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="enviar__preparacion">
          {/*
            AVISO GRANDE: AHORA MISMO NO ESTAS TRANSMITIENDO.

            Nacio de un caso real y caro: el canal dejo el telefono filmando un partido, la app se habia
            recargado (una actualizacion) y habia vuelto sola a esta pantalla. Como el cuadro de video queda
            apagado y la pantalla previa se parece bastante a la del vivo, el camarografo siguio filmando
            creyendo que estaba al aire: no se estaba transmitiendo nada.

            De ahi que este cartel vaya ARRIBA DE TODO, antes que cualquier otra cosa, y diga dos cosas: que
            no se esta transmitiendo y que hay que tocar el boton. No es decoracion: es la diferencia entre
            un partido transmitido y un partido perdido.
          */}
          <p className="enviar__apagado" role="status">
            <AlertTriangle aria-hidden="true" size={20} />
            <span>
              <b>No estás transmitiendo</b>
              <small>La cámara está apagada y no se está viendo en el canal. Tocá «Empezar a transmitir».</small>
            </span>
          </p>

          <header className="enviar__marca">
            <img alt="" className="enviar__pelota" src="/assets/logo-fulbito-transparente.png" />
            <div className="enviar__marca-texto">
              <strong>Fulbito TV</strong>
              <span>El canal del fútbol amateur</span>
            </div>
            {/*
              Arriba a la derecha, el canal como se ve en un telefono: es la marca de la app (el marco
              redondeado con la notificacion arriba es lo que hace que se lea "pantalla de smartphone").
            */}
            <span aria-hidden="true" className="enviar__pantalla">
              <img alt="" src="/assets/logo-fulbito-transparente.png" />
            </span>
          </header>

          <h1 className="enviar__titulo">Transmitir partido</h1>
          <p className="enviar__chapa">
            <span>Gratis</span>
            <span>Se ve en la app</span>
          </p>
          {/* El estado es lo unico tecnico que queda: si no hay nada que decir, no se muestra. */}
          {estado === "error" || detalle !== "Tocá el botón y aceptá la cámara." ? (
            <p className={`enviar__estado${estado === "error" ? " is-error" : ""}`}>{detalle}</p>
          ) : null}

          {/* La tarjeta del partido: los dos equipos, con el VS entre medio, como en la previa de una liga. */}
          <div className="enviar__carta">
            <span className="enviar__carta-equipo">
              {partidoInicial.home.badgeUrl ? (
                <img
                  alt=""
                  className="enviar__carta-escudo"
                  src={`/api/live/escudo?url=${encodeURIComponent(partidoInicial.home.badgeUrl)}`}
                />
              ) : (
                <b className="enviar__carta-escudo is-iniciales" style={{ borderColor: partidoInicial.home.color }}>
                  {partidoInicial.home.initials}
                </b>
              )}
              <span>{nombreCasa}</span>
            </span>
            <b className="enviar__carta-vs">VS</b>
            <span className="enviar__carta-equipo is-visitante">
              {partidoInicial.away.badgeUrl ? (
                <img
                  alt=""
                  className="enviar__carta-escudo"
                  src={`/api/live/escudo?url=${encodeURIComponent(partidoInicial.away.badgeUrl)}`}
                />
              ) : (
                <b className="enviar__carta-escudo is-iniciales" style={{ borderColor: partidoInicial.away.color }}>
                  {partidoInicial.away.initials}
                </b>
              )}
              <span>{nombreFuera}</span>
            </span>
          </div>

          {/* El boton, con el gancho de marketing y el haz de luz que lo ilumina desde abajo. */}
          <p className="enviar__gancho">Tu partido, en vivo, en Fulbito TV</p>
          <div className="enviar__accion">
            <button
              className="enviar__boton"
              disabled={estado === "conectando"}
              onClick={() => void empezar()}
              type="button"
            >
              {estado === "conectando" ? (
                "Conectando…"
              ) : (
                <>
                  <Video aria-hidden="true" size={19} />
                  Empezar a transmitir
                </>
              )}
            </button>
            <span className="enviar__haz" aria-hidden="true" />
          </div>

          {/*
            SE TRANSMITE EN HORIZONTAL, SIEMPRE.

            Antes se elegia entre horizontal, vertical y automatico. El canal lo cerro: entre todos los
            partidos la transmision tiene que verse igual, y de pie el cuadro sale recortado al medio. Ahora
            es horizontal y nada mas, y al empezar el telefono se gira solo; si no lo permite, queda el
            cartel que pide girarlo a mano. Ya no hay nada que elegir aca.
          */}
          <p className="enviar__forma">
            <Video aria-hidden="true" size={18} />
            <span>
              <b>Se transmite en horizontal</b>
              <small>Así entra la cancha entera. Al empezar, el teléfono se gira solo.</small>
            </span>
          </p>

          {/*
            Por cual de los dos canales nuestros sale la transmision. Los dos andan: Kick (Fulbito TV) y
            YouTube (Fulbito LATAM). El de YouTube se habilita solo cuando las credenciales del canal
            estan cargadas, para que nadie elija un canal que no va a recibir nada.
          */}
          <div aria-label="Canal por el que se transmite" className="enviar__canales" role="radiogroup">
            <button
              aria-pressed={canal === "kick"}
              className={`enviar__canal${canal === "kick" ? " is-elegido" : ""}`}
              onClick={() => setCanal("kick")}
              type="button"
            >
              <b>Kick</b>
              <small>Fulbito TV</small>
            </button>
            <button
              aria-pressed={canal === "youtube"}
              className={`enviar__canal${canal === "youtube" ? " is-elegido" : ""}`}
              disabled={!youtubeConectado}
              onClick={() => setCanal("youtube")}
              title="Se habilita al conectar el canal de YouTube"
              type="button"
            >
              <b>YouTube</b>
              <small>{youtubeConectado ? "Fulbito LATAM" : "Próximamente"}</small>
            </button>
          </div>

          {/*
            LA VERSION DEL CODIGO, A LA VISTA.

            Nacio de un caso real: se corrigio el cartel y el resultado, y la pantalla siguio mostrando lo
            viejo durante dias porque se habia quedado con una version guardada, sin forma de notarlo desde
            afuera. Con la version a la vista, "no veo los cambios" pasa a ser un dato: se compara con el
            ultimo commit y se sabe si hay que refrescar o si el cambio falto.
          */}
          {version ? (
            <p className="enviar__version" data-version={version}>
              Versión {version}
            </p>
          ) : null}

          {/*
            Compartir para juntar gente: un toque abre el menu del telefono (WhatsApp, Instagram, TikTok,
            Facebook, lo que tenga) con el mensaje y el enlace ya armados. El boton de WhatsApp queda a
            mano porque anda en cualquier telefono, aunque no tenga el menu de compartir.
          */}
          <div className="enviar__compartir">
            <button className="enviar__compartir-boton" onClick={() => void compartir()} type="button">
              <Share2 aria-hidden="true" size={18} />
              {compartido === "compartido"
                ? "¡Compartido!"
                : compartido === "copiado"
                  ? "¡Enlace copiado!"
                  : "Avisar a mis contactos"}
            </button>
            <a
              className="enviar__compartir-wa"
              href={`https://wa.me/?text=${encodeURIComponent(
                `¡Mirá el partido en vivo! ${nombreCasa} vs ${nombreFuera}, por Fulbito TV ${fulbitoKickChannelUrl}`
              )}`}
              rel="noreferrer"
              target="_blank"
            >
              <MessageCircle aria-hidden="true" size={16} />
              WhatsApp
            </a>
          </div>

          {/* El banner de las tiendas que se suman a la app (las que auspician Fulbito TV). */}
          <div className="enviar__auspiciantes">
            <span className="enviar__auspiciantes-titulo">Con el apoyo de</span>
            <div className="enviar__auspiciantes-lista">
              {/* Se muestran hasta seis: si hay muchas tiendas, el resto se resume en un "+N" para que la
                  pantalla no se llene (las que no entran igual salen en el video, de a una). */}
              {((auspiciantes ?? []).length > 0 ? (auspiciantes ?? []).slice(0, 6) : [null, null, null]).map((tienda, indice) => (
                <span className="enviar__auspiciante" key={`auspiciante-${indice}`}>
                  {tienda ? (
                    tienda.logo ? (
                      // Con logo se muestra el logo; sin logo, el nombre de la tienda.
                      <img alt={tienda.nombre} src={tienda.logo} />
                    ) : (
                      tienda.nombre
                    )
                  ) : (
                    "Tu tienda acá"
                  )}
                </span>
              ))}
              {(auspiciantes ?? []).length > 6 ? (
                <span className="enviar__auspiciante is-mas">+{(auspiciantes ?? []).length - 6} más</span>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
