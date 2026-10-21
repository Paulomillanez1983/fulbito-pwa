/**
 * FRASES DEL FÚTBOL, CON FUENTE (21/10/2026).
 *
 * Una frase mal atribuida es peor que no tener frases: el primero que la conoce pierde la confianza
 * en toda la cuenta. Por eso cada entrada lleva `fuente` y solo se cargan las verificadas.
 *
 * Las dos primeras están confirmadas por la nota de La Tecla Mar del Plata (25/11/2020) que repasa
 * las frases de Maradona: "La pelota no se mancha" (homenaje del 10/11/2001 en La Bombonera) y
 * "Me cortaron las piernas" (Mundial 1994, tras el control antidopaje).
 *
 * NO se incluyen las que circulan sin origen claro —"hay que cerrar el estadio", por ejemplo—: si
 * aparece la fuente, se agrega acá y queda disponible para las piezas.
 */

export const FRASES = [
  {
    id: "pelota-no-se-mancha",
    texto: "Yo me equivoqué y pagué, pero la pelota no se mancha.",
    autor: "Diego Maradona",
    contexto: "Homenaje en La Bombonera",
    anio: 2001,
    fuente: "La Tecla Mar del Plata, 25/11/2020",
    tono: "epica"
  },
  {
    id: "me-cortaron-las-piernas",
    texto: "Me cortaron las piernas.",
    autor: "Diego Maradona",
    contexto: "Mundial 1994, tras el control antidopaje",
    anio: 1994,
    fuente: "La Tecla Mar del Plata, 25/11/2020",
    tono: "dura"
  }
];

/** Devuelve una frase que no se haya usado, o la primera si ya salieron todas. */
export function elegirFrase(usadas = []) {
  const libres = FRASES.filter((f) => !usadas.includes(f.id));
  return (libres.length ? libres : FRASES)[0];
}
