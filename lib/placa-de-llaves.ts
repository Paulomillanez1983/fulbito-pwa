"use client";

import { dibujarLogoDeCanal, type CanalDeFulbito } from "@/lib/canal-logos";
import { totalDeLlaves, ubicarCuadro, type CuadroDeLlaves, type EquipoDeLlave } from "@/lib/cuadro-de-llaves";

/**
 * LA PLACA DE CIERRE, VERSION MUNDIAL: EL CUADRO CON LA COPA AL MEDIO.
 *
 * QUE ES, Y POR QUE NO ES `placa-de-cierre.ts`
 *
 * `placa-de-cierre.ts` dibuja la fase de grupos: las zonas, sus equipos y el fixture de cada zona. Esta
 * placa dibuja lo OTRO -el cuadro de llaves que sale de esas zonas- y termina en la COPA. Son dos
 * escenas distintas del mismo cierre, y van en dos archivos porque la de grupos ya esta probada y su
 * tamano esta fijado por pruebas de seguridad: no se la toca.
 *
 * El cuadro decide quien la usa: si el torneo tiene llaves (copa o eliminacion) sale ESTA; si es solo
 * zonas, sale la de siempre. Nunca las dos a la vez.
 *
 * LO QUE MIRA EL PUBLICO, EN ORDEN
 *
 * 1. La marca: el logo de la app y "FULBITO LATAM", que es lo ultimo que se ve del canal.
 * 2. El titulo: "EL CUADRO ESTA LISTO".
 * 3. El arbol de cruces, de cuartos a la final, con las plazas ("1A", "2B") y los escudos.
 * 4. La COPA, al final del arbol, con su luz que barre y el confeti.
 * 5. El pie: la despedida y a donde ir a ver el torneo.
 *
 * LA REGLA DE ORO NO SE TOCA: esto se dibuja con el lienzo que ya se transmite. No hay camara, ni
 * pantalla, ni DOM. Es la misma placa probada, con mas escena.
 */

export type DibujarEscudo = (
  lienzo: CanvasRenderingContext2D,
  url: string | null | undefined,
  nombre: string,
  cx: number,
  cy: number,
  caja: number
) => void;

/** Una llave dibujada: el escudo lo pone quien llama; aca solo se decide donde va. */
type OpcionesDeLlaves = {
  ancho: number;
  alto: number;
  canal: CanalDeFulbito;
  cuadro: CuadroDeLlaves;
  dibujarEscudo: DibujarEscudo;
  /** El logo de la app, si quien llama lo tiene cargado. Si falta, se dibuja la marca vectorial. */
  dibujarLogo?: (lienzo: CanvasRenderingContext2D, cx: number, cy: number, alto: number) => void;
  torneo: string;
  /** El momento de la escena en milisegundos: es lo que hace que la copa brille y el confeti caiga. */
  tiempo?: number;
};

/** Un color estable por texto: sirve para que el confeti no sea siempre el mismo, sin guardar estado. */
function tinteDe(texto: string, salto: number) {
  let suma = 0;
  for (let i = 0; i < texto.length; i += 1) suma = (suma * 31 + texto.charCodeAt(i) + salto) % 997;
  return suma;
}

/**
 * LA COPA. No es una imagen: se dibuja con curvas, asi que pesa cero, escala sin pixelarse y se puede
 * iluminar por partes. Oro macizo arriba (el cuerpo), un brillo que la recorre, y una luz calida detras.
 */
function dibujarCopa(lienzo: CanvasRenderingContext2D, cx: number, cy: number, altoCopa: number, tiempo: number) {
  const H = altoCopa;
  const t = tiempo / 1000;

  // El resplandor de atras: es lo que hace que la copa "se encienda" en la pantalla.
  const halo = lienzo.createRadialGradient(cx, cy, 8, cx, cy, H * 0.95);
  halo.addColorStop(0, "rgba(255,214,110,.42)");
  halo.addColorStop(0.5, "rgba(255,190,70,.14)");
  halo.addColorStop(1, "rgba(255,190,70,0)");
  lienzo.fillStyle = halo;
  lienzo.fillRect(cx - H, cy - H, H * 2, H * 2);

  const oro = lienzo.createLinearGradient(cx - H * 0.35, cy - H * 0.5, cx + H * 0.35, cy + H * 0.5);
  oro.addColorStop(0, "#f7df9b");
  oro.addColorStop(0.32, "#ffd24a");
  oro.addColorStop(0.55, "#b98a1e");
  oro.addColorStop(0.78, "#ffe9a8");
  oro.addColorStop(1, "#8a6415");

  const bocaY = cy - H * 0.5;
  const anchoBoca = H * 0.66;
  const cinturaY = cy + H * 0.02;
  const anchoCintura = H * 0.2;

  // 1. Las asas: dos arcos. Se dibujan primero para que el cuerpo las tape en el nacimiento.
  lienzo.lineWidth = H * 0.05;
  lienzo.strokeStyle = oro;
  for (const lado of [-1, 1]) {
    lienzo.beginPath();
    lienzo.moveTo(cx + lado * anchoBoca * 0.42, bocaY + H * 0.12);
    lienzo.bezierCurveTo(
      cx + lado * (anchoBoca * 0.62 + H * 0.16),
      bocaY + H * 0.1,
      cx + lado * (anchoBoca * 0.5 + H * 0.2),
      bocaY + H * 0.4,
      cx + lado * anchoCintura * 0.55,
      cinturaY
    );
    lienzo.stroke();
  }

  // 2. El cuerpo: de la boca (ancha) a la cintura (angosta), con panza.
  const cuerpo = new Path2D();
  cuerpo.moveTo(cx - anchoBoca / 2, bocaY);
  cuerpo.bezierCurveTo(cx - anchoBoca * 0.56, bocaY + H * 0.22, cx - anchoCintura * 1.5, cy - H * 0.1, cx - anchoCintura / 2, cinturaY);
  cuerpo.lineTo(cx + anchoCintura / 2, cinturaY);
  cuerpo.bezierCurveTo(cx + anchoCintura * 1.5, cy - H * 0.1, cx + anchoBoca * 0.56, bocaY + H * 0.22, cx + anchoBoca / 2, bocaY);
  cuerpo.closePath();

  // 3. El pie: el tallo, la moldura y la base.
  const pie = new Path2D();
  const talloY = cinturaY + H * 0.2;
  pie.moveTo(cx - anchoCintura * 0.34, cinturaY);
  pie.lineTo(cx + anchoCintura * 0.34, cinturaY);
  pie.lineTo(cx + anchoCintura * 0.34, talloY);
  pie.lineTo(cx - anchoCintura * 0.34, talloY);
  pie.closePath();
  const moldura = new Path2D();
  moldura.moveTo(cx - anchoBoca * 0.3, talloY);
  moldura.lineTo(cx + anchoBoca * 0.3, talloY);
  moldura.lineTo(cx + anchoBoca * 0.24, talloY + H * 0.07);
  moldura.lineTo(cx - anchoBoca * 0.24, talloY + H * 0.07);
  moldura.closePath();
  const base = new Path2D();
  const baseY = talloY + H * 0.07;
  base.moveTo(cx - anchoBoca * 0.46, baseY);
  base.lineTo(cx + anchoBoca * 0.46, baseY);
  base.lineTo(cx + anchoBoca * 0.4, baseY + H * 0.1);
  base.lineTo(cx - anchoBoca * 0.4, baseY + H * 0.1);
  base.closePath();

  lienzo.fillStyle = oro;
  lienzo.fill(cuerpo);
  lienzo.fill(pie);
  lienzo.fill(moldura);
  lienzo.fill(base);

  // El interior de la boca: un ovalo oscuro, para que se lea como copa hueca y no como moneda.
  lienzo.beginPath();
  lienzo.ellipse(cx, bocaY, anchoBoca / 2, H * 0.05, 0, 0, Math.PI * 2);
  lienzo.fillStyle = "rgba(90,60,10,.85)";
  lienzo.fill();
  lienzo.strokeStyle = "rgba(255,240,200,.9)";
  lienzo.lineWidth = H * 0.012;
  lienzo.stroke();

  // 4. El barrido de luz: una franja clara que recorre la copa. Es "la luz que barre" del plan.
  const barrido = ((t * 0.45) % 1.6) - 0.3;
  const xBarrido = cx - H * 0.5 + barrido * H;
  lienzo.save();
  lienzo.beginPath();
  lienzo.rect(cx - H * 0.5, cy - H * 0.55, H, H * 1.2);
  lienzo.clip();
  const brillo = lienzo.createLinearGradient(xBarrido - H * 0.1, 0, xBarrido + H * 0.1, 0);
  brillo.addColorStop(0, "rgba(255,255,255,0)");
  brillo.addColorStop(0.5, "rgba(255,255,255,.5)");
  brillo.addColorStop(1, "rgba(255,255,255,0)");
  lienzo.globalCompositeOperation = "lighter";
  lienzo.fillStyle = brillo;
  lienzo.fill(cuerpo);
  lienzo.fill(pie);
  lienzo.fill(moldura);
  lienzo.fill(base);
  lienzo.restore();

  // 5. El confeti: chispas doradas y celestes que caen alrededor. Deterministicas, no aleatorias.
  lienzo.save();
  for (let i = 0; i < 46; i += 1) {
    const semilla = tinteDe(`fulbito-${i}`, 7);
    const ang = (semilla % 360) * (Math.PI / 180);
    const radio = H * (0.55 + (semilla % 50) / 100);
    const caida = ((t * 0.35 + (semilla % 100) / 100) % 1);
    const px = cx + Math.cos(ang) * radio;
    const py = cy + Math.sin(ang) * radio - caida * H * 0.5 + H * 0.25;
    const lado = 3 + (semilla % 4);
    lienzo.fillStyle = semilla % 3 === 0 ? "rgba(127,227,255,.9)" : semilla % 3 === 1 ? "rgba(255,210,74,.95)" : "rgba(255,255,255,.85)";
    lienzo.save();
    lienzo.translate(px, py);
    lienzo.rotate(ang + caida * 6);
    lienzo.fillRect(-lado / 2, -lado / 2, lado, lado * 1.6);
    lienzo.restore();
  }
  lienzo.restore();
}

/** Una llave dentro del cuadro: dos renglones -local y visitante-, con la plaza y el escudo de cada uno. */
function dibujarLlave(
  lienzo: CanvasRenderingContext2D,
  caja: { x: number; y: number; ancho: number; alto: number },
  local: EquipoDeLlave,
  visitante: EquipoDeLlave,
  dibujarEscudo: DibujarEscudo,
  destacar: boolean
) {
  lienzo.save();
  lienzo.beginPath();
  lienzo.roundRect(caja.x, caja.y, caja.ancho, caja.alto, 7);
  lienzo.fillStyle = destacar ? "rgba(24,38,54,.95)" : "rgba(11,21,33,.9)";
  lienzo.fill();
  lienzo.lineWidth = 1.4;
  lienzo.strokeStyle = destacar ? "rgba(255,210,74,.85)" : "rgba(238,193,92,.3)";
  lienzo.stroke();
  // El canto dorado de la llave: da jerarquia sin recargar.
  lienzo.fillStyle = destacar ? "#ffd24a" : "rgba(238,193,92,.6)";
  lienzo.fillRect(caja.x, caja.y, 3, caja.alto);

  /* UN RENGLON POR EQUIPO, y siempre el mismo orden: la plaza a la izquierda (en su ficha dorada), el
     escudo, y el nombre. Cada cosa en su columna, asi nada se pisa aunque la llave sea de la primera
     ronda o de la final. */
  const filas = [local, visitante];
  const altoFila = caja.alto / 2;
  filas.forEach((equipo, i) => {
    const y = caja.y + i * altoFila + altoFila / 2;
    if (i) {
      lienzo.fillStyle = "rgba(232,242,247,.1)";
      lienzo.fillRect(caja.x + 6, caja.y + altoFila, caja.ancho - 12, 1);
    }
    const pendiente = equipo.shortName === "POR DEFINIR";

    if (pendiente) {
      /* Un lugar sin equipo: UNA ficha con la plaza, sola. No se le pone un segundo texto al lado
         porque repetiria lo mismo ("Gan. 1" dos veces) y ensuciaria el cuadro. */
      lienzo.font = "800 11px system-ui, sans-serif";
      const anchoTexto = lienzo.measureText(equipo.plaza).width;
      lienzo.beginPath();
      lienzo.roundRect(caja.x + 6, y - 10, anchoTexto + 18, 20, 5);
      lienzo.fillStyle = "rgba(120,140,158,.2)";
      lienzo.fill();
      lienzo.strokeStyle = "rgba(150,170,185,.35)";
      lienzo.lineWidth = 1;
      lienzo.stroke();
      lienzo.textAlign = "left";
      lienzo.fillStyle = "rgba(178,194,206,.92)";
      lienzo.fillText(equipo.plaza.slice(0, 22), caja.x + 15, y + 4);
      return;
    }

    // La ficha de la plaza: el dato que da jerarquia ("1A", "2B").
    const fichaAncho = 26;
    lienzo.beginPath();
    lienzo.roundRect(caja.x + 6, y - 8, fichaAncho, 16, 4);
    lienzo.fillStyle = "rgba(255,210,74,.9)";
    lienzo.fill();
    lienzo.textAlign = "center";
    lienzo.fillStyle = "#0a1524";
    lienzo.font = "900 9px system-ui, sans-serif";
    lienzo.fillText(equipo.plaza.toUpperCase().slice(0, 4), caja.x + 6 + fichaAncho / 2, y + 0.5);

    lienzo.textAlign = "left";
    dibujarEscudo(lienzo, equipo.badgeUrl, equipo.shortName, caja.x + 46, y, 16);
    lienzo.fillStyle = "#eef5f9";
    lienzo.font = `800 ${Math.min(13, altoFila * 0.62)}px system-ui, sans-serif`;
    lienzo.fillText(equipo.shortName.slice(0, 15), caja.x + 58, y + 4);
  });
  lienzo.restore();
}

export function dibujarPlacaDeLlaves(
  lienzo: CanvasRenderingContext2D,
  { ancho, alto, canal, cuadro, dibujarEscudo, dibujarLogo, torneo, tiempo = 0 }: OpcionesDeLlaves
): void {
  // El fondo: el mismo clima que el resto del sorteo, para que el cierre sea la misma transmision.
  const fondo = lienzo.createLinearGradient(0, 0, 0, alto);
  fondo.addColorStop(0, "#0a1524");
  fondo.addColorStop(0.5, "#061019");
  fondo.addColorStop(1, "#02060a");
  lienzo.fillStyle = fondo;
  lienzo.fillRect(0, 0, ancho, alto);

  lienzo.save();
  lienzo.globalAlpha = 0.1;
  lienzo.strokeStyle = "#7fe3ff";
  lienzo.lineWidth = 12;
  lienzo.beginPath();
  lienzo.moveTo(ancho * 0.62, -20);
  lienzo.lineTo(ancho * 0.9, alto + 20);
  lienzo.stroke();
  lienzo.beginPath();
  lienzo.moveTo(ancho * 0.1, alto + 30);
  lienzo.lineTo(ancho * 0.3, -30);
  lienzo.stroke();
  lienzo.restore();

  const luz = lienzo.createRadialGradient(ancho * 0.82, alto * 0.5, 40, ancho * 0.82, alto * 0.5, alto * 0.9);
  luz.addColorStop(0, "rgba(238,193,92,.2)");
  luz.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = luz;
  lienzo.fillRect(0, 0, ancho, alto);

  // La barra dorada del canto.
  const barra = lienzo.createLinearGradient(0, 0, ancho, 0);
  barra.addColorStop(0, "rgba(238,193,92,0)");
  barra.addColorStop(0.5, "rgba(255,210,74,.95)");
  barra.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = barra;
  lienzo.fillRect(0, 0, ancho, 4);

  // LA MARCA, arriba a la izquierda: el logo de la app y el nombre del canal.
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

  lienzo.textAlign = "right";
  lienzo.fillStyle = "#eaf2f7";
  lienzo.font = "900 22px system-ui, sans-serif";
  lienzo.fillText(torneo.slice(0, 40), ancho - 56, 50);
  lienzo.fillStyle = "rgba(238,193,92,.85)";
  lienzo.font = "900 13px system-ui, sans-serif";
  lienzo.fillText("CUADRO OFICIAL", ancho - 56, 70);

  // El titulo.
  lienzo.textAlign = "center";
  lienzo.fillStyle = "#ffd24a";
  lienzo.font = "900 18px system-ui, sans-serif";
  lienzo.fillText("SORTEO REALIZADO", ancho / 2, 118);
  lienzo.fillStyle = "#eaf2f7";
  lienzo.font = "900 40px system-ui, sans-serif";
  lienzo.fillText("EL CUADRO ESTÁ LISTO", ancho / 2, 162);
  const regla = lienzo.createLinearGradient(ancho / 2 - 300, 0, ancho / 2 + 300, 0);
  regla.addColorStop(0, "rgba(238,193,92,0)");
  regla.addColorStop(0.5, "rgba(238,193,92,.85)");
  regla.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = regla;
  lienzo.fillRect(ancho / 2 - 300, 182, 600, 2);

  // EL CUADRO, a la izquierda: el arbol de cruces con sus conectores.
  const zonaArbol = { x: 48, y: 236, ancho: ancho * 0.6, alto: alto - 236 - 172 };
  const { cajas, conectores } = ubicarCuadro(cuadro.rondas, zonaArbol);

  lienzo.save();
  lienzo.strokeStyle = "rgba(238,193,92,.5)";
  lienzo.lineWidth = 2;
  conectores.forEach((linea) => {
    lienzo.beginPath();
    linea.forEach(([px, py], i) => (i ? lienzo.lineTo(px, py) : lienzo.moveTo(px, py)));
    lienzo.stroke();
  });
  lienzo.restore();

  // Los nombres de las rondas, arriba de cada columna.
  const columnas = cuadro.rondas.length;
  const anchoColumna = (zonaArbol.ancho - (columnas > 2 ? 34 : 28) * (columnas - 1)) / columnas;
  cuadro.rondas.forEach((ronda, r) => {
    const x = zonaArbol.x + r * (anchoColumna + (columnas > 2 ? 34 : 28));
    lienzo.textAlign = "left";
    lienzo.fillStyle = "rgba(238,193,92,.9)";
    lienzo.font = "900 12px system-ui, sans-serif";
    lienzo.fillText(ronda.nombre.toUpperCase(), x, zonaArbol.y - 12);
  });

  let indice = 0;
  let ultimaLlave = 0;
  cuadro.rondas.forEach((ronda, r) => {
    ronda.partidos.forEach((partido, j) => {
      const esFinal = r === cuadro.rondas.length - 1;
      dibujarLlave(lienzo, cajas[indice], partido.local, partido.visitante, dibujarEscudo, esFinal);
      if (esFinal) ultimaLlave = indice;
      indice += 1;
    });
  });

  // LA COPA, al final del arbol: el destino del cuadro. Con su luz, su barrido y su confeti.
  const cajaFinal = cajas[ultimaLlave];
  const copaX = (cajaFinal.x + cajaFinal.ancho + ancho - 40) / 2;
  const copaY = cajaFinal.y + cajaFinal.alto / 2 + 6;
  const conectorCopa: Array<[number, number]> = [
    [cajaFinal.x + cajaFinal.ancho, cajaFinal.y + cajaFinal.alto / 2],
    [copaX - 70, cajaFinal.y + cajaFinal.alto / 2],
    [copaX - 70, copaY]
  ];
  lienzo.save();
  lienzo.strokeStyle = "rgba(255,210,74,.75)";
  lienzo.lineWidth = 2.4;
  lienzo.beginPath();
  conectorCopa.forEach(([px, py], i) => (i ? lienzo.lineTo(px, py) : lienzo.moveTo(px, py)));
  lienzo.stroke();
  lienzo.restore();

  dibujarCopa(lienzo, copaX, copaY - 26, 184, tiempo);

  lienzo.textAlign = "center";
  lienzo.fillStyle = "#ffd24a";
  lienzo.font = "900 16px system-ui, sans-serif";
  lienzo.fillText("CAMPEÓN", copaX, copaY + 104);
  lienzo.fillStyle = "rgba(214,228,236,.8)";
  lienzo.font = "800 12px system-ui, sans-serif";
  lienzo.fillText("a definir en la cancha", copaX, copaY + 122);

  // EL PIE: la despedida y a donde ir a ver el torneo.
  lienzo.textAlign = "center";
  lienzo.fillStyle = "#ffd24a";
  lienzo.font = "900 40px system-ui, sans-serif";
  lienzo.fillText("¡QUE EMPIECE EL TORNEO!", ancho / 2, 616);

  const leyenda = "Todo el torneo, en vivo por";
  lienzo.font = "700 20px system-ui, sans-serif";
  const anchoLeyenda = lienzo.measureText(leyenda).width;
  const anchoLogos = 150;
  const arranca = (ancho - (anchoLeyenda + 26 + anchoLogos)) / 2;
  lienzo.textAlign = "left";
  lienzo.fillStyle = "rgba(232,242,247,.9)";
  lienzo.fillText(leyenda, arranca, 662);
  const primerLogo = arranca + anchoLeyenda + 26;
  const anchoKick = dibujarLogoDeCanal(lienzo, canal, primerLogo, 662, 30);
  dibujarLogoDeCanal(lienzo, canal === "kick" ? "youtube" : "kick", primerLogo + anchoKick + 22, 662, 30);

  lienzo.textAlign = "center";
  lienzo.fillStyle = "rgba(238,193,92,.9)";
  lienzo.font = "900 20px system-ui, sans-serif";
  lienzo.fillText(`fulbitoarena.com.ar  ·  ${totalDeLlaves(cuadro.rondas)} llaves`, ancho / 2, 704);
  lienzo.textAlign = "left";
}
