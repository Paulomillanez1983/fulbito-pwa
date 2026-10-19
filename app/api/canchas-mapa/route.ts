import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/*
  EL MAPA PÚBLICO, PARA MILES DE CANCHAS (18/10/2026)
  ===================================================

  QUE PASABA
  ----------
  El mapa ya sabía agrupar: usa el clustering nativo de MapLibre, dibuja un puñado de círculos en vez
  de miles de nodos y actualiza con `setData` sin reconstruirse. El problema no era el mapa, era de
  dónde salían los datos: la pantalla carga las canchas junto con todo lo demás (`arena-data`), con un
  tope de **200 para un visitante y 600 con sesión**. Con miles de canchas publicadas, el mapa iba a
  mostrar siempre las primeras 200 — y encima esas 200 viajaban en el payload de la app, que es lo que
  hace lenta la primera pantalla.

  QUE HACE ESTO
  -------------
  Un endpoint aparte, que se pide SOLO cuando alguien abre la vista Mapa, y que devuelve lo mínimo
  para dibujar: id, nombre, slug y coordenadas. Nada de precios, fotos ni horarios. Así el mapa puede
  tener miles de puntos sin engordar la app, y la lista sigue cargando lo suyo.

  Lee en páginas de 1000 porque el tope por request de PostgREST es 1000: pedir "todo" en una sola
  consulta devuelve las primeras mil y el resto desaparece sin ningún error.
*/

export const revalidate = 300;

const POR_PAGINA = 1000;
const TOPE = 5000;

type FilaMapa = {
  id: string;
  name: string;
  slug: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
};

export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ venues: [], total: 0, error: "sin conexion" }, { status: 503 });
  }
  const filas: FilaMapa[] = [];

  for (let desde = 0; desde < TOPE; desde += POR_PAGINA) {
    const { data, error } = await supabase
      .from("venues")
      .select("id,name,slug,latitude,longitude")
      .eq("status", "verified")
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .order("created_at", { ascending: false })
      .range(desde, Math.min(desde + POR_PAGINA - 1, TOPE - 1));

    if (error) {
      return NextResponse.json({ venues: filas, total: filas.length, error: error.message }, { status: 500 });
    }
    if (!data?.length) break;
    filas.push(...(data as FilaMapa[]));
    if (data.length < POR_PAGINA) break;
  }

  const venues = filas
    .map((fila) => ({
      id: fila.id,
      name: fila.name,
      slug: fila.slug,
      latitude: Number(fila.latitude),
      longitude: Number(fila.longitude)
    }))
    .filter(
      (venue) =>
        Number.isFinite(venue.latitude) &&
        Number.isFinite(venue.longitude) &&
        Math.abs(venue.latitude) <= 90 &&
        Math.abs(venue.longitude) <= 180
    );

  return NextResponse.json(
    { venues, total: venues.length },
    { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
