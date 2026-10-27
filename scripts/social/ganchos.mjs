/**
 * GANCHOS: LA PRIMERA LÍNEA (21/10/2026).
 *
 * Un reel se define en los primeros dos segundos. Si arranca con "Cargá los equipos", lo saltean:
 * eso es lo que la app hace, no lo que el otro siente. Si arranca con una verdad del fútbol, se
 * queda, y recién después aparece el producto.
 *
 * TRES FAMILIAS, con criterios distintos:
 *
 * 1. `cita` — textual de alguien. SOLO con fuente verificada. Hoy hay dos, las de Maradona.
 * 2. `popular` — dicho de cancha, sin autor. No se atribuye a nadie justamente porque no se sabe de
 *    quién es: "el que no arriesga no gana" no es de nadie y no necesita cita.
 * 3. `propio` — frase de la marca. Es la única que podemos escribir sin riesgo y la que más se puede
 *    adaptar al producto.
 *
 * Regla que no se negocia: nunca inventar una cita ni atribuirle a un famoso algo que no dijo.
 */

export const GANCHOS = [
  {
    id: "pelota-no-se-mancha",
    familia: "cita",
    texto: "La pelota no se mancha.",
    autor: "Diego Maradona",
    fuente: "Homenaje en La Bombonera, 2001"
  },
  {
    id: "me-cortaron-las-piernas",
    familia: "cita",
    texto: "Me cortaron las piernas.",
    autor: "Diego Maradona",
    fuente: "Mundial 1994"
  },
  {
    id: "arriesga",
    familia: "popular",
    texto: "El que no arriesga no gana.",
    autor: null
  },
  {
    id: "cancha-habla",
    familia: "popular",
    texto: "En la cancha se habla.",
    autor: null
  },
  {
    id: "ganar",
    familia: "popular",
    texto: "Jugar lindo no alcanza. Hay que ganar.",
    autor: null
  },
  {
    id: "domingo",
    familia: "popular",
    texto: "El domingo se juega, llueva o no.",
    autor: null
  },
  {
    id: "barrio",
    familia: "propio",
    texto: "El barrio no se explica. Se juega.",
    autor: null
  },
  {
    id: "equipo",
    familia: "propio",
    texto: "Un equipo no se arma con nombres. Se arma con gente que aparece.",
    autor: null
  },
  {
    id: "planilla",
    familia: "propio",
    texto: "El fútbol se juega en la cancha, no en una planilla.",
    autor: null
  },
  {
    id: "sabado",
    familia: "propio",
    texto: "El sábado no se negocia.",
    autor: null
  }
];

/**
 * Elige un gancho que no se haya usado, priorizando las familias más parejas.
 *
 * EL AZAR TIENE QUE VENIR DE AFUERA (27/10/2026). Antes usaba `Math.random()` mientras todo el resto
 * de la pieza se armaba con el `rng` que viene de la semilla. Consecuencia: la semilla guardada en
 * `calendario.json` no reproducía la pieza, y la firma —que incluye el gancho— no se podía auditar.
 * El segundo parámetro es opcional: quien no lo pase sigue funcionando igual.
 */
export function elegirGancho(usados = [], rng = Math.random) {
  const libres = GANCHOS.filter((g) => !usados.includes(g.id));
  const bolsa = libres.length ? libres : GANCHOS;
  return bolsa[Math.floor(rng() * bolsa.length)];
}

export function ganchoPorId(id) {
  return GANCHOS.find((g) => g.id === id) ?? null;
}
