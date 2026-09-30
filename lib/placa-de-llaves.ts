"use client";

import { dibujarLogoDeCanal, type CanalDeFulbito } from "@/lib/canal-logos";
import { totalDeLlaves, type CuadroDeLlaves, type EquipoDeLlave } from "@/lib/cuadro-de-llaves";

/**
 * LA PLACA DE CIERRE DEL CUADRO DE LLAVES - VERSION "PAQUETE GRAFICO DE TV".
 *
 * QUE CAMBIA RESPECTO DE LA ANTERIOR
 *
 * La version anterior era una FOTO: el arbol ocupaba dos tercios del ancho, dejaba un hueco muerto a la
 * derecha, los conectores eran renglones grises sin recorrido, las llaves eran rectangulos casi iguales
 * entre si y no habia movimiento. Esto es un paquete grafico: entra por etapas, el arbol se taza, la copa
 * se enciende y cierra con el lockup de marca.
 *
 * LO QUE NO SE TOCA (y por que)
 *
 *  - UN SOLO LIENZO, DIBUJADO POR CODIGO. No hay DOM, ni camara, ni captura de pantalla, ni una segunda
 *    fuente de imagen: la unica imagen que entra es la que pasa `dibujarEscudo` / `dibujarLogo` (mismo
 *    origen) o la que se dibuja con curvas aca. Una imagen de otro dominio ENSucia el lienzo y el
 *    navegador deja de poder transmitirlo: eso rompe la privacidad del vivo.
 *  - CERO DEPENDENCIAS. Canvas 2D nativo y matematica propia. Nada de GSAP, d3, PixiJS ni fuentes bajadas.
 *  - LA FIRMA ES LA MISMA, tal cual, para que entre como reemplazo de archivo sin tocar
 *    `draw-machine-canvas.tsx`.
 *
 * LA ESCENA, EN ORDEN (lo que mira el publico)
 *
 *  1. Fondo de estadio: cesped, haces de luz, vineta y polvo dorado.
 *  2. Encabezado de transmision: marca (logo + FULBITO LATAM), torneo y el sello "CUADRO OFICIAL".
 *  3. Titulo con peso + la tira de datos REALES del cuadro (equipos, rondas, partidos).
 *  4. El arbol: una columna por ronda, con encabezado y contador; tarjetas de partido numeradas, con
 *     escudo, plaza y el lugar del ganador; conectores con codos redondeados que se TAZAN con `tiempo`.
 *  5. La copa como pieza central del lado derecho: podio, reflejos, barrido de luz y confeti que cae.
 *  6. El cierre: "¡QUE EMPIECE EL TORNEO!" y el lockup de marca con los logos de canal.
 *
 * Todo lo que se escribe usa `measureText`: nada se corta ni se pisa, en 2, 4, 8, 16 y 32 equipos.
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
  /** El momento de la escena en milisegundos: es lo que hace que el arbol se tace y la copa brille. */
  tiempo?: number;
};

/* ------------------------------------------------------------------------------------------------
 * PALETA Y TIEMPOS
 * ---------------------------------------------------------------------------------------------- */

const ORO = "#ffd24a";
const ORO_CLARO = "#ffe9a8";
const ORO_MEDIO = "#eec15c";
const ORO_OSCURO = "#8a6415";
const TINTA = "#eef5f9";
const TINTA_SUAVE = "rgba(212,228,238,.66)";
const TINTA_TENUE = "rgba(180,198,212,.55)";
const CIAN = "#7fe3ff";
const FUENTE = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

/**
 * LA LINEA DE TIEMPO, en milisegundos desde que aparece la placa. El aire la deja ~26 s, asi que entra
 * todo en los primeros 3,3 s y despues solo late (copa, confeti, polvo).
 */
const TL = {
  fondo: 0,
  fondoDur: 260,
  cabecera: 40,
  cabeceraDur: 420,
  titulo: 180,
  tituloDur: 560,
  datos: 460,
  datosDur: 420,
  columnas: 230,
  columnasPaso: 130,
  columnasDur: 420,
  rondaInicio: 560,
  rondaPaso: 210,
  rondaDur: 400,
  cartaPaso: 26,
  cartaPasoMax: 380,
  conectorRetraso: 250,
  conectorDur: 480,
  copaHalo: 500,
  copa: 1400,
  copaDur: 700,
  campeon: 2150,
  campeonDur: 460,
  confeti: 1650,
  pie: 2600,
  pieDur: 620
};

/* ------------------------------------------------------------------------------------------------
 * MATEMATICA Y TEXTO
 * ---------------------------------------------------------------------------------------------- */

function acotar(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Un 0..1 con salida suave al final (easeOutCubic): es la entrada que se siente bien en TV. */
function suave(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const r = 1 - x;
  return 1 - r * r * r;
}

/** Un 0..1 con arranque y freno (smoothstep): sirve para los barridos de luz. */
function liso(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

/** En que punto de una etapa esta la escena: 0 = no empezo, 1 = termino. */
function etapa(t: number, inicio: number, dur: number): number {
  if (dur <= 0) return t >= inicio ? 1 : 0;
  return acotar((t - inicio) / dur, 0, 1);
}

/** Ruido estable: el mismo numero devuelve siempre lo mismo, sin guardar estado. */
function ruido(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Un color estable por texto (para que los equipos sin escudo no sean todos iguales). */
function tinteDe(texto: string, salto: number): number {
  let suma = 0;
  for (let i = 0; i < texto.length; i += 1) suma = (suma * 31 + texto.charCodeAt(i) + salto) % 997;
  return suma;
}

/**
 * ESCRIBIR SIN QUE NADA SE CORTE. Mide el texto; si no entra, achica la letra hasta un minimo y, si
 * todavia no entra, corta y pone puntos suspensivos. Devuelve el texto, su ancho y el tamano usado,
 * asi el que dibuja sabe con que letra quedo.
 */
export function ajustarTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxAncho: number,
  tamMax: number,
  tamMin: number,
  peso: string
): { texto: string; ancho: number; tam: number } {
  const original = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!original) return { texto: "", ancho: 0, tam: tamMax };
  if (maxAncho <= 4) return { texto: "", ancho: 0, tam: tamMin };
  let tam = Math.max(tamMin, Math.round(tamMax));
  ctx.font = `${peso} ${tam}px ${FUENTE}`;
  let ancho = ctx.measureText(original).width;
  if (ancho <= maxAncho) return { texto: original, ancho, tam };
  while (tam > tamMin) {
    tam -= 1;
    ctx.font = `${peso} ${tam}px ${FUENTE}`;
    ancho = ctx.measureText(original).width;
    if (ancho <= maxAncho) return { texto: original, ancho, tam };
  }
  let corte = original;
  ctx.font = `${peso} ${tamMin}px ${FUENTE}`;
  while (corte.length > 1 && ctx.measureText(corte + "…").width > maxAncho) corte = corte.slice(0, -1);
  const salida = corte.length > 1 ? corte.trimEnd() + "…" : corte === original ? original : "";
  return { texto: salida, ancho: ctx.measureText(salida).width, tam: tamMin };
}

/** Escribe una linea midiendo: la letra que se usa es la que devolvio `ajustarTexto`. */
function escribir(
  ctx: CanvasRenderingContext2D,
  texto: string,
  x: number,
  y: number,
  color: string,
  align: CanvasTextAlign,
  tamMax: number,
  tamMin: number,
  peso: string,
  maxAncho?: number
): number {
  let tam = Math.round(tamMax);
  let salida = texto;
  if (maxAncho !== undefined) {
    const r = ajustarTexto(ctx, texto, maxAncho, tamMax, tamMin, peso);
    tam = r.tam;
    salida = r.texto;
  }
  ctx.font = `${peso} ${tam}px ${FUENTE}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  if (salida) ctx.fillText(salida, x, y);
  return tam;
}

/** Un lugar sin equipo todavia. Se dibuja como plaza, nunca como un equipo que no existe. */
function esPlazaPendiente(equipo: EquipoDeLlave): boolean {
  const n = (equipo.shortName ?? "").trim();
  return n.length === 0 || n.toUpperCase() === "POR DEFINIR";
}

/** El campeon, si el cuadro lo sabe: ilumina su renglon. No inventa nada si no hay campeon. */
function esCampeon(equipo: EquipoDeLlave, campeon?: string): boolean {
  if (!campeon) return false;
  const a = campeon.trim().toLowerCase();
  const b = (equipo.shortName ?? "").trim().toLowerCase();
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/** La categoria, SOLO si el nombre del torneo la trae (no se inventa ninguna). */
function categoriaDe(torneo: string): string {
  const m = torneo.match(/\b(sub\s*\d{1,2}|categor[ií]a\s*\w+|\d{1,2}\s*a[nñ]os)\b/i);
  return m ? m[0].toUpperCase().replace(/\s+/g, " ") : "";
}

/* ------------------------------------------------------------------------------------------------
 * FONDO DE ESTADIO
 * ---------------------------------------------------------------------------------------------- */

function dibujarFondo(ctx: CanvasRenderingContext2D, ancho: number, alto: number, t: number, e: number) {
  const a = suave(e);
  ctx.save();
  ctx.globalAlpha = a;

  // 1. El clima base: azul noche arriba, casi negro abajo.
  const fondo = ctx.createLinearGradient(0, 0, 0, alto);
  fondo.addColorStop(0, "#0b1727");
  fondo.addColorStop(0.45, "#071019");
  fondo.addColorStop(1, "#02060a");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, ancho, alto);

  // 2. El cesped: franjas anchas, apenas visibles. Es textura, no decoracion.
  const franjas = 18;
  const anchoFranja = ancho / franjas;
  for (let i = 0; i < franjas; i += 1) {
    if (i % 2 === 0) continue;
    ctx.fillStyle = i % 4 === 1 ? "rgba(120,200,140,.014)" : "rgba(120,170,220,.012)";
    ctx.fillRect(i * anchoFranja, 0, anchoFranja, alto);
  }

  // 3. Los haces de luz: dos, suaves, que se mecen muy lento con `tiempo`.
  const mece = Math.sin(t / 4200) * 0.012;
  for (let i = 0; i < 3; i += 1) {
    const centro = 0.2 + i * 0.3 + mece * (i + 1);
    const haz = ctx.createLinearGradient(centro * ancho, 0, (centro + 0.14) * ancho, alto);
    haz.addColorStop(0, i === 1 ? "rgba(127,227,255,.05)" : "rgba(255,214,110,.05)");
    haz.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = haz;
    ctx.beginPath();
    ctx.moveTo(centro * ancho - 30, -10);
    ctx.lineTo(centro * ancho + 120, -10);
    ctx.lineTo((centro + 0.2) * ancho + 120, alto + 10);
    ctx.lineTo((centro + 0.06) * ancho, alto + 10);
    ctx.closePath();
    ctx.fill();
  }

  // 4. El resplandor dorado: arriba al centro y sobre la copa, para que el ojo vaya al cierre.
  const brilloArriba = ctx.createRadialGradient(ancho * 0.5, -alto * 0.15, 30, ancho * 0.5, -alto * 0.15, alto * 0.95);
  brilloArriba.addColorStop(0, "rgba(238,193,92,.20)");
  brilloArriba.addColorStop(1, "rgba(238,193,92,0)");
  ctx.fillStyle = brilloArriba;
  ctx.fillRect(0, 0, ancho, alto);

  // 5. El polvo dorado: particulas chiquitas que flotan. Deterministicas y en movimiento con `tiempo`.
  for (let i = 0; i < 46; i += 1) {
    const base = ruido(i * 5.3 + 1.7);
    const vel = 6 + base * 22;
    const x = ruido(i * 9.1 + 2.3) * ancho + Math.sin(t / (900 + base * 900) + i) * 12;
    const y = (((ruido(i * 3.7 + 4.1) * alto) + (t * vel) / 1000) % (alto + 30)) - 15;
    const r = 0.6 + ruido(i * 7.7 + 6.1) * 1.6;
    ctx.globalAlpha = a * (0.10 + ruido(i * 11.3 + 8.9) * 0.22);
    ctx.fillStyle = i % 5 === 0 ? CIAN : ORO_CLARO;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = a;

  // 6. La vineta: cierra los bordes y hace que la placa se lea como pantalla, no como web.
  const vineta = ctx.createRadialGradient(ancho * 0.5, alto * 0.46, alto * 0.28, ancho * 0.5, alto * 0.5, ancho * 0.78);
  vineta.addColorStop(0, "rgba(0,0,0,0)");
  vineta.addColorStop(0.68, "rgba(0,0,0,.30)");
  vineta.addColorStop(1, "rgba(0,0,0,.72)");
  ctx.fillStyle = vineta;
  ctx.fillRect(0, 0, ancho, alto);

  ctx.restore();
}

/* ------------------------------------------------------------------------------------------------
 * ENCABEZADO DE TRANSMISION Y TITULO
 * ---------------------------------------------------------------------------------------------- */

function dibujarMarco(ctx: CanvasRenderingContext2D, ancho: number, alto: number, e: number) {
  const a = suave(e);
  ctx.save();
  ctx.globalAlpha = a * 0.55;
  ctx.strokeStyle = "rgba(238,193,92,.55)";
  ctx.lineWidth = 2;
  const l = 22;
  const m = 16;
  const esquinas: Array<[number, number, number, number]> = [
    [m, m, 1, 1],
    [ancho - m, m, -1, 1],
    [m, alto - m, 1, -1],
    [ancho - m, alto - m, -1, -1]
  ];
  esquinas.forEach(([x, y, sx, sy]) => {
    ctx.beginPath();
    ctx.moveTo(x, y + sy * l);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * l, y);
    ctx.stroke();
  });
  ctx.restore();
}

function dibujarCabecera(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  torneo: string,
  dibujarLogo: OpcionesDeLlaves["dibujarLogo"],
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(0, (1 - a) * -16);

  // La banda oscura para que el texto se lea sobre cualquier fondo.
  const banda = ctx.createLinearGradient(0, 0, 0, 58);
  banda.addColorStop(0, "rgba(3,8,13,.86)");
  banda.addColorStop(1, "rgba(3,8,13,0)");
  ctx.fillStyle = banda;
  ctx.fillRect(0, 0, ancho, 58);

  // La barra dorada del canto.
  const barra = ctx.createLinearGradient(0, 0, ancho, 0);
  barra.addColorStop(0, "rgba(238,193,92,0)");
  barra.addColorStop(0.5, "rgba(255,210,74,.95)");
  barra.addColorStop(1, "rgba(238,193,92,0)");
  ctx.fillStyle = barra;
  ctx.fillRect(0, 0, ancho, 3);

  // La marca: logo de la app + FULBITO LATAM.
  if (dibujarLogo) {
    dibujarLogo(ctx, 54, 30, 30);
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.arc(54, 30, 16, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,210,74,.18)";
    ctx.fill();
    ctx.strokeStyle = ORO;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `900 21px ${FUENTE}`;
  const anchoFulbito = ctx.measureText("FULBITO ").width;
  ctx.fillStyle = TINTA;
  ctx.fillText("FULBITO", 78, 27);
  ctx.fillStyle = ORO;
  ctx.fillText("LATAM", 78 + anchoFulbito, 27);
  escribir(ctx, "EL SORTEO OFICIAL EN VIVO", 78, 44, TINTA_SUAVE, "left", 11, 8, "800", 260);

  // El torneo, a la derecha, y el sello del tipo de placa.
  const cat = categoriaDe(torneo);
  escribir(ctx, torneo, ancho - 50, 27, TINTA, "right", 19, 11, "900", ancho * 0.44);
  const sello = cat ? `CUADRO OFICIAL  ·  ${cat}` : "CUADRO OFICIAL";
  ctx.textBaseline = "middle";
  const tamSello = 10.5;
  ctx.font = `900 ${tamSello}px ${FUENTE}`;
  const anchoSello = ctx.measureText(sello).width;
  const cajaW = anchoSello + 22;
  const cajaX = ancho - 50 - cajaW;
  ctx.beginPath();
  ctx.roundRect(cajaX, 34, cajaW, 17, 8);
  ctx.fillStyle = "rgba(255,210,74,.14)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,210,74,.45)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = ORO;
  ctx.textAlign = "center";
  ctx.fillText(sello, cajaX + cajaW / 2, 43.5);
  ctx.textBaseline = "alphabetic";

  ctx.restore();
}

function dibujarTitulo(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  tamTitulo: number,
  kickerY: number,
  tituloY: number,
  ruleY: number,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(0, (1 - a) * 14);

  const titulo = "EL CUADRO ESTÁ LISTO";
  ctx.font = `900 ${tamTitulo}px ${FUENTE}`;
  const anchoTitulo = ctx.measureText(titulo).width;

  // El kicker.
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  ctx.font = `900 13px ${FUENTE}`;
  const anchoKicker = ctx.measureText("SORTEO REALIZADO").width;
  const sep = 14;
  const x0 = ancho / 2 - anchoKicker / 2 - sep - 30;
  ctx.fillStyle = "rgba(238,193,92,.75)";
  ctx.fillRect(x0, kickerY - 5, 30, 1.5);
  ctx.fillRect(ancho / 2 + anchoKicker / 2 + sep, kickerY - 5, 30, 1.5);
  ctx.fillStyle = ORO_MEDIO;
  ctx.fillText("SORTEO REALIZADO", ancho / 2, kickerY);

  // El titulo: blanco con un degradado frio abajo, para darle peso de placa.
  const relleno = ctx.createLinearGradient(0, tituloY - tamTitulo, 0, tituloY + 6);
  relleno.addColorStop(0, "#ffffff");
  relleno.addColorStop(0.62, "#eaf2f7");
  relleno.addColorStop(1, "#b9cad6");
  ctx.fillStyle = relleno;
  ctx.font = `900 ${tamTitulo}px ${FUENTE}`;
  ctx.fillText(titulo, ancho / 2, tituloY);

  // La regla con un rombo dorado al medio.
  const grad = ctx.createLinearGradient(ancho / 2 - anchoTitulo * 0.75, 0, ancho / 2 + anchoTitulo * 0.75, 0);
  grad.addColorStop(0, "rgba(238,193,92,0)");
  grad.addColorStop(0.5, "rgba(255,210,74,.85)");
  grad.addColorStop(1, "rgba(238,193,92,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(ancho / 2 - anchoTitulo * 0.75, ruleY, anchoTitulo * 1.5, 2);
  ctx.beginPath();
  ctx.moveTo(ancho / 2, ruleY - 3);
  ctx.lineTo(ancho / 2 + 5, ruleY + 1);
  ctx.lineTo(ancho / 2, ruleY + 5);
  ctx.lineTo(ancho / 2 - 5, ruleY + 1);
  ctx.closePath();
  ctx.fillStyle = ORO;
  ctx.fill();

  ctx.restore();
}
/* ------------------------------------------------------------------------------------------------
 * LA TIRA DE DATOS: SOLO CUENTAS QUE SALEN DEL CUADRO
 * ---------------------------------------------------------------------------------------------- */

function dibujarDatos(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  equipos: number,
  rondas: number,
  partidos: number,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  const datos: Array<[string, string]> = [
    [String(equipos), equipos === 1 ? "EQUIPO" : "EQUIPOS"],
    [String(rondas), rondas === 1 ? "RONDA" : "RONDAS"],
    [String(partidos), partidos === 1 ? "PARTIDO" : "PARTIDOS"]
  ];
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textBaseline = "middle";
  const separacion = 46;
  const piezas: Array<{ n: string; t: string; wn: number; wt: number }> = [];
  datos.forEach(([n, t2]) => {
    ctx.font = `900 17px ${FUENTE}`;
    const wn = ctx.measureText(n).width;
    ctx.font = `800 10px ${FUENTE}`;
    const wt = ctx.measureText(t2).width;
    piezas.push({ n, t: t2, wn, wt });
  });
  const total =
    piezas.reduce((s, p) => s + p.wn + 7 + p.wt, 0) + separacion * (piezas.length - 1);
  let x = cx - total / 2;
  piezas.forEach((p, i) => {
    ctx.textAlign = "left";
    ctx.font = `900 17px ${FUENTE}`;
    ctx.fillStyle = ORO;
    ctx.fillText(p.n, x, y);
    ctx.font = `800 10px ${FUENTE}`;
    ctx.fillStyle = TINTA_TENUE;
    ctx.fillText(p.t, x + p.wn + 7, y + 1);
    x += p.wn + 7 + p.wt;
    if (i < piezas.length - 1) {
      ctx.fillStyle = "rgba(238,193,92,.4)";
      ctx.beginPath();
      ctx.arc(x + separacion / 2, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
      x += separacion;
    }
  });
  ctx.restore();
}

/* ------------------------------------------------------------------------------------------------
 * GEOMETRIA DEL ARBOL
 * ---------------------------------------------------------------------------------------------- */

type CajaDeLlave = { x: number; y: number; ancho: number; alto: number };

type Geometria = {
  cajas: CajaDeLlave[];
  indiceDe: number[];
  anchoCarta: number;
  hueco: number;
  xColumna: number;
  yArbol: number;
  altoArbol: number;
  copaX: number;
  copaY: number;
  copaAlto: number;
  final: CajaDeLlave;
};

/**
 * REPARTE EL ARBOL EN TODO EL ANCHO. Una columna por ronda, el ancho de la tarjeta se adapta y el hueco
 * entre columnas crece hasta un tope. La columna de la copa queda reservada a la derecha, asi el arbol NO
 * deja un vacio muerto: o hay tarjetas, o esta la copa.
 */
function ubicar(
  rondas: CuadroDeLlaves["rondas"],
  zona: { x: number; y: number; ancho: number; alto: number },
  reservaCopa: number,
  altoCopa: number
): Geometria {
  const columnas = Math.max(1, rondas.length);
  const primera = Math.max(1, rondas[0].partidos.length);
  const izquierda = zona.x;
  const derecha = zona.x + zona.ancho - reservaCopa;
  const anchoArbol = Math.max(120, derecha - izquierda);

  let hueco = acotar(anchoArbol * 0.055, 24, 64);
  let anchoCarta = (anchoArbol - hueco * (columnas - 1)) / columnas;
  const ANCHO_MAX = 380;
  const ANCHO_MIN = 122;
  if (columnas === 1) {
    anchoCarta = Math.min(anchoCarta, ANCHO_MAX);
  } else if (anchoCarta > ANCHO_MAX) {
    anchoCarta = ANCHO_MAX;
    hueco = (anchoArbol - columnas * anchoCarta) / (columnas - 1);
  } else if (anchoCarta < ANCHO_MIN) {
    anchoCarta = ANCHO_MIN;
    hueco = Math.max(20, (anchoArbol - columnas * anchoCarta) / (columnas - 1));
  }

  const xColumna = columnas === 1 ? izquierda + (anchoArbol - anchoCarta) / 2 : izquierda;
  const paso = zona.alto / primera;
  const altoFila = Math.min(paso * 0.82, 96);

  const cajas: CajaDeLlave[] = [];
  const indiceDe: number[] = [0];
  rondas.forEach((ronda) => indiceDe.push(indiceDe[indiceDe.length - 1] + ronda.partidos.length));

  rondas.forEach((ronda, r) => {
    const x = xColumna + r * (anchoCarta + hueco);
    ronda.partidos.forEach((_, j) => {
      let y: number;
      if (r === 0) {
        y = zona.y + paso * j + (paso - altoFila) / 2;
      } else {
        const a = cajas[indiceDe[r - 1] + j * 2];
        const b = cajas[indiceDe[r - 1] + j * 2 + 1];
        y = (a.y + b.y + b.alto) / 2 - altoFila / 2;
      }
      cajas.push({ x, y, ancho: anchoCarta, alto: altoFila });
    });
  });

  const final = cajas[cajas.length - 1];
  const zonaCopa0 = final.x + final.ancho;
  const zonaCopa1 = zona.x + zona.ancho;
  const copaX = (zonaCopa0 + zonaCopa1) / 2;
  const copaY = final.y + final.alto / 2;
  const altoMax = Math.min((zona.alto - 40) * 0.92, 460);
  return {
    cajas,
    indiceDe,
    anchoCarta,
    hueco,
    xColumna,
    yArbol: zona.y,
    altoArbol: zona.alto,
    copaX,
    copaY,
    copaAlto: Math.max(96, Math.min(altoCopa, altoMax)),
    final
  };
}

/* ------------------------------------------------------------------------------------------------
 * CONECTORES: COD OS REDONDEADOS Y TRAZADO PROGRESIVO
 * ---------------------------------------------------------------------------------------------- */

/** Arma el camino con codos redondeados de una polilinea. */
function caminoConCodos(puntos: Array<[number, number]>, radio: number): Path2D {
  const p = new Path2D();
  p.moveTo(puntos[0][0], puntos[0][1]);
  for (let i = 1; i < puntos.length - 1; i += 1) {
    p.arcTo(puntos[i][0], puntos[i][1], puntos[i + 1][0], puntos[i + 1][1], radio);
  }
  const ultimo = puntos[puntos.length - 1];
  p.lineTo(ultimo[0], ultimo[1]);
  return p;
}

function largoDe(puntos: Array<[number, number]>): number {
  let l = 0;
  for (let i = 1; i < puntos.length; i += 1) {
    l += Math.hypot(puntos[i][0] - puntos[i - 1][0], puntos[i][1] - puntos[i - 1][1]);
  }
  return l;
}

/** Taza una polilinea hasta `progreso` (0..1): es el efecto de "linea que se dibuja". */
function trazar(
  ctx: CanvasRenderingContext2D,
  puntos: Array<[number, number]>,
  radio: number,
  progreso: number,
  color: string,
  grosor: number,
  brillo: number
) {
  if (progreso <= 0.002) return;
  const p = caminoConCodos(puntos, radio);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = grosor;
  ctx.strokeStyle = color;
  if (brillo > 0) {
    ctx.shadowColor = "rgba(255,210,74,.55)";
    ctx.shadowBlur = brillo;
  }
  if (progreso < 1) {
    const l = largoDe(puntos);
    ctx.setLineDash([Math.max(0.5, l * progreso), l + 40]);
    ctx.lineDashOffset = 0;
  }
  ctx.stroke(p);
  ctx.restore();
}

/** Un nodo dorado: marca donde el arbol se junta. Refuerza el "espinazo" de cada ronda. */
function nodo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, e: number) {
  if (e <= 0) return;
  ctx.save();
  ctx.globalAlpha = suave(e);
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = ORO;
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------------------------------------
 * LA TARJETA DE PARTIDO
 * ---------------------------------------------------------------------------------------------- */

function fondoDeGanador(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ancho: number,
  alto: number,
  color: string
) {
  ctx.beginPath();
  ctx.roundRect(x, y, ancho, alto, 4);
  ctx.fillStyle = color;
  ctx.fill();
}

function dibujarTarjeta(
  ctx: CanvasRenderingContext2D,
  caja: CajaDeLlave,
  partido: { local: EquipoDeLlave; visitante: EquipoDeLlave },
  numero: number,
  esFinal: boolean,
  campeon: string | undefined,
  entrada: number,
  dibujarEscudo: DibujarEscudo
) {
  const e = suave(entrada);
  if (e <= 0) return;
  const c = caja;
  ctx.save();
  ctx.globalAlpha = e;
  // La entrada: la tarjeta sube y crece apenas. Es lo que hace que "entre por etapas".
  ctx.translate(c.x + c.ancho / 2, c.y + c.alto / 2 + (1 - e) * 16);
  const esc = 0.95 + 0.05 * e;
  ctx.scale(esc, esc);
  ctx.translate(-(c.x + c.ancho / 2), -(c.y + c.alto / 2));

  const radio = acotar(Math.round(c.alto * 0.24), 5, 12);

  // El panel.
  ctx.save();
  ctx.shadowColor = esFinal ? "rgba(255,210,74,.45)" : "rgba(0,0,0,.55)";
  ctx.shadowBlur = esFinal ? 18 : 7;
  ctx.shadowOffsetY = esFinal ? 0 : 3;
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, c.ancho, c.alto, radio);
  const panel = ctx.createLinearGradient(c.x, c.y, c.x, c.y + c.alto);
  if (esFinal) {
    panel.addColorStop(0, "#1b2f45");
    panel.addColorStop(1, "#0c1a29");
  } else {
    panel.addColorStop(0, "#14263a");
    panel.addColorStop(1, "#0a1622");
  }
  ctx.fillStyle = panel;
  ctx.fill();
  ctx.restore();

  // El borde y, si es la final, un aro dorado extra.
  ctx.beginPath();
  ctx.roundRect(c.x + 0.75, c.y + 0.75, c.ancho - 1.5, c.alto - 1.5, radio);
  ctx.lineWidth = esFinal ? 2 : 1.2;
  ctx.strokeStyle = esFinal ? "rgba(255,210,74,.95)" : "rgba(238,193,92,.34)";
  ctx.stroke();
  if (esFinal) {
    ctx.beginPath();
    ctx.roundRect(c.x - 3, c.y - 3, c.ancho + 6, c.alto + 6, radio + 3);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255,210,74,.35)";
    ctx.stroke();
  }

  // La franja del numero de partido: siempre a la izquierda, asi nunca pisa el nombre.
  const wNum = acotar(Math.round(c.ancho * 0.11), 16, 30);
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, wNum, c.alto, [radio, 0, 0, radio]);
  const franja = ctx.createLinearGradient(c.x, c.y, c.x + wNum, c.y + c.alto);
  if (esFinal) {
    franja.addColorStop(0, ORO_CLARO);
    franja.addColorStop(1, "#d9a72c");
  } else {
    franja.addColorStop(0, "rgba(255,210,74,.22)");
    franja.addColorStop(1, "rgba(255,210,74,.05)");
  }
  ctx.fillStyle = franja;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(c.x + wNum, c.y + 2);
  ctx.lineTo(c.x + wNum, c.y + c.alto - 2);
  ctx.strokeStyle = esFinal ? "rgba(0,0,0,.28)" : "rgba(255,210,74,.20)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${acotar(Math.round(c.alto * 0.36), 8, 15)}px ${FUENTE}`;
  ctx.fillStyle = esFinal ? "#0a1524" : "rgba(255,210,74,.92)";
  ctx.fillText(String(numero), c.x + wNum / 2, c.y + c.alto / 2 + 0.5);

  // Los dos renglones: local arriba, visitante abajo.
  const altoFila = c.alto / 2;
  const pad = acotar(Math.round(c.ancho * 0.045), 6, 14);
  const x0 = c.x + wNum;
  const x1 = c.x + c.ancho - pad;
  const equipoEsc = acotar(Math.round(altoFila * 0.6), 11, 40);
  const slot = acotar(Math.round(c.ancho * 0.055), 8, 16);
  const filas: EquipoDeLlave[] = [partido.local, partido.visitante];

  filas.forEach((equipo, i) => {
    const cy = c.y + i * altoFila + altoFila / 2;
    if (i === 1) {
      ctx.fillStyle = "rgba(232,242,247,.10)";
      ctx.fillRect(x0 + 4, c.y + altoFila, c.ancho - wNum - 8, 1);
    }
    const pendiente = esPlazaPendiente(equipo);
    const ganador = !pendiente && esCampeon(equipo, campeon);

    if (pendiente) {
      // Un lugar sin equipo: una ranura punteada con la plaza. NUNCA se inventa un clasificado.
      const xL = x0 + pad * 0.7;
      const xR = x1 + pad * 0.5;
      const anchoRanura = xR - xL;
      const anchoTxt = anchoRanura - 26;
      const r = ajustarTexto(ctx, equipo.plaza || "A DEFINIR", anchoTxt, acotar(altoFila * 0.44, 8, 14), 8, "800");
      const rx = xL + 2;
      // La ranura ocupa una parte del renglon: en una tarjeta ancha no queda un hueco vacio al lado.
      const rw = Math.min(anchoRanura - 4, Math.max(r.ancho + 24, anchoRanura * 0.55));
      const rh = acotar(altoFila * 0.66, 9, 34);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(rx, cy - rh / 2, rw, rh, Math.min(5, rh * 0.3));
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(150,178,198,.34)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      const rc = Math.min(rh * 0.6, 13);
      ctx.beginPath();
      ctx.arc(rx + rc / 2 + 4, cy, rc / 2, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(150,178,198,.4)";
      ctx.stroke();
      ctx.font = `800 ${r.tam}px ${FUENTE}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(186,202,214,.92)";
      ctx.fillText(r.texto, rx + rc + 8, cy + 0.5);
      ctx.restore();
      return;
    }

    if (ganador) {
      fondoDeGanador(ctx, x0 + 2, cy - altoFila / 2 + 1, c.ancho - wNum - 4, altoFila - 2, "rgba(255,210,74,.15)");
    }

    let xc = x0 + pad * 0.7;
    const plazaTxt = (equipo.plaza ?? "").trim();
    if (plazaTxt && plazaTxt.length <= 8) {
      const tamP = acotar(Math.round(altoFila * 0.44), 8, 13);
      ctx.font = `900 ${tamP}px ${FUENTE}`;
      const txt = plazaTxt.toUpperCase();
      const tw = ctx.measureText(txt).width;
      const chipW = tw + 9;
      const chipH = acotar(altoFila * 0.62, 10, 18);
      ctx.beginPath();
      ctx.roundRect(xc, cy - chipH / 2, chipW, chipH, Math.min(4, chipH * 0.3));
      ctx.fillStyle = "rgba(255,210,74,.92)";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#0a1524";
      ctx.fillText(txt, xc + chipW / 2, cy + 0.5);
      xc += chipW + 5;
    }

    dibujarEscudo(ctx, equipo.badgeUrl, equipo.shortName, xc + equipoEsc / 2, cy, equipoEsc);
    xc += equipoEsc + 5;

    const maxNombre = x1 - slot - 3 - xc;
    if (maxNombre > 8) {
      const r = ajustarTexto(ctx, equipo.shortName, maxNombre, acotar(Math.round(altoFila * 0.56), 9, 22), 8, "800");
      ctx.font = `800 ${r.tam}px ${FUENTE}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = ganador ? "#ffe08a" : TINTA;
      ctx.fillText(r.texto, xc, cy + 0.5);
    }

    // El lugar del ganador: vacio y tenue; se ilumina lleno si el cuadro sabe quien pasa.
    const sx = x1 - slot / 2;
    ctx.beginPath();
    if (ganador) {
      ctx.arc(sx, cy, slot * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = ORO;
      ctx.fill();
    } else {
      ctx.arc(sx, cy, slot * 0.3, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(238,193,92,.38)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });

  ctx.restore();
}
/* ------------------------------------------------------------------------------------------------
 * LA COPA: PIEZA CENTRAL, VECTORIAL PROPIA
 * ---------------------------------------------------------------------------------------------- */

/**
 * LA COPA NO ES UNA IMAGEN: son curvas. Pesa cero, escala sin pixelarse e se puede iluminar por partes.
 * Trae podio, cuerpo de oro, reflejo especular, barrido de luz, piso con brillo y la placa de campeon.
 */
function dibujarCopa(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  H: number,
  t: number,
  eHalo: number,
  e: number,
  campeon: string | undefined,
  ePlaca: number
) {
  const ah = suave(eHalo);
  const a = suave(e);
  if (ah <= 0 && a <= 0) return;

  // 1. El halo: es lo que hace que la copa "se encienda" en la pantalla. Late muy lento.
  if (ah > 0) {
    const pulso = 0.9 + 0.1 * Math.sin(t / 680);
    const halo = ctx.createRadialGradient(cx, cy - H * 0.06, 4, cx, cy - H * 0.06, H * 1.2 * pulso);
    halo.addColorStop(0, `rgba(255,214,110,${(0.42 * ah).toFixed(3)})`);
    halo.addColorStop(0.45, `rgba(255,190,70,${(0.14 * ah).toFixed(3)})`);
    halo.addColorStop(1, "rgba(255,190,70,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(cx - H * 1.3, cy - H * 1.3, H * 2.6, H * 2.6);
  }
  if (a <= 0) return;

  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(cx, cy);
  const esc = 0.88 + 0.12 * a;
  ctx.scale(esc, esc);
  ctx.translate(-cx, -cy);

  const bocaY = cy - H * 0.5;
  const anchoBoca = H * 0.66;
  const cinturaY = cy + H * 0.02;
  const anchoCintura = H * 0.2;
  const talloY = cinturaY + H * 0.2;
  const baseY = talloY + H * 0.07;
  const piso = baseY + H * 0.12;

  // 2. La columna de luz detras: separa la copa del fondo.
  const columna = ctx.createLinearGradient(cx, cy - H * 1.05, cx, piso);
  columna.addColorStop(0, "rgba(255,228,150,0)");
  columna.addColorStop(0.5, "rgba(255,228,150,.10)");
  columna.addColorStop(1, "rgba(255,228,150,0)");
  ctx.fillStyle = columna;
  ctx.beginPath();
  ctx.moveTo(cx - H * 0.16, cy - H * 1.05);
  ctx.lineTo(cx + H * 0.16, cy - H * 1.05);
  ctx.lineTo(cx + H * 0.05, piso);
  ctx.lineTo(cx - H * 0.05, piso);
  ctx.closePath();
  ctx.fill();

  // 3. El podio: tres escalones. Es piso, no resultados: no nombra a nadie.
  const paso = H * 0.085;
  for (let i = 2; i >= 0; i -= 1) {
    const w = H * (0.44 - i * 0.1);
    const y = piso + (2 - i) * paso * 0.55;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - paso, w, paso * 1.1, 3);
    const gg = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    gg.addColorStop(0, "rgba(26,42,58,.92)");
    gg.addColorStop(0.5, "rgba(56,82,104,.92)");
    gg.addColorStop(1, "rgba(26,42,58,.92)");
    ctx.fillStyle = gg;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,210,74,.22)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 4. El cuerpo. Un solo camino con todas las piezas, para poder rellenarlo, recortarlo y barrerlo.
  const copa = new Path2D();
  copa.moveTo(cx - anchoBoca / 2, bocaY);
  copa.bezierCurveTo(cx - anchoBoca * 0.56, bocaY + H * 0.22, cx - anchoCintura * 1.5, cy - H * 0.1, cx - anchoCintura / 2, cinturaY);
  copa.lineTo(cx + anchoCintura / 2, cinturaY);
  copa.bezierCurveTo(cx + anchoCintura * 1.5, cy - H * 0.1, cx + anchoBoca * 0.56, bocaY + H * 0.22, cx + anchoBoca / 2, bocaY);
  copa.closePath();
  copa.moveTo(cx - anchoCintura * 0.34, cinturaY);
  copa.lineTo(cx + anchoCintura * 0.34, cinturaY);
  copa.lineTo(cx + anchoCintura * 0.34, talloY);
  copa.lineTo(cx - anchoCintura * 0.34, talloY);
  copa.closePath();
  copa.moveTo(cx - anchoBoca * 0.3, talloY);
  copa.lineTo(cx + anchoBoca * 0.3, talloY);
  copa.lineTo(cx + anchoBoca * 0.24, talloY + H * 0.07);
  copa.lineTo(cx - anchoBoca * 0.24, talloY + H * 0.07);
  copa.closePath();
  copa.moveTo(cx - anchoBoca * 0.46, baseY);
  copa.lineTo(cx + anchoBoca * 0.46, baseY);
  copa.lineTo(cx + anchoBoca * 0.4, baseY + H * 0.1);
  copa.lineTo(cx - anchoBoca * 0.4, baseY + H * 0.1);
  copa.closePath();

  const oro = ctx.createLinearGradient(cx - anchoBoca * 0.55, bocaY, cx + anchoBoca * 0.55, baseY + H * 0.1);
  oro.addColorStop(0, "#fff3c8");
  oro.addColorStop(0.2, "#ffd24a");
  oro.addColorStop(0.48, "#d9a423");
  oro.addColorStop(0.6, "#a97a17");
  oro.addColorStop(0.8, "#ffe08a");
  oro.addColorStop(1, ORO_OSCURO);

  // 5. Las asas: dos arcos gruesos, del mismo oro.
  ctx.save();
  ctx.lineWidth = H * 0.05;
  ctx.strokeStyle = oro;
  ctx.lineCap = "round";
  for (const lado of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + lado * anchoBoca * 0.42, bocaY + H * 0.12);
    ctx.bezierCurveTo(
      cx + lado * (anchoBoca * 0.62 + H * 0.16),
      bocaY + H * 0.1,
      cx + lado * (anchoBoca * 0.5 + H * 0.2),
      bocaY + H * 0.4,
      cx + lado * anchoCintura * 0.55,
      cinturaY
    );
    ctx.stroke();
  }
  ctx.restore();

  // 6. El cuerpo con su sombra, para que despegue del halo.
  ctx.save();
  ctx.shadowColor = "rgba(255,210,74,.35)";
  ctx.shadowBlur = H * 0.12;
  ctx.fillStyle = oro;
  ctx.fill(copa);
  ctx.restore();

  // 7. El reflejo especular: una franja clara a la izquierda del cuerpo.
  ctx.save();
  ctx.clip(copa);
  const especular = ctx.createLinearGradient(cx - H * 0.3, cy - H * 0.5, cx - H * 0.02, cy + H * 0.1);
  especular.addColorStop(0, "rgba(255,255,255,.55)");
  especular.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = especular;
  ctx.beginPath();
  ctx.ellipse(cx - H * 0.17, cy - H * 0.16, H * 0.085, H * 0.26, -0.16, 0, Math.PI * 2);
  ctx.fill();

  // 8. El barrido de luz: recorre la copa de lado a lado. Es lo que la mantiene "viva".
  const barrido = ((t / 2600) % 1.45) - 0.22;
  const xb = cx - H * 0.62 + barrido * H * 1.24;
  const barridoGrad = ctx.createLinearGradient(xb - H * 0.12, 0, xb + H * 0.12, 0);
  barridoGrad.addColorStop(0, "rgba(255,255,255,0)");
  barridoGrad.addColorStop(0.5, "rgba(255,255,255,.5)");
  barridoGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = barridoGrad;
  ctx.fill(copa);
  ctx.globalCompositeOperation = "source-over";
  ctx.restore();

  // 9. La boca: hueca, con su borde brillante. Sin esto la copa parece una moneda.
  ctx.beginPath();
  ctx.ellipse(cx, bocaY, anchoBoca / 2, H * 0.05, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(92,62,12,.9)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,244,214,.92)";
  ctx.lineWidth = H * 0.012;
  ctx.stroke();

  // 10. El brillo en el piso.
  ctx.beginPath();
  ctx.ellipse(cx, piso + H * 0.02, H * 0.52, H * 0.075, 0, 0, Math.PI * 2);
  const pisoGrad = ctx.createRadialGradient(cx, piso + H * 0.02, 2, cx, piso + H * 0.02, H * 0.52);
  pisoGrad.addColorStop(0, "rgba(255,210,74,.26)");
  pisoGrad.addColorStop(1, "rgba(255,210,74,0)");
  ctx.fillStyle = pisoGrad;
  ctx.fill();

  ctx.restore();

  // 11. La placa de campeon.
  const ep = suave(ePlaca);
  if (ep > 0) {
    const py = cy + H * 0.5 + 30;
    const titulo = "CAMPEÓN";
    const sub = (campeon ?? "").trim() || "A DEFINIR EN LA CANCHA";
    ctx.save();
    ctx.globalAlpha = ep;
    ctx.translate(0, (1 - ep) * 10);
    ctx.font = `900 15px ${FUENTE}`;
    const wT = ctx.measureText(titulo).width;
    ctx.font = `800 11px ${FUENTE}`;
    const wS = ctx.measureText(sub).width;
    const w = Math.max(wT, wS) + 40;
    const h = 46;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, py - h / 2, w, h, 9);
    ctx.fillStyle = "rgba(8,16,26,.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,210,74,.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.font = `900 15px ${FUENTE}`;
    ctx.fillStyle = ORO;
    ctx.fillText(titulo, cx, py - 3);
    ctx.font = `800 11px ${FUENTE}`;
    ctx.fillStyle = TINTA_SUAVE;
    ctx.fillText(sub, cx, py + 14);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------------------------------------
 * EL CONFETI
 * ---------------------------------------------------------------------------------------------- */

function dibujarConfeti(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  t: number,
  desdeX: number,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  ctx.save();
  for (let i = 0; i < 74; i += 1) {
    const s = ruido(i * 3.1 + 1.1);
    const x = desdeX + (ancho - desdeX) * ruido(i * 11.7 + 3.3);
    const vel = 46 + ruido(i * 5.9 + 9.1) * 96;
    const fase = (((t * vel) / 1000) + ruido(i * 7.3 + 2.7)) % 1;
    const y = -24 + fase * (alto + 48);
    const lado = 3 + Math.floor(ruido(i * 13.1 + 5.5) * 4);
    ctx.globalAlpha = a * (0.3 + 0.55 * Math.sin(Math.PI * fase));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(fase * 6.28 + s * 6.28);
    ctx.fillStyle = i % 3 === 0 ? "rgba(127,227,255,.95)" : i % 3 === 1 ? ORO : "rgba(255,255,255,.9)";
    ctx.fillRect(-lado / 2, -lado / 2, lado, lado * 1.7);
    ctx.restore();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------------------------------------
 * EL PIE: LA DESPEDIDA Y EL LOCKUP DE MARCA
 * ---------------------------------------------------------------------------------------------- */

function dibujarPie(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  canal: CanalDeFulbito,
  partidos: number,
  dibujarLogo: OpcionesDeLlaves["dibujarLogo"],
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  const pieY = alto - 100;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(0, (1 - a) * 16);

  const grad = ctx.createLinearGradient(ancho / 2 - 460, 0, ancho / 2 + 460, 0);
  grad.addColorStop(0, "rgba(238,193,92,0)");
  grad.addColorStop(0.5, "rgba(255,210,74,.9)");
  grad.addColorStop(1, "rgba(238,193,92,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(ancho / 2 - 460, pieY, 920, 2);

  escribir(ctx, "¡QUE EMPIECE EL TORNEO!", ancho / 2, pieY + 40, ORO, "center", 36, 20, "900", ancho - 120);

  const leyenda = "Todo el torneo, en vivo por";
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 17px ${FUENTE}`;
  const wLeyenda = ctx.measureText(leyenda).width;
  const altoLogo = 24;
  const wKick = Math.round(altoLogo * 2.8);
  const wYt = Math.round(altoLogo * 3.8);
  const total = wLeyenda + 16 + wKick + 18 + wYt;
  const yB = pieY + 70;
  let x = (ancho - total) / 2;
  escribir(ctx, leyenda, x, yB, "rgba(232,242,247,.9)", "left", 17, 11, "700");
  x += wLeyenda + 16;
  dibujarLogoDeCanal(ctx, canal, x, yB - 6 - altoLogo / 2, altoLogo);
  x += wKick + 18;
  dibujarLogoDeCanal(ctx, canal === "kick" ? "youtube" : "kick", x, yB - 6 - altoLogo / 2, altoLogo);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // El lockup del cierre: logo + FULBITO LATAM + a donde ir.
  const yC = pieY + 92;
  ctx.font = `900 15px ${FUENTE}`;
  const wFul = ctx.measureText("FULBITO ").width;
  const wLat = ctx.measureText("LATAM").width;
  const cola = `  ·  fulbitoarena.com.ar  ·  ${partidos} ${partidos === 1 ? "llave" : "llaves"}`;
  ctx.font = `800 13px ${FUENTE}`;
  const wCola = ctx.measureText(cola).width;
  const altoLogo2 = 17;
  const wLogo2 = 20;
  const total2 = wLogo2 + 8 + wFul + wLat + wCola;
  let x2 = (ancho - total2) / 2;
  if (dibujarLogo) {
    dibujarLogo(ctx, x2 + wLogo2 / 2, yC - 5, altoLogo2);
  } else {
    ctx.beginPath();
    ctx.arc(x2 + wLogo2 / 2, yC - 5, 8, 0, Math.PI * 2);
    ctx.strokeStyle = ORO;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  x2 += wLogo2 + 8;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `900 15px ${FUENTE}`;
  ctx.fillStyle = TINTA;
  ctx.fillText("FULBITO", x2, yC);
  ctx.fillStyle = ORO;
  ctx.fillText("LATAM", x2 + wFul, yC);
  ctx.font = `800 13px ${FUENTE}`;
  ctx.fillStyle = TINTA_TENUE;
  ctx.fillText(cola, x2 + wFul + wLat, yC);

  ctx.restore();
}

/* ------------------------------------------------------------------------------------------------
 * LA PLACA
 * ---------------------------------------------------------------------------------------------- */

export function dibujarPlacaDeLlaves(
  lienzo: CanvasRenderingContext2D,
  { ancho, alto, canal, cuadro, dibujarEscudo, dibujarLogo, torneo, tiempo = 0 }: OpcionesDeLlaves
): void {
  const t = tiempo;
  const rondas = cuadro.rondas ?? [];
  const R = rondas.length;

  dibujarFondo(lienzo, ancho, alto, t, etapa(t, TL.fondo, TL.fondoDur));
  dibujarMarco(lienzo, ancho, alto, etapa(t, TL.fondo, TL.fondoDur));
  dibujarCabecera(lienzo, ancho, torneo, dibujarLogo, etapa(t, TL.cabecera, TL.cabeceraDur));

  if (R === 0) {
    dibujarPie(lienzo, ancho, alto, canal, 0, dibujarLogo, etapa(t, TL.pie, TL.pieDur));
    lienzo.textAlign = "left";
    lienzo.textBaseline = "alphabetic";
    return;
  }

  const padX = 30;
  const cabeceraH = 54;
  const pieH = 100;
  const tamTitulo = R >= 5 ? 30 : R >= 4 ? 34 : 40;
  const kickerY = cabeceraH + 18;
  const tituloY = cabeceraH + 20 + tamTitulo + 6;
  const ruleY = tituloY + 9;
  const datosY = ruleY + 18;
  const yArbolTop = datosY + 32;
  const yArbolBot = alto - pieH;

  const equipos = rondas[0].partidos.length * 2;
  const partidos = totalDeLlaves(rondas);

  dibujarTitulo(lienzo, ancho, tamTitulo, kickerY, tituloY, ruleY, etapa(t, TL.titulo, TL.tituloDur));
  dibujarDatos(lienzo, ancho / 2, datosY, equipos, R, partidos, etapa(t, TL.datos, TL.datosDur));

  // La copa se lleva lo suyo: cuanto mas chico el cuadro, mas grande la copa (y mas ancho el arbol porque
  // la columna reservada se calcula DESDE el tamano de la copa, no al reves).
  const altoCopa = R >= 5 ? 176 : R >= 4 ? 226 : 292;
  const reservaCopa = Math.round(altoCopa * 0.72) + 44;
  const geo = ubicar(
    rondas,
    { x: padX, y: yArbolTop, ancho: ancho - padX * 2, alto: yArbolBot - yArbolTop },
    reservaCopa,
    altoCopa
  );

  // 1. Las columnas: banda tenue, encabezado con el nombre de la ronda y el contador de partidos.
  rondas.forEach((ronda, r) => {
    const p = etapa(t, TL.columnas + r * TL.columnasPaso, TL.columnasDur);
    if (p <= 0) return;
    const a = suave(p);
    const x = geo.xColumna + r * (geo.anchoCarta + geo.hueco);
    lienzo.save();
    lienzo.globalAlpha = a;
    lienzo.beginPath();
    lienzo.roundRect(x, geo.yArbol - 8, geo.anchoCarta, geo.altoArbol + 16, 10);
    lienzo.fillStyle = "rgba(255,255,255,.02)";
    lienzo.fill();

    const linea = lienzo.createLinearGradient(x, 0, x + geo.anchoCarta, 0);
    linea.addColorStop(0, "rgba(238,193,92,0)");
    linea.addColorStop(0.5, "rgba(255,210,74,.75)");
    linea.addColorStop(1, "rgba(238,193,92,0)");
    lienzo.fillStyle = linea;
    lienzo.fillRect(x + (geo.anchoCarta * (1 - a)) / 2, geo.yArbol - 18, geo.anchoCarta * a, 2);

    const tam = acotar(Math.round(geo.anchoCarta * 0.078), 9, 13);
    const textoContador = String(ronda.partidos.length);
    lienzo.font = `900 ${tam}px ${FUENTE}`;
    const wContador = lienzo.measureText(textoContador).width + 14;
    const maxNombre = geo.anchoCarta - wContador - 8;
    escribir(
      lienzo,
      ronda.nombre.toUpperCase(),
      x,
      geo.yArbol - 8,
      ORO_MEDIO,
      "left",
      tam,
      8,
      "900",
      Math.max(20, maxNombre)
    );
    const cajaX = x + geo.anchoCarta - wContador;
    lienzo.beginPath();
    lienzo.roundRect(cajaX, geo.yArbol - 22, wContador, 15, 7);
    lienzo.fillStyle = "rgba(255,210,74,.16)";
    lienzo.fill();
    lienzo.strokeStyle = "rgba(255,210,74,.42)";
    lienzo.lineWidth = 1;
    lienzo.stroke();
    lienzo.textAlign = "center";
    lienzo.textBaseline = "middle";
    lienzo.font = `900 ${tam - 1}px ${FUENTE}`;
    lienzo.fillStyle = ORO;
    lienzo.fillText(textoContador, cajaX + wContador / 2, geo.yArbol - 14);
    lienzo.restore();
  });

  // 2. Los conectores: codos redondeados que se tazan, mas el espinazo dorado de cada ronda.
  for (let r = 0; r < R - 1; r += 1) {
    const progreso = etapa(t, TL.rondaInicio + r * TL.rondaPaso + TL.conectorRetraso, TL.conectorDur);
    if (progreso <= 0) continue;
    rondas[r].partidos.forEach((_, j) => {
      const desde = geo.cajas[geo.indiceDe[r] + j];
      const hacia = geo.cajas[geo.indiceDe[r + 1] + Math.floor(j / 2)];
      const cyd = desde.y + desde.alto / 2;
      const cyh = hacia.y + hacia.alto / 2;
      const midX = (desde.x + desde.ancho + hacia.x) / 2;
      const puntos: Array<[number, number]> = [
        [desde.x + desde.ancho, cyd],
        [midX, cyd],
        [midX, cyh],
        [hacia.x, cyh]
      ];
      trazar(lienzo, puntos, Math.min(10, geo.hueco * 0.32), progreso, "rgba(238,193,92,.5)", 2, 6);
    });
    // El espinazo: la vertical que junta a los dos que alimentan a cada llave de la ronda siguiente.
    rondas[r + 1].partidos.forEach((_, jp) => {
      const a = geo.cajas[geo.indiceDe[r] + jp * 2];
      const b = geo.cajas[geo.indiceDe[r] + jp * 2 + 1];
      const midX = (a.x + a.ancho + geo.cajas[geo.indiceDe[r + 1] + jp].x) / 2;
      const cyh = geo.cajas[geo.indiceDe[r + 1] + jp].y + geo.cajas[geo.indiceDe[r + 1] + jp].alto / 2;
      trazar(
        lienzo,
        [
          [midX, a.y + a.alto / 2],
          [midX, b.y + b.alto / 2]
        ],
        1,
        progreso,
        "rgba(255,210,74,.85)",
        2.6,
        0
      );
      nodo(lienzo, midX, cyh, 4.5, progreso);
    });
  }

  // 3. Las tarjetas de partido, ronda por ronda: entran escalonadas.
  let numero = 0;
  rondas.forEach((ronda, r) => {
    const inicio = TL.rondaInicio + r * TL.rondaPaso;
    ronda.partidos.forEach((partido, j) => {
      const idx = geo.indiceDe[r] + j;
      const entrada = etapa(t, inicio + Math.min(j * TL.cartaPaso, TL.cartaPasoMax), TL.rondaDur);
      dibujarTarjeta(
        lienzo,
        geo.cajas[idx],
        partido,
        numero + 1,
        r === R - 1,
        cuadro.campeon,
        entrada,
        dibujarEscudo
      );
      numero += 1;
    });
  });

  // 4. La final se enlaza con la copa (el destino del cuadro).
  const pFinalCopa = etapa(t, TL.rondaInicio + (R - 1) * TL.rondaPaso + TL.conectorRetraso, TL.conectorDur);
  const finalCy = geo.final.y + geo.final.alto / 2;
  const copaIzq = geo.copaX - geo.copaAlto * 0.44;
  trazar(
    lienzo,
    [
      [geo.final.x + geo.final.ancho, finalCy],
      [copaIzq, finalCy]
    ],
    8,
    pFinalCopa,
    "rgba(255,210,74,.65)",
    2.4,
    6
  );
  nodo(lienzo, copaIzq, finalCy, 5, pFinalCopa);

  // 5. La copa, el confeti y la placa de campeon.
  dibujarConfeti(lienzo, ancho, alto, t, ancho * 0.46, etapa(t, TL.confeti, 500));
  dibujarCopa(
    lienzo,
    geo.copaX,
    geo.copaY,
    geo.copaAlto,
    t,
    etapa(t, TL.copaHalo, 900),
    etapa(t, TL.copa, TL.copaDur),
    cuadro.campeon,
    etapa(t, TL.campeon, TL.campeonDur)
  );

  // 6. El pie.
  dibujarPie(lienzo, ancho, alto, canal, partidos, dibujarLogo, etapa(t, TL.pie, TL.pieDur));

  lienzo.textAlign = "left";
  lienzo.textBaseline = "alphabetic";
}
