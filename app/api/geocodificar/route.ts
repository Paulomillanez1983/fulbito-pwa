import { NextResponse, type NextRequest } from "next/server";

/**
 * DE UNA DIRECCION A UN PUNTO EN EL MAPA (17/10/2026).
 *
 * POR QUE EXISTE
 *
 * Medido en el telefono: el mapa del alta de cancha ARRANCABA EN CABA (-34,6037 / -58,3816) para una
 * cancha de Villa Allende. El dueño tenia que arrastrar el pin media provincia, o tocar el mapa a
 * ojo. La pantalla ya le pide el domicilio —esa es toda la informacion que hace falta— y no lo usaba
 * para nada.
 *
 * Es el hermano de `app/api/reverse-geocode/route.ts`, con el mismo proveedor y el mismo criterio:
 * Nominatim, con User-Agent identificable, cacheado un dia. La diferencia es el sentido.
 *
 * POR QUE UN ENDPOINT Y NO LLAMAR A NOMINATIM DESDE EL NAVEGADOR
 *
 * Nominatim exige un User-Agent que identifique la aplicacion y limita por IP. Desde el navegador no
 * se puede mandar el User-Agent, y ademas quedaria expuesta la politica de uso. Del lado del servidor
 * se cumple, y la cache de Next evita repetir la consulta para la misma direccion.
 */

type NominatimSearchResult = {
  lat?: string;
  lon?: string;
  display_name?: string;
  address?: {
    road?: string;
    suburb?: string;
    neighbourhood?: string;
    quarter?: string;
    city_district?: string;
    city?: string;
    town?: string;
    village?: string;
  };
};

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const direccion = (url.searchParams.get("q") ?? "").trim();
  const barrio = (url.searchParams.get("barrio") ?? "").trim();

  /*
   * Un minimo de 5 caracteres no es capricho: con menos, Nominatim devuelve cualquier cosa y el pin
   * salta a otra provincia. Preferimos no ubicar antes que ubicar mal.
   */
  if (direccion.length < 5) {
    return NextResponse.json({ error: "Escribi la calle y el numero" }, { status: 400 });
  }

  const consulta = [direccion, barrio].filter(Boolean).join(", ");

  const params = new URLSearchParams({
    format: "jsonv2",
    q: consulta,
    addressdetails: "1",
    limit: "1",
    "accept-language": "es"
  });

  let response: Response;
  try {
    response = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: {
        "User-Agent": "Fulbito Arena PWA contact: https://fulbitoarena.com.ar",
        Referer: "https://fulbitoarena.com.ar"
      },
      next: { revalidate: 60 * 60 * 24 }
    });
  } catch {
    return NextResponse.json({ error: "No pudimos consultar el mapa" }, { status: 502 });
  }

  if (!response.ok) {
    return NextResponse.json({ error: "No pudimos consultar el mapa" }, { status: 502 });
  }

  const resultados = (await response.json().catch(() => [])) as NominatimSearchResult[];
  const primero = Array.isArray(resultados) ? resultados[0] : undefined;

  const latitud = Number(primero?.lat);
  const longitud = Number(primero?.lon);

  if (!primero || !Number.isFinite(latitud) || !Number.isFinite(longitud)) {
    /* Vacio y no error: la direccion simplemente no esta en el mapa. La pantalla lo dice y deja
       ubicar a mano, que sigue siendo un camino valido. */
    return NextResponse.json(
      { encontrada: false, motivo: "No encontramos esa direccion en el mapa" },
      { headers: { "Cache-Control": "public, s-maxage=3600" } }
    );
  }

  const partes = primero.address ?? {};
  const barrioDelMapa =
    partes.suburb ??
    partes.neighbourhood ??
    partes.quarter ??
    partes.city_district ??
    partes.city ??
    partes.town ??
    partes.village ??
    "";

  return NextResponse.json(
    {
      encontrada: true,
      latitude: Number(latitud.toFixed(6)),
      longitude: Number(longitud.toFixed(6)),
      neighborhood: barrioDelMapa,
      displayName: primero.display_name ?? consulta,
      attribution: "OpenStreetMap / Nominatim"
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800"
      }
    }
  );
}
