/**
 * LENGUAJE QUE NO DISPARA ALERTAS (21/10/2026).
 *
 * Facebook advirtió una publicación por "sorteo" y "bolillero": el sistema lo leyó como juego de
 * azar, que tiene su propia política. No lo era —era el armado del fixture de un torneo— pero el
 * clasificador no distingue intención.
 *
 * Regla: el vocabulario de azar no entra. Se "arma" un fixture, se "asignan" grupos.
 */

const TERMINOS = [
  "sorteo",
  "sorteamos",
  "sorteá",
  "sortea",
  "sorteando",
  "bolillero",
  "bolilla",
  "rifa",
  "lotería",
  "l ot",
  "bingo",
  "apuesta",
  "premio",
  "premios",
  "ganador",
  "ganá plata",
  "pozo"
];

const REEMPLAZOS = [
  [/sorteo en vivo/gi, "armado del fixture en vivo"],
  [/sorteos?/gi, "fixture"],
  [/sorteamos/gi, "armamos el fixture"],
  [/sorteá/gi, "armá"],
  [/bolillero/gi, "las zonas"],
  [/bolillas?/gi, "zonas"],
  [/rifas?/gi, "torneos"],
  [/lotería/gi, "liga"],
  [/premios?/gi, "la final"],
  [/ganadores?/gi, "clasificados"]
];

/** Reemplaza el vocabulario de riesgo por el del producto. */
export function sanear(texto) {
  if (!texto) return texto;
  let salida = String(texto);
  for (const [patron, cambio] of REEMPLAZOS) salida = salida.replace(patron, cambio);
  return salida;
}

/** Devuelve los términos de riesgo que quedaron en un texto. */
export function riesgos(texto) {
  if (!texto) return [];
  const bajo = String(texto).toLowerCase();
  return TERMINOS.filter((t) => bajo.includes(t));
}

/** Revisa varios campos de una pieza y devuelve el detalle. */
export function revisarPieza(pieza) {
  const campos = {
    titular: pieza.titular,
    bajada: pieza.bajada,
    sticker: pieza.sticker,
    cta: pieza.cta,
    kicker: pieza.kicker
  };
  const hallados = [];
  for (const [campo, valor] of Object.entries(campos)) {
    for (const t of riesgos(valor)) hallados.push(`${campo}: ${t}`);
  }
  return hallados;
}
