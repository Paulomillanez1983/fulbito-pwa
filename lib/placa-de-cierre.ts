"use client";

import { dibujarLogoDeCanal, type CanalDeFulbito } from "@/lib/canal-logos";
import { fechasTodosContraTodos } from "@/lib/fixtures";

/**
 * LA PLACA DE ZONAS / LIGA DEL CIERRE DEL SORTEO - VERSION "PAQUETE GRAFICO DE TV".
 *
 * QUE CAMBIA RESPECTO DE LA ANTERIOR
 *
 * La anterior era PLANA: marca arriba, "SORTEO REALIZADO", hasta ocho columnas con escudo y nombre, y
 * las fechas en letra de 9 px pegadas al borde. Sin jerarquia, sin movimiento, sin textura, y con un
 * vacio vertical grande abajo de las columnas. Ademas -y esto era lo grave-, cuando una zona tenia mas
 * de seis equipos (una liga de veinte), la placa mostraba SEIS y el resto se perdia EN SILENCIO: el
 * equipo que acababa de salir sorteado no aparecia.
 *
 * Ahora es la HERMANA de la placa de llaves: mismo fondo de estadio, mismo encabezado de transmision,
 * mismo titulo con regla y rombo, misma barra de datos con numeros REALES, tarjetas con franja de
 * numero, ranuras punteadas para lo que todavia no bajo, conectores con codos, copa vectorial, plato
 * de campeon, confeti y polvo que caen con `tiempo`, y el mismo cierre de canal.
 *
 * LO QUE NO SE TOCA (y por que)
 *
 *  - UN SOLO LIENZO, DIBUJADO POR CODIGO. Sin DOM, sin camara, sin segunda fuente de imagen: la unica
 *    imagen que entra es la que pasa `dibujarEscudo` / `dibujarLogo` (mismo origen) o la que se dibuja
 *    con curvas aca. Una imagen de otro dominio ensucia el lienzo y el navegador deja de poder
 *    transmitirlo.
 *  - CERO DEPENDENCIAS NUEVAS: solo se importa `@/lib/canal-logos` y `@/lib/fixtures`, como antes.
 *  - LA FIRMA ES LA MISMA. Se agrega `tiempo = 0` (opcional, al final): es lo que hace que la escena
 *    entre por etapas y que la copa, el confeti y el polvo se muevan.
 *
 * LO QUE ES DINAMICO
 *
 *  - Las zonas van de 1 a 8 y se acomodan solas en una grilla (hasta cuatro columnas por fila, hasta
 *    dos filas). Nunca se recorta una zona.
 *  - Una zona con muchos equipos (una liga de veinte) NO se corta: la tabla se PARTE en sub-columnas y
 *    el alto de fila se ESCALA para que entren todos. Si de verdad no entran (una liga de veinte tiene
 *    diecinueve fechas), se avisa con "+N FECHAS" en vez de perderlas en silencio.
 *  - La barra de datos sale SOLO de las columnas recibidas: equipos, zonas y fechas. Ninguna
 *    estadistica inventada y ninguna plaza ni clasificado inventado: de una zona no se sabe quien pasa.
 */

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
 * LA LINEA DE TIEMPO, en milisegundos. La escena entra en los primeros ~2,7 s y despues late (copa,
 * confeti, polvo). El aire la deja unos 26 s.
 */
const TL = {
  fondo: 0,
  fondoDur: 240,
  cabecera: 40,
  cabeceraDur: 420,
  titulo: 180,
  tituloDur: 560,
  datos: 420,
  datosDur: 420,
  zonas: 520,
  zonasPaso: 130,
  zonasDur: 460,
  fichaPaso: 22,
  fichaPasoMax: 320,
  conector: 760,
  conectorDur: 520,
  copaHalo: 760,
  copa: 1300,
  copaDur: 720,
  campeon: 1900,
  campeonDur: 480,
  confeti: 1500,
  pie: 2400,
  pieDur: 620
};

/* ------------------------------------------------------------------------------------------------
 * MATEMATICA, TEXTO Y DATOS
 * ---------------------------------------------------------------------------------------------- */

function acotar(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Un 0..1 con salida suave al final (easeOutCubic): la entrada que se siente bien en TV. */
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

/**
 * ESCRIBIR SIN QUE NADA SE CORTE. Mide el texto; si no entra, achica la letra hasta un minimo y, si
 * todavia no entra, corta y pone puntos suspensivos.
 */
function ajustarTexto(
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

/**
 * COMO SE NOMBRA UN EQUIPO EN LA PLACA. Los nombres de las selecciones vienen como "Seleccion Sub 13 -
 * Canals": la categoria se repite en todas y lo que identifica al equipo es el club. Si el nombre largo
 * no entra, se muestra SOLO el club; si no hay guion, el corto.
 */
function etiquetaDe(equipo: { nombre?: string; shortName: string }) {
  const largo = (equipo.nombre ?? equipo.shortName ?? "").trim();
  if (largo.length <= 20) return largo;
  const club = largo.split(" - ").pop();
  return (club && club !== largo ? club : equipo.shortName).trim();
}

/** Lo mas corto que sigue distinguiendo al equipo, para las fechas: de "SEL13 CANA", "CANA". */
function minimoDe(equipo: { shortName: string }) {
  return ((equipo.shortName ?? "").split(" ").pop() ?? equipo.shortName ?? "").slice(0, 10);
}

/** Un lugar del tablero que todavia no tiene equipo. Se dibuja como ranura, nunca como un equipo. */
const SIN_EQUIPO = /^(pendiente|libre|por sortear)$/i;
function esPendiente(equipo: { shortName: string }): boolean {
  const n = (equipo.shortName ?? "").trim();
  return n.length === 0 || SIN_EQUIPO.test(n);
}

/** La categoria, SOLO si el nombre del torneo la trae (no se inventa ninguna). */
function categoriaDe(torneo: string): string {
  const m = (torneo ?? "").match(/\b(sub\s*\d{1,2}|categor[ií]a\s*\w+|\d{1,2}\s*a[nñ]os)\b/i);
  return m ? m[0].toUpperCase().replace(/\s+/g, " ") : "";
}

/* ------------------------------------------------------------------------------------------------
 * FONDO DE ESTADIO
 * ---------------------------------------------------------------------------------------------- */

function dibujarFondo(lienzo: CanvasRenderingContext2D, ancho: number, alto: number, t: number, e: number) {
  const ctx = lienzo;
  const a = suave(e);
  ctx.save();
  ctx.globalAlpha = a;

  // 1. El clima base: azul noche arriba, casi negro abajo. El fondo tapa TODO: es una placa, no un cartel.
  const fondo = ctx.createLinearGradient(0, 0, 0, alto);
  fondo.addColorStop(0, "#0b1727");
  fondo.addColorStop(0.45, "#071019");
  fondo.addColorStop(1, "#02060a");
  lienzo.fillStyle = fondo;
  lienzo.fillRect(0, 0, ancho, alto);

  // 2. El cesped: franjas anchas, apenas visibles. Es textura, no decoracion.
  const franjas = 18;
  const anchoFranja = ancho / franjas;
  for (let i = 0; i < franjas; i += 1) {
    if (i % 2 === 0) continue;
    ctx.fillStyle = i % 4 === 1 ? "rgba(120,200,140,.014)" : "rgba(120,170,220,.012)";
    ctx.fillRect(i * anchoFranja, 0, anchoFranja, alto);
  }

  // 3. Los haces de luz: tres, suaves, que se mecen muy lento con `tiempo`.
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

  const brilloCopa = ctx.createRadialGradient(ancho * 0.855, alto * 0.5, 20, ancho * 0.855, alto * 0.5, alto * 0.62);
  brilloCopa.addColorStop(0, "rgba(255,214,110,.14)");
  brilloCopa.addColorStop(1, "rgba(255,214,110,0)");
  ctx.fillStyle = brilloCopa;
  ctx.fillRect(0, 0, ancho, alto);

  // 5. El polvo dorado: particulas chiquitas que flotan. Deterministicas y en movimiento con `tiempo`.
  for (let i = 0; i < 46; i += 1) {
    const base = ruido(i * 5.3 + 1.7);
    const vel = 6 + base * 22;
    const x = ruido(i * 9.1 + 2.3) * ancho + Math.sin(t / (900 + base * 900) + i) * 12;
    const y = ((ruido(i * 3.7 + 4.1) * alto + (t * vel) / 1000) % (alto + 30)) - 15;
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
  const m = 14;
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
  lienzo: CanvasRenderingContext2D,
  ancho: number,
  torneo: string,
  dibujarLogo: ((lienzo: CanvasRenderingContext2D, cx: number, cy: number, alto: number) => void) | undefined,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  lienzo.save();
  lienzo.globalAlpha = a;
  lienzo.translate(0, (1 - a) * -16);

  // La banda oscura para que el texto se lea sobre cualquier fondo.
  const banda = lienzo.createLinearGradient(0, 0, 0, 80);
  banda.addColorStop(0, "rgba(3,8,13,.9)");
  banda.addColorStop(0.72, "rgba(3,8,13,.35)");
  banda.addColorStop(1, "rgba(3,8,13,0)");
  lienzo.fillStyle = banda;
  lienzo.fillRect(0, 0, ancho, 80);

  // La barra dorada del canto.
  const barra = lienzo.createLinearGradient(0, 0, ancho, 0);
  barra.addColorStop(0, "rgba(238,193,92,0)");
  barra.addColorStop(0.5, "rgba(255,210,74,.95)");
  barra.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = barra;
  lienzo.fillRect(0, 0, ancho, 3);

  // La marca: el logo de la app (el archivo propio) + FULBITO LATAM.
  if (dibujarLogo) {
    dibujarLogo(lienzo, 76, 56, 34);
  } else {
    lienzo.save();
    lienzo.beginPath();
    lienzo.arc(76, 56, 18, 0, Math.PI * 2);
    lienzo.fillStyle = "rgba(255,210,74,.18)";
    lienzo.fill();
    lienzo.strokeStyle = ORO;
    lienzo.lineWidth = 4;
    lienzo.stroke();
    lienzo.restore();
  }

  lienzo.textBaseline = "alphabetic";
  lienzo.textAlign = "left";
  lienzo.font = `900 24px ${FUENTE}`;
  const anchoMarca = lienzo.measureText("FULBITO ").width;
  lienzo.fillStyle = TINTA;
  lienzo.fillText("FULBITO", 108, 50);
  lienzo.fillStyle = ORO;
  lienzo.fillText("LATAM", 108 + anchoMarca, 50);
  escribir(lienzo, "EL SORTEO OFICIAL EN VIVO", 108, 72, TINTA_SUAVE, "left", 13, 9, "800", 320);

  // El torneo, a la derecha, y el sello del tipo de placa.
  const cat = categoriaDe(torneo);
  escribir(lienzo, torneo, ancho - 56, 48, TINTA, "right", 22, 12, "900", ancho * 0.44);
  const sello = cat ? `FIXTURE OFICIAL  ·  ${cat}` : "FIXTURE OFICIAL";
  lienzo.textBaseline = "middle";
  const tamSello = 11;
  lienzo.font = `900 ${tamSello}px ${FUENTE}`;
  const anchoSello = lienzo.measureText(sello).width;
  const cajaW = anchoSello + 24;
  const cajaX = ancho - 56 - cajaW;
  lienzo.beginPath();
  lienzo.roundRect(cajaX, 58, cajaW, 18, 9);
  lienzo.fillStyle = "rgba(255,210,74,.14)";
  lienzo.fill();
  lienzo.strokeStyle = "rgba(255,210,74,.45)";
  lienzo.lineWidth = 1;
  lienzo.stroke();
  lienzo.fillStyle = ORO;
  lienzo.textAlign = "center";
  lienzo.fillText(sello, cajaX + cajaW / 2, 67.5);
  lienzo.textBaseline = "alphabetic";

  lienzo.restore();
}

function dibujarTitulo(
  lienzo: CanvasRenderingContext2D,
  ancho: number,
  tamTitulo: number,
  kickerY: number,
  tituloY: number,
  ruleY: number,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  lienzo.save();
  lienzo.globalAlpha = a;
  lienzo.translate(0, (1 - a) * 14);

  const titulo = "EL FIXTURE ESTÁ LISTO";
  lienzo.font = `900 ${tamTitulo}px ${FUENTE}`;
  const anchoTitulo = lienzo.measureText(titulo).width;

  // El kicker, con las dos reglas a los costados.
  lienzo.textBaseline = "alphabetic";
  lienzo.textAlign = "center";
  lienzo.font = `900 13px ${FUENTE}`;
  const anchoKicker = lienzo.measureText("SORTEO REALIZADO").width;
  const sep = 14;
  const x0 = ancho / 2 - anchoKicker / 2 - sep - 34;
  lienzo.fillStyle = "rgba(238,193,92,.75)";
  lienzo.fillRect(x0, kickerY - 5, 34, 1.5);
  lienzo.fillRect(ancho / 2 + anchoKicker / 2 + sep, kickerY - 5, 34, 1.5);
  lienzo.fillStyle = ORO_MEDIO;
  lienzo.fillText("SORTEO REALIZADO", ancho / 2, kickerY);

  // El titulo: blanco con un degradado frio abajo, para darle peso de placa.
  const relleno = lienzo.createLinearGradient(0, tituloY - tamTitulo, 0, tituloY + 6);
  relleno.addColorStop(0, "#ffffff");
  relleno.addColorStop(0.62, "#eaf2f7");
  relleno.addColorStop(1, "#b9cad6");
  lienzo.fillStyle = relleno;
  lienzo.font = `900 ${tamTitulo}px ${FUENTE}`;
  lienzo.fillText(titulo, ancho / 2, tituloY);

  // La regla con un rombo dorado al medio.
  const grad = lienzo.createLinearGradient(ancho / 2 - anchoTitulo * 0.75, 0, ancho / 2 + anchoTitulo * 0.75, 0);
  grad.addColorStop(0, "rgba(238,193,92,0)");
  grad.addColorStop(0.5, "rgba(255,210,74,.85)");
  grad.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = grad;
  lienzo.fillRect(ancho / 2 - anchoTitulo * 0.75, ruleY, anchoTitulo * 1.5, 2);
  lienzo.beginPath();
  lienzo.moveTo(ancho / 2, ruleY - 3);
  lienzo.lineTo(ancho / 2 + 5, ruleY + 1);
  lienzo.lineTo(ancho / 2, ruleY + 5);
  lienzo.lineTo(ancho / 2 - 5, ruleY + 1);
  lienzo.closePath();
  lienzo.fillStyle = ORO;
  lienzo.fill();

  lienzo.restore();
}

/* ------------------------------------------------------------------------------------------------
 * LA BARRA DE DATOS: SOLO CUENTAS QUE SALEN DE LAS COLUMNAS RECIBIDAS
 * ---------------------------------------------------------------------------------------------- */

function dibujarDatos(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  datos: Array<[number, string, string]>,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textBaseline = "middle";
  const separacion = 46;
  const piezas: Array<{ n: string; t: string; wn: number; wt: number }> = [];
  datos.forEach(([valor, uno, varios]) => {
    const n = String(valor);
    const t = valor === 1 ? uno : varios;
    ctx.font = `900 18px ${FUENTE}`;
    const wn = ctx.measureText(n).width;
    ctx.font = `800 10px ${FUENTE}`;
    const wt = ctx.measureText(t).width;
    piezas.push({ n, t, wn, wt });
  });
  const total = piezas.reduce((s, p) => s + p.wn + 7 + p.wt, 0) + separacion * (piezas.length - 1);
  let x = cx - total / 2;
  piezas.forEach((p, i) => {
    ctx.textAlign = "left";
    ctx.font = `900 18px ${FUENTE}`;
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

/** Un nodo dorado: marca donde el bloque de zonas se junta con la copa. */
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
 * LA COPA: PIEZA CENTRAL, VECTORIAL PROPIA
 * ---------------------------------------------------------------------------------------------- */

/**
 * LA COPA NO ES UNA IMAGEN: son curvas. Pesa cero, escala sin pixelarse y se puede iluminar por partes.
 * Trae podio, cuerpo de oro, reflejo especular, barrido de luz, piso con brillo y el plato de campeon.
 * El campeon NO se inventa: en una placa de zonas todavia no se sabe quien gana, asi que el plato dice
 * "A DEFINIR EN LA CANCHA".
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

  // La columna de luz detras: separa la copa del fondo.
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

  // El podio: tres escalones. Es piso, no resultados: no nombra a nadie.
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

  // El cuerpo. Un solo camino con todas las piezas, para poder rellenarlo, recortarlo y barrerlo.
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

  // Las asas: dos arcos gruesos, del mismo oro.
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

  // El cuerpo con su sombra, para que despegue del halo.
  ctx.save();
  ctx.shadowColor = "rgba(255,210,74,.35)";
  ctx.shadowBlur = H * 0.12;
  ctx.fillStyle = oro;
  ctx.fill(copa);
  ctx.restore();

  // El reflejo especular y el barrido de luz, recortados al cuerpo.
  ctx.save();
  ctx.clip(copa);
  const especular = ctx.createLinearGradient(cx - H * 0.3, cy - H * 0.5, cx - H * 0.02, cy + H * 0.1);
  especular.addColorStop(0, "rgba(255,255,255,.55)");
  especular.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = especular;
  ctx.beginPath();
  ctx.ellipse(cx - H * 0.17, cy - H * 0.16, H * 0.085, H * 0.26, -0.16, 0, Math.PI * 2);
  ctx.fill();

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

  // La boca: hueca, con su borde brillante. Sin esto la copa parece una moneda.
  ctx.beginPath();
  ctx.ellipse(cx, bocaY, anchoBoca / 2, H * 0.05, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(92,62,12,.9)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,244,214,.92)";
  ctx.lineWidth = H * 0.012;
  ctx.stroke();

  // El brillo en el piso.
  ctx.beginPath();
  ctx.ellipse(cx, piso + H * 0.02, H * 0.52, H * 0.075, 0, 0, Math.PI * 2);
  const pisoGrad = ctx.createRadialGradient(cx, piso + H * 0.02, 2, cx, piso + H * 0.02, H * 0.52);
  pisoGrad.addColorStop(0, "rgba(255,210,74,.26)");
  pisoGrad.addColorStop(1, "rgba(255,210,74,0)");
  ctx.fillStyle = pisoGrad;
  ctx.fill();

  ctx.restore();

  // El plato de campeon.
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
    ctx.font = `800 10px ${FUENTE}`;
    const wS = ctx.measureText(sub).width;
    const w = Math.max(wT, wS) + 36;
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
    ctx.font = `800 10px ${FUENTE}`;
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
    const fase = ((t * vel) / 1000 + ruido(i * 7.3 + 2.7)) % 1;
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
 * LA TARJETA DE ZONA
 * ---------------------------------------------------------------------------------------------- */

type Caja = { x: number; y: number; ancho: number; alto: number };

/**
 * UNA ZONA DE LA PLACA. Cabecera con el nombre de la zona y su contador; las filas de equipos con su
 * franja de posicion, su escudo y su nombre; ranuras punteadas donde no hay equipo (nunca un equipo
 * inventado); y abajo el fixture de la zona, con TODAS las fechas que entren (y si no entran todas, se
 * avisa con "+N fechas": nada se pierde en silencio).
 */
function dibujarZona(
  lienzo: CanvasRenderingContext2D,
  caja: Caja,
  columna: ColumnaDelCierre,
  equipos: ColumnaDelCierre["equipos"],
  fechas: Array<Array<[string, string]>>,
  entrada: number,
  dibujarEscudo: DibujarEscudo
) {
  const e = suave(entrada);
  if (e <= 0) return;
  lienzo.save();
  lienzo.globalAlpha = e;
  lienzo.translate(caja.x + caja.ancho / 2, caja.y + caja.alto / 2 + (1 - e) * 16);
  const esc = 0.96 + 0.04 * e;
  lienzo.scale(esc, esc);
  lienzo.translate(-(caja.x + caja.ancho / 2), -(caja.y + caja.alto / 2));

  const radio = acotar(Math.round(caja.alto * 0.06), 8, 14);

  // El panel y su sombra, para que la tarjeta despegue del fondo.
  lienzo.save();
  lienzo.shadowColor = "rgba(0,0,0,.5)";
  lienzo.shadowBlur = 8;
  lienzo.shadowOffsetY = 3;
  lienzo.beginPath();
  lienzo.roundRect(caja.x, caja.y, caja.ancho, caja.alto, radio);
  const panel = lienzo.createLinearGradient(caja.x, caja.y, caja.x, caja.y + caja.alto);
  panel.addColorStop(0, "#14263a");
  panel.addColorStop(1, "#0a1622");
  lienzo.fillStyle = panel;
  lienzo.fill();
  lienzo.restore();

  lienzo.beginPath();
  lienzo.roundRect(caja.x + 0.75, caja.y + 0.75, caja.ancho - 1.5, caja.alto - 1.5, radio);
  lienzo.lineWidth = 1.3;
  lienzo.strokeStyle = "rgba(238,193,92,.34)";
  lienzo.stroke();

  // La cabecera con el nombre de la zona.
  const cabH = acotar(Math.round(caja.alto * 0.09), 22, 30);
  lienzo.save();
  lienzo.beginPath();
  lienzo.roundRect(caja.x, caja.y, caja.ancho, cabH, [radio, radio, 0, 0]);
  lienzo.fillStyle = "rgba(255,210,74,.15)";
  lienzo.fill();
  lienzo.restore();
  lienzo.fillStyle = ORO;
  lienzo.fillRect(caja.x, caja.y + 2, 4, Math.max(2, cabH - 4));

  // El contador de equipos, a la derecha de la cabecera.
  const tamCab = acotar(Math.round(caja.ancho * 0.075), 11, 16);
  lienzo.font = `900 ${tamCab - 1}px ${FUENTE}`;
  const textoCont = String(equipos.length);
  const wCont = lienzo.measureText(textoCont).width + 14;
  const chipX = caja.x + caja.ancho - 8 - wCont;
  lienzo.beginPath();
  lienzo.roundRect(chipX, caja.y + (cabH - 16) / 2, wCont, 16, 8);
  lienzo.fillStyle = "rgba(255,210,74,.16)";
  lienzo.fill();
  lienzo.strokeStyle = "rgba(255,210,74,.42)";
  lienzo.lineWidth = 1;
  lienzo.stroke();
  lienzo.textAlign = "center";
  lienzo.textBaseline = "middle";
  lienzo.font = `900 ${tamCab - 1}px ${FUENTE}`;
  lienzo.fillStyle = ORO;
  lienzo.fillText(textoCont, chipX + wCont / 2, caja.y + cabH / 2 + 0.5);

  const maxTitulo = chipX - 8 - (caja.x + 14);
  escribir(
    lienzo,
    (columna.title ?? "").toUpperCase(),
    caja.x + 14,
    caja.y + cabH / 2 + tamCab * 0.34,
    ORO_MEDIO,
    "left",
    tamCab,
    8,
    "900",
    Math.max(20, maxTitulo)
  );

  // El cuerpo: alto de fila ESCALADO para que entren todos los equipos. Si son muchos, la tabla se
  // PARTE en sub-columnas en vez de recortar equipos.
  const pad = 10;
  const x0 = caja.x + pad;
  const x1 = caja.x + caja.ancho - pad;
  const y0 = caja.y + cabH + 6;
  const y1 = caja.y + caja.alto - pad;
  const interiorH = Math.max(20, y1 - y0);

  /* EL ALTO DEL FIXTURE, calculado ANTES QUE EL DE LAS FILAS.
     Primero se ve en cuantas columnas entran las fechas -las MENOS posibles, para que cada una sea ancha
     y los cruces se lean-; de ahi sale el alto que se lleva el bloque y, por resta, el de las filas de
     equipos. Asi una liga de veinte (diecinueve fechas) no le come la tabla, y una zona de cuatro
     (tres fechas) deja las filas bien altas. */
  const anchoFechas = x1 - x0;
  const filasFecha = 14;
  const tamFecha = acotar(Math.round(filasFecha * 0.72), 8, 10);
  const fechasN = fechas.length;
  const altoFechas0 = acotar(20 + Math.min(fechasN, 10) * filasFecha, 40, Math.max(40, interiorH * 0.55));
  const filasPorCol0 = Math.max(1, Math.floor(altoFechas0 / filasFecha));
  const columnasFecha = acotar(fechasN > 0 ? Math.ceil(fechasN / filasPorCol0) : 1, 1, 6);
  const filasFechaCols = Math.max(1, Math.ceil(Math.max(1, fechasN) / columnasFecha));
  const altoFechas = acotar(16 + filasFechaCols * filasFecha, 40, Math.max(60, interiorH * 0.66));
  const teamArea = Math.max(24, interiorH - altoFechas - 8);

  const filasMax = Math.max(1, Math.floor(teamArea / 20));
  const nEq = Math.max(1, equipos.length);
  const subCols = Math.max(1, Math.ceil(nEq / filasMax));
  const filas = Math.max(1, Math.ceil(nEq / subCols));
  const altoFila = teamArea / filas;
  const gapSub = 8;
  const anchoSub = (x1 - x0 - gapSub * (subCols - 1)) / subCols;

  equipos.forEach((equipo, i) => {
    const sc = Math.floor(i / filas);
    const fr = i % filas;
    const sx = x0 + sc * (anchoSub + gapSub);
    const cy = y0 + fr * altoFila + altoFila / 2;

    // El separador entre filas de la misma sub-columna.
    if (fr > 0) {
      lienzo.fillStyle = "rgba(232,242,247,.07)";
      lienzo.fillRect(sx, y0 + fr * altoFila, anchoSub, 1);
    }

    if (esPendiente(equipo)) {
      // Un lugar sin equipo: ranura punteada. NUNCA se inventa un equipo ni una plaza.
      const rh = acotar(altoFila * 0.6, 12, 30);
      const rw = Math.min(anchoSub - 4, Math.max(64, anchoSub * 0.6));
      lienzo.save();
      lienzo.beginPath();
      lienzo.roundRect(sx + 2, cy - rh / 2, rw, rh, 5);
      lienzo.setLineDash([3, 3]);
      lienzo.strokeStyle = "rgba(150,178,198,.34)";
      lienzo.lineWidth = 1;
      lienzo.stroke();
      lienzo.setLineDash([]);
      lienzo.font = `800 ${acotar(Math.round(altoFila * 0.34), 8, 12)}px ${FUENTE}`;
      lienzo.textAlign = "left";
      lienzo.textBaseline = "middle";
      lienzo.fillStyle = "rgba(186,202,214,.9)";
      lienzo.fillText("A DEFINIR", sx + 12, cy + 0.5);
      lienzo.restore();
      return;
    }

    // La franja de posicion: un cuadrito dorado con el numero de la fila.
    const chipW = acotar(altoFila * 0.52, 14, 24);
    const chipH = acotar(altoFila * 0.6, 13, 24);
    lienzo.beginPath();
    lienzo.roundRect(sx, cy - chipH / 2, chipW, chipH, acotar(Math.round(chipH * 0.3), 3, 6));
    lienzo.fillStyle = "rgba(255,210,74,.9)";
    lienzo.fill();
    lienzo.textAlign = "center";
    lienzo.textBaseline = "middle";
    lienzo.font = `900 ${acotar(Math.round(chipH * 0.62), 8, 14)}px ${FUENTE}`;
    lienzo.fillStyle = "#0a1524";
    lienzo.fillText(String(i + 1), sx + chipW / 2, cy + 0.5);

    // El escudo, por el mismo camino que el tablero del sorteo.
    const cajaEscudo = acotar(altoFila * 0.62, 13, 34);
    const escX = sx + chipW + 5 + cajaEscudo / 2;
    dibujarEscudo(lienzo, equipo.badgeUrl, etiquetaDe(equipo), escX, cy, cajaEscudo);

    const nombreX = escX + cajaEscudo / 2 + 6;
    const maxNombre = sx + anchoSub - nombreX - 4;
    if (maxNombre > 8) {
      const r = ajustarTexto(lienzo, etiquetaDe(equipo), maxNombre, acotar(Math.round(altoFila * 0.46), 10, 21), 8, "800");
      lienzo.font = `800 ${r.tam}px ${FUENTE}`;
      lienzo.textAlign = "left";
      lienzo.textBaseline = "middle";
      lienzo.fillStyle = TINTA;
      if (r.texto) lienzo.fillText(r.texto, nombreX, cy + 0.5);
    }
  });

  // El fixture de la zona. Cada fecha muestra sus cruces; si son tantos que no entran a lo ancho, se
  // muestra cuantos partidos tiene (informacion completa, no una lista a medias).
  const dy = y1 - altoFechas;
  const colWFecha = (anchoFechas - (columnasFecha - 1) * 12) / columnasFecha;
  const capacidad = Math.max(1, columnasFecha * filasFechaCols);

  lienzo.font = `700 ${tamFecha}px ${FUENTE}`;
  const maxBody = colWFecha - 20;
  const entradas: Array<{ label: string; cuerpo: string; nota: boolean }> = fechas.map((fecha, i) => {
    const pares = fecha.map(([a, b]) => `${a}-${b}`);
    const txt = pares.join("  ");
    const cabe = lienzo.measureText(txt).width <= maxBody;
    return { label: `F${i + 1}`, cuerpo: cabe ? txt : `${pares.length} partidos`, nota: false };
  });
  if (entradas.length > capacidad) {
    const restantes = entradas.length - (capacidad - 1);
    entradas.length = Math.max(0, capacidad - 1);
    entradas.push({ label: "", cuerpo: `+${restantes} fechas`, nota: true });
  }

  entradas.forEach((ent, i) => {
    const c = Math.floor(i / filasFechaCols);
    const r = i % filasFechaCols;
    const fx = x0 + c * (colWFecha + 12);
    const fy = dy + r * filasFecha + filasFecha * 0.78;
    lienzo.textAlign = "left";
    lienzo.textBaseline = "alphabetic";
    if (ent.label) {
      lienzo.font = `900 ${tamFecha}px ${FUENTE}`;
      lienzo.fillStyle = "rgba(238,193,92,.92)";
      lienzo.fillText(ent.label, fx, fy);
    }
    const peso = ent.nota ? "900" : "700";
    const anchoBody = colWFecha - (ent.label ? 20 : 2);
    const r2 = ajustarTexto(lienzo, ent.cuerpo, anchoBody, tamFecha, 7, peso);
    lienzo.font = `${peso} ${r2.tam}px ${FUENTE}`;
    lienzo.fillStyle = ent.nota ? ORO : "rgba(214,228,236,.85)";
    if (r2.texto) lienzo.fillText(r2.texto, fx + (ent.label ? 18 : 0), fy);
  });

  lienzo.restore();
}

/* ------------------------------------------------------------------------------------------------
 * EL PIE: LA DESPEDIDA Y EL LOCKUP DE MARCA
 * ---------------------------------------------------------------------------------------------- */

function dibujarPie(
  lienzo: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  canal: CanalDeFulbito,
  datos: { zonas: number; equipos: number },
  dibujarLogo: ((lienzo: CanvasRenderingContext2D, cx: number, cy: number, alto: number) => void) | undefined,
  e: number
) {
  const a = suave(e);
  if (a <= 0) return;
  const pieTop = 592;
  lienzo.save();
  lienzo.globalAlpha = a;
  lienzo.translate(0, (1 - a) * 16);

  const grad = lienzo.createLinearGradient(ancho / 2 - 460, 0, ancho / 2 + 460, 0);
  grad.addColorStop(0, "rgba(238,193,92,0)");
  grad.addColorStop(0.5, "rgba(255,210,74,.9)");
  grad.addColorStop(1, "rgba(238,193,92,0)");
  lienzo.fillStyle = grad;
  lienzo.fillRect(ancho / 2 - 460, pieTop, 920, 2);

  escribir(lienzo, "¡QUE EMPIECE EL TORNEO!", ancho / 2, pieTop + 36, ORO, "center", 36, 20, "900", ancho - 120);

  // El marketing: a donde ir a ver el torneo, con los logos del mismo dibujo que usa el sello.
  const leyenda = "Todo el torneo, en vivo por";
  lienzo.textBaseline = "alphabetic";
  lienzo.font = `700 17px ${FUENTE}`;
  const anchoLeyenda = lienzo.measureText(leyenda).width;
  const anchoLogos = 150;
  const arrancaElGrupo = (ancho - (anchoLeyenda + 26 + anchoLogos)) / 2;
  lienzo.textAlign = "left";
  lienzo.fillStyle = "rgba(232,242,247,.9)";
  lienzo.fillText(leyenda, arrancaElGrupo, 669);
  const primerLogo = arrancaElGrupo + anchoLeyenda + 26;
  const anchoKick = dibujarLogoDeCanal(lienzo, canal, primerLogo, 654, 30);
  dibujarLogoDeCanal(lienzo, canal === "kick" ? "youtube" : "kick", primerLogo + anchoKick + 22, 654, 30);

  // El lockup del cierre: logo + FULBITO LATAM + a donde ir.
  const yC = 700;
  lienzo.font = `900 15px ${FUENTE}`;
  const wFul = lienzo.measureText("FULBITO ").width;
  const wLat = lienzo.measureText("LATAM").width;
  const cola = `  ·  fulbitoarena.com.ar  ·  ${datos.zonas} ${datos.zonas === 1 ? "zona" : "zonas"}`;
  lienzo.font = `800 13px ${FUENTE}`;
  const wCola = lienzo.measureText(cola).width;
  const altoLogo2 = 17;
  const wLogo2 = 20;
  const total2 = wLogo2 + 8 + wFul + wLat + wCola;
  let x2 = (ancho - total2) / 2;
  if (dibujarLogo) {
    dibujarLogo(lienzo, x2 + wLogo2 / 2, yC - 5, altoLogo2);
  } else {
    lienzo.beginPath();
    lienzo.arc(x2 + wLogo2 / 2, yC - 5, 8, 0, Math.PI * 2);
    lienzo.strokeStyle = ORO;
    lienzo.lineWidth = 2.5;
    lienzo.stroke();
  }
  x2 += wLogo2 + 8;
  lienzo.textBaseline = "alphabetic";
  lienzo.textAlign = "left";
  lienzo.font = `900 15px ${FUENTE}`;
  lienzo.fillStyle = TINTA;
  lienzo.fillText("FULBITO", x2, yC);
  lienzo.fillStyle = ORO;
  lienzo.fillText("LATAM", x2 + wFul, yC);
  lienzo.font = `800 13px ${FUENTE}`;
  lienzo.fillStyle = TINTA_TENUE;
  lienzo.fillText(cola, x2 + wFul + wLat, yC);

  lienzo.restore();
}

/* ------------------------------------------------------------------------------------------------
 * LA PLACA
 * ---------------------------------------------------------------------------------------------- */

export function dibujarPlacaDeCierre(
  lienzo: CanvasRenderingContext2D,
  {
    ancho,
    alto,
    canal,
    columnas,
    dibujarEscudo,
    dibujarLogo,
    torneo,
    tiempo = 0
  }: {
    ancho: number;
    alto: number;
    canal: CanalDeFulbito;
    columnas: ColumnaDelCierre[];
    dibujarEscudo: DibujarEscudo;
    /** El logo de la app, si quien llama lo tiene cargado. Si falta, se dibuja la marca vectorial. */
    dibujarLogo?: (lienzo: CanvasRenderingContext2D, cx: number, cy: number, alto: number) => void;
    torneo: string;
    /** El momento de la escena en milisegundos: es lo que hace que entre por etapas y que la copa brille. */
    tiempo?: number;
  }
): void {
  const t = tiempo;
  dibujarFondo(lienzo, ancho, alto, t, etapa(t, TL.fondo, TL.fondoDur));
  dibujarMarco(lienzo, ancho, alto, etapa(t, TL.fondo, TL.fondoDur));
  dibujarCabecera(lienzo, ancho, torneo, dibujarLogo, etapa(t, TL.cabecera, TL.cabeceraDur));

  const padX = 40;
  const kickerY = 110;
  const tamTitulo = ancho >= 1100 ? 42 : 34;
  const tituloY = 154;
  const ruleY = 172;
  const datosY = 196;
  const contenidoY0 = 220;
  const pieTop = 592;
  const contenidoY1 = 584;

  // Hasta ocho zonas: es el mismo tope que el fixture completo. La novena no se inventa.
  const visibles = columnas.slice(0, 8);

  /* LAS FECHAS SALEN DE LA MISMA ROTACION QUE ARMA EL FIXTURE QUE SE GUARDA, no de una copia: por eso
     se usa `fechasTodosContraTodos` (una sola implementacion). Y el escudo va por `dibujarEscudo`. */
  const preparadas = visibles.map((columna) => {
    const equipos = columna.equipos ?? [];
    const nombres = equipos.map(minimoDe);
    const fechas = fechasTodosContraTodos(nombres);
    return { columna, equipos, fechas };
  });

  // LA BARRA DE DATOS: solo cuentas que salen de las columnas recibidas.
  const equiposTotal = preparadas.reduce((s, p) => s + p.equipos.length, 0);
  const zonasTotal = preparadas.length;
  const fechasMax = preparadas.reduce((m, p) => Math.max(m, p.fechas.length), 0);

  dibujarTitulo(lienzo, ancho, tamTitulo, kickerY, tituloY, ruleY, etapa(t, TL.titulo, TL.tituloDur));
  dibujarDatos(
    lienzo,
    ancho / 2,
    datosY,
    [
      [equiposTotal, "EQUIPO", "EQUIPOS"],
      [zonasTotal, "ZONA", "ZONAS"],
      [fechasMax, "FECHA", "FECHAS"]
    ],
    etapa(t, TL.datos, TL.datosDur)
  );

  // El bloque de zonas y la columna reservada para la copa: el arbol no deja un vacio muerto.
  const reserva = Math.round(ancho * 0.228);
  const zonaX0 = padX;
  const zonaX1 = ancho - padX - reserva;
  const zonaAncho = Math.max(200, zonaX1 - zonaX0);
  const zonaAlto = contenidoY1 - contenidoY0;

  const N = preparadas.length;
  let cols = 1;
  let filas = 1;
  if (N <= 1) {
    cols = 1;
    filas = 1;
  } else if (N <= 3) {
    cols = N;
    filas = 1;
  } else if (N === 4) {
    cols = 2;
    filas = 2;
  } else {
    cols = Math.ceil(N / 2);
    filas = 2;
  }

  const gapX = N > 4 ? 14 : 18;
  const gapY = 14;
  const anchoCarta = (zonaAncho - gapX * (cols - 1)) / cols;
  const altoCarta = (zonaAlto - gapY * (filas - 1)) / filas;

  let idx = 0;
  for (let f = 0; f < filas; f += 1) {
    const n = Math.min(cols, N - f * cols);
    if (n <= 0) break;
    const anchoFila = n * anchoCarta + (n - 1) * gapX;
    const arranque = zonaX0 + (zonaAncho - anchoFila) / 2;
    for (let c = 0; c < n; c += 1) {
      if (idx >= preparadas.length) break;
      const p = preparadas[idx];
      const caja: Caja = {
        x: arranque + c * (anchoCarta + gapX),
        y: contenidoY0 + f * (altoCarta + gapY),
        ancho: anchoCarta,
        alto: altoCarta
      };
      const entrada = etapa(t, TL.zonas + idx * TL.zonasPaso, TL.zonasDur);
      dibujarZona(lienzo, caja, p.columna, p.equipos, p.fechas, entrada, dibujarEscudo);
      idx += 1;
    }
  }

  // El conector con codos: junta el bloque de zonas con la copa (el destino del torneo).
  const copaX = (zonaX1 + (ancho - padX)) / 2;
  const copaY = contenidoY0 + zonaAlto * 0.46;
  const copaAlto = Math.min(210, zonaAlto * 0.66);
  const pConector = etapa(t, TL.conector, TL.conectorDur);
  const puntaCopa = copaX - copaAlto * 0.44 - 6;
  trazar(
    lienzo,
    [
      [zonaX1 + 8, contenidoY0 + 24],
      [zonaX1 + 8, copaY],
      [puntaCopa, copaY]
    ],
    10,
    pConector,
    "rgba(255,210,74,.6)",
    2.2,
    6
  );
  nodo(lienzo, puntaCopa, copaY, 4.5, pConector);

  // El confeti, la copa y el plato de campeon.
  dibujarConfeti(lienzo, ancho, alto, t, ancho * 0.5, etapa(t, TL.confeti, 600));
  dibujarCopa(
    lienzo,
    copaX,
    copaY,
    copaAlto,
    t,
    etapa(t, TL.copaHalo, 900),
    etapa(t, TL.copa, TL.copaDur),
    undefined,
    etapa(t, TL.campeon, TL.campeonDur)
  );

  // El pie.
  dibujarPie(lienzo, ancho, alto, canal, { zonas: zonasTotal, equipos: equiposTotal }, dibujarLogo, etapa(t, TL.pie, TL.pieDur));

  lienzo.textAlign = "left";
  lienzo.textBaseline = "alphabetic";
}
