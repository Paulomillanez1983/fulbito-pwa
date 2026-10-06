import { NextResponse, type NextRequest } from "next/server";

import { canCreateLiveStream, liveStreamInfoFromWatchUrl, normalizeLiveWatchUrl } from "@/lib/live";
import { guardarReplay } from "@/lib/live-evento";
import { loadLiveOverlaySnapshot } from "@/lib/live-overlay";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { streamProviderLabel } from "@/lib/streaming";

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
 * con su enlace guardado. Con eso el menu de partidos muestra "Replay" y el panel abre el video. No
 * crea transmisiones en ningun canal ni toca el vivo que este al aire: es un dato cargado a mano, para
 * un partido que ya termino.
 *
 * LA PUERTA ES LA MISMA que la del vivo de ese partido (`canCreateLiveStream`): sin sesion y sin
 * permiso sobre ese partido, no se guarda nada. Cargar un replay es administrar ese partido.
 *
 * EL ENLACE SE ACEPTA CON LA MISMA REGLA QUE EL RESTO DE LA APP (`liveStreamInfoFromWatchUrl`): un
 * http(s) valido, con YouTube y Kick reconocidos -que son los que la app sabe incrustar- y cualquier
 * otra red publica guardada como "otra red", para abrirla afuera.
 */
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

  const permiso = await canCreateLiveStream({
    matchId: partidoId,
    mode: "external_link",
    streamType: "match",
    supabase,
    tournamentId: torneoId,
    userId: auth.user.id
  });
  if (!permiso.allowed) {
    return NextResponse.json({ allowed: false, reason: permiso.reason }, { status: 403 });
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
