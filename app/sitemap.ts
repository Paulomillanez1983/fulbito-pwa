import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { barrioASlug } from "@/lib/canchas-publicas";
import { siteUrl } from "@/lib/site";
import { getSupabaseEnv } from "@/lib/supabase/config";

/**
 * EL MAPA DEL SITIO
 *
 * No existia: `/sitemap.xml` respondia 404. Se arma con las paginas fijas publicas MAS las fichas
 * publicas que hoy estan publicadas de verdad.
 *
 * LAS FICHAS SE LEEN DE LA BASE CON EL MISMO FILTRO QUE USA CADA PAGINA. Esto no es un detalle: si
 * el sitemap listara fichas que la pagina despues no encuentra, el buscador recibiria 404s y eso
 * lastima mas que no tener sitemap. Por eso los filtros son los mismos, copiados de la fuente:
 *
 *   - Profe  -> `lib/professor-public.ts`:  status = "verified"
 *   - Cancha -> `lib/venue-public.ts`:      status = "verified"
 *   - Torneo -> `app/t/[slug]/page.tsx`:    commercial_status = "active"
 *                                           y public_visibility in ("public","unlisted")
 *   - Equipo -> `lib/team-public.ts`:       con al menos un jugador en el plantel
 *
 * Las fichas de cancha NO entran con cualquier estado: una sede "listed" o "pending_pro" todavia no
 * tiene ficha publica y devuelve "Cancha no encontrada". Medido en produccion.
 *
 * La generacion va con `revalidate`: el mapa se rehace cada hora y no en cada visita, asi que una
 * ficha nueva aparece sola sin necesidad de un deploy.
 */
export const revalidate = 3600;

type Entrada = MetadataRoute.Sitemap[number];

/** Las paginas que no dependen de la base. */
const FIJAS: Entrada[] = [
  { url: `${siteUrl}/`, changeFrequency: "weekly", priority: 1 },
  { url: `${siteUrl}/canchas`, changeFrequency: "daily", priority: 0.9 },
  { url: `${siteUrl}/opiniones`, changeFrequency: "weekly", priority: 0.8 },
  { url: `${siteUrl}/contacto`, changeFrequency: "monthly", priority: 0.6 },
  { url: `${siteUrl}/privacidad`, changeFrequency: "yearly", priority: 0.3 },
  { url: `${siteUrl}/terminos`, changeFrequency: "yearly", priority: 0.3 },
  { url: `${siteUrl}/responsabilidad`, changeFrequency: "yearly", priority: 0.3 },
  { url: `${siteUrl}/eliminar-cuenta`, changeFrequency: "yearly", priority: 0.2 }
];

/**
 * Cliente publico, sin cookies.
 *
 * El del servidor (`@/lib/supabase/server`) depende de `cookies()`, y eso arrastra la generacion a
 * "dinamica en cada pedido". Aca solo se leen datos publicos, asi que alcanza con la clave
 * publicable y el resultado se puede cachear.
 */
function clientePublico() {
  const env = getSupabaseEnv();
  if (!env.configured || !env.url || !env.key) return null;
  return createClient(env.url, env.key, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

function slugs(data: Array<{ slug: string | null }> | null | undefined) {
  return (data ?? [])
    .map((fila) => fila.slug)
    .filter((slug): slug is string => Boolean(slug));
}

async function fichasPublicas(): Promise<Entrada[]> {
  const supabase = clientePublico();
  if (!supabase) return [];

  const [profes, canchas, torneos, equipos, miembros] = await Promise.all([
    /* Sin las fichas de cancha: ya entran por la lista de `venues`, con su propia direccion. */
    supabase.from("professors").select("slug").eq("status", "verified").neq("kind", "cancha").limit(1000),
    supabase.from("venues").select("slug, neighborhood").eq("status", "verified").limit(1000),
    supabase
      .from("tournaments")
      .select("slug")
      .eq("commercial_status", "active")
      .in("public_visibility", ["public", "unlisted"])
      .limit(1000),
    supabase.from("teams").select("id,slug").limit(2000),
    supabase.from("team_members").select("team_id").limit(20000)
  ]);

  /*
    Un equipo entra al mapa solo si tiene PLANTEL.

    El filtro es el mismo que aplica la ficha para decidir si se indexa (`esIndexable`), y tiene que
    coincidir: si el sitemap listara equipos que la ficha despues manda a `noindex`, le estariamos
    pidiendo al buscador que entre a paginas que le decimos que no indexe.

    Y el motivo de fondo es de calidad: cualquier cuenta puede crear un equipo con cualquier nombre.
    Sin este filtro, el mapa se llenaria de fichas vacias y las de verdad competirian contra ellas.
  */
  const conPlantel = new Set((miembros.data ?? []).map((fila) => String(fila.team_id)));

  return [
    ...slugs(profes.data).map((slug) => ({
      url: `${siteUrl}/p/${slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.7
    })),
    ...slugs(canchas.data).map((slug) => ({
      url: `${siteUrl}/v/${slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.7
    })),
    /* El directorio y sus barrios: son las unicas paginas que compiten por "cancha de futbol 5 en
       <barrio>". Se arman con los mismos datos que las fichas, asi que no listan barrios vacios. */
    ...[...new Set((canchas.data ?? []).map((fila) => fila.neighborhood).filter(Boolean))].map(
      (barrio) => ({
        url: `${siteUrl}/canchas/${barrioASlug(String(barrio))}`,
        changeFrequency: "weekly" as const,
        priority: 0.8
      })
    ),
    ...slugs(torneos.data).map((slug) => ({
      url: `${siteUrl}/t/${slug}`,
      changeFrequency: "daily" as const,
      priority: 0.6
    })),
    ...(equipos.data ?? [])
      .filter((fila) => Boolean(fila.slug) && conPlantel.has(String(fila.id)))
      .map((fila) => ({
        url: `${siteUrl}/e/${fila.slug}`,
        changeFrequency: "weekly" as const,
        priority: 0.5
      }))
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let dinamicas: Entrada[] = [];
  try {
    dinamicas = await fichasPublicas();
  } catch {
    /*
      Si la base no contesta, el mapa sale igual con las paginas fijas. Un sitemap incompleto sirve;
      un sitemap que tira error, no: el buscador se queda sin ninguna direccion y ademas anota el
      fallo. La proxima hora se reintenta solo por el `revalidate`.
    */
    dinamicas = [];
  }

  return [...FIJAS, ...dinamicas];
}
