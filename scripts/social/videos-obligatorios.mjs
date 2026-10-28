/**
 * QUÉ VIDEOS TIENE QUE TENER UNA PIEZA (28/10/2026)
 *
 * UN SOLO DUEÑO. La misma lista la usan dos decisiones distintas:
 *
 *   - `aprobar-auto.mjs`  → para aprobar la pieza antes de publicarla.
 *   - `dia-resuelto.mjs`  → para decidir si una fecha ya está generada y no hay que rehacerla.
 *
 * Si estuviera escrita en los dos lados, un día uno pediría cuatro videos y el otro tres, y el sistema
 * quedaría en un estado imposible de explicar: la pieza se regeneraría para siempre porque la guarda
 * pide un video que el generador ya no produce. Ya pasó con otras reglas duplicadas en este repo.
 *
 * CRITERIO. Obligatorios: el reel de Instagram/Facebook, el de Facebook, el Short 9:16 y el 16:9.
 * TikTok NO es obligatorio: está apagado por falta de refresh token, y exigirlo dejaría cualquier día
 * sin aprobar y sin poder considerarse generado, por una red que no publica.
 *
 * Cada entrada es `[cómo se llama en el log, cómo se arma el nombre del archivo]`. El nombre base es el
 * `slug` de la pieza: `reel-2026-10-28-femenino-crecimiento-a9f8.mp4`.
 */
export const VIDEOS_OBLIGATORIOS = [
  ["Instagram y Facebook · reel", (base) => `reel-${base}.mp4`],
  ["Facebook · reel propio", (base) => `reel-fb-${base}.mp4`],
  ["YouTube · Short 9:16", (base) => `reel-yt-${base}.mp4`],
  ["YouTube · 16:9", (base) => `reel-tv-${base}.mp4`]
];

/** El de TikTok: se informa, no bloquea. */
export const VIDEO_DE_TIKTOK = ["TikTok · reel propio", (base) => `reel-tk-${base}.mp4`];

/**
 * Los que faltan, con su nombre legible.
 * `existe` recibe **el nombre del archivo**, no la ruta: quién sabe en qué carpeta viven los reels es el
 * que llama (`dia-resuelto.mjs`). Se inyecta para poder probar sin tocar el disco.
 */
export function videosQueFaltan(base, existe) {
  return VIDEOS_OBLIGATORIOS.filter(([, armar]) => !existe(armar(base))).map(([nombre]) => nombre);
}
