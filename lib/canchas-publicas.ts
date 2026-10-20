import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import type { ArenaVenue } from "@/lib/types";
import { getSupabaseEnv } from "@/lib/supabase/config";

/**
 * EL DIRECTORIO PUBLICO DE CANCHAS (20/10/2026).
 *
 * POR QUE EXISTE
 *
 * Hasta hoy la unica puerta a una cancha era su ficha (`/v/[slug]`), y a esa ficha se llegaba solo
 * si el dueño compartia el enlace. El directorio de la app vive en `/app?start=venues`, detras del
 * login, y `robots.txt` lo bloquea: para un buscador, Fulbito era una cancha. Un jugador que busca
 * "cancha de futbol 5 en Villa Allende" no encontraba nada.
 *
 * QUE SE LEE, Y QUE NO
 *
 * Se leen SOLO canchas verificadas, con el mismo criterio que la ficha publica y que el sitemap:
 * una cancha en revision o rechazada no existe para el publico. Si los tres lugares no coinciden,
 * el buscador recibe 404s y eso lastima mas que no tener directorio.
 *
 * POR QUE EL CLIENTE ES EL PUBLICO
 *
 * El cliente del servidor (`@/lib/supabase/server`) depende de `cookies()`, y eso vuelve dinamica
 * la pagina en cada pedido: adios al cache. Aca solo se leen datos publicos, asi que alcanza con la
 * clave publicable y la pagina se puede regenerar cada hora.
 *
 * SOBRE CIUDAD Y PROVINCIA
 *
 * `venues` NO tiene columna de ciudad ni de provincia. Tiene `neighborhood` (texto libre), direccion
 * y coordenadas. Por eso la agrupacion es por BARRIO y no se inventa una jerarquia que la base no
 * tiene. El dia que se agregue `city`, esta funcion es el unico lugar que hay que tocar.
 */

/* Los mismos campos que usa la ficha publica. Se repiten aca y no se importan de
   `lib/venue-public` para no arrastrar el cliente de servidor (que depende de `cookies()` y
   volveria dinamica esta pagina, que tiene que poder cachearse). */
const CAMPOS =
  "id,name,slug,neighborhood,address,phone,cover_url,logo_url,hero_url,card_url,marker_url,gallery_urls,latitude,longitude,price_per_hour,format_prices,surface,field_modes,open_hours,google_maps_url,verification_note,status,owner_id,amenities,slot_minutes";

function clientePublico() {
  const env = getSupabaseEnv();
  if (!env.configured || !env.url || !env.key) return null;
  return createClient(env.url, env.key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export const cargarCanchasPublicas = cache(async (): Promise<ArenaVenue[]> => {
  const supabase = clientePublico();
  if (!supabase) return [];

  const { data } = await supabase
    .from("venues")
    .select(CAMPOS)
    .eq("status", "verified")
    .order("name", { ascending: true })
    .limit(500);

  return (data as ArenaVenue[] | null) ?? [];
});

/** "Villa Allende" -> "villa-allende". Sin acentos, sin mayusculas, sin simbolos. */
export function barrioASlug(barrio: string) {
  return barrio
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type GrupoDeBarrio = { barrio: string; slug: string; canchas: ArenaVenue[] };

/**
 * Agrupa por barrio, de mayor a menor cantidad.
 *
 * El nombre que se muestra es el que escribio el dueño, no el slug: "Villa Allende" se lee bien en
 * un titulo, "villa-allende" es solo la direccion.
 */
export function agruparPorBarrio(canchas: ArenaVenue[]): GrupoDeBarrio[] {
  const mapa = new Map<string, GrupoDeBarrio>();

  for (const cancha of canchas) {
    const barrio = (cancha.neighborhood ?? "").trim();
    if (!barrio) continue;
    const slug = barrioASlug(barrio);
    if (!slug) continue;

    const actual = mapa.get(slug);
    if (actual) {
      actual.canchas.push(cancha);
    } else {
      mapa.set(slug, { barrio, slug, canchas: [cancha] });
    }
  }

  return [...mapa.values()].sort((a, b) => b.canchas.length - a.canchas.length || a.barrio.localeCompare(b.barrio, "es"));
}

export function canchasDelBarrio(canchas: ArenaVenue[], slug: string) {
  return canchas.filter((cancha) => barrioASlug(cancha.neighborhood ?? "") === slug);
}
