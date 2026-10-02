"use client";

import { useEffect, useRef, useState } from "react";

import {
  Flag,
  Maximize2,
  MessageCircle,
  Minimize2,
  Plus,
  RotateCcw,
  Scissors,
  Share2,
  Undo2,
  Video,
  ZoomIn
} from "lucide-react";

import { fulbitoKickChannelUrl } from "@/lib/live-channels";

import { getPlayerInitials } from "@/lib/player-media";

import {
  overlayAperturaFactor,
  overlayAperturaPlan,
  overlayAperturaPorGolMs,
  overlayAperturaPrimeraMs,
  overlayGolDurationMs,
  overlayJugadorPorNumero,
  overlayPollMs,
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
  apertura: number
) {
  const vertical = ancho < alto;
  const t = Math.max(0, Math.min(1, apertura));
  const margen = Math.round(ancho * 0.03);
  /*
   * El cartel se mide con el LADO CORTO del cuadro: asi, en un telefono parado, no se agranda de mas.
   *
   * Y es CHICO a proposito: el canal lo pidio mas chico despues de verlo en el vivo, porque el cartel
   * abierto le comia video. Los dos tamaños bajaron parejo (el chico y el abierto): el cartel sigue
   * leyendose, pero ocupa menos pantalla.
   */
  const cajaAlto = Math.round(Math.min(ancho, alto) * (vertical ? 0.155 : 0.125));
  const x = margen;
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

  lienzo.save();
  lienzo.fillStyle = "rgba(3, 6, 12, .68)";
  lienzo.strokeStyle = "rgba(255, 255, 255, .16)";
  lienzo.lineWidth = 2;
  lienzo.beginPath();
  lienzo.roundRect(x, y, cajaAncho, cajaAlto, 14);
  lienzo.fill();
  lienzo.stroke();

  lienzo.fillStyle = partido.live ? "#ff4152" : "#f1c75b";
  lienzo.beginPath();
  lienzo.roundRect(x, y, 6, cajaAlto, 3);
  lienzo.fill();

  const centro = y + cajaAlto / 2;
  const centroIzq = x + 10 + columna / 2;
  const centroDer = x + cajaAncho - 10 - columna / 2;
  // Con el cartel chico no hay nombre con el que alinearse: el escudo se centra en su mitad.
  const centroEscudoY = vertical ? y + cajaAlto * 0.31 : centro;
  const escudoY = centro + (centroEscudoY - centro) * t;
  const centroNombreY = vertical ? y + cajaAlto * 0.75 : centro;
  const centroIzqEscudo = vertical ? centroIzq : x + 8 + radio;
  const centroIzqNombre = vertical ? centroIzq : x + 8 + radio * 2 + hueco + anchoNombre / 2;
  const centroDerEscudo = vertical ? centroDer : x + cajaAncho - 8 - radio;
  const centroDerNombre = vertical ? centroDer : x + cajaAncho - 8 - radio * 2 - hueco - anchoNombre / 2;

  dibujarEscudo(lienzo, escudos.casa, partido.home.initials, partido.home.color, centroIzqEscudo, escudoY, radio);
  dibujarEscudo(lienzo, escudos.fuera, partido.away.initials, partido.away.color, centroDerEscudo, escudoY, radio);

  const placaX = x + cajaAncho / 2 - placaAncho / 2;
  const placaY = centro - placa / 2;
  const degradado = lienzo.createLinearGradient(placaX, placaY, placaX + placaAncho, placaY + placa);
  degradado.addColorStop(0, "rgba(255, 244, 214, .96)");
  degradado.addColorStop(1, "rgba(214, 164, 58, .94)");
  lienzo.fillStyle = degradado;
  lienzo.beginPath();
  lienzo.roundRect(placaX, placaY, placaAncho, placa, 10);
  lienzo.fill();

  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";
  lienzo.fillStyle = "#06080d";
  lienzo.font = `900 ${Math.round(placa * 0.62)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(`${partido.home.score} - ${partido.away.score}`, x + cajaAncho / 2, centro + 1);

  // Los nombres son lo que aparece y desaparece con la apertura: entran y salen con ella.
  if (t > 0.01) {
    lienzo.globalAlpha = t;
    lienzo.fillStyle = "#fff8e6";
    lienzo.font = `900 ${tamanoDe(nombreIzq)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(nombreIzq, centroIzqNombre, centroNombreY, anchoNombre);
    lienzo.font = `900 ${tamanoDe(nombreDer)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(nombreDer, centroDerNombre, centroNombreY, anchoNombre);
    lienzo.globalAlpha = 1;
  }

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
 * El banner del gol: quien lo hizo, con su cara.
 *
 * Es la continuacion de "marcar gol". El que transmite toca +, confirma, y despues elige el numero del
 * jugador entre los que estan cargados en el equipo: de ahi salen el nombre y la FOTO, que es la misma
 * que ese jugador tiene cargada en su equipo (la cara, no la carta entera).
 *
 * Este banner NO es un cartel fijo: existe solo mientras hay un gol para contar. Entra abajo al medio
 * -donde no hay otra cosa- cuando se anota un gol, se queda unos segundos y se va solo.
 *
 * Si el jugador no tiene foto van sus iniciales, en el mismo medallon. Y si no se eligio a nadie, el gol
 * se canta igual con el nombre del equipo: un gol que no aparece en la transmision es un gol perdido.
 */
function dibujarGol(
  lienzo: CanvasRenderingContext2D,
  gol: {
    nombre: string;
    numero: number | null;
    equipo: string;
    color: string;
    foto: HTMLImageElement | null;
    /** El escudo del club que hizo el gol, y sus iniciales por si el club no subio escudo. */
    escudo: HTMLImageElement | null;
    escudoIniciales: string;
  },
  ancho: number,
  alto: number,
  avance: number
) {
  // Entra y sale rapido: si tardara, taparia el festejo que se esta transmitiendo.
  const entra = Math.min(1, avance / 0.08);
  const sale = Math.min(1, (1 - avance) / 0.08);
  const vida = Math.max(0, Math.min(entra, sale));
  if (vida <= 0) return;

  /*
   * Donde va y cuanto mide: arriba de la franja mas baja del cuadro.
   *
   * Medido sobre el vivo real: pegado al borde de abajo, el banner quedaba justo debajo de la barra de
   * progreso y de los controles del reproductor (YouTube y Kick los dibujan en los ultimos pixeles), y
   * ahi se perdia el nombre. Con el centro en el 80% del alto queda en el tercio de abajo, lejos de los
   * controles y sin tapar el partido.
   */
  const placaAlto = Math.round(Math.min(alto * 0.15, ancho * 0.14));
  const centroY = alto * 0.8 + (1 - entra) * placaAlto * 0.6;
  const fuenteChica = Math.round(placaAlto * 0.19);
  const fuenteGrande = Math.round(placaAlto * 0.36);
  const nombrePropio = gol.nombre.trim();
  const nombre = nombrePropio || gol.equipo.trim() || "GOL";
  const etiqueta = `GOL${gol.equipo ? ` · ${gol.equipo.toUpperCase()}` : ""}`;

  /*
   * EL ESCUDO DEL CLUB, Y AL LADO LA CARA DEL JUGADOR.
   *
   * Un gol dice dos cosas: de que club es y quien lo hizo. Va primero el escudo del club (el mismo que
   * ya dibuja el cartel del partido, asi no se pide ninguna imagen nueva) y despues el retrato del
   * jugador. Si la foto todavia no llego, en ese circulo van sus iniciales; y si el gol se canto sin
   * autor, queda el escudo con el nombre del equipo.
   */
  const hayJugador = nombrePropio.length > 0;
  const conRetrato = Boolean(gol.foto?.complete && (gol.foto?.naturalWidth ?? 0) > 0);
  const escudoLado = placaAlto * 0.62;
  const medallon = hayJugador ? placaAlto * 0.78 : 0;
  const hueco = hayJugador ? placaAlto * 0.14 : 0;
  const padIzq = placaAlto * 0.26;
  const padDer = placaAlto * 0.32;
  const bloqueIzq = escudoLado + hueco + medallon;

  lienzo.save();
  lienzo.globalAlpha = vida;
  lienzo.font = `900 ${fuenteChica}px Inter, system-ui, sans-serif`;
  const anchoChico = lienzo.measureText(etiqueta).width;
  lienzo.font = `900 ${fuenteGrande}px Inter, system-ui, sans-serif`;
  const anchoGrande = lienzo.measureText(nombre).width;

  const anchoTexto = Math.max(anchoChico, anchoGrande);
  const anchoPlaca = Math.min(ancho * 0.8, padIzq * 2 + bloqueIzq + anchoTexto);
  const x = ancho / 2 - anchoPlaca / 2;
  const y = centroY - placaAlto / 2;
  const radio = placaAlto * 0.2;

  // La placa: oscura con el borde dorado del canal, y la barra del color del equipo a la izquierda.
  lienzo.beginPath();
  lienzo.roundRect(x, y, anchoPlaca, placaAlto, radio);
  lienzo.fillStyle = "rgba(6, 10, 18, .88)";
  lienzo.fill();
  lienzo.lineWidth = 3;
  lienzo.strokeStyle = "rgba(241, 199, 91, .85)";
  lienzo.stroke();

  lienzo.beginPath();
  lienzo.roundRect(x, y, 6, placaAlto, 3);
  lienzo.fillStyle = gol.color || "#f1c75b";
  lienzo.fill();

  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";

  // El escudo del club que hizo el gol: redondo, con el anillo de su color, igual que en el cartel.
  const cxEscudo = x + padIzq + escudoLado / 2;
  dibujarEscudo(lienzo, gol.escudo, gol.escudoIniciales, gol.color, cxEscudo, centroY, escudoLado / 2);

  if (medallon > 0) {
    const radioMedallon = medallon / 2;
    const cx = cxEscudo + escudoLado / 2 + hueco + radioMedallon;

    if (conRetrato && gol.foto) {
      dibujarRetrato(lienzo, gol.foto, cx, centroY, radioMedallon);
    } else {
      lienzo.beginPath();
      lienzo.arc(cx, centroY, radioMedallon, 0, Math.PI * 2);
      lienzo.fillStyle = "rgba(3, 6, 12, .92)";
      lienzo.fill();
      lienzo.fillStyle = "#fff8e6";
      lienzo.font = `900 ${Math.round(radioMedallon * 0.8)}px Inter, system-ui, sans-serif`;
      lienzo.fillText(getPlayerInitials({ display_name: nombrePropio }), cx, centroY + 1);
    }

    // El anillo dorado, igual para la cara y para las iniciales: es el marco del canal.
    lienzo.lineWidth = Math.max(2, medallon * 0.06);
    lienzo.strokeStyle = "rgba(241, 199, 91, .9)";
    lienzo.beginPath();
    lienzo.arc(cx, centroY, radioMedallon - lienzo.lineWidth / 2, 0, Math.PI * 2);
    lienzo.stroke();

    // Y el numero en su escarapela, sobre la esquina del medallon: es el dato que se acaba de cargar.
    if (gol.numero !== null) {
      const lado = placaAlto * 0.36;
      const bx = cx + radioMedallon * 0.6;
      const by = centroY + radioMedallon * 0.6;
      lienzo.beginPath();
      lienzo.arc(bx, by, lado / 2, 0, Math.PI * 2);
      lienzo.fillStyle = "#f1c75b";
      lienzo.fill();
      lienzo.lineWidth = Math.max(2, lado * 0.1);
      lienzo.strokeStyle = "rgba(6, 10, 18, .9)";
      lienzo.stroke();
      lienzo.fillStyle = "#06080d";
      lienzo.font = `900 ${Math.round(lado * 0.58)}px Inter, system-ui, sans-serif`;
      lienzo.fillText(String(gol.numero), bx, by + 1);
    }
  }

  // El texto: la etiqueta del gol arriba y el nombre grande abajo, en el lugar que dejan los dos circulos.
  const textoIzq = x + padIzq * 2 + bloqueIzq;
  const lugarDelTexto = Math.max(placaAlto, x + anchoPlaca - padDer - textoIzq);
  const textoX = textoIzq + lugarDelTexto / 2;
  lienzo.fillStyle = "#f1c75b";
  lienzo.font = `900 ${fuenteChica}px Inter, system-ui, sans-serif`;
  lienzo.fillText(etiqueta, textoX, centroY - placaAlto * 0.2, lugarDelTexto);
  lienzo.fillStyle = "#fff8e6";
  lienzo.font = `900 ${fuenteGrande}px Inter, system-ui, sans-serif`;
  lienzo.fillText(nombre, textoX, centroY + placaAlto * 0.2, lugarDelTexto);
  lienzo.restore();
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
}) {
  const contenedorRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const equipoRef = useRef<RTCPeerConnection | null>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);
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
  const golRef = useRef<{
    nombre: string;
    numero: number | null;
    equipo: string;
    color: string;
    foto: HTMLImageElement | null;
    escudo: HTMLImageElement | null;
    escudoIniciales: string;
    inicio: number;
  } | null>(null);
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
  // Si estamos al aire. Se guarda en una referencia para poder consultarlo desde los avisos del
  // telefono (el giro) sin volver a dibujar la pantalla entera.
  const alAireRef = useRef(false);
  const relojRef = useRef<number | null>(null);
  const inicioRef = useRef<number>(0);
  const pistaVideoRef = useRef<MediaStreamTrack | null>(null);
  const partidoRef = useRef<LiveOverlaySnapshot>(partidoInicial);
  // Los goles anotados desde esta pantalla, en orden, con el lado que los hizo: deshacer saca el ultimo
  // y resta uno en ese mismo equipo. Se guarda el lado y no un marcador entero porque el que manda el
  // numero final es el servidor.
  const historialRef = useRef<Array<"casa" | "fuera">>([]);
  // Si hay un gol viajando al servidor: el relevo del marcador lo respeta (ver el relevo, mas abajo).
  const guardandoRef = useRef(false);
  const [estado, setEstado] = useState<Estado>("listo");
  const [detalle, setDetalle] = useState("Tocá el botón y aceptá la cámara.");
  const [frente, setFrente] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [zoomMax, setZoomMax] = useState(0);
  // Las camaras que ve el dispositivo y cual se esta usando (para camaras externas / capturadoras).
  const [camaras, setCamaras] = useState<Array<{ id: string; nombre: string }>>([]);
  const [camaraElegida, setCamaraElegida] = useState("");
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
   * COMO SALE EL CUADRO: DE PIE O ACOSTADO, A ELECCION.
   *
   * Hasta ahora salia como viniera la camara: si el telefono estaba parado, el canal mostraba un video
   * vertical (720x1280). Para un partido eso no es lo mejor -se ve mas chico y se pierde la cancha-, pero
   * tampoco se puede imponer: hay quien transmite con el telefono en la mano y necesita la vertical.
   *
   * Se elige antes de arrancar y se recuerda para la proxima. Al elegir horizontal se le pide al
   * navegador que gire la pantalla con su propio comando (`screen.orientation.lock`), que es la unica
   * forma de que la CAMARA entregue el cuadro horizontal de verdad, con toda la cancha, y no un recorte
   * del centro. Ese comando pide pantalla completa primero, asi que se pide. Si el navegador se niega
   * -pasa en varios Android, o si la persona cancela-, el cuadro igual sale horizontal: se recorta el
   * centro del video. Es peor que girar de verdad, pero muchisimo mejor que salir vertical sin querer.
   */
  const [orientacion, setOrientacion] = useState<"auto" | "vertical" | "horizontal">("auto");

  useEffect(() => {
    try {
      const guardada = window.localStorage.getItem("fulbito-orientacion");
      if (guardada === "auto" || guardada === "vertical" || guardada === "horizontal") setOrientacion(guardada);
    } catch {
      // Sin memoria disponible: se arranca siguiendo al aparato, como antes.
    }
  }, []);

  async function elegirOrientacion(valor: "auto" | "vertical" | "horizontal") {
    setOrientacion(valor);
    try {
      window.localStorage.setItem("fulbito-orientacion", valor);
    } catch {
      // Sin memoria: la eleccion vale para esta transmision igual.
    }
    const giro = (
      screen as unknown as {
        orientation?: { lock?: (modo: string) => Promise<void>; unlock?: () => void };
      }
    ).orientation;
    try {
      if (valor === "horizontal") {
        // El comando del giro solo funciona con la pantalla completa: primero se pide, despues se gira.
        if (document.fullscreenEnabled && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen?.();
        }
        await giro?.lock?.("landscape");
      } else {
        giro?.unlock?.();
      }
    } catch {
      // Si no lo deja girar, el cuadro sale horizontal igual: recorte centrado del video.
    }
  }

  // El logo de Fulbito, que se dibuja en el video (arriba a la derecha y en el bumper).
  useEffect(() => {
    const imagen = new Image();
    imagen.src = "/assets/logo-fulbito-transparente.png";
    imagen.onload = () => {
      logoRef.current = imagen;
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
      const anchoCamara = Number(ajustes.width ?? 0);
      const altoCamara = Number(ajustes.height ?? 0);
      // Si hay una eleccion del que transmite, manda esa. Si no, manda la camara.
      const horizontal =
        orientacion === "horizontal"
          ? true
          : orientacion === "vertical"
            ? false
            : anchoCamara && altoCamara
              ? anchoCamara >= altoCamara
              : !medio.matches;
      cuadro.width = horizontal ? 1280 : 720;
      cuadro.height = horizontal ? 720 : 1280;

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
    // Tambien al cambiar la eleccion: ahi el cuadro tiene que cambiar de forma en el acto.
  }, [orientacion]);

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

  /**
   * Lista las camaras que ve el dispositivo.
   *
   * Con esto se puede elegir una camara concreta: sirve para camaras externas conectadas por USB y,
   * sobre todo, para una placa capturadora (una camara de cancha entra por HDMI y la computadora la ve
   * como una camara mas). Los nombres solo aparecen despues de dar permiso, por eso se lista al abrir.
   */
  async function listarCamaras() {
    try {
      const dispositivos = await navigator.mediaDevices.enumerateDevices();
      const video = dispositivos
        .filter((dispositivo) => dispositivo.kind === "videoinput")
        .map((dispositivo, indice) => ({
          id: dispositivo.deviceId,
          nombre: nombreDeCamara(dispositivo.label, indice)
        }));
      setCamaras(video);
    } catch {
      // Si el dispositivo no deja listarlas, queda el boton de camara frontal y trasera.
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
      // La eleccion del que transmite manda sobre lo que entregue la camara (ver `orientacion`).
      const horizontal =
        orientacion === "horizontal" ? true : orientacion === "vertical" ? false : anchoCamara >= altoCamara;
      cuadro.width = horizontal ? 1280 : 720;
      cuadro.height = horizontal ? 720 : 1280;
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
      // La pantalla completa se pide en el mismo toque: despues de un "await" el telefono ya no lo permite.
      void alternarPantallaCompleta();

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

      // Lo que se transmite es el canvas: ahi van la camara, el cartel, el logo y el bumper juntos.
      const dibujar = () => {
        const ancho = cuadro.width;
        const alto = cuadro.height;
        dibujarCamara(lienzo, video, ancho, alto);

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

        if (!conBumper) {
          /*
           * El cartel de los clubes: chico casi todo el partido (los dos escudos y el resultado, arriba a
           * la izquierda) y cada 5 o 7 minutos se abre por 15 o 17 segundos para mostrar los nombres.
           */
          if (desde >= proximaAperturaRef.current) abrirCartel(overlayAperturaPlan().duraMs, desde);
          const apertura = overlayAperturaFactor(desde, aperturaRef.current);
          dibujarCartel(lienzo, partidoRef.current, ancho, alto, escudosRef.current, apertura);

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
            else dibujarGol(lienzo, gol, ancho, alto, avance);
          }
        } else if (logo) {
          const avance = primeraVez ? (desde - 20000) / bumperDuraMs : enCiclo / bumperDuraMs;
          dibujarBumper(lienzo, logo, ancho, alto, avance);
        }

        relojRef.current = window.requestAnimationFrame(dibujar);
      };
      dibujar();

      const salida = cuadro.captureStream(30);
      for (const pista of camara.getAudioTracks()) salida.addTrack(pista);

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
          const parametros = enviadorVideo.getParameters();
          parametros.encodings = (parametros.encodings?.length ? parametros.encodings : [{}]).map((codificacion) => ({
            ...codificacion,
            maxBitrate: 3000000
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
      setDetalle("Estás al aire.");
    } catch (error) {
      setEstado("error");
      setDetalle(error instanceof Error ? error.message : "No se pudo empezar a transmitir.");
    }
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
        if (jugador.photoUrl) cargarRetrato(jugador.photoUrl);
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
    golRef.current = {
      nombre: jugador?.name ?? "",
      numero: jugador?.number ?? null,
      equipo: nombreDe(equipo) || (lado === "casa" ? "Local" : "Visitante"),
      color: equipo.color,
      foto: jugador?.photoUrl ? cargarRetrato(jugador.photoUrl) : null,
      // El escudo del club es el mismo que ya dibuja el cartel: no se pide ninguna imagen nueva.
      escudo: escudosRef.current[lado === "casa" ? "casa" : "fuera"],
      escudoIniciales: equipo.initials,
      inicio: Date.now() - inicioRef.current
    };
  }

  /** El autor elegido (o ninguno, si se saltea): se canta el gol y se cierra la pregunta. */
  function elegirAutor(jugador: LiveOverlayPlayer | null) {
    if (autorDe) cantarGol(autorDe, jugador);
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
      overlayJugadorPorNumero(plantelDe(autorDe), numeroSuelto) ?? { name: "", number: Number(numeroSuelto), photoUrl: "" }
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
    // El cartel se abre con el gol (para que se lea quien juega) y el gol se canta ya, con el equipo.
    abrirCartel(overlayAperturaPorGolMs, Date.now() - inicioRef.current);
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

    historialRef.current.push(lado);
    setPuedeDeshacer(true);
    // Manda el servidor: si su marcador es otro (por ejemplo si alguien mas sumo un gol), gana el suyo.
    if (guardado.casa !== siguiente.casa || guardado.fuera !== siguiente.fuera) {
      setMarcador(guardado);
      pintarMarcador(guardado.casa, guardado.fuera);
    }
    // Y recien ahi se pregunta quien lo hizo: el numero del jugador sale del plantel del equipo.
    setNumeroSuelto("");
    setAutorDe(lado);
  }

  /** Deshace el ultimo gol (por si se toco de mas). Resta uno en el equipo que lo hizo, server-side. */
  async function deshacer() {
    const lado = historialRef.current[historialRef.current.length - 1];
    if (!lado) return;
    const anterior = marcador;
    const siguiente = { ...marcador, [lado]: Math.max(0, marcador[lado] - 1) };
    setMarcador(siguiente);
    pintarMarcador(siguiente.casa, siguiente.fuera);
    // El gol deshecho tampoco se canta: si no, el banner queda hablando de un gol que ya no esta.
    golRef.current = null;

    const guardado = await guardarGol(lado, -1);
    if (!guardado) {
      setMarcador(anterior);
      pintarMarcador(anterior.casa, anterior.fuera);
      return;
    }

    historialRef.current.pop();
    setPuedeDeshacer(historialRef.current.length > 0);
    if (guardado.casa !== siguiente.casa || guardado.fuera !== siguiente.fuera) {
      setMarcador(guardado);
      pintarMarcador(guardado.casa, guardado.fuera);
    }
  }

  /**
   * Pone a transmitir la camara elegida, sin cortar: se reemplaza la pista en el mismo envio. Es lo que
   * permite usar una camara externa (por ejemplo la de la cancha, que llega por una capturadora).
   */
  async function usarCamara(restriccion: MediaTrackConstraints, id: string) {
    try {
      const camara = await abrirCamara(restriccion);
      const pista = camara.getVideoTracks()[0];
      const equipo = equipoRef.current;
      if (equipo && pista) {
        const enviador = equipo.getSenders().find((item) => item.track?.kind === "video");
        await enviador?.replaceTrack(pista);
      }
      setCamaraElegida(id);
    } catch {
      setDetalle("No se pudo abrir esa cámara.");
    }
  }

  /** Cambia entre camara frontal y trasera (lo normal en un telefono), sin cortar la transmision. */
  async function cambiarCamara() {
    const nuevo = !frente;
    setFrente(nuevo);
    await usarCamara({ facingMode: nuevo ? "user" : { ideal: "environment" } }, "");
  }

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
  async function cortar(forzado = false) {
    if (!forzado && !confirmarCorte) {
      setConfirmarCorte(true);
      return;
    }
    setConfirmarCorte(false);
    setPuedeDeshacer(false);
    setPistaGol(true);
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
  async function finalizar() {
    if (!confirmarFinal) {
      setConfirmarFinal(true);
      return;
    }
    setConfirmarFinal(false);
    setCerrando(true);
    try {
      const esAmistoso = partidoRef.current.kind === "friendly";
      const respuesta = await fetch("/api/live/score", {
        body: JSON.stringify({
          ...(esAmistoso ? { friendlyMatchId: matchId } : { matchId }),
          finalizar: true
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
      await cortar(true);
      setDetalle("Resultado final guardado. La transmisión se cortó.");
    } catch {
      setDetalle("No se pudo cerrar el resultado: no hay conexión.");
    } finally {
      setCerrando(false);
    }
  }

  const alAire = estado === "al-aire";
  const nombreCasa = nombreDe(partidoInicial.home) || "Local";
  const nombreFuera = nombreDe(partidoInicial.away) || "Visitante";

  return (
    <div className={`enviar${alAire ? " is-vivo" : ""}`} ref={contenedorRef}>
      {/* La camara cruda no se muestra: lo que se ve es el canvas, con todo lo que sale al canal. */}
      <video ref={videoRef} playsInline muted style={{ display: "none" }} />

      {/*
        El canvas esta siempre montado (aunque no se vea hasta que se transmite): ahi se dibuja la camara
        con el cartel, y es lo que se manda al puente. Si se desmontara, no habria nada que transmitir.
      */}
      <div className="enviar__cuadro">
        <canvas className="enviar__video" ref={canvasRef} />
      </div>

      {alAire ? (
        <>
          {/* Arriba: la senal y el reloj del lado izquierdo. El logo de Fulbito va dibujado en el video
              (arriba a la derecha): si los controles fueran ahi, lo taparian. */}
          <div className="enviar__barra enviar__barra--arriba">
            <span className="enviar__vivo">
              <i aria-hidden="true" />
              EN VIVO
            </span>
            <span className="enviar__reloj">{relojDe(segundos)}</span>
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
          </div>

          {/*
            El mando, abajo y en un solo panel (la zona donde llega el pulgar).
            - El marcador de bolsillo: el resultado al medio y un boton grande por equipo. Asi se anota un
              gol sin apuntar a un boton chico, y el resultado se ve sin tener que mirar el video.
            - Abajo, los tres controles: cambiar de camara, acercar y cortar.
          */}
          <div className="enviar__mando">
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
              <button
                aria-label="Deshacer el último gol"
                className="enviar__control enviar__control--undo"
                disabled={!puedeDeshacer || guardando}
                onClick={() => void deshacer()}
                title="Deshacer el último gol"
                type="button"
              >
                 <Undo2 aria-hidden="true" size={18} />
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
                disabled={guardando}
                onClick={() => void anotar("casa")}
                type="button"
              >
                <Plus aria-hidden="true" size={18} />
                <b>{confirmarGol === "casa" ? "¿Confirmás el gol?" : nombreCasa}</b>
              </button>

              <button
                className={`enviar__gol${confirmarGol === "fuera" ? " is-confirmando" : ""}`}
                disabled={guardando}
                onClick={() => void anotar("fuera")}
                type="button"
              >
                <Plus aria-hidden="true" size={18} />
                <b>{confirmarGol === "fuera" ? "¿Confirmás el gol?" : nombreFuera}</b>
              </button>
            </div>

            {pistaGol ? (
              <p className="enviar__pista">
                Tocá <b>+</b> al lado del equipo que hizo el gol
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
              {camaras.length > 2 ? (
                // Con camaras externas conectadas (por ejemplo una capturadora) se elige cual va al aire.
                <label className="enviar__control enviar__control--camara">
                  <RotateCcw aria-hidden="true" size={16} />
                  <select
                    aria-label="Cámara que transmite"
                    onChange={(evento) => void usarCamara({ deviceId: { exact: evento.target.value } }, evento.target.value)}
                    value={camaraElegida || camaras[0]?.id || ""}
                  >
                    {camaras.map((camara) => (
                      <option key={camara.id} value={camara.id}>
                        {camara.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <button className="enviar__control" onClick={() => void cambiarCamara()} type="button">
                  <RotateCcw aria-hidden="true" size={16} />
                  {frente ? "Cámara trasera" : "Cámara frontal"}
                </button>
              )}
              <button
                className={`enviar__control enviar__control--cortar${confirmarCorte ? " is-confirmando" : ""}`}
                onClick={() => void cortar()}
                title="Corta la transmisión y cierra el canal. El resultado queda como está."
                type="button"
              >
                <Scissors aria-hidden="true" size={16} />
                {confirmarCorte ? "¿Cortar ahora?" : "Cortar"}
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
                {cerrando
                  ? "Cerrando…"
                  : confirmarFinal
                    ? "¿Finalizar? Se guarda y se corta"
                    : "Finalizar partido"}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="enviar__preparacion">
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
            COMO SE VE EL CUADRO: de pie o acostado.

            Va arriba del canal a proposito: es la primera decision que se toma -como se va a ver el
            partido- y no se cambia por accidente una vez que arranco. Para un partido, horizontal gana
            siempre: entra la cancha entera. Vertical queda para quien transmite con el telefono en la
            mano, que es una forma legitima de cubrir un partido desde la raya.
          */}
          <div aria-label="Forma del video" className="enviar__canales" role="radiogroup">
            <button
              aria-pressed={orientacion === "horizontal"}
              className={`enviar__canal${orientacion === "horizontal" ? " is-elegido" : ""}`}
              onClick={() => void elegirOrientacion("horizontal")}
              type="button"
            >
              <b>Horizontal</b>
              <small>Entra la cancha entera</small>
            </button>
            <button
              aria-pressed={orientacion === "vertical"}
              className={`enviar__canal${orientacion === "vertical" ? " is-elegido" : ""}`}
              onClick={() => void elegirOrientacion("vertical")}
              type="button"
            >
              <b>Vertical</b>
              <small>Teléfono en la mano</small>
            </button>
            <button
              aria-pressed={orientacion === "auto"}
              className={`enviar__canal${orientacion === "auto" ? " is-elegido" : ""}`}
              onClick={() => void elegirOrientacion("auto")}
              type="button"
            >
              <b>Automático</b>
              <small>Sigue al teléfono</small>
            </button>
          </div>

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
