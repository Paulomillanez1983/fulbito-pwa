/*
 * Imports RELATIVOS a proposito, con la extension: esta pieza tiene que poder leerse con `node --test`
 * (`npm run test:logic`, para probar el volteo del hat trick) sin que nadie resuelva los alias `@/...`.
 * Es la misma razon que en `lib/player-card-data.ts`.
 */
import { getPlayerInitials } from "./player-media.ts";
import type { PlayerStatLine } from "./player-card-data.ts";

/**
 * LA TARJETA DEL GOL, EN EL VIDEO.
 *
 * QUE ES. Lo que sale al aire cuando alguien hace un gol: la carta del jugador -la misma que la persona
 * tiene en la pantalla de Equipo-, con su foto, su nombre, su dorsal, su OVR y sus seis numeros.
 *
 * POR QUE ES UNA PIEZA APARTE Y NO UNA FUNCION MAS ADENTRO DE `phone-broadcast.tsx`.
 *
 * Porque asi se puede MIRAR sin filmar. Antes, para ver como quedaba la tarjeta habia que salir al aire
 * con un telefono y meter un gol; ahora se dibuja en un canvas suelto, se saca una foto y se mira (asi se
 * hizo esta: `mirar-tarjeta-del-gol.mjs`). Es la misma razon por la que las placas del
 * sorteo viven en `lib/placa-de-cierre.ts` y `lib/placa-de-llaves.ts`, y reciben el escudo por parametro
 * en vez de conocer el resto de la pantalla.
 *
 * EL DISEÑO LO PIDIO EL DUEÑO DEL CANAL, con una carta de ejemplo: foto grande arriba de lado a lado, el
 * nombre en grande, el dorsal en dorado, el OVR en un disco dorado montado sobre el borde de la foto, las
 * seis barras (VEL, GOL, PAS, REG, DEF, FIS), el escudo del club arriba a la derecha y el sello FULBITO
 * abajo. Todo eso es lo que se dibuja aca, y ademas el CHIP (GOL / HAT TRICK), que la carta de ejemplo no
 * tiene pero en el aire hace falta: es lo que dice que paso en un golpe de vista.
 *
 * LO QUE SE ADAPTA, Y POR QUE NO ES UNA COPIA LITERAL. La carta de la app mide 900x1260 y se mira de
 * cerca, en la mano. Esta se ve en un video de 1280x720, en un telefono, a un metro de la cara: si se
 * copiaran las proporciones exactas, las etiquetas de las barras quedarian de 9 px y no se leerian. Por
 * eso el diseño se respeta (todo esta, en el mismo orden) y lo que cambia es el REPARTO: menos aire,
 * tipografia mas grande, y las barras con mas alto de fila. Todas las medidas salen del ancho de la
 * tarjeta, asi que si el dia de mañana se agranda, se agranda todo junto y sigue siendo legible.
 */

/** Dibuja el escudo del club. Se recibe por parametro: es el mismo del cartel, no se dibuja dos veces. */
export type DibujarEscudo = (
  lienzo: CanvasRenderingContext2D,
  escudo: HTMLImageElement | null,
  iniciales: string,
  color: string,
  cx: number,
  cy: number,
  radio: number
) => void;

/**
 * Lo que hace falta para dibujar el gol en pantalla.
 *
 * Los numeros de la carta (`ovr`, `rasgo`, `stats`) NO se calculan aca: los trae `lib/player-card-data`,
 * la misma funcion que usa la carta de la app. Asi el OVR del aire y el de la ficha no pueden diferir.
 */
export type GolEnPantalla = {
  nombre: string;
  /** El apodo, que es el nombre grande de la carta ("PUPI"). Si no hay, va el nombre. */
  alias: string;
  numero: number | null;
  /** El puesto en tres letras ("ARQ", "DEL"...), o vacio si el plantel no lo tiene cargado. */
  puesto: string;
  /** El puesto completo, como esta cargado ("Delantero"): es la linea de abajo del nombre. */
  puestoLargo: string;
  /** Cuantos goles lleva en el partido, contando este: 3 o mas es hat trick. */
  delJugador: number;
  equipo: string;
  color: string;
  foto: HTMLImageElement | null;
  escudo: HTMLImageElement | null;
  escudoIniciales: string;
  /** El OVR, de 48 a 99. */
  ovr: number;
  /** El rasgo ("Pura Red", "Motor"...). */
  rasgo: string;
  /** Las seis barras. */
  stats: PlayerStatLine[];
};

/**
 * El color de cada barra: el relleno va de menta a dorado, como en la carta de la app.
 * Es un degradé por barra porque cada una tiene su propio ancho y el color tiene que cerrar bien en
 * todas (con un gradiente compartido, las cortas quedarian de un solo color).
 */
const RELLENO_DESDE = "#7ce0c0";
const RELLENO_HASTA = "#f0c14b";
const TINTA = "#fff8e6";
const DORADO = "#f0c14b";
const ETIQUETA = "rgba(159, 180, 204, .92)";
const BARRA_FONDO = "rgba(159, 180, 204, .2)";
/** Los cuatro colores del borde iridiscente: son los mismos de la carta de la app. */
const IRIS = ["#f0c14b", "#7ce0c0", "#7aa8ff", "#e07cf0"];

/** Cuanto hay que angostar la carta (de 0 a 1) y si en este momento se le ve la espalda. */
export type Volteo = { escalaX: number; dorso: boolean };

/**
 * EL VOLTEO DEL HAT TRICK: UN GIRO LENTO, LA ESPALDA QUE DICE HAT TRICK, Y VUELTA AL ORIGEN.
 *
 * Lo pidio el dueño del canal: cuando un jugador mete tres goles, la carta da vuelta, atras dice HAT TRICK,
 * y vuelve a la carta del jugador. El efecto es lento a proposito -tiene que leerse, no ser un parpadeo- y
 * se resuelve con un giro de 180 grados, una pausa con la espalda a la vista, y los otros 180 de vuelta.
 *
 * COMO SE DIBUJA UN GIRO EN UN CANVAS DE DOS DIMENSIONES. No hay 3D: se angosta la carta en el eje
 * horizontal con el coseno del angulo -a 90 grados mide cero, o sea que esta de canto- y se cambia de cara
 * justo en ese momento, cuando nadie puede notar el cambio. Es el mismo truco del carton girando.
 *
 * ES UNA FUNCION PURA Y POR ESO SE PRUEBA. Entra el avance (0 a 1 de la vida de la carta) y sale el
 * angostamiento y la cara. Asi se puede verificar, sin navegador, que empieza y termina en la carta del
 * jugador, que pasa por la espalda, y que la espalda se queda quieta el tiempo suficiente para leerla.
 */
export function volteoDeHatTrick(avance: number): Volteo {
  // Los cuatro tiempos: el giro de ida, la espalda, y el giro de vuelta. Los tres tramos duran lo mismo
  // (cada uno 0,18 de la vida = 1,6 s de los 9 s), y la espalda quieta es el del medio.
  const IDA = 0.22;
  const ESPALDA = 0.4;
  const VUELTA = 0.58;
  const FIN = 0.76;

  if (avance <= IDA || avance >= FIN) return { escalaX: 1, dorso: false };

  if (avance < ESPALDA) {
    // La carta se va de canto: 0 a 180 grados. La espalda asoma en la segunda mitad del giro.
    const parte = (avance - IDA) / (ESPALDA - IDA);
    const angulo = parte * Math.PI;
    return { escalaX: Math.abs(Math.cos(angulo)), dorso: angulo > Math.PI / 2 };
  }

  if (avance < VUELTA) {
    // La espalda, de frente y quieta: es el momento en que se lee el HAT TRICK.
    return { escalaX: 1, dorso: true };
  }

  // Y vuelve: 180 a 360 grados. La carta del jugador reaparece en la segunda mitad.
  const parte = (avance - VUELTA) / (FIN - VUELTA);
  const angulo = Math.PI + parte * Math.PI;
  return { escalaX: Math.abs(Math.cos(angulo)), dorso: angulo < Math.PI * 1.5 };
}

/**
 * EL GOL DEL EQUIPO: EL ESCUDO Y LA PALABRA, NO UNA CARTA.
 *
 * QUE CAMBIO, Y POR QUE. Cuando se canta un gol todavia no se sabe quien lo hizo, y lo que salia al aire
 * era la misma carta grande con el nombre del club en lugar del jugador: una carta sin cara, sin OVR y sin
 * numeros. El dueño del canal la vio transmitiendo y pidio sacarla: "solamente el escudo del equipo, que
 * diga Gol". Esto es eso: el escudo del clubito y la palabra GOL, en una pildora chica.
 *
 * TAMBIEN ES LA MARCA DE LA REPETICION. La repeticion graba la camara limpia y los graficos se dibujan
 * encima en vivo, asi que este escudo con GOL tambien queda en pantalla mientras corre la repeticion: es
 * lo que dice de quien fue el gol que se esta viendo de nuevo. Empieza cuando la carta del jugador se va
 * -las dos cosas juntas serian un bulto- y termina cuando termina la repeticion.
 *
 * Va en el mismo lugar que la carta (margen izquierdo, apoyada arriba de la franja del 90%), para que el
 * paso de una a otra no mueva nada de sitio.
 */
export function dibujarGolDelEquipo(
  lienzo: CanvasRenderingContext2D,
  gol: GolEnPantalla,
  ancho: number,
  alto: number,
  avance: number,
  dibujarEscudo: DibujarEscudo
): void {
  const entra = Math.min(1, avance / 0.12);
  const sale = Math.min(1, (1 - avance) / 0.12);
  const vida = Math.max(0, Math.min(entra, sale));
  if (vida <= 0) return;

  const corto = Math.min(ancho, alto);
  const margen = Math.round(ancho * 0.03);
  const altoPildora = Math.round(corto * 0.13);
  const relleno = altoPildora * 0.3;
  const escudoRadio = altoPildora * 0.33;
  const texto = "GOL";

  lienzo.save();
  lienzo.globalAlpha = vida;
  lienzo.font = `900 ${Math.round(altoPildora * 0.46)}px Inter, system-ui, sans-serif`;
  lienzo.textAlign = "left";
  lienzo.textBaseline = "middle";
  const anchoTexto = lienzo.measureText(texto).width;
  const anchoPildora = Math.round(relleno * 2 + escudoRadio * 2 + altoPildora * 0.34 + anchoTexto);
  const x = Math.round(margen - (1 - entra) * anchoPildora * 0.6);
  const y = Math.round(alto * 0.9 - altoPildora);

  // El fondo oscuro es lo que la hace legible sobre cualquier imagen; el borde es el dorado del chip.
  lienzo.beginPath();
  lienzo.roundRect(x, y, anchoPildora, altoPildora, altoPildora / 2);
  lienzo.fillStyle = "rgba(4, 7, 12, .78)";
  lienzo.fill();
  lienzo.lineWidth = Math.max(2, altoPildora * 0.05);
  lienzo.strokeStyle = "rgba(241, 199, 91, .78)";
  lienzo.stroke();

  // El escudo del clubito, con el mismo dibujo que usa el resto de la pantalla (y sus iniciales si falta
  // la imagen, que es el caso normal cuando se canta el gol sin haber elegido al autor).
  dibujarEscudo(
    lienzo,
    gol.escudo,
    gol.escudoIniciales,
    gol.color,
    x + relleno + escudoRadio,
    y + altoPildora / 2,
    escudoRadio
  );

  lienzo.fillStyle = DORADO;
  lienzo.fillText(texto, x + relleno + escudoRadio * 2 + altoPildora * 0.34, y + altoPildora * 0.54);
  lienzo.restore();
}

/**
 * Dibuja la tarjeta.
 *
 * `avance` va de 0 a 1 a lo largo de los 9 segundos que dura (lo maneja `phone-broadcast`): entra
 * deslizando desde el borde izquierdo en el primer 10% y se va desapareciendo en el ultimo 10%.
 */
export function dibujarGolTarjeta(
  lienzo: CanvasRenderingContext2D,
  gol: GolEnPantalla,
  ancho: number,
  alto: number,
  avance: number,
  dibujarEscudo: DibujarEscudo
): void {
  const entra = Math.min(1, avance / 0.1);
  const sale = Math.min(1, (1 - avance) / 0.1);
  const vida = Math.max(0, Math.min(entra, sale));
  if (vida <= 0) return;

  const corto = Math.min(ancho, alto);
  const hatTrick = gol.delJugador >= 3;
  const margen = Math.round(ancho * 0.03);
  /*
   * El tamaño: mas grande que la tarjeta vieja, porque ahora adentro entra una carta entera; y un 20% mas
   * chica que en la primera version que salio al aire -lo pidio el dueño del canal despues de verla
   * transmitiendo, y el 80% es su medida-.
   *
   * 0.224 del ancho y 0.48 del alto son los topes que la dejan dentro de la zona segura: sigue viviendo en
   * el margen izquierdo, apoyada arriba de la franja del 90% -donde el reproductor pone su barra de
   * progreso- y sin subir hasta el cartel de arriba.
   */
  const tarjetaAncho = Math.round(Math.min(ancho * 0.224, corto * 0.48));
  const tarjetaAlto = Math.round(tarjetaAncho * 1.4);
  const x = margen - (1 - entra) * tarjetaAncho * 0.6;
  const y = Math.round(alto * 0.9 - tarjetaAlto);

  const radio = tarjetaAncho * 0.075;
  const relleno = tarjetaAncho * 0.075;
  const borde = Math.max(2, tarjetaAncho * 0.022);
  /** Hasta donde llega la foto: la mitad de arriba de la tarjeta. */
  const altoFoto = tarjetaAlto * 0.54;
  /*
   * Si hay numeros o no. Cuando el que transmite canta un gol de un numero que no esta en el plantel, no
   * hay goles, ni tarjetas, ni puesto: la carta sale igual -con el numero y el escudo- pero SIN el disco
   * del OVR y SIN las seis barras. Inventar un OVR ahi seria mostrar un dato que nadie calculo.
   */
  const conNumeros = gol.ovr > 0;

  const nombreGrande = (gol.alias.trim() || gol.nombre.trim() || gol.equipo.trim() || "GOL").toUpperCase();
  const nombreChico = gol.nombre.trim() === nombreGrande ? "" : gol.nombre.trim();

  lienzo.save();
  lienzo.globalAlpha = vida;

  /*
   * EL VOLTEO DEL HAT TRICK, SI CORRESPONDE.
   *
   * El angostamiento se aplica a TODO lo que sigue -fondo, sombra, foto, textos y barras- alrededor del eje
   * vertical de la carta: asi gira la carta entera y no un pedazo. Cuando le toca la espalda se dibuja la
   * espalda y se sale, porque son las dos caras del mismo carton y nunca se ven juntas.
   *
   * El piso de 0,02 en el angostamiento es por el canvas, no por el diseño: con cero exacto, una escala
   * degenerada puede hacer que el navegador saltee el dibujo entero justo en el cuadro del canto.
   */
  const volteo = hatTrick ? volteoDeHatTrick(avance) : { escalaX: 1, dorso: false };
  const eje = x + tarjetaAncho / 2;
  lienzo.save();
  lienzo.translate(eje, 0);
  lienzo.scale(Math.max(0.02, volteo.escalaX), 1);
  lienzo.translate(-eje, 0);
  if (volteo.dorso) {
    dibujarElDorso(lienzo, gol, x, y, tarjetaAncho, tarjetaAlto, radio, relleno, borde, dibujarEscudo);
    lienzo.restore();
    lienzo.restore();
    return;
  }

  /* ---- La tarjeta: sombra, fondo y foto recortada por las esquinas ---- */
  lienzo.save();
  lienzo.shadowColor = "rgba(0, 0, 0, .6)";
  lienzo.shadowBlur = tarjetaAncho * 0.16;
  lienzo.shadowOffsetY = tarjetaAncho * 0.035;
  lienzo.beginPath();
  lienzo.roundRect(x, y, tarjetaAncho, tarjetaAlto, radio);
  const fondo = lienzo.createLinearGradient(x, y, x, y + tarjetaAlto);
  if (hatTrick) {
    fondo.addColorStop(0, "#16202e");
    fondo.addColorStop(0.5, "#101827");
    fondo.addColorStop(1, "#0b1119");
  } else {
    fondo.addColorStop(0, "#16202e");
    fondo.addColorStop(0.45, "#0d1420");
    fondo.addColorStop(1, "#05080d");
  }
  lienzo.fillStyle = fondo;
  lienzo.fill();
  lienzo.restore();

  // Todo lo de adentro se recorta con las esquinas de la tarjeta: la foto no puede salirse del marco.
  lienzo.save();
  lienzo.beginPath();
  lienzo.roundRect(x, y, tarjetaAncho, tarjetaAlto, radio);
  lienzo.clip();

  const conFoto = Boolean(gol.foto?.complete && (gol.foto?.naturalWidth ?? 0) > 0);
  if (conFoto && gol.foto) {
    /*
     * La foto en modo CUBRIR: se agranda lo justo para tapar el alto de la foto sin deformarla, y se
     * centra. Si sobra ancho, se recorta; nunca se estira (una cara achatada se nota enseguida).
     */
    const imagen = gol.foto;
    const anchoImagen = imagen.naturalWidth || imagen.width;
    const altoImagen = imagen.naturalHeight || imagen.height;
    const escala = Math.max(tarjetaAncho / anchoImagen, altoFoto / altoImagen);
    const dibujoAncho = anchoImagen * escala;
    const dibujoAlto = altoImagen * escala;
    lienzo.drawImage(imagen, x + (tarjetaAncho - dibujoAncho) / 2, y, dibujoAncho, dibujoAlto);
  } else {
    // Sin foto no queda un hueco: van las iniciales sobre el color del club, como en la carta de la app.
    const respaldo = lienzo.createLinearGradient(x, y, x, y + altoFoto);
    respaldo.addColorStop(0, "rgba(255, 255, 255, .1)");
    respaldo.addColorStop(1, "rgba(0, 0, 0, .35)");
    lienzo.fillStyle = gol.color || "#103d5d";
    lienzo.fillRect(x, y, tarjetaAncho, altoFoto);
    lienzo.fillStyle = respaldo;
    lienzo.fillRect(x, y, tarjetaAncho, altoFoto);
    lienzo.fillStyle = "rgba(255, 248, 230, .92)";
    lienzo.textAlign = "center";
    lienzo.textBaseline = "middle";
    lienzo.font = `900 ${Math.round(tarjetaAncho * 0.26)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(getPlayerInitials({ display_name: nombreGrande }), x + tarjetaAncho / 2, y + altoFoto / 2);
  }

  // El velo que funde la foto con la franja de datos: nunca un corte seco.
  const velo = lienzo.createLinearGradient(x, y + altoFoto * 0.45, x, y + altoFoto);
  velo.addColorStop(0, "rgba(11, 17, 25, 0)");
  velo.addColorStop(0.6, "rgba(11, 17, 25, .7)");
  velo.addColorStop(1, "#0b1119");
  lienzo.fillStyle = velo;
  lienzo.fillRect(x, y + altoFoto * 0.45, tarjetaAncho, altoFoto * 0.55);

  // La franja de datos, del mismo color que el final del velo: es una sola pieza.
  const franja = lienzo.createLinearGradient(x, y + altoFoto, x, y + tarjetaAlto);
  franja.addColorStop(0, "#0b1119");
  franja.addColorStop(1, "#101927");
  lienzo.fillStyle = franja;
  lienzo.fillRect(x, y + altoFoto, tarjetaAncho, tarjetaAlto - altoFoto);

  /* ---- El borde iridiscente, con el brillo diagonal ---- */
  lienzo.save();
  const holo = lienzo.createLinearGradient(x, y, x + tarjetaAncho, y + tarjetaAlto);
  holo.addColorStop(0, IRIS[0]);
  holo.addColorStop(0.34, IRIS[1]);
  holo.addColorStop(0.67, IRIS[2]);
  holo.addColorStop(1, IRIS[3]);
  holo.addColorStop(1, IRIS[0]);
  lienzo.beginPath();
  lienzo.roundRect(x + borde / 2, y + borde / 2, tarjetaAncho - borde, tarjetaAlto - borde, radio);
  // En el hat trick el borde pasa a dorado entero y mas marcado: tres goles del mismo jugador son LA
  // historia del partido, y eso tiene que verse desde lejos.
  lienzo.strokeStyle = hatTrick ? "rgba(255, 213, 86, .95)" : holo;
  lienzo.lineWidth = hatTrick ? borde * 1.5 : borde;
  lienzo.stroke();
  lienzo.restore();

  // El brillo diagonal, con mezcla de pantalla: es lo que le da el aire de carta y no de parche.
  lienzo.save();
  lienzo.globalCompositeOperation = "screen";
  lienzo.globalAlpha = vida * 0.12;
  const brillo = lienzo.createLinearGradient(x, y + tarjetaAlto, x + tarjetaAncho, y);
  brillo.addColorStop(0, "rgba(0, 0, 0, 0)");
  brillo.addColorStop(0.5, "#7ce0c0");
  brillo.addColorStop(1, "rgba(0, 0, 0, 0)");
  lienzo.fillStyle = brillo;
  lienzo.fillRect(x, y, tarjetaAncho, tarjetaAlto);
  lienzo.restore();

  /* ---- El chip: GOL o HAT TRICK, sobre la foto ---- */
  const chipTexto = hatTrick ? "HAT TRICK" : "GOL";
  lienzo.textAlign = "left";
  lienzo.textBaseline = "middle";
  lienzo.font = `800 ${Math.round(tarjetaAncho * 0.062)}px Inter, system-ui, sans-serif`;
  const chipAlto = tarjetaAncho * 0.115;
  const chipAncho = lienzo.measureText(chipTexto).width + tarjetaAncho * 0.07;
  const chipX = x + relleno;
  const chipY = y + relleno;
  lienzo.beginPath();
  lienzo.roundRect(chipX, chipY, chipAncho, chipAlto, chipAlto / 2);
  lienzo.fillStyle = hatTrick ? "rgba(255, 213, 86, .92)" : "rgba(4, 7, 12, .72)";
  lienzo.fill();
  lienzo.lineWidth = Math.max(1, tarjetaAncho * 0.006);
  lienzo.strokeStyle = hatTrick ? "rgba(255, 213, 86, .95)" : "rgba(241, 199, 91, .55)";
  lienzo.stroke();
  lienzo.fillStyle = hatTrick ? "#04070c" : DORADO;
  lienzo.fillText(chipTexto, chipX + tarjetaAncho * 0.035, chipY + chipAlto * 0.55);

  /* ---- El escudo del club, arriba a la derecha ---- */
  const escudoRadio = tarjetaAncho * 0.085;
  dibujarEscudo(
    lienzo,
    gol.escudo,
    gol.escudoIniciales,
    gol.color,
    x + tarjetaAncho - relleno - escudoRadio,
    chipY + chipAlto / 2,
    escudoRadio
  );

  /* ---- El disco del OVR, montado sobre el borde de la foto ---- */
  const discoX = x + tarjetaAncho - tarjetaAncho * 0.2;
  const discoY = y + altoFoto;
  const discoRadio = tarjetaAncho * 0.105;
  if (conNumeros) {
    lienzo.save();
    lienzo.beginPath();
    lienzo.arc(discoX, discoY, discoRadio, 0, Math.PI * 2);
    const disco = lienzo.createLinearGradient(discoX, discoY - discoRadio, discoX, discoY + discoRadio);
    disco.addColorStop(0, "#f9dc8b");
    disco.addColorStop(0.5, "#eec256");
    disco.addColorStop(1, "#b8862a");
    lienzo.fillStyle = disco;
    lienzo.fill();
    lienzo.lineWidth = Math.max(1.5, tarjetaAncho * 0.012);
    lienzo.strokeStyle = "#0b1119";
    lienzo.stroke();
    lienzo.textAlign = "center";
    lienzo.fillStyle = "#0b1119";
    lienzo.font = `900 ${Math.round(discoRadio * 0.92)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(String(gol.ovr), discoX, discoY - discoRadio * 0.05);
    lienzo.font = `800 ${Math.round(discoRadio * 0.26)}px Inter, system-ui, sans-serif`;
    lienzo.fillText("OVR", discoX, discoY + discoRadio * 0.45);
    lienzo.restore();
  }

  /* ---- El nombre, el dorsal, el nombre completo, el puesto y el rasgo ---- */
  lienzo.textAlign = "left";
  lienzo.textBaseline = "alphabetic";

  lienzo.fillStyle = TINTA;
  lienzo.font = `900 ${Math.round(tarjetaAncho * 0.145)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(nombreGrande, x + relleno, y + tarjetaAlto * 0.625, tarjetaAncho * 0.45);

  if (gol.numero !== null) {
    // El dorsal, en dorado y grande, al lado del nombre: es el dato que se acaba de cargar.
    lienzo.textAlign = "right";
    lienzo.fillStyle = "rgba(240, 193, 75, .95)";
    lienzo.font = `900 ${Math.round(tarjetaAncho * 0.15)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(
      String(gol.numero),
      x + discoX - discoRadio - tarjetaAncho * 0.055,
      y + tarjetaAlto * 0.625
    );
    lienzo.textAlign = "left";
  }

  if (nombreChico) {
    lienzo.fillStyle = DORADO;
    lienzo.font = `800 ${Math.round(tarjetaAncho * 0.048)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(nombreChico, x + relleno, y + tarjetaAlto * 0.682, tarjetaAncho * 0.62);
  }

  const puestoLargo = gol.puestoLargo.trim().toUpperCase();
  const lineaPuesto = [gol.puesto.trim(), puestoLargo && puestoLargo !== gol.puesto.trim() ? puestoLargo : ""]
    .filter(Boolean)
    .join(" · ");
  if (lineaPuesto) {
    lienzo.fillStyle = "rgba(232, 238, 247, .88)";
    lienzo.font = `800 ${Math.round(tarjetaAncho * 0.045)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(lineaPuesto, x + relleno, y + tarjetaAlto * 0.735, tarjetaAncho * 0.8);
  }
  if (conNumeros && gol.rasgo.trim()) {
    lienzo.fillStyle = "rgba(240, 193, 75, .82)";
    lienzo.font = `800 ${Math.round(tarjetaAncho * 0.042)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(gol.rasgo.toUpperCase(), x + relleno, y + tarjetaAlto * 0.772, tarjetaAncho * 0.8);
  }

  /* ---- Las seis barras: dos columnas de tres ---- */
  // Sin numeros no hay barras que dibujar: el arreglo vacio apaga el bloque entero sin ramificar de mas.
  const barras = conNumeros ? (gol.stats ?? []).slice(0, 6) : [];
  const columnaAncho = tarjetaAncho * 0.36;
  const columnaX = [x + relleno, x + tarjetaAncho - relleno - columnaAncho];
  barras.forEach((linea, indice) => {
    const columna = indice % 2;
    const fila = Math.floor(indice / 2);
    const baseX = columnaX[columna];
    const baseY = y + tarjetaAlto * (0.812 + fila * 0.05);

    lienzo.textAlign = "left";
    lienzo.textBaseline = "alphabetic";
    lienzo.fillStyle = ETIQUETA;
    lienzo.font = `800 ${Math.round(tarjetaAncho * 0.042)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(linea.label, baseX, baseY);
    lienzo.textAlign = "right";
    lienzo.fillStyle = "#ffffff";
    lienzo.font = `900 ${Math.round(tarjetaAncho * 0.048)}px Inter, system-ui, sans-serif`;
    lienzo.fillText(String(linea.value), baseX + columnaAncho, baseY);

    const barraY = baseY + tarjetaAncho * 0.018;
    const barraAlto = Math.max(3, tarjetaAncho * 0.017);
    lienzo.fillStyle = BARRA_FONDO;
    lienzo.beginPath();
    lienzo.roundRect(baseX, barraY, columnaAncho, barraAlto, barraAlto / 2);
    lienzo.fill();
    const parte = Math.max(38, Math.min(99, linea.value)) / 99;
    const rellenoBarra = lienzo.createLinearGradient(baseX, barraY, baseX + columnaAncho * parte, barraY);
    rellenoBarra.addColorStop(0, RELLENO_DESDE);
    rellenoBarra.addColorStop(1, RELLENO_HASTA);
    lienzo.fillStyle = rellenoBarra;
    lienzo.beginPath();
    lienzo.roundRect(baseX, barraY, Math.max(barraAlto, columnaAncho * parte), barraAlto, barraAlto / 2);
    lienzo.fill();
  });

  /* ---- El sello ---- */
  lienzo.textAlign = "center";
  lienzo.fillStyle = "rgba(240, 193, 75, .82)";
  lienzo.font = `800 ${Math.round(tarjetaAncho * 0.034)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("FULBITO", x + tarjetaAncho / 2, y + tarjetaAlto - relleno * 0.75);

  lienzo.restore();
  lienzo.restore();
  // El `restore` del volteo (el `save` que abre la transformada del giro).
  lienzo.restore();
}

/**
 * LA ESPALDA DE LA CARTA: DICE HAT TRICK.
 *
 * Es la otra cara del mismo carton, y se dibuja con las MISMAS medidas y el MISMO marco que la de adelante
 * para que el giro no muestre dos cartas de distinto tamaño. Adentro va lo que hace falta para entender el
 * momento sin haber visto el partido: el escudo del club, la palabra HAT TRICK bien grande, y de quien es
 * -el nombre y cuantos goles lleva, que son tres o mas-.
 *
 * El borde va dorado entero, igual que el de adelante cuando es hat trick: la carta se reconoce de lejos
 * sin necesidad de leerla.
 */
function dibujarElDorso(
  lienzo: CanvasRenderingContext2D,
  gol: GolEnPantalla,
  x: number,
  y: number,
  tarjetaAncho: number,
  tarjetaAlto: number,
  radio: number,
  relleno: number,
  borde: number,
  dibujarEscudo: DibujarEscudo
): void {
  // El mismo fondo, el mismo brillo diagonal y el mismo borde: es la misma carta, del otro lado.
  lienzo.save();
  lienzo.shadowColor = "rgba(0, 0, 0, .6)";
  lienzo.shadowBlur = tarjetaAncho * 0.16;
  lienzo.shadowOffsetY = tarjetaAncho * 0.035;
  lienzo.beginPath();
  lienzo.roundRect(x, y, tarjetaAncho, tarjetaAlto, radio);
  const fondo = lienzo.createLinearGradient(x, y, x, y + tarjetaAlto);
  fondo.addColorStop(0, "#1b2434");
  fondo.addColorStop(0.5, "#101827");
  fondo.addColorStop(1, "#080d15");
  lienzo.fillStyle = fondo;
  lienzo.fill();
  lienzo.restore();

  lienzo.save();
  lienzo.beginPath();
  lienzo.roundRect(x, y, tarjetaAncho, tarjetaAlto, radio);
  lienzo.clip();

  lienzo.globalCompositeOperation = "screen";
  lienzo.globalAlpha = 0.16;
  const brillo = lienzo.createLinearGradient(x, y + tarjetaAlto, x + tarjetaAncho, y);
  brillo.addColorStop(0, "rgba(0, 0, 0, 0)");
  brillo.addColorStop(0.5, "#f0c14b");
  brillo.addColorStop(1, "rgba(0, 0, 0, 0)");
  lienzo.fillStyle = brillo;
  lienzo.fillRect(x, y, tarjetaAncho, tarjetaAlto);
  lienzo.restore();

  lienzo.save();
  lienzo.beginPath();
  lienzo.roundRect(x + borde / 2, y + borde / 2, tarjetaAncho - borde, tarjetaAlto - borde, radio);
  lienzo.strokeStyle = "rgba(255, 213, 86, .95)";
  lienzo.lineWidth = borde * 1.5;
  lienzo.stroke();
  lienzo.restore();

  // El escudo, arriba y centrado: es el club que acaba de meter el gol.
  const escudoRadio = tarjetaAncho * 0.13;
  dibujarEscudo(lienzo, gol.escudo, gol.escudoIniciales, gol.color, x + tarjetaAncho / 2, y + tarjetaAlto * 0.2, escudoRadio);

  lienzo.textAlign = "center";
  lienzo.textBaseline = "alphabetic";

  // HAT TRICK, bien grande y en dorado: es lo que hay que leer de un vistazo.
  lienzo.fillStyle = DORADO;
  lienzo.font = `900 ${Math.round(tarjetaAncho * 0.15)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("HAT TRICK", x + tarjetaAncho / 2, y + tarjetaAlto * 0.46, tarjetaAncho * 0.86);

  // La linea que separa el grito de los datos.
  lienzo.strokeStyle = "rgba(240, 193, 75, .5)";
  lienzo.lineWidth = Math.max(1, tarjetaAncho * 0.006);
  lienzo.beginPath();
  lienzo.moveTo(x + tarjetaAncho * 0.18, y + tarjetaAlto * 0.53);
  lienzo.lineTo(x + tarjetaAncho * 0.82, y + tarjetaAlto * 0.53);
  lienzo.stroke();

  // De quien es: el nombre grande, el numero y cuantos lleva.
  const nombreGrande = (gol.alias.trim() || gol.nombre.trim() || gol.equipo.trim() || "GOL").toUpperCase();
  lienzo.fillStyle = TINTA;
  lienzo.font = `900 ${Math.round(tarjetaAncho * 0.105)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(nombreGrande, x + tarjetaAncho / 2, y + tarjetaAlto * 0.63, tarjetaAncho * 0.84);

  const suelto = [gol.numero !== null ? `#${gol.numero}` : "", `${gol.delJugador} GOLES`].filter(Boolean).join(" · ");
  lienzo.fillStyle = "rgba(240, 193, 75, .92)";
  lienzo.font = `800 ${Math.round(tarjetaAncho * 0.055)}px Inter, system-ui, sans-serif`;
  lienzo.fillText(suelto, x + tarjetaAncho / 2, y + tarjetaAlto * 0.7, tarjetaAncho * 0.84);

  lienzo.fillStyle = "rgba(240, 193, 75, .82)";
  lienzo.font = `800 ${Math.round(tarjetaAncho * 0.034)}px Inter, system-ui, sans-serif`;
  lienzo.fillText("FULBITO", x + tarjetaAncho / 2, y + tarjetaAlto - relleno * 0.75);
}
