import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { liveStreamInfoFromWatchUrl, normalizeLiveWatchUrl } from "@/lib/live";
import { guardarReplay } from "@/lib/live-evento";
import { loadLiveOverlaySnapshot } from "@/lib/live-overlay";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { streamProviderLabel } from "@/lib/streaming";
import { getTournamentAccess } from "@/lib/tournament-access";

/**
 * CARGAR EL REPLAY DE UN PARTIDO QUE YA SE JUGO.
 *
 * POR QUE EXISTE ESTA RUTA. Lo reporto el dueño el 06/10/2026: "el replay no queda; los enlaces para ir
 * a los replays no estan disponibles entre los partidos finalizados de las transmisiones en vivo".
 * Eran dos cosas, y esta ruta cierra la segunda:
 *
 *   1. La tabla `live_stream_events` estaba en CERO filas -medido en la base-, asi que no habia nada
 *      que ofrecer. El asiento al transmitir ya se arreglo (`registrarEventoDelVivo`).
 *   2. Y aunque hubiera filas, el panel del replay NO DEJABA CARGAR NADA cuando no habia evento: el
 *      formulario se cortaba en `if (!event) return` y el texto prometia "El organizador carga el video
 *      cuando queda listo" sin darle donde. Esta ruta es ese donde.
 *
 * QUE HACE: recibe el partido y el enlace del vivo que ya se jugo, y deja la fila del evento TERMINADA,
 * con su enlace guardado. Con eso el menu de partidos muestra "Replay" y el panel abre el video. No crea
 * transmisiones en ningun canal ni toca el vivo que este al aire: es un dato cargado a mano, para un
 * partido que ya termino.
 *
 * EL ENLACE SE ACEPTA CON LA MISMA REGLA QUE EL RESTO DE LA APP (`liveStreamInfoFromWatchUrl`): un
 * http(s) valido, con YouTube y Kick reconocidos -que son los que la app sabe incrustar- y cualquier
 * otra red publica guardada como "otra red", para abrirla afuera.
 */

/** Administrar el equipo: dueño, capitan o entrenador. Es la misma regla que usa el marcador. */
async function administraEquipo(supabase: SupabaseClient, teamId: string | null, userId: string) {
  if (!teamId) return false;
  const { data: team } = await supabase.from("teams").select("id,owner_id").eq("id", teamId).maybeSingle();
  if (team?.owner_id === userId) return true;
  const { data: membership } = await supabase
    .from("team_members")
    .select("id")
    .eq("team_id", teamId)
    .eq("profile_id", userId)
    .in("role", ["captain", "coach"])
    .limit(1)
    .maybeSingle();
  return Boolean(membership);
}

/**
 * ¿PUEDE ESTA PERSONA CARGAR EL REPLAY DE ESTE PARTIDO?
 *
 * POR QUE NO SE USA `canCreateLiveStream`, que es la puerta del vivo. Esa puerta mide si alguien puede
 * SALIR AL AIRE ahora: si Fulbito Live esta activo, si el torneo lo tiene habilitado, si acepta links
 * externos y cuantos vivos le quedan en el dia. Cargar el video de un partido que YA TERMINO no es salir
 * al aire, y con esa puerta el organizador quedaba afuera de su propio partido: medido en produccion el
 * 06/10/2026, el boton "Guardar replay" devolvia 403 en un torneo que el dueño organiza.
 *
 * Se usa entonces la misma regla que el resto de las acciones sobre un partido: la del marcador en vivo
 * (`app/api/live/score`) y la que la base ya permite editar (`app_private.can_manage_match`). Esa es la
 * razon de que el permiso de aca y el de la fila no se contradigan.
 *
 *   - Partido de torneo: `getTournamentAccess(...).canOperate` — organizador, admin, dueño de la cancha
 *     o personal activo del torneo (owner, admin, referee, scorekeeper).
 *   - Amistoso: quien lo creo, un admin, o los dos equipos que lo juegan.
 */
async function puedeCargarElReplay({
  supabase,
  userId,
  torneoId,
  amistosoId
}: {
  supabase: SupabaseClient;
  userId: string;
  torneoId: string;
  amistosoId: string;
}) {
  if (torneoId) {
    const access = await getTournamentAccess({ supabase, tournamentId: torneoId, userId });
    return access.canOperate;
  }

  const { data: amistoso } = await supabase
    .from("friendly_matches")
    .select("created_by,home_team_id,away_team_id")
    .eq("id", amistosoId)
    .maybeSingle();
  if (!amistoso) return false;

  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if ((roles ?? []).some((row: { role: string }) => row.role === "admin")) return true;
  if (amistoso.created_by === userId) return true;

  const [casa, visita] = await Promise.all([
    administraEquipo(supabase, amistoso.home_team_id, userId),
    administraEquipo(supabase, amistoso.away_team_id, userId)
  ]);
  return casa || visita;
}

/**
 * LEER EL REPLAY GUARDADO DE UN PARTIDO.
 *
 * POR QUE HACE FALTA. La pantalla de un amistoso no recibe los vivos por props -el menu de partidos
 * arma ese mapa con los partidos de torneo-, asi que el bloque del replay de un amistoso pide el suyo
 * por aca. Sin esta lectura, el organizador cargaria el enlace y el video no apareceria.
 *
 * BUSCA POR LAS DOS COLUMNAS, igual que todo lo que busca el vivo de un partido: `match_id` para un
 * partido de torneo y `friendly_match_id` para un amistoso (ver `elegirEventoDelPartido`).
 *
 * NO PIDE SESION: es el mismo dato que ya se ve en la pantalla del partido, y quien mira un replay no
 * tiene por que tener cuenta. La lectura va con la llave de servicio, por la misma razon que el enlace
 * compartido de un amistoso (`getFriendlyWatch`): las reglas de fila del vivo no son cosa del que mira.
 */
const columnasDelReplay =
  "id,title,lifecycle_status,visibility,watch_url,embed_url,stream_provider,youtube_watch_url,youtube_embed_url,sponsor_name,sponsor_url,match_id,friendly_match_id";

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Fulbito no esta configurado." }, { status: 500 });

  const partidoId = String(request.nextUrl.searchParams.get("matchId") || "").trim();
  if (!partidoId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });

  const cliente = createSupabaseServiceClient() ?? supabase;

  const porPartido = await cliente
    .from("live_stream_events")
    .select(columnasDelReplay)
    .eq("match_id", partidoId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (porPartido.data) return NextResponse.json({ event: porPartido.data });

  const porAmistoso = await cliente
    .from("live_stream_events")
    .select(columnasDelReplay)
    .eq("friendly_match_id", partidoId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ event: porAmistoso.data ?? null });
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Fulbito no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para cargar el replay." }, { status: 401 });

  let cuerpo: { matchId?: string; watchUrl?: string; titulo?: string } = {};
  try {
    cuerpo = (await request.json()) as typeof cuerpo;
  } catch {
    cuerpo = {};
  }

  const partidoId = String(cuerpo.matchId || request.nextUrl.searchParams.get("matchId") || "").trim();
  if (!partidoId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });

  const enlace = normalizeLiveWatchUrl(String(cuerpo.watchUrl || ""));
  const info = enlace ? liveStreamInfoFromWatchUrl(enlace, null) : null;
  if (!info) {
    return NextResponse.json({ error: "Pega el enlace del vivo que ya se jugo: el de YouTube o el de Kick." }, { status: 400 });
  }

  /*
    De donde sale el torneo: del propio partido, igual que en el vivo. Y si el id no esta en `matches`,
    se lo busca entre los amistosos para atar la fila a su propia columna, sin inventar un torneo.
  */
  const { data: fila } = await supabase
    .from("matches")
    .select("id,tournament_id")
    .eq("id", partidoId)
    .maybeSingle();
  const torneoId = String((fila as { tournament_id?: string } | null)?.tournament_id ?? "").trim();

  let amistosoId = "";
  if (!fila) {
    const { data: amistoso } = await supabase.from("friendly_matches").select("id").eq("id", partidoId).maybeSingle();
    amistosoId = amistoso ? partidoId : "";
  }
  if (!torneoId && !amistosoId) return NextResponse.json({ error: "No se encontro ese partido." }, { status: 404 });

  const permitido = await puedeCargarElReplay({ supabase, userId: auth.user.id, torneoId, amistosoId });
  if (!permitido) {
    return NextResponse.json(
      { error: "Solo quien administra ese partido puede cargar el replay." },
      { status: 403 }
    );
  }

  // El titulo sale de lo que ya sabe la grafica del partido: la competencia y la fecha. Nada inventado.
  const vista = await loadLiveOverlaySnapshot(supabase, partidoId);
  const titulo =
    String(cuerpo.titulo || "").trim() ||
    [vista?.competition, vista?.stage].filter(Boolean).join(" · ") ||
    "Replay del partido";

  const guardado = await guardarReplay(createSupabaseServiceClient() ?? supabase, {
    partidoId,
    torneoId,
    amistosoId,
    usuarioId: auth.user.id,
    titulo,
    info
  });
  if (!guardado) return NextResponse.json({ error: "No se pudo guardar el replay." }, { status: 502 });

  return NextResponse.json({
    ok: true,
    eventId: guardado.id,
    creada: guardado.creada,
    provider: info.provider,
    label: streamProviderLabel(info.provider)
  });
}
