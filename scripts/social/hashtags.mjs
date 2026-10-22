/**
 * HASHTAGS (21/10/2026).
 *
 * Tres decisiones, con lo que se sabe hoy:
 *
 * 1. **Cuatro, no treinta.** Los estudios de 2025-2026 muestran mejor alcance con pocos y muy
 *    relevantes que con la lista larga.
 * 2. **Específicos y locales.** "#futbol" compite con millones; "#torneosbarriales" con miles.
 * 3. **Nada de vocabulario promocional.** "#sorteo", "#premio" o "#rifa" acercan la publicación a la
 *    política de promociones y ya nos costó un aviso.
 *
 * Antes de sumar uno nuevo conviene buscarlo en la app: si no muestra publicaciones recientes, está
 * restringido.
 */

const BASE = ["#fulbitoarena", "#futbolcordoba"];

const POR_PILAR = {
  organizador: ["#torneosbarriales", "#futbolamateur"],
  club: ["#clubdefutbol", "#futbolamateur"],
  escuela: ["#escueladefutbol", "#futbolinfantil"],
  federacion: ["#ligadefutbol", "#futbolamateur"],
  equipo: ["#equipodebarrio", "#futbolamateur"],
  jugador: ["#futbol5", "#jugardefutbol"],
  femenino: ["#futbolfemenino", "#futbolfemeninoargentina"],
  cancha: ["#canchasdefutbol", "#futbol5"],
  profe: ["#profedefutbol", "#entrenadordefutbol"],
  plataforma: ["#futbolamateur", "#futbolcordoba"]
};

/**
 * Devuelve hasta cuatro etiquetas: dos de marca y dos del pilar.
 *
 * Sin repetidas. Antes, cuando el pilar compartía una etiqueta con la base (plataforma repite
 * `#futbolcordoba`), se publicaba dos veces la misma y quedaban tres útiles en lugar de cuatro.
 */
export function hashtagsDe(pilar) {
  const propios = POR_PILAR[pilar] ?? ["#futbolamateur", "#futbol5"];
  return [...new Set([...BASE, ...propios])].slice(0, 4).join(" ");
}
