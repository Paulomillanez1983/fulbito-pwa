import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { defaultSocialImageUrl, siteUrl } from "@/lib/site";

type InviteLinkResolution = {
  id: string;
  kind: "tournament_team" | "team_player";
  tournament_id: string | null;
  team_id: string | null;
  expires_at: string | null;
  max_uses: number | null;
  use_count: number;
};

type TournamentPreviewRow = {
  id: string;
  name: string;
  slug: string;
  hero_url: string | null;
  starts_on: string | null;
  venue_id: string | null;
  commercial_source_venue_id: string | null;
  commercial_origin?: string | null;
};

type TeamPreviewRow = {
  id: string;
  name: string;
  short_name: string;
  badge_url: string | null;
  badge_icon_url: string | null;
  badge_card_url: string | null;
  neighborhood: string | null;
  home_venue_id: string | null;
};

type VenuePreviewRow = {
  id: string;
  name: string;
  neighborhood: string;
  cover_url: string | null;
  logo_url: string | null;
  marker_url: string | null;
  card_url: string | null;
  hero_url: string | null;
};

/**
 * EL ESTADO DE CUPO DE UNA INVITACION (16/10/2026).
 *
 * Regla del dueno, textual: "suponte un torneo de 8 equipos. El creador del torneo le puede enviar la
 * invitacion a 100 equipos o a 1.000, o sea, es infinita la cantidad que puede invitar, pero solamente van
 * a poder jugar los 8 primeros que se inscriban y paguen. Entonces, no podemos recibir mas de 8
 * invitaciones." Y lo mismo para jugadores.
 *
 * LO QUE SE LIMITA ES LA ACEPTACION, NO EL ENVIO: el enlace se reparte a mil y esta perfecto. Lo que tiene
 * que decir la invitacion abierta es si todavia entra alguien. Este tipo es ese veredicto, con los numeros
 * reales que devuelve `public.cupo_de_la_invitacion` (la funcion de la base: fuente unica del cupo).
 */
export type MotivoDeCupoCompleto = "copa_completa" | "plantel_completo";

export type InviteCupoState = {
  /** Si todavia entra alguien mas. `true` = la invitacion se puede seguir aceptando. */
  hayLugar: boolean;
  /** Por que no entra nadie, cuando `hayLugar` es falso. `null` cuando si hay lugar. */
  motivo: MotivoDeCupoCompleto | null;
  /** El tope real: `tournaments.max_teams` para la copa, el cupo del plantel del formato para el equipo. */
  cupo: number;
  /** Cuantos lugares ocupan hoy (inscripciones `approved` + `pending`, o las filas del plantel). */
  ocupados: number;
};

export type InvitePreview = {
  code: string;
  valid: boolean;
  kind: InviteLinkResolution["kind"] | "unknown";
  title: string;
  description: string;
  imageUrl: string;
  ogImageUrl: string;
  imageType: string;
  brandLabel: string;
  targetName: string;
  internalUrl: string;
  publicUrl: string;
  sourceKind?: "venue" | "team" | "tournament" | "app";
  sourceName?: string;
  /**
   * EL ESTADO DE CUPO, ADITIVO Y OPCIONAL A PROPOSITO (16/10/2026).
   *
   * Es opcional (`cupo?`) y no un campo obligatorio para no cambiar la forma del tipo que ya consumen otros
   * (la placa `og.webp`, los metadatos). Cuando no viene (`undefined`) o viene `null`, la pantalla funciona
   * EXACTAMENTE como hoy: sin estado de cupo. Eso es lo que hace segura la lectura de abajo -ver
   * `readCupoDeLaInvitacion`-.
   */
  cupo?: InviteCupoState | null;
};

function normalizeCode(code: string) {
  return code.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 180);
}

function firstText(...values: Array<string | null | undefined>) {
  return values.find((value) => value && value.trim())?.trim() ?? "";
}

function imageType(url: string) {
  const cleanUrl = url.split("?")[0]?.toLowerCase() ?? "";
  if (cleanUrl.endsWith(".webp")) return "image/webp";
  if (cleanUrl.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

function fallbackPreview(code: string): InvitePreview {
  const safeCode = normalizeCode(code);
  return {
    code: safeCode,
    valid: false,
    kind: "unknown",
    title: "Fulbito Arena",
    description: "Torneos, equipos y planteles barriales con invitaciones verificadas por Fulbito.",
    imageUrl: defaultSocialImageUrl,
    ogImageUrl: safeCode ? `${siteUrl}/i/${encodeURIComponent(safeCode)}/og.webp` : defaultSocialImageUrl,
    imageType: safeCode ? "image/webp" : imageType(defaultSocialImageUrl),
    brandLabel: "Fulbito Arena",
    targetName: "Fulbito",
    internalUrl: safeCode ? `/?invite=${encodeURIComponent(safeCode)}` : "/",
    publicUrl: safeCode ? `${siteUrl}/i/${encodeURIComponent(safeCode)}` : siteUrl,
    sourceKind: "app",
    sourceName: "Fulbito Arena"
  };
}

async function readVenue(supabase: SupabaseClient, venueId: string | null) {
  if (!venueId) return null;
  const { data } = await supabase
    .from("venues")
    .select("id,name,neighborhood,cover_url,logo_url,marker_url,card_url,hero_url")
    .eq("id", venueId)
    .maybeSingle();
  return (data ?? null) as VenuePreviewRow | null;
}

function venueImage(venue: VenuePreviewRow | null) {
  return firstText(venue?.hero_url, venue?.card_url, venue?.cover_url, venue?.logo_url, venue?.marker_url);
}

async function resolveInvite(supabase: SupabaseClient, code: string) {
  const serviceSupabase = createSupabaseServiceClient();
  if (serviceSupabase) {
    const { data, error } = await serviceSupabase
      .from("invite_links")
      .select("id,kind,tournament_id,team_id,expires_at,max_uses,use_count,revoked_at")
      .eq("code", code)
      .maybeSingle();
    if (error || !data) return null;
    if (data.revoked_at) return null;
    if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) return null;
    if (data.max_uses !== null && data.use_count >= data.max_uses) return null;
    return data as InviteLinkResolution;
  }

  const { data: inviteRows, error: inviteError } = await supabase.rpc("resolve_invite_link", { invite_code: code });
  if (inviteError) return null;
  return (((inviteRows ?? []) as InviteLinkResolution[])[0] ?? null) as InviteLinkResolution | null;
}

/** La forma cruda que devuelve `cupo_de_la_invitacion`: una tabla de a lo sumo una fila. */
type CupoRow = {
  kind: string | null;
  cupo: number | null;
  ocupados: number | null;
  hay_lugar: boolean | null;
};

/**
 * ¿ESTA INVITACION TODAVIA TIENE LUGAR? SE LE PREGUNTA A LA BASE, Y SI LA BASE NO CONTESTA SE SIGUE COMO HOY.
 *
 * Se consulta el RPC `public.cupo_de_la_invitacion`, que es la funcion de la migracion
 * `20261016150000_cupos_reales_y_herencia_pro_del_jugador.sql`. Devuelve `(kind, tournament_id, team_id,
 * cupo, ocupados, hay_lugar)` o CERO filas si el codigo no existe, esta revocado, vencio o agoto sus usos.
 *
 * ---------------------------------------------------------------------------
 * LA DEGRADACION ES OBLIGATORIA, Y ES LA REGLA DE LA CASA
 * ---------------------------------------------------------------------------
 *
 * POR QUE TODO FALLO DEVUELVE `null` Y NO TIRA. Esto es la pantalla de entrada de una invitacion: el flujo
 * por el que entra un equipo o un jugador. Que un dato ACCESORIO -el cupo- no este disponible no puede
 * romperla. Por eso esta lectura NO LANZA NUNCA, en ningun camino:
 *
 *   - el RPC no existe todavia (la migracion no corrio en ese entorno)  -> `null`, sin estado de cupo;
 *   - permisos: la funcion solo esta otorgada a `authenticated`, asi que un visitante anonimo sin service
 *     key no la puede ejecutar                                                  -> `null`;
 *   - la red, la base caida o una respuesta con otra forma                       -> `null`.
 *
 * Con `null` la pantalla se comporta EXACTAMENTE como antes de este cambio -no hay retroceso-. Como dice el
 * comentario del tipo `InviteCupoState`: es aditivo.
 *
 * POR QUE CON EL CLIENTE DE SERVICIO. El `resolveInvite` de arriba ya usa el cliente de servicio cuando esta
 * disponible (es lo que le permite leer `invite_links` en una pagina publica). El cupo es la misma pregunta
 * sobre la misma invitacion, asi que se hace por la misma puerta. Sin service key se intenta igual con el
 * cliente de la sesion y, si no hay permisos, se cae en la degradacion de arriba.
 */
async function readCupoDeLaInvitacion(supabase: SupabaseClient, code: string): Promise<InviteCupoState | null> {
  const client = createSupabaseServiceClient() ?? supabase;
  try {
    const { data, error } = await client.rpc("cupo_de_la_invitacion", { p_invite_code: code });
    if (error) return null;
    const fila = ((data ?? []) as CupoRow[])[0];
    /* Cero filas = la invitacion no sirve (vencida, revocada o sin usos). Eso ya lo dice `resolveInvite`. */
    if (!fila) return null;
    const cupo = typeof fila.cupo === "number" ? fila.cupo : null;
    /* Sin un tope no hay limite que anunciar: se degrada al comportamiento de hoy. */
    if (cupo === null) return null;
    const ocupados = typeof fila.ocupados === "number" ? fila.ocupados : 0;
    const hayLugar = fila.hay_lugar === null ? ocupados < cupo : Boolean(fila.hay_lugar);
    const motivo: MotivoDeCupoCompleto | null = hayLugar
      ? null
      : fila.kind === "team_player"
        ? "plantel_completo"
        : "copa_completa";
    return { hayLugar, motivo, cupo, ocupados };
  } catch {
    return null;
  }
}

/** El rotulo terminal, corto, cuando ya no entra nadie: lo que el dueno pidio que diga. */
export function tituloDeCupoCompleto(cupo: InviteCupoState): string {
  return cupo.motivo === "plantel_completo" ? "Equipo completo" : "Torneo completo";
}

/**
 * La frase con los numeros REALES, en castellano de producto. Dice QUE paso y que puede hacer la persona.
 *
 * NO es el volcado tecnico del RPC (`hay_lugar = false`, `ocupados`, `cupo`): eso no le dice nada a quien
 * recibe una invitacion por WhatsApp. Dice "ya completo sus N equipos / jugadores", como se habla en el
 * barrio, y la salida concreta (ampliar el cupo / liberar un lugar).
 */
export function mensajeDeCupoCompleto(cupo: InviteCupoState): string {
  return cupo.motivo === "plantel_completo"
    ? `Este plantel ya completó sus ${cupo.cupo} jugadores. Pedile a tu DT que libere un lugar.`
    : `Esta copa ya completó sus ${cupo.cupo} equipos. Pedile al organizador que amplíe el cupo.`;
}

export const getInvitePreview = cache(async (rawCode: string): Promise<InvitePreview> => {
  const code = normalizeCode(rawCode);
  if (!code) return fallbackPreview(rawCode);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fallbackPreview(code);

  const invite = await resolveInvite(supabase, code);
  if (!invite) return fallbackPreview(code);

  /*
   * El estado de cupo se lee UNA vez y viaja a los dos caminos. Es aditivo y degradable (ver
   * `readCupoDeLaInvitacion`): si la base no contesta, llega `null` y la vista previa queda como hoy.
   */
  const cupo = await readCupoDeLaInvitacion(supabase, code);

  if (invite.kind === "tournament_team" && invite.tournament_id) {
    const { data: tournament } = await supabase
      .from("tournaments")
      .select("id,name,slug,hero_url,starts_on,venue_id,commercial_source_venue_id,commercial_origin")
      .eq("id", invite.tournament_id)
      .maybeSingle();
    const row = (tournament ?? null) as TournamentPreviewRow | null;
    if (!row) return fallbackPreview(code);

    const venue = await readVenue(supabase, row.venue_id || row.commercial_source_venue_id);
    const imageUrl = firstText(row.hero_url, venueImage(venue), defaultSocialImageUrl);
    const venueLabel = venue ? ` en ${venue.name}` : "";
    const venueOrigin = Boolean(venue && row.commercial_origin === "venue_pro_included");
    const venueName = venue?.name ?? "La cancha";
    return {
      code,
      valid: true,
      kind: invite.kind,
      title: `Sumate a ${row.name} en Fulbito`,
      description: venueOrigin
        ? `${venueName} te invita a competir en ${row.name}. Crea o elegi tu equipo, carga el plantel y vivi el torneo desde Fulbito Arena.`
        : `Te invitaron a competir${venueLabel}. Crea o elegi tu equipo, carga el plantel y vivi el torneo desde Fulbito Arena.`,
      imageUrl,
      ogImageUrl: `${siteUrl}/i/${encodeURIComponent(code)}/og.webp`,
      imageType: "image/webp",
      brandLabel: "Fulbito Arena",
      targetName: row.name,
      internalUrl: `/?invite=${encodeURIComponent(code)}`,
      publicUrl: `${siteUrl}/i/${encodeURIComponent(code)}`,
      sourceKind: venueOrigin ? "venue" : "tournament",
      sourceName: venue?.name ?? row.name,
      cupo
    };
  }

  if (invite.kind === "team_player" && invite.team_id) {
    const { data: team } = await supabase
      .from("teams")
      .select("id,name,short_name,badge_url,badge_icon_url,badge_card_url,neighborhood,home_venue_id")
      .eq("id", invite.team_id)
      .maybeSingle();
    const row = (team ?? null) as TeamPreviewRow | null;
    if (!row) return fallbackPreview(code);

    const venue = await readVenue(supabase, row.home_venue_id);
    const imageUrl = firstText(row.badge_card_url, row.badge_icon_url, row.badge_url, venueImage(venue), defaultSocialImageUrl);
    const zoneLabel = row.neighborhood ? ` de ${row.neighborhood}` : "";
    return {
      code,
      valid: true,
      kind: invite.kind,
      title: `Sumate a ${row.name} en Fulbito`,
      description: `Te invitaron al plantel${zoneLabel}. Fichate con foto, dorsal y posicion para jugar con ${row.name} en Fulbito Arena.`,
      imageUrl,
      ogImageUrl: `${siteUrl}/i/${encodeURIComponent(code)}/og.webp`,
      imageType: "image/webp",
      brandLabel: "Fulbito Arena",
      targetName: row.name,
      internalUrl: `/?invite=${encodeURIComponent(code)}`,
      publicUrl: `${siteUrl}/i/${encodeURIComponent(code)}`,
      sourceKind: "team",
      sourceName: row.name,
      cupo
    };
  }

  return fallbackPreview(code);
});
