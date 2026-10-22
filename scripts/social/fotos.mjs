/**
 * ELEGIR LA FOTO SIN REPETIR (22/10/2026).
 *
 * El 22/10 la publicación salió con la misma foto del día anterior. La causa no era el azar: el motor
 * marcaba como "usada" toda foto que alguna vez hubiera aparecido. Con 19 fotos y más de 140 piezas,
 * todas estaban usadas, así que la lista de libres quedaba vacía y el respaldo elegía siempre la
 * primera del pilar. De ahí en adelante, la misma imagen todos los días.
 *
 * La regla correcta no es "nunca usada" sino "no usada hace poco". Con una ventana de las últimas
 * doce piezas hay variedad indefinida: siempre quedan fotos afuera de la ventana, aunque el historial
 * crezca para siempre.
 */

/** Cuántas piezas hacia atrás no se puede repetir una foto. */
export const VENTANA_SIN_REPETIR = 12;

/**
 * Devuelve el nombre del archivo de foto.
 *
 * @param {object} opciones
 * @param {string[]} opciones.delPilar      fotos que corresponden al pilar de la pieza
 * @param {string[]} opciones.todas         todas las fotos disponibles
 * @param {Record<string,string>} opciones.genero  foto → "mujeres" | "hombres" | "mixto"
 * @param {string} opciones.atrasado        género con menos presencia reciente
 * @param {string[]} opciones.recientes     fotos de las últimas piezas
 * @param {() => number} opciones.rng
 */
export function elegirFoto({ delPilar, todas, genero, atrasado, recientes, rng }) {
  const reciente = new Set(recientes.filter(Boolean));
  const libre = (foto) => !reciente.has(foto);

  const delPilarLibres = delPilar.filter(libre);
  const delGeneroLibres = todas.filter((f) => libre(f) && (genero[f] === atrasado || genero[f] === "mixto"));
  const libres = todas.filter(libre);

  const preferidas = delPilarLibres.filter((f) => genero[f] === atrasado || genero[f] === "mixto");
  const candidatas = [preferidas, delGeneroLibres, delPilarLibres, libres, todas].find((lista) => lista.length) ?? [];

  return candidatas[Math.floor(rng() * candidatas.length)];
}
