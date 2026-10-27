/*
 * EL ESTADO DE UNA PUBLICACIÓN, POR RED (27/10/2026)
 *
 * ===========================================================================
 * LOS DOS DEFECTOS QUE CIERRA
 * ===========================================================================
 * 1. DUPLICADO. `publicar-si-corresponde.mjs` escribía el estado recién al final. Si el proceso
 *    reventaba después de que Instagram ya había publicado —por ejemplo, en el reel de Facebook—,
 *    el estado no se escribía, la hora siguiente volvía a correr todo y **Instagram publicaba dos
 *    veces la misma pieza**. No hay forma de despublicar: el daño queda a la vista.
 *
 * 2. PÉRDIDA SILENCIOSA. El estado se decidía con una sola red:
 *
 *        const ok = /Instagram publicado/.test(salida);
 *
 *    Si Instagram salía y Facebook fallaba, `publicado: true` y la hora siguiente no hacía nada:
 *    Facebook no se reintentaba **nunca**. El día quedaba marcado como completo sin estarlo.
 *
 * ===========================================================================
 * LA REGLA
 * ===========================================================================
 *   `publicado`  → hay AL MENOS una red publicada. Es "no volver a correr": si es true, el orquestador
 *                  no republica, y `verificar.mjs` se encarga de gritar si falta algo.
 *   `completo`   → están TODAS las redes requeridas. Es el dato que dice si el día está bien.
 *
 * Se calcula desde la salida del publicador, que ya imprime una línea por red. Si el proceso muere,
 * el orquestador pasa igual la salida parcial (`error.stdout`) y el estado queda escrito: eso es lo
 * que evita el duplicado.
 */

export const REDES = ["ig", "fb"];

/** Lee la salida del publicador y devuelve el estado de cada red. Sin salida = ninguna red. */
export function leerRedes(salida = "") {
  const texto = String(salida ?? "");
  const redes = {};

  const ig = texto.match(/Instagram publicado:\s*(\d+)/);
  if (ig) redes.ig = { ok: true, id: ig[1] };
  /* Ojo con "Instagram: sin comentario.": es una publicación exitosa sin comentario, no un fallo. */
  else if (/Instagram falló|Instagram: no se pudo/i.test(texto)) redes.ig = { ok: false, motivo: "la API rechazó la publicación" };

  const reelIg = texto.match(/(?:Reel|Historia) de Instagram publicado:\s*(\d+)/);
  if (reelIg) redes.ig_reel = { ok: true, id: reelIg[1] };

  const fb = texto.match(/Facebook publicado:\s*(\d+)/);
  if (fb) redes.fb = { ok: true, id: fb[1] };
  else if (/Facebook falló/i.test(texto)) redes.fb = { ok: false, motivo: "la API rechazó la publicación" };

  const reelFb = texto.match(/Reel de Facebook publicado:\s*(\d+)/);
  if (reelFb) redes.fb_reel = { ok: true, id: reelFb[1] };

  return redes;
}

/** ¿Hay al menos una red publicada? Si sí, no se vuelve a correr: republicar no tiene vuelta atrás. */
export function hayAlgoPublicado(redes = {}) {
  return Object.values(redes).some((red) => red?.ok);
}

/** ¿Están todas las redes requeridas? Este es el dato que dice si el día quedó completo. */
export function estaCompleto(redes = {}) {
  return REDES.every((red) => redes[red]?.ok);
}

/** Las redes requeridas que faltan, para poder nombrarlas en el aviso. */
export function redesQueFaltan(redes = {}) {
  return REDES.filter((red) => !redes[red]?.ok);
}
