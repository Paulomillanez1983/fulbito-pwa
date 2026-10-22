/**
 * EL HORARIO: SORTEARLO, Y QUE SE CUMPLA (22/10/2026).
 *
 * El 22/10 la pieza se sorteó a las 00:00 y no salió nunca. La generación debía correr a las 00:01,
 * pero GitHub la atrasó hasta las 05:29: cuando la pieza existió, su hora ya había pasado. El publicador
 * compara hora contra hora, así que siguió esperando una hora que no iba a volver.
 *
 * Dos reglas, una para cada lado del problema:
 *
 *   - Al generar (`horaPorDelante`): la hora sorteada tiene que estar por delante. Si la generación
 *     corre tarde, se vuelve a sortear entre las horas que quedan del día. Así nunca se programa una
 *     pieza para un momento que ya pasó.
 *   - Al publicar (`decidir`): si la hora ya pasó y la pieza no salió, se publica en la siguiente
 *     pasada. Un atraso de GitHub no puede costar el día entero. Pasado el tope, se descarta: publicar
 *     a las once de la noche algo programado para las nueve de la mañana no es recuperar, es ensuciar
 *     la medición.
 *
 * Todo se mide en minutos desde la medianoche argentina. El servidor de GitHub corre en UTC, así que
 * nunca se usan las horas locales del sistema: se calculan sobre la marca de tiempo.
 */

/** No se programa nada a menos de una hora de distancia: el publicador pasa una vez por hora. */
export const MARGEN_MINUTOS = 60;

/**
 * Más atraso que esto ya no es recuperar una publicación: es publicar a destiempo.
 *
 * Doce horas cubre el caso real: la pieza de la trasnoche (00:00) generada con atraso se recupera en
 * la primera pasada de la mañana (09:05). El atraso queda anotado en `publicado.json`, así la medición
 * de horarios sabe que esa publicación no salió en su hora.
 */
export const TOPE_RECUPERO_MINUTOS = 12 * 60;

export function minutosDe(hora) {
  const [h, m] = String(hora ?? "00:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/**
 * Qué hacer con una pieza cuyas hora y momento actual se conocen.
 * Devuelve `esperar`, `publicar` o `tarde`.
 */
export function decidir(horaPieza, minutosAhora, { forzar = false, tope = TOPE_RECUPERO_MINUTOS } = {}) {
  if (forzar) return { accion: "publicar", atraso: 0, forzado: true };
  const atraso = minutosAhora - minutosDe(horaPieza);
  if (atraso < 0) return { accion: "esperar", atraso };
  if (atraso > tope) return { accion: "tarde", atraso };
  return { accion: "publicar", atraso };
}

/**
 * Devuelve la hora que se va a usar. Si la sorteada todavía sirve, la devuelve tal cual (`null`).
 * Si ya pasó, sortea otra entre las que quedan por delante.
 */
export function horaPorDelante(hora, minutosAhora, rng, candidatas) {
  if (minutosDe(hora) > minutosAhora + MARGEN_MINUTOS) return null;
  const libres = candidatas.filter((c) => minutosDe(c) > minutosAhora + MARGEN_MINUTOS);
  if (!libres.length) return null;
  return libres[Math.floor(rng() * libres.length)];
}

/** La hora argentina, sin depender de la zona del servidor. */
export function ahoraArgentina(ahora = new Date()) {
  const arg = new Date(ahora.getTime() - 3 * 60 * 60 * 1000);
  const dos = (n) => String(n).padStart(2, "0");
  return {
    fecha: `${arg.getUTCFullYear()}-${dos(arg.getUTCMonth() + 1)}-${dos(arg.getUTCDate())}`,
    hora: dos(arg.getUTCHours()),
    minutos: arg.getUTCHours() * 60 + arg.getUTCMinutes()
  };
}
