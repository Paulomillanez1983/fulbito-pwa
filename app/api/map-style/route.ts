import { NextResponse } from "next/server";

/**
 * El estilo del mapa base, con los negocios de todo el mundo afuera.
 *
 * Fulbito es un mapa DE SU RUBRO: clubes, escuelas, federaciones y profes. El estilo publico de
 * OpenFreeMap (Liberty) trae, ademas de las calles, los puntos de interes de OpenStreetMap:
 * restaurantes, bancos, kioscos, hoteles. Eso es ruido que compite con lo unico que queremos que
 * se vea, y es exactamente el problema que se resuelve con un estilo propio.
 *
 * En vez de bajar el estilo, editarlo a mano y versionar un JSON de 43 KB que despues se
 * desactualiza solo, se pide al origen, se le sacan las capas de POI y se sirve. Asi el dia que
 * OpenFreeMap agregue o cambie calles, nosotros seguimos al dia sin tocar nada.
 *
 * Que se saca y que no:
 *  - `poi_r1`, `poi_r7`, `poi_r20`: los puntos de interes por nivel de zoom. Son "el mundo de
 *    todos" (comercios y servicios). Se van.
 *  - `poi_transit`: paradas de colectivo y estaciones. Se van: no son de nuestro rubro.
 *  - `airport`: tampoco.
 *  - El resto (calles, barrios, agua, limites, parques, numeracion) SE QUEDA: sin eso el mapa
 *    deja de servir para orientarse, que es para lo que esta.
 *
 * La atribucion NO se toca: el estilo sigue declarando su fuente y sus creditos. Es obligatoria
 * para OpenFreeMap, OpenMapTiles y OpenStreetMap, y ademas el mapa la vuelve a declarar por su
 * lado. Quitarla seria incumplir la licencia.
 */

const ESTILO_ORIGEN = "https://tiles.openfreemap.org/styles/liberty";

/** Las capas de "el mundo de todos" que no van en un mapa de nuestro rubro. */
const CAPAS_QUE_NO_VAN = /^(poi_r\d+|poi_transit|airport)$/;

/** El estilo cambia muy poco: se guarda doce horas para no pedirlo en cada apertura del mapa. */
const TTL_MS = 12 * 60 * 60 * 1000;

const CABECERAS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=43200, stale-while-revalidate=86400"
} as const;

let guardado: { cuerpo: string; expira: number } | null = null;

export async function GET() {
  const ahora = Date.now();
  if (guardado && guardado.expira > ahora) {
    return new NextResponse(guardado.cuerpo, { headers: CABECERAS });
  }

  try {
    const respuesta = await fetch(ESTILO_ORIGEN, { cache: "no-store" });
    if (!respuesta.ok) throw new Error(`El estilo respondio ${respuesta.status}`);

    const estilo = await respuesta.json();
    const capas: Array<{ id?: string }> = Array.isArray(estilo?.layers) ? estilo.layers : [];

    // Si el dia de manana el origen cambia de forma y no queda ninguna capa, se sirve el original:
    // un mapa con negocios de mas es mejor que un mapa en blanco.
    if (capas.length) {
      estilo.layers = capas.filter((capa) => !CAPAS_QUE_NO_VAN.test(String(capa?.id ?? "")));
      const cuerpo = JSON.stringify(estilo);
      guardado = { cuerpo, expira: ahora + TTL_MS };
      return new NextResponse(cuerpo, { headers: CABECERAS });
    }
  } catch {
    // Sin estilo no hay mapa. Se cae al original de OpenFreeMap: peor, pero es un mapa.
    return NextResponse.redirect(ESTILO_ORIGEN, 307);
  }

  return NextResponse.redirect(ESTILO_ORIGEN, 307);
}
