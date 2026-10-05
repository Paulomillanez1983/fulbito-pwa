import { cache } from "react";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * La ficha publica de un equipo.
 *
 * POR QUE EXISTE
 *
 * Un profe, una cancha y un torneo ya tienen la suya. Un equipo no tenia nada, y es el actor que mas
 * veces aparece: hay muchos mas equipos que canchas, asi que era la ficha que faltaba y la que mas
 * puede traer gente.
 *
 * Y es la pieza que sostiene el plan gratis. El plan gratis no lleva imagenes porque el
 * almacenamiento es el costo real de la app, asi que su valor tiene que estar en otro lado: en que al
 * equipo lo ENCUENTREN. Esta ficha es eso. Cuesta texto y nada mas.
 *
 * DOS COSAS QUE YA ESTABAN RESUELTAS Y NO SE REPITEN ACA
 *
 * 1. El `slug`. La tabla `teams` lo tiene desde el esquema inicial (`slug text not null unique`), asi
 *    que no hizo falta migracion: la direccion ya existia, solo no se usaba para nada.
 * 2. El permiso de lectura. La RLS de `teams` y de `team_members` ya permite leer al publico
 *    (`using (true)` en ambas), igual que `venues`. No se toca ninguna politica.
 */

export const CAMPOS =
  /* `owner_id` no se muestra nunca: se lee para poder distinguir al dueño del visitante, porque
     hay cosas que solo le corresponden al dueño del equipo. */
  "id,name,slug,short_name,primary_color,neighborhood,founded_year,badge_url,badge_icon_url,badge_card_url,home_venue_id,owner_id";

export type EquipoPublico = {
  id: string;
  name: string;
  slug: string;
  short_name: string;
  primary_color: string;
  neighborhood: string | null;
  founded_year: number | null;
  badge_url: string | null;
  badge_icon_url: string | null;
  badge_card_url: string | null;
  home_venue_id: string | null;
  owner_id: string | null;
};

export type JugadorPublico = { display_name: string; role: string | null };

export type CargaEquipo = {
  equipo: EquipoPublico | null;
  plantel: JugadorPublico[];
  configurado: boolean;
};

/**
 * Una sola lectura por pedido.
 *
 * El titulo (para la vista previa de WhatsApp) y la pagina necesitan el mismo equipo. Sin `cache`
 * serian dos consultas por cada visita, y cada enlace compartido es una visita.
 */
export const cargarEquipoPublico = cache(async (slug: string): Promise<CargaEquipo> => {
  const env = getSupabaseEnv();
  if (!env.configured) return { equipo: null, plantel: [], configurado: false };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { equipo: null, plantel: [], configurado: false };

  const { data } = await supabase.from("teams").select(CAMPOS).eq("slug", slug).maybeSingle();
  const equipo = (data as EquipoPublico | null) ?? null;
  if (!equipo) return { equipo: null, plantel: [], configurado: true };

  /*
    El plantel se lee aparte y nunca puede tumbar la ficha: si esta consulta falla, la pagina igual
    se muestra con el equipo. Un equipo sin lista de jugadores sirve; una ficha en blanco no.

    Solo el nombre visible: ni telefono, ni correo, ni identificador de la cuenta. La ficha es
    publica y se indexa, asi que la lista tiene que poder verse sin exponer a nadie.
  */
  const { data: miembros } = await supabase
    .from("team_members")
    .select("display_name,role")
    .eq("team_id", equipo.id)
    .order("display_name", { ascending: true })
    .limit(60);

  const plantel = ((miembros ?? []) as JugadorPublico[]).filter((fila) => Boolean(fila.display_name));

  return { equipo, plantel, configurado: true };
});

/**
 * El nombre del rol, en castellano.
 *
 * POR QUE VIVE ACA. Estaba escrito dos veces: la ficha lo traducia y la placa de vista previa NO, asi
 * que en WhatsApp se leia "Millanez Maximo · player" —en ingles, en una app entera en castellano—
 * mientras la ficha del mismo jugador decia "Jugador". Lo encontro la revision de la placa ya
 * publicada, mirando la imagen y no el codigo (2026-10-05): ninguna prueba de texto lo veia, porque
 * las dos partes eran correctas por separado.
 *
 * Una sola lista, entonces. Dos lugares que dicen lo mismo se separan.
 */
const ETIQUETA_ROL: Record<string, string> = {
  captain: "Capitan",
  coach: "DT",
  player: "Jugador"
};

export function etiquetaDeRol(role: string | null | undefined) {
  return ETIQUETA_ROL[role ?? "player"] ?? "Jugador";
}

/** El titulo del enlace. Empieza por el nombre: el que lo recibe quiere saber QUE le pasan. */
export function tituloDe(equipo: EquipoPublico) {
  const donde = equipo.neighborhood ? ` en ${equipo.neighborhood}` : "";
  return `${equipo.name}${donde} · Equipo de fútbol`;
}

/**
 * El texto de la vista previa.
 *
 * Se arma con lo que hace decidir a alguien: el equipo, el barrio y cuanta gente tiene. La cantidad
 * de jugadores va porque es lo primero que mira un rival antes de aceptar un amistoso.
 */
export function descripcionDe(equipo: EquipoPublico, plantel: JugadorPublico[]) {
  const partes = [
    equipo.neighborhood ? `Equipo de ${equipo.neighborhood}` : "Equipo de fútbol",
    plantel.length ? `${plantel.length} ${plantel.length === 1 ? "jugador" : "jugadores"}` : null,
    equipo.founded_year ? `Desde ${equipo.founded_year}` : null
  ].filter(Boolean);
  return `${partes.join(" · ")}. Mirá la ficha y coordiná un amistoso.`;
}

/**
 * Si esta ficha debe entrar en los buscadores.
 *
 * Un equipo VACIO no se indexa. La razon es concreta: cualquier cuenta puede crear un equipo con
 * cualquier nombre, y si todas las fichas se indexaran, en dos semanas el sitio tendria cientos de
 * paginas vacias —o de nombres basura— compitiendo contra las fichas de verdad.
 *
 * Con gente en el plantel, el equipo existe. Y la pagina igual se ve sin indexarse, para que el
 * enlace sirva cuando se comparte por WhatsApp, que es como se invita a un rival.
 */
export function esIndexable(plantel: JugadorPublico[]) {
  return plantel.length > 0;
}
