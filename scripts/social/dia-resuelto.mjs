/**
 * ¿ESTA FECHA YA ESTÁ GENERADA? (28/10/2026)
 *
 * QUÉ RESUELVE. El 28/10 la pieza del día se generó dos veces: la disparó el Worker a las 00:05 y el
 * cron de GitHub, que llegó seis horas y media tarde, la volvió a generar a las 06:30. La segunda
 * reescribió el calendario con OTRA pieza —cambió el tema y cambió la hora— después de que alguien pudo
 * haberla aprobado. Quedaron las dos completas en disco y 52 MB de material que nadie va a usar.
 *
 * POR QUÉ NO ALCANZA CON "SI ESTÁ EN EL CALENDARIO, NO HACER NADA". Porque una pieza puede figurar en el
 * calendario y no tener videos: el 27/10 la corrida terminó en verde con CERO reels. Esa fecha NO está
 * resuelta; hay que rehacerla. Por eso se piden las dos cosas:
 *
 *   1. la pieza en el calendario, y
 *   2. el SVG en disco, y
 *   3. los videos obligatorios en disco (la lista vive en `videos-obligatorios.mjs`).
 *
 * Si falta cualquiera, devuelve `null` y el generador hace su trabajo: es la respuesta segura, porque
 * rehacer cuesta minutos y publicar una pieza sin video cuesta el día.
 *
 * El nombre base sale del `slug` que el calendario guarda desde el 27/10. Las piezas viejas no lo
 * tienen: en ese caso se deduce del SVG, que es de donde salió.
 */
import { videosQueFaltan } from "./videos-obligatorios.mjs";

/**
 * @param {object} opciones
 * @param {object} opciones.calendario  contenido de `calendario.json`
 * @param {string} opciones.fecha       "2026-10-28"
 * @param {(ruta: string) => boolean} opciones.existe  inyectable para probar sin tocar el disco
 * @param {(ruta: string) => string} [opciones.rutaDe] traduce una ruta relativa del repo a absoluta
 * @returns {{previa: object, base: string} | null}
 */
export function diaYaResuelto({ calendario, fecha, existe, rutaDe = (ruta) => ruta }) {
  const previa = calendario?.dias?.[fecha]?.[0];
  if (!previa) return null;

  const base = previa.slug ?? String(previa.archivo ?? "").split("/").pop()?.replace(/\.svg$/, "");
  if (!base) return null;

  if (!previa.archivo || !existe(rutaDe(previa.archivo))) return null;

  const faltan = videosQueFaltan(base, (archivo) => existe(rutaDe(`contenido/reels/${archivo}`)));
  if (faltan.length) return null;

  return { previa, base };
}
