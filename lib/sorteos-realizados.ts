/*
 * Import relativo y de tipos: este archivo tiene que poder leerse con `node --test` sin que nadie resuelva
 * los alias `@/...` del proyecto.
 */
import type { ArenaTournamentDraw } from "./types.ts";

/**
 * LOS SORTEOS QUE YA SE HICIERON, Y EL SHOW QUE QUEDO DE CADA UNO.
 *
 * LO QUE PIDIO EL DUEÑO, 07/10/2026:
 *
 *     "Y la parte del sorteo: si el sorteo se hizo y no hay ningun sorteo pendiente, ocultamos. Lo unico que
 *      dejamos es 'ver el show del sorteo'. Dejar un boton 'ver sorteos realizados', entonces el usuario
 *      presiona y se van a desplegar los sorteos que se hayan realizado, un selector donde va a poder
 *      seleccionar y va a poder presionar 'ver', y ahi se va a ver la transmision del sorteo. Tambien
 *      podemos incorporar -como lo hacemos con el replay- que nos lleve al canal donde se realizo el sorteo
 *      y lo vea: en los canales de Fulbito TV, de Kick o de YouTube."
 *
 * POR QUE NO HAY QUE INVENTAR NINGUN VIDEO
 *
 * Cada sorteo guardado YA trae su enlace: `youtube_watch_url`, que es el vivo del show tal como quedo en el
 * canal. La pantalla hasta hoy lo usaba para un solo enlace -"Ver el sorteo completo en Fulbito TV"- del
 * sorteo del torneo activo. Lo que faltaba no era el dato, era poder elegir ENTRE los sorteos: con un
 * torneo por temporada y varias temporadas, el enlace del activo tapa todos los anteriores.
 *
 * EL SHOW NO SE GUARDA EN FULBITO
 *
 * El video vive en el canal -Fulbito TV, Kick o YouTube-, y aca solo se guarda la direccion. Es la misma
 * decision que con el replay de un amistoso: la app no aloja video, lo senala. Por eso un sorteo hecho sin
 * transmision no tiene enlace, y la pantalla tiene que poder decir eso en vez de ofrecer un boton que no
 * lleva a ningun lado.
 */

export type SorteoRealizado = {
  id: string;
  torneoId: string;
  /** Cuando se hizo, en ISO. La pantalla lo corta a dd/mm sin formatear con locale, para no romper la
   *  hidratacion: el servidor y el navegador tienen que escribir lo mismo. */
  creadoEl: string;
  /** Cuantos equipos entraron al bolillero. */
  equipos: number;
  /** El vivo del show en el canal. `null` si ese sorteo no se transmitio. */
  videoUrl: string | null;
};

/** Un sorteo se puede mostrar cuando termino. Uno cancelado no es un show: es un intento que se aborto. */
export function sorteosRealizados(draws: ArenaTournamentDraw[]): SorteoRealizado[] {
  return draws
    .filter((draw) => draw.status === "completed")
    .map((draw) => ({
      creadoEl: draw.created_at,
      equipos: draw.teams_snapshot?.length ?? 0,
      id: draw.id,
      torneoId: draw.tournament_id,
      videoUrl: (draw.youtube_watch_url ?? "").trim() || null
    }))
    .sort((a, b) => (a.creadoEl < b.creadoEl ? 1 : a.creadoEl > b.creadoEl ? -1 : 0));
}

/** El mas reciente CON video: es el que contesta el boton "Ver el show del sorteo". */
export function ultimoSorteoConVideo(draws: ArenaTournamentDraw[]) {
  return sorteosRealizados(draws).find((sorteo) => sorteo.videoUrl) ?? null;
}

/**
 * SI EL SORTEO DE ESE TORNEO YA SE HIZO.
 *
 * Es la condicion que pidio el dueño para achicar el bloque: "si el sorteo se hizo y no hay ningun sorteo
 * pendiente, ocultamos". Se mira SOLO el torneo que se esta mostrando, porque el bloque habla de ese: que
 * otro torneo tenga su sorteo hecho no dice nada del que esta en pantalla.
 */
export function sorteoDelTorneoYaSeHizo(draws: ArenaTournamentDraw[], torneoId: string) {
  return draws.some((draw) => draw.tournament_id === torneoId && draw.status === "completed");
}

/**
 * EN QUE CANAL ESTA EL SHOW: YOUTUBE O KICK.
 *
 * El dueño lo subrayo el 07/10/2026: "youtube o kick ojo". Y tiene razon en subrayarlo, porque el nombre de
 * la columna miente un poco: el enlace del show se guarda en `youtube_watch_url` aunque el vivo haya salido
 * por Kick -la columna se llamo asi cuando el unico canal era YouTube, y renombrarla es una migracion que
 * no hace falta para mostrar un boton-. Entonces el canal NO se puede deducir del nombre del campo: se mira
 * el enlace.
 *
 * Se devuelve `null` cuando no se reconoce, y ahi el boton dice "Ver el show del sorteo" sin nombrar canal.
 * Prometer un canal equivocado es peor que no nombrarlo.
 */
export function proveedorDelShow(url: string | null): "kick" | "youtube" | null {
  const enlace = String(url ?? "")
    .trim()
    .toLowerCase();
  if (!enlace) return null;
  if (enlace.includes("kick.com")) return "kick";
  if (enlace.includes("youtube.com") || enlace.includes("youtu.be")) return "youtube";
  return null;
}

/** El texto del boton: nombra el canal cuando se lo reconoce, y no lo inventa cuando no. */
export function etiquetaDelShow(url: string | null) {
  const proveedor = proveedorDelShow(url);
  if (proveedor === "kick") return "Ver el show en Kick";
  if (proveedor === "youtube") return "Ver el show en YouTube";
  return "Ver el show del sorteo";
}

/** `dd/mm` a partir del ISO, cortado y no formateado: sin locale, la hidratacion no puede discrepar. */
export function diaDelSorteo(creadoEl: string) {
  const [anio, mes, dia] = String(creadoEl).slice(0, 10).split("-");
  if (!anio || !mes || !dia) return "";
  return `${dia}/${mes}`;
}
