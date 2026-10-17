import { cache } from "react";
import { disciplineLabel, professorKindLabel, type PublicProfessor } from "@/lib/professors";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Todo lo que comparten la ficha publica y su tarjeta para compartir.
 *
 * Vive en `lib` y no adentro de la pagina porque lo usan dos archivos que se renderizan por
 * separado (`page.tsx` y `opengraph-image.tsx`), y los dos tienen que contar exactamente la misma
 * historia: si el titulo dice una cosa y la tarjeta dice otra, el enlace compartido miente.
 */

export const CAMPOS =
  /* `owner_id` no se muestra en ningun lado: se lee para poder distinguir al dueño del visitante
     —la ficha es publica y hay cosas que solo le corresponden al profe, como su placa—. */
  "id,name,slug,kind,neighborhood,disciplines,bio,phone,instagram_url,google_maps_url,photo_url,latitude,longitude,owner_id";

export type CargaProfesor = { profesor: PublicProfessor | null; configurado: boolean };

/**
 * Una sola lectura por pedido.
 *
 * El titulo (para la vista previa de WhatsApp) y la pagina necesitan el mismo profe. Sin esto
 * serian dos consultas a la base por cada visita, y esta pagina se va a visitar MUCHO: cada enlace
 * compartido es una visita. El `cache` de React deduplica dentro del mismo render del servidor.
 */
export const cargarProfesorPublico = cache(async (slug: string): Promise<CargaProfesor> => {
  const env = getSupabaseEnv();
  if (!env.configured) return { profesor: null, configurado: false };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { profesor: null, configurado: false };

  // Solo fichas verificadas. Las que estan en revision, dadas de baja o suspendidas no existen
  // para el publico, y la RLS de la tabla ya lo hace cumplir: este filtro no depende de una sola
  // capa. La pagina publica no se puede permitir el lujo de confiar en una sola.
  const { data } = await supabase
    .from("professors")
    .select(CAMPOS)
    .eq("slug", slug)
    .eq("status", "verified")
    /*
     * La ficha de una cancha NO tiene pagina de profe (17/10/2026). Su ficha publica es `/v/[slug]`;
     * si entrara aca, la misma cancha tendria dos paginas publicas con dos direcciones distintas.
     */
    .neq("kind", "cancha")
    .maybeSingle();

  return { profesor: (data as PublicProfessor | null) ?? null, configurado: true };
});

/**
 * Cuantos decimales se muestran de la ubicacion de una persona.
 *
 * Dos decimales son ~1,1 km: el barrio, no la puerta.
 */
const DECIMALES_APROXIMADOS = 2;

export type UbicacionPublica = { latitude: number; longitude: number; aproximada: boolean };

/**
 * Donde se muestra una ficha en el mapa publico.
 *
 * LA DISTINCION NO ES UN DETALLE, ES LA DIFERENCIA ENTRE DOS COSAS DISTINTAS:
 *
 *  - Un club, una escuela o una federacion quieren que los encuentren. Su direccion ES el punto:
 *    si la escondemos, la ficha no sirve para nada. Se muestra exacta.
 *  - Una persona que da clases en su casa no quiere eso. Publicar su coordenada exacta en una
 *    pagina indexable es publicar donde vive, y el que la abre puede no ser un cliente. Para los
 *    profes se redondea a ~1 km: el mapa sigue diciendo "da clases por Villa Allende", que es lo
 *    unico que hace falta para decidir si me queda cerca, y no dice la puerta.
 *
 * La direccion exacta no se pierde: la ficha la manda por WhatsApp cuando alguien pregunta, que es
 * privado y adonde el que busca iba a escribir igual.
 *
 * `kind` vacio se trata como persona a proposito: ante la duda, se protege.
 */
export function ubicacionPublica(professor: PublicProfessor): UbicacionPublica | null {
  const lat = typeof professor.latitude === "number" ? professor.latitude : null;
  const lng = typeof professor.longitude === "number" ? professor.longitude : null;
  if (lat === null || lng === null) return null;

  if (professor.kind && professor.kind !== "profe") {
    return { latitude: lat, longitude: lng, aproximada: false };
  }

  return {
    latitude: Number(lat.toFixed(DECIMALES_APROXIMADOS)),
    longitude: Number(lng.toFixed(DECIMALES_APROXIMADOS)),
    aproximada: true
  };
}

/**
 * A donde lleva el toque sobre el barrio, para verlo en Google Maps.
 *
 * DOS CAMINOS, Y EL ORDEN IMPORTA:
 *
 *  1. Si la institucion cargo su propio enlace de Maps, se usa ese. Lo puso ella, conoce su puerta
 *     y quiere que la encuentren ahi. Un club, una escuela o una federacion existen para que los
 *     ubiquen.
 *  2. Si no lo cargo, se busca por BARRIO, nunca por coordenada. Y esto no es una limitacion
 *     tecnica: es la misma regla que rige el resto de la ficha. Para un profe particular, mandarlo
 *     a Google Maps con su coordenada exacta seria publicar su domicilio por la puerta de atras,
 *     despues de habernos tomado el trabajo de redondearlo en el mapa.
 *
 * El barrio ya esta escrito en la ficha, asi que buscar por el no agrega ni un dato nuevo.
 */
export function enlaceMapsDe(professor: PublicProfessor) {
  const propio = (professor.google_maps_url ?? "").trim();
  if (propio) return propio;

  const consulta = [professor.neighborhood, "Argentina"].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`;
}

/** El texto que se lee en la vista previa del enlace. */
export function descripcionDe(professor: PublicProfessor) {
  const bio = (professor.bio ?? "").trim();
  if (bio) return bio.length > 180 ? `${bio.slice(0, 177)}...` : bio;

  const disciplinas = (professor.disciplines ?? []).filter(Boolean).map(disciplineLabel).join(", ");
  const tipo = professorKindLabel(professor.kind).toLowerCase();
  return `${professor.name}, ${tipo} de ${disciplinas || "futbol"} en ${professor.neighborhood}. Escribile directo por WhatsApp, sin intermediarios.`;
}

/** El titulo del enlace. Empieza por el nombre porque el que lo recibe quiere saber A QUIEN le pasan. */
export function tituloDe(professor: PublicProfessor) {
  return `${professor.name} · ${professorKindLabel(professor.kind)} en ${professor.neighborhood}`;
}

/** Los chips de disciplina, ya en texto. Se usa en la ficha y en la tarjeta. */
export function disciplinasDe(professor: PublicProfessor) {
  return (professor.disciplines ?? []).filter(Boolean).map(disciplineLabel);
}
