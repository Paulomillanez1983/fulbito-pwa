"use client";

import { dibujarLogoDeCanal, type CanalDeFulbito } from "@/lib/canal-logos";
import { fechasTodosContraTodos } from "@/lib/fixtures";

/**
 * LA PLACA DE CIERRE DEL SORTEO.
 *
 * Es lo ultimo que ve el publico: el fixture entero, la marca de Fulbito y a donde ir a ver el torneo.
 * Antes era una lista de texto -los equipos en renglones y las fechas en letra chica-, que para una
 * transmision no alcanza: lo que hace que una placa se lea como una placa de television es el ESCUDO.
 * Ahora cada equipo entra con el suyo, por el mismo camino que el tablero del sorteo.
 *
 * POR QUE VIVE EN SU PROPIO ARCHIVO
 *
 * Porque asi se puede mirar sin abrir la aplicacion entera. El cierre solo aparece unos segundos, al
 * final de un sorteo completo, asi que para revisarlo habia que hacer un sorteo de verdad cada vez.
 * Puesto aparte, un arnes lo dibuja en un lienzo suelto y lo captura: lo que se ve en la captura es
 * exactamente lo que se ve al aire.
 *
 * LO QUE NO HACE
 *
 * No sabe de torneos, ni de la base, ni de que pantalla lo llama: recibe las columnas ya armadas -las
 * mismas que dibuja el tablero- y el nombre del torneo. Las fechas NO se recalculan con otra cuenta:
 * salen de `fechasTodosContraTodos`, que es la misma rotacion que arma el fixture que se guarda. Si
 * hubiera una segunda implementacion, el fixture que sale al aire y el que se juega podrian no ser el
 * mismo, y esa es la peor clase de error: el que se ve.
 */

/** Una columna del cierre: una zona (o una llave) con sus equipos. Es el mismo dato del tablero. */
export type ColumnaDelCierre = {
  title: string;
  equipos: Array<{ badgeUrl?: string | null; nombre?: string; shortName: string }>;
};

/** El escudo, que lo pone quien llama: el cuadro lo tiene cacheado y pinta el respaldo si no llego. */
export type DibujarEscudo = (
  lienzo: CanvasRenderingContext2D,
  url: string | null | undefined,
  nombre: string,
  cx: number,
  cy: number,
  caja: number
) => void;

/**
 * COMO SE NOMBRA UN EQUIPO EN LA PLACA.
 *
 * Los nombres de las selecciones vienen como "Seleccion Sub 13 - Canals": la categoria se repite en los
 * dieciseis y lo que identifica a cada equipo es el club. En una tarjeta de 286 pixeles, recortar el
 * nombre largo a veinte letras dejaba cuatro renglones identicos -"Seleccion Sub 13 - C"-, que es peor
 * que no poner nada. Cuando el nombre no entra, se muestra SOLO el club; si no hay guion, el corto.
 */
function etiquetaDe(equipo: { nombre?: string; shortName: string }) {
  const largo = equipo.nombre ?? equipo.shortName;
  if (largo.length <= 20) return largo;
  const club = largo.split(" - ").pop();
  return (club && club !== largo ? club : equipo.shortName).trim();
}

/** Lo mas corto que sigue distinguiendo al equipo, para la grilla de fechas: de "SEL13 CANA", "CANA". */
function minimoDe(equipo: { shortName: string }) {
  return (equipo.shortName.split(" ").pop() ?? equipo.shortName).slice(0, 10);
}

export function dibujarPlacaDeCierre(
  lienzo: CanvasRenderingContext2D,
  {
    ancho,
    alto,
    canal,
    columnas,
    dibujarEscudo,
    dibujarLogo,
    torneo
  }: {
    ancho: number;
    alto: number;
    canal: CanalDeFulbito;
    columnas: ColumnaDelCierre[];
    dibujarEscudo: DibujarEscudo;
    /** El logo de la app, si quien llama lo tiene cargado. Si falta, se dibuja la marca vectorial. */
    dibujarLogo?: (lienzo: CanvasRenderingContext2D, cx: number, cy: number, alto: number) => void;
    torneo: string;
  }
): void {
  /* EL FONDO: el mismo clima que el cuadro del sorteo, para que el cierre sea la misma transmision y no
     otra cosa pegada atras. Fondo oscuro, las dos diagonales de luz y el resplandor dorado. */
  const fondoDelCierre = lienzo.createLinearGradient(0, 0, 0, alto);
  fondoDelCierre.addColorStop(0, "#0a1524");
  fondoDelCierre.addColorStop(0.5, "#061019");
  fondoDelCierre.addColorStop(1, "#02060a");
  lienzo.fillStyle = fondoDelCierre;
  lienzo.fillRect(0, 0, ancho, alto);

  lienzo.save();
  lienzo.globalAlpha = 0.1;
  lienzo.strokeStyle = "#7fe3ff";
  lienzo.lineWidth = 12;
  lienzo.beginPath();
  lienzo.moveTo(ancho * 0.66, -20);
  lienzo.lineTo(ancho * 0.98, alto + 20);
  lienzo.stroke();
  lienzo.beginPath();
  lienzo.moveTo(ancho * 0.16, alto + 30);
  lienzo.lineTo(ancho * 0.38, -30);
  lienzo.stroke();
  lienzo.restore();

  const luzDelCierre = lienzo.createRadialGradient(ancho / 2, -alto * 0.12, 40, ancho / 2, -alto * 0.12, alto * 0.95);
  luzDelCierre.addColorStop(0, "rgba(238,193,92,.24)");
  luzDelCierre.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = luzDelCierre;
  lienzo.fillRect(0, 0, ancho, alto);

  // La barra dorada del canto: es lo que hace que la placa se lea como marca y no como pantalla.
  const barraDelCierre = lienzo.createLinearGradient(0, 0, ancho, 0);
  barraDelCierre.addColorStop(0, "rgba(238,193,92,0)");
  barraDelCierre.addColorStop(0.5, "rgba(255,210,74,.95)");
  barraDelCierre.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = barraDelCierre;
  lienzo.fillRect(0, 0, ancho, 4);

  /* LA MARCA, ARRIBA A LA IZQUIERDA: EL LOGO DE LA APP Y EL NOMBRE DEL CANAL.
     Antes era un aro dibujado a mano con el texto "FULBITO ARENA". Ahora, si quien llama paso el logo de
     la app, se dibuja EL LOGO; el aro queda solo de respaldo para que no quede nunca un hueco. El nombre
     que acompaña es "FULBITO LATAM", que es con el que sale el canal y lo ultimo que ve el publico. */
  if (dibujarLogo) {
    dibujarLogo(lienzo, 76, 56, 34);
  } else {
    lienzo.save();
    lienzo.beginPath();
    lienzo.arc(76, 56, 19, 0, Math.PI * 2);
    lienzo.fillStyle = "rgba(255,210,74,.18)";
    lienzo.fill();
    lienzo.strokeStyle = "#ffd24a";
    lienzo.lineWidth = 4;
    lienzo.stroke();
    lienzo.restore();
  }

  lienzo.textAlign = "left";
  lienzo.font = "900 24px system-ui, sans-serif";
  const anchoMarca = lienzo.measureText("FULBITO ").width;
  lienzo.fillStyle = "#eaf2f7";
  lienzo.fillText("FULBITO", 108, 50);
  lienzo.fillStyle = "#ffd24a";
  lienzo.fillText("LATAM", 108 + anchoMarca, 50);
  lienzo.fillStyle = "rgba(214,228,236,.6)";
  lienzo.font = "800 14px system-ui, sans-serif";
  lienzo.fillText("EL SORTEO OFICIAL EN VIVO", 108, 70);

  // El torneo, a la derecha: quien mira tiene que saber de que es este fixture.
  lienzo.textAlign = "right";
  lienzo.fillStyle = "#eaf2f7";
  lienzo.font = "900 22px system-ui, sans-serif";
  lienzo.fillText(torneo.slice(0, 40), ancho - 56, 50);
  lienzo.fillStyle = "rgba(238,193,92,.85)";
  lienzo.font = "900 13px system-ui, sans-serif";
  lienzo.fillText("FIXTURE OFICIAL", ancho - 56, 70);

  // El titulo, centrado: lo primero que se lee.
  lienzo.textAlign = "center";
  lienzo.fillStyle = "#ffd24a";
  lienzo.font = "900 19px system-ui, sans-serif";
  lienzo.fillText("SORTEO REALIZADO", ancho / 2, 122);
  lienzo.fillStyle = "#eaf2f7";
  lienzo.font = "900 46px system-ui, sans-serif";
  lienzo.fillText("EL FIXTURE ESTÁ LISTO", ancho / 2, 172);

  const reglaDelCierre = lienzo.createLinearGradient(ancho / 2 - 320, 0, ancho / 2 + 320, 0);
  reglaDelCierre.addColorStop(0, "rgba(238,193,92,0)");
  reglaDelCierre.addColorStop(0.5, "rgba(238,193,92,.85)");
  reglaDelCierre.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = reglaDelCierre;
  lienzo.fillRect(ancho / 2 - 320, 196, 640, 2);

  /* LAS ZONAS, CON LOS ESCUDOS DE VERDAD. Esto es lo que separa una placa de cierre de una lista de
     texto: el escudo, por el mismo camino que el tablero del sorteo. */
  /* LAS COLUMNAS: TODAS LAS QUE HAYA, NO CUATRO.
     Mostraba cuatro y el resto se perdia: en una copa de 32 (ocho zonas) o en una eliminacion de 16 (ocho
     llaves) la placa mostraba la MITAD del fixture, que es justo lo contrario de lo que se pide a una
     placa de cierre. Ahora entran las ocho. Cuando hay mas de cuatro se achica la tarjeta y la letra
     -nunca se recorta el fixture-: ocho tarjetas de 146 con 12 de aire miden 1252 de los 1280. */
  const visibles = columnas.slice(0, 8);
  const apretado = visibles.length > 4;
  const anchoColumna = apretado ? 146 : 286;
  const hueco = apretado ? 12 : 26;
  const pad = apretado ? 9 : 16;
  const cabecera = apretado ? 24 : 34;
  const tarjetaY = 236;
  const tarjetaAlto = 296;
  const totalDelAncho = visibles.length * anchoColumna + Math.max(0, visibles.length - 1) * hueco;
  const xInicial = (ancho - totalDelAncho) / 2;

  visibles.forEach((columna, indiceColumna) => {
    const x = xInicial + indiceColumna * (anchoColumna + hueco);

    lienzo.fillStyle = "rgba(9,18,28,.78)";
    lienzo.fillRect(x, tarjetaY, anchoColumna, tarjetaAlto);
    lienzo.strokeStyle = "rgba(238,193,92,.28)";
    lienzo.lineWidth = 1.5;
    lienzo.strokeRect(x + 0.5, tarjetaY + 0.5, anchoColumna - 1, tarjetaAlto - 1);
    lienzo.fillStyle = "rgba(238,193,92,.16)";
    lienzo.fillRect(x, tarjetaY, anchoColumna, cabecera);
    lienzo.fillStyle = "#ffd24a";
    lienzo.fillRect(x, tarjetaY, apretado ? 4 : 5, cabecera);

    lienzo.textAlign = "left";
    lienzo.fillStyle = "#ffd24a";
    lienzo.font = `900 ${apretado ? 11 : 17}px system-ui, sans-serif`;
    lienzo.fillText(columna.title.toUpperCase().slice(0, apretado ? 14 : 20), x + pad, tarjetaY + (apretado ? 16 : 23));

    const equiposDeLaColumna = columna.equipos.slice(0, 6);
    /* EL ALTO SE REPARTE ENTRE LOS EQUIPOS Y EL FIXTURE, y el fixture se lleva su parte RESERVADA de
       antemano: si no, las fechas se comian el borde de abajo de la tarjeta. */
    const bloqueFechas = 86;
    const altoFila = Math.min(42, Math.floor((tarjetaAlto - 34 - bloqueFechas) / Math.max(1, equiposDeLaColumna.length)));
    equiposDeLaColumna.forEach((equipo, indiceEquipo) => {
      const yEquipo = tarjetaY + cabecera + indiceEquipo * altoFila + altoFila / 2;
      if (indiceEquipo) {
        lienzo.fillStyle = "rgba(232,242,247,.07)";
        lienzo.fillRect(x + pad - 4, yEquipo - altoFila / 2, anchoColumna - (pad - 4) * 2, 1);
      }
      const cajaEscudo = Math.min(apretado ? 20 : 30, altoFila - 8);
      dibujarEscudo(lienzo, equipo.badgeUrl, etiquetaDe(equipo), x + pad + (apretado ? 6 : 12), yEquipo, cajaEscudo);
      lienzo.textAlign = "left";
      lienzo.fillStyle = "#eef5f9";
      lienzo.font = `700 ${Math.min(apretado ? 11 : 17, altoFila - 14)}px system-ui, sans-serif`;
      lienzo.fillText(etiquetaDe(equipo).slice(0, apretado ? 15 : 22), x + pad + cajaEscudo + 6, yEquipo + 1);
    });

    /* LAS FECHAS DE LA ZONA, TODAS: un fixture a medias no es un fixture.
       
       Antes se mostraban solo dos -y una zona de cuatro equipos tiene tres-, asi que la placa mostraba un
       fixture incompleto, que es exactamente lo que se noto al aire. La rotacion sale de
       `fechasTodosContraTodos`, la misma que arma el fixture que se guarda, y se muestra con el nombre
       corto: en una tarjeta angosta "CANA-LABO" se lee de un vistazo y no se corta a mitad de palabra.
       Cada fecha va en UN renglon -"F1" y los pares al lado-, que es lo que permite que entren cinco. */
    const fechas = fechasTodosContraTodos(equiposDeLaColumna.map(minimoDe));
    const pasoFecha = apretado ? 13 : 17;
    const entran = Math.max(1, Math.floor(bloqueFechas / pasoFecha));
    let yFecha = tarjetaY + cabecera + equiposDeLaColumna.length * altoFila + 14;
    fechas.slice(0, entran).forEach((fecha, indiceFecha) => {
      lienzo.textAlign = "left";
      lienzo.fillStyle = "rgba(238,193,92,.9)";
      lienzo.font = `900 ${apretado ? 9 : 11}px system-ui, sans-serif`;
      lienzo.fillText(`F${indiceFecha + 1}`, x + pad, yFecha);
      lienzo.fillStyle = "rgba(214,228,236,.85)";
      lienzo.font = `700 ${apretado ? 9 : 11}px system-ui, sans-serif`;
      lienzo.fillText(
        fecha.map(([local, visitante]) => `${local}-${visitante}`).join("  "),
        x + pad + (apretado ? 16 : 18),
        yFecha
      );
      yFecha += pasoFecha;
    });
  });

  /* EL CIERRE Y EL MARKETING: la ultima frase del sorteo, y a donde ir a ver el torneo. Los logos de los
     canales salen del mismo dibujo que usa el sello del aire, asi que la placa no promete un canal y el
     sello dice otro. */
  lienzo.textAlign = "center";
  lienzo.fillStyle = "#ffd24a";
  lienzo.font = "900 48px system-ui, sans-serif";
  lienzo.fillText("¡QUE EMPIECE EL TORNEO!", ancho / 2, 606);

  const leyenda = "Todo el torneo, en vivo por";
  lienzo.font = "700 20px system-ui, sans-serif";
  const anchoLeyenda = lienzo.measureText(leyenda).width;
  const anchoLogos = 150;
  const arrancaElGrupo = (ancho - (anchoLeyenda + 26 + anchoLogos)) / 2;
  lienzo.textAlign = "left";
  lienzo.fillStyle = "rgba(232,242,247,.9)";
  lienzo.fillText(leyenda, arrancaElGrupo, 654);
  const primerLogo = arrancaElGrupo + anchoLeyenda + 26;
  const anchoKick = dibujarLogoDeCanal(lienzo, canal, primerLogo, 654, 30);
  dibujarLogoDeCanal(lienzo, canal === "kick" ? "youtube" : "kick", primerLogo + anchoKick + 22, 654, 30);

  lienzo.textAlign = "center";
  lienzo.fillStyle = "rgba(238,193,92,.9)";
  lienzo.font = "900 20px system-ui, sans-serif";
  lienzo.fillText("fulbitoarena.com.ar", ancho / 2, 700);

  lienzo.textAlign = "left";
}
