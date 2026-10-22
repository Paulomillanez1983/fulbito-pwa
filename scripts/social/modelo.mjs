/**
 * EL MODELO, DICHO SIN AMBIGÜEDAD (22/10/2026).
 *
 * Organizar es gratis: el club, la escuela, el profe, la federación y la cancha no pagan por crear el
 * torneo, la liga ni las categorías. Lo que se paga es la inscripción de cada equipo, una sola vez,
 * cuando se anota a competir.
 *
 * Por qué existe este módulo: la pieza decía "un club, todas sus categorías" junto a un GRATIS suelto,
 * y el que leía podía entender que cada equipo jugaba sin costo. No había una frase falsa, había una
 * lectura posible, y eso es peor: el que se anota se entera del costo después. La aclaración ahora
 * viaja pegada al sello, en la misma pieza, no en otra publicación días más tarde.
 *
 * La leyenda es corta porque va en el reel, debajo del sticker, en una sola línea. La frase larga va
 * en el pie de la publicación y en la segunda lámina del carrusel, donde hay espacio para explicar.
 */

const PILARES_GRATIS = ["organizador", "club", "escuela", "federacion", "cancha", "profe"];

/* Una sola línea, para el reel y para el sello. Tres formas de decir lo mismo, para que no suene a
   disco rayado: el motor elige una por día. */
const LEYENDAS = [
  "Organizar es gratis · la inscripción la paga el equipo",
  "Organizar no cuesta · el equipo paga su inscripción",
  "Crear es gratis · la inscripción la paga el equipo"
];

/* La versión que explica, para el texto de la publicación. */
const FRASES = [
  "Organizar es gratis. La inscripción la paga cada equipo, una sola vez.",
  "Crear el torneo no cuesta nada. Cada equipo paga su inscripción cuando se anota.",
  "Gratis para el club. Lo que se paga es la inscripción del equipo que compite."
];

/** Cuál de las variantes usar. Cambia por día, no por publicación: la misma pieza no se contradice. */
function variante(fecha, opciones) {
  const semilla = String(fecha ?? "").split("").reduce((suma, letra) => suma + letra.charCodeAt(0), 0);
  return opciones[semilla % opciones.length];
}

export function organizarEsGratis(pilar) {
  return PILARES_GRATIS.includes(pilar);
}

/** La línea corta que acompaña al sello GRATIS. Null cuando el pilar no organiza nada. */
export function leyendaModelo(pilar, fecha) {
  if (!organizarEsGratis(pilar)) return null;
  return variante(fecha, LEYENDAS);
}

/** La frase completa, para el pie de la publicación. Null cuando no aplica. */
export function fraseModelo(pilar, fecha) {
  if (!organizarEsGratis(pilar)) return null;
  return variante(fecha, FRASES);
}
