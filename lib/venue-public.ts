import { cache } from "react";
import type { ArenaVenue } from "@/lib/types";
import { venueSurfaceSummary, venueSurfacesFromStored } from "@/lib/venue-options";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { venuePriceSummary } from "@/lib/venues/public-venue";

/**
 * Lo que comparten la ficha publica de una cancha y su tarjeta para compartir.
 *
 * ESTE MODULO ES DELGADO A PROPOSITO. Casi todo lo que necesita una cancha ya existia en
 * `lib/venues/public-venue.ts` —el precio, la foto, el enlace de Maps y el de WhatsApp— porque la
 * app ya mostraba canchas en el directorio. Escribir una segunda version de esas funciones habria
 * creado DOS verdades sobre la misma cancha: la del directorio y la de la ficha, que se separan en
 * cuanto alguien cambia una y no la otra. Aca vive solo lo que es exclusivo de la ficha publica: la
 * lectura por slug y los textos del enlace compartido.
 *
 * POR QUE EXISTE LA FICHA
 *
 * Un profe, un club, una escuela o una federacion ya tienen la suya en `/p/[slug]`: pegan el enlace
 * en su estado de WhatsApp y el que lo abre ve quien es, donde queda y como escribirle. Una cancha no
 * tenia nada: fuera de la app era invisible. Y la cancha es el actor que mas gente mueve —cada
 * amistoso, cada liga y cada torneo pasa por una— asi que era la que mas perdia por no tener ficha.
 */

export const CAMPOS =
  /* `owner_id` no se muestra nunca: se lee para poder distinguir al dueño del visitante, porque la
     ficha es publica y hay cosas que solo le corresponden al dueño de la cancha. */
  "id,name,slug,neighborhood,address,phone,cover_url,logo_url,hero_url,card_url,marker_url,gallery_urls,latitude,longitude,price_per_hour,format_prices,surface,field_modes,open_hours,google_maps_url,verification_note,status,owner_id,amenities";

export type CargaCancha = { cancha: ArenaVenue | null; configurado: boolean };

/**
 * Una sola lectura por pedido.
 *
 * El titulo (para la vista previa de WhatsApp) y la pagina necesitan la misma cancha. Sin `cache`
 * serian dos consultas por cada visita, y esta pagina se visita mucho: cada enlace compartido es una.
 */
export const cargarCanchaPublica = cache(async (slug: string): Promise<CargaCancha> => {
  const env = getSupabaseEnv();
  if (!env.configured) return { cancha: null, configurado: false };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { cancha: null, configurado: false };

  /* Solo canchas verificadas, igual que las fichas de profes: una cancha en revision o rechazada no
     existe para el publico. La RLS de `venues` permite leer todo (`public can read venues`), asi que
     este filtro es el que decide: no alcanza con confiar en una sola capa. */
  const { data } = await supabase
    .from("venues")
    .select(CAMPOS)
    .eq("slug", slug)
    .eq("status", "verified")
    .maybeSingle();

  return { cancha: (data as ArenaVenue | null) ?? null, configurado: true };
});

/** El titulo del enlace. Empieza por el nombre: el que lo recibe quiere saber QUE le pasan. */
export function tituloDe(cancha: ArenaVenue) {
  return `${cancha.name} · Cancha de fútbol en ${cancha.neighborhood}`;
}

/**
 * El texto de la vista previa.
 *
 * Se arma con lo que hace decidir a alguien: la cancha, el barrio y cuanto sale. El precio va porque
 * es LA pregunta de quien busca donde jugar, y esconderlo solo consigue que pregunte por WhatsApp
 * para averiguarlo — que es exactamente el paso que esta ficha existe para ahorrar.
 */
export function descripcionDe(cancha: ArenaVenue) {
  const precio = venuePriceSummary(cancha);
  const partes = [
    `Cancha en ${cancha.neighborhood}`,
    venueSurfaceSummary(cancha.field_modes, cancha.surface),
    precio && precio !== "Consultar" ? `${precio} el turno` : null
  ].filter(Boolean);
  return `${partes.join(" · ")}. Consultá disponibilidad por WhatsApp.`;
}

/**
 * Los formatos que acepta la cancha, en texto y uno por uno.
 *
 * Se apoya en `venueSurfacesFromStored`, que ya sabe leer el formato de las dos formas en que la base
 * lo guarda. Escribir el parseo de nuevo aca seria la clase de duplicacion que un dia muestra "Fútbol
 * 11" en el directorio y nada en la ficha.
 */
export function formatosDe(cancha: ArenaVenue) {
  return venueSurfacesFromStored(cancha.field_modes, cancha.surface).map((modo) =>
    modo.replace("v", " vs ")
  );
}
