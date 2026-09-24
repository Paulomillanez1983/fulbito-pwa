/**
 * El icono de profesor, en un solo lugar.
 *
 * POR QUE ES UN MODULO Y NO UNA CONSTANTE SUELTA
 * ----------------------------------------------
 * El birrete es "profe" en toda la app: la pestaña Profes, el marcador del mapa, la franja del
 * directorio y la tarjeta de captacion. Si cada pantalla lo dibuja por su cuenta, el dia que el
 * icono cambie —o que llegue el icono propio de la marca— quedan cuatro dibujos distintos y el que
 * mira deja de reconocer que los cuatro son lo mismo. Se cambia aca y cambia en todos lados.
 *
 * Va como texto y no como componente porque el marcador del mapa se arma con DOM y no con React.
 *
 * REGLAS DEL ICONO (para no romperlo al usarlo)
 * ---------------------------------------------
 * - El birrete dice CATEGORIA (es profe). La foto dice QUIEN. Van juntos cuando hay foto; cuando no
 *   hay, el birrete con las iniciales alcanza para que el marcador siga siendo de profesor.
 * - Nunca suelto sobre el mapa: sobre la cartografia clara se pierde. Siempre adentro de un disco
 *   con fondo propio, que es lo que lo hace legible en cualquier zona del mapa.
 * - El dibujo va de 13 a 14 px adentro de un disco de 23 a 24 px. Mas chico no se lee con el celular
 *   en la mano, que es como se mira un mapa en la calle.
 * - El marcador completo no baja de 44 px de lado: es el minimo que se puede tocar con el dedo sin
 *   pelearse con el mapa.
 * - Color: violeta de la marca sobre fondo oscuro, o el icono claro sobre violeta. El dorado queda
 *   para las sedes, para que en el mismo mapa se distinga quien ENSENA de donde se JUEGA.
 */
export const PROFESSOR_ICON_SVG = [
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
  '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />',
  '<path d="M22 10v6" />',
  '<path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />',
  "</svg>"
].join("");
